// Hardware layer: the 595 chain (matrix rows + stepper coils), column reads, steppers, servo and LEDs.
// One 2 kHz esp_timer callback owns the shift register, so scanning and stepping never fight over it.
#pragma once
#include <stdint.h>

namespace hw {

void begin(bool gantry);

// Debounced occupancy, bit n = square n (a1 = 0, h8 = 63). Call from loop().
uint64_t occupancy(uint32_t nowMs);
// True once every square has been scanned at least once.
bool ready();

// 16 controller LED roles (0..5) -> colours. okBlink makes "ok" flash.
void showLeds(const uint8_t roles[16]);
void ledsAll(uint32_t rgb);

// ---- Steppers (positions in half-steps) ----
void moveTo(int32_t x, int32_t y, bool slow = false);   // straight line, both axes in step
void setPosition(int32_t x, int32_t y);
void position(int32_t& x, int32_t& y);
bool moving();
void stop();

// ---- Servo ----
void magnet(bool up);

}  // namespace hw
