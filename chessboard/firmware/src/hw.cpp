#include "hw.h"

#include <Adafruit_NeoPixel.h>
#include <Arduino.h>
#include <esp_timer.h>

#include "config.h"

namespace hw {

static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static Adafruit_NeoPixel strip(16, cfg::LED_DATA, NEO_GRB + NEO_KHZ800);
static bool gantryOn = false, stripOn = true;

// ---------------- shared with the timer callback (guarded by mux) ----------------
static volatile uint8_t rowBits[8];      // column bits read for each rank
static volatile uint8_t scannedMask = 0;
static uint8_t row = 0;

struct Axis {
  int32_t pos = 0;
  uint8_t phase = 0;
};
static Axis ax[2];
static struct {
  bool active = false;
  int32_t dx, dy, major, minor, err, i;
  int8_t sx, sy;
  bool xMajor, slow;
  uint8_t wait;
} seg;

// 28BYJ-48 half-step sequence on IN1..IN4.
static const uint8_t HALF[8] = {0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001};

static inline void shift16(uint8_t coils, uint8_t rows) {
  // Last byte shifted ends up in the first chip (rows).
  uint16_t v = (uint16_t(coils) << 8) | rows;
  digitalWrite(cfg::SR_LATCH, LOW);
  for (int i = 15; i >= 0; i--) {
    digitalWrite(cfg::SR_DATA, (v >> i) & 1);
    digitalWrite(cfg::SR_CLOCK, HIGH);
    digitalWrite(cfg::SR_CLOCK, LOW);
  }
  digitalWrite(cfg::SR_LATCH, HIGH);
}

static void stepAxis(int a, int8_t dir) {
  ax[a].pos += dir;
  ax[a].phase = (ax[a].phase + (dir > 0 ? 1 : 7)) & 7;
}

static void stepperTick() {
  if (!seg.active) return;
  if (seg.wait) { seg.wait--; return; }
  // Bresenham: one step on the major axis per event, minor axis when the error says so.
  if (seg.xMajor) stepAxis(0, seg.sx); else stepAxis(1, seg.sy);
  seg.err += seg.minor;
  if (2 * seg.err >= seg.major) {
    seg.err -= seg.major;
    if (seg.xMajor) stepAxis(1, seg.sy); else stepAxis(0, seg.sx);
  }
  seg.i++;
  if (seg.i >= seg.major) { seg.active = false; return; }
  bool ramp = seg.slow || seg.i < cfg::RAMP_STEPS || seg.major - seg.i < cfg::RAMP_STEPS;
  seg.wait = (ramp ? cfg::STEP_TICKS_SLOW : cfg::STEP_TICKS_FAST) - 1;
}

static void onTick(void*) {
  portENTER_CRITICAL(&mux);
  // Columns for the row selected on the previous tick have had 500 us to settle.
  uint8_t bits = 0;
  for (int f = 0; f < 8; f++)
    if (digitalRead(cfg::COLS[f]) == LOW) bits |= 1 << f;
  rowBits[row] = bits;
  scannedMask |= 1 << row;
  row = (row + 1) & 7;

  stepperTick();
  uint8_t coils = 0;
  if (gantryOn && seg.active) coils = HALF[ax[0].phase] | (HALF[ax[1].phase] << 4);  // coils off when idle
  uint8_t rows = uint8_t(~(1 << row));  // selected rank LOW, others HIGH
  portEXIT_CRITICAL(&mux);
  shift16(coils, rows);
}

// ---------------- servo (LEDC, Arduino-ESP32 core 2.x and 3.x) ----------------
static void servoBegin() {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(cfg::SERVO, 50, 14);
#else
  ledcSetup(0, 50, 14);
  ledcAttachPin(cfg::SERVO, 0);
#endif
}

static void servoWriteUs(int us) {
  uint32_t duty = uint32_t(us) * 16384u / 20000u;
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(cfg::SERVO, duty);
#else
  ledcWrite(0, duty);
#endif
}

void magnet(bool up) { servoWriteUs(up ? cfg::SERVO_UP_US : cfg::SERVO_DOWN_US); }

// ---------------- public ----------------
void begin(bool gantry, bool ledStrip) {
  gantryOn = gantry;
  stripOn = ledStrip;
  pinMode(cfg::SR_DATA, OUTPUT);
  pinMode(cfg::SR_CLOCK, OUTPUT);
  pinMode(cfg::SR_LATCH, OUTPUT);
  for (int c : cfg::COLS) pinMode(c, INPUT_PULLUP);
  shift16(0, 0xFF);  // no row selected, coils off

  if (stripOn) {
    strip.begin();
    strip.setBrightness(cfg::LED_BRIGHTNESS);
    strip.clear();
    strip.show();
  } else {
    pinMode(cfg::STATUS_LED, OUTPUT);
    statusLed(false);
  }

  if (gantry) {
    servoBegin();
    magnet(false);
  }

  static esp_timer_handle_t timer;
  esp_timer_create_args_t args = {};
  args.callback = onTick;
  args.name = "scan";
  esp_timer_create(&args, &timer);
  esp_timer_start_periodic(timer, cfg::TICK_US);
}

bool ready() { return scannedMask == 0xFF; }

uint64_t occupancy(uint32_t nowMs) {
  static uint64_t stable = 0, candidate = 0;
  static uint32_t since = 0;
  uint64_t raw = 0;
  portENTER_CRITICAL(&mux);
  for (int r = 0; r < 8; r++) raw |= uint64_t(rowBits[r]) << (8 * r);
  portEXIT_CRITICAL(&mux);
  if (raw != candidate) {
    candidate = raw;
    since = nowMs;
  } else if (candidate != stable && nowMs - since >= cfg::DEBOUNCE_MS) {
    stable = candidate;
  }
  return stable;
}

void statusLed(bool on) {
  if (!stripOn) digitalWrite(cfg::STATUS_LED, on ? LOW : HIGH);
}

void showLeds(const uint8_t roles[16]) {
  if (!stripOn) return;
  static uint32_t last[16] = {1};
  bool dirty = false;
  for (int i = 0; i < 16; i++) {
    uint32_t c = cfg::LED_COLORS[roles[i] < 6 ? roles[i] : 0];
    if (c != last[i]) { last[i] = c; strip.setPixelColor(i, c); dirty = true; }
  }
  if (dirty) strip.show();
}

void ledsAll(uint32_t rgb) {
  if (!stripOn) {
    statusLed(rgb != 0);
    return;
  }
  strip.fill(rgb);
  strip.show();
}

void moveTo(int32_t x, int32_t y, bool slow) {
  portENTER_CRITICAL(&mux);
  int32_t dx = x - ax[0].pos, dy = y - ax[1].pos;
  seg.sx = dx >= 0 ? 1 : -1;
  seg.sy = dy >= 0 ? 1 : -1;
  dx = abs(dx);
  dy = abs(dy);
  seg.xMajor = dx >= dy;
  seg.major = seg.xMajor ? dx : dy;
  seg.minor = seg.xMajor ? dy : dx;
  seg.err = 0;
  seg.i = 0;
  seg.slow = slow;
  seg.wait = 0;
  seg.active = seg.major > 0;
  portEXIT_CRITICAL(&mux);
}

void setPosition(int32_t x, int32_t y) {
  portENTER_CRITICAL(&mux);
  ax[0].pos = x;
  ax[1].pos = y;
  portEXIT_CRITICAL(&mux);
}

void position(int32_t& x, int32_t& y) {
  portENTER_CRITICAL(&mux);
  x = ax[0].pos;
  y = ax[1].pos;
  portEXIT_CRITICAL(&mux);
}

bool moving() {
  portENTER_CRITICAL(&mux);
  bool m = seg.active;
  portEXIT_CRITICAL(&mux);
  return m;
}

void stop() {
  portENTER_CRITICAL(&mux);
  seg.active = false;
  portEXIT_CRITICAL(&mux);
}

}  // namespace hw
