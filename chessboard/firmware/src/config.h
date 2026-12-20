// Pins and calibration. Everything a builder might need to change lives here.
#pragma once
#include <stdint.h>

namespace cfg {

// ---- ESP32-C3 SuperMini pins (13 usable GPIO, all used) ----
// 74HC595 chain: chip 1 = matrix rows (Q0..Q7 = ranks 1..8, active LOW),
//                chip 2 = stepper coils (Q0..Q3 = X motor IN1..IN4, Q4..Q7 = Y motor IN1..IN4). Iteration 2 only.
constexpr int SR_DATA = 20;
constexpr int SR_CLOCK = 21;
constexpr int SR_LATCH = 2;    // strapping pin: fine as an output after boot

// Matrix columns (files a..h), inputs with internal pull-ups. Strapping pins 2, 8 and 9 are kept off this list,
// so a piece on the board can never change how the chip boots.
constexpr int COLS[8] = {0, 1, 3, 4, 5, 6, 7, 10};

constexpr int LED_DATA = 8;    // WS2812B chain: 8 file LEDs (a..h) along the front, then 8 rank LEDs (1..8) up the left
// Boards without the LED strip (the automatic board) use the SuperMini's own blue LED on the same pin as a status
// light, seen through a light pipe in the frame. It is wired active-low.
constexpr int STATUS_LED = 8;
constexpr int SERVO = 9;       // SG90 signal (GPIO 9 is also the BOOT button; do not hold it while the servo moves)

// ---- Timing ----
constexpr uint32_t TICK_US = 500;          // scan + stepper tick: 2 kHz, one matrix row per tick (250 Hz full scan)
constexpr uint32_t DEBOUNCE_MS = 30;

// ---- LEDs ----
constexpr uint8_t LED_BRIGHTNESS = 60;     // 0..255; the edge LEDs sit right under your eyes, keep it low
// Colours per controller role: off, lift, place, remove, fix, ok (Atlas lichen accent for "lift").
constexpr uint32_t LED_COLORS[6] = {0x000000, 0xC4E326, 0xFFFFFF, 0xFF3020, 0xFFA000, 0x20E060};

// ---- Gantry (Iteration 2) ----
// Steps per mm come from the 24 mm pinion: 4096 half-steps per output rev / (pi * 24 mm) = 54.3 steps/mm.
constexpr int X_DIR = 1, Y_DIR = 1;        // flip to -1 if an axis runs backwards
constexpr float X_HOME = -27.0f;           // magnet x (board mm, a1 centre = 25,25) with the carriage against the left shoe (cad/layout.py HOME_MAG)
constexpr float Y_HOME = 12.0f;            // magnet y with both shoes against the front stops
constexpr float X_TRAVEL = 480.0f;         // longer than the real travel, so homing always reaches the stop
constexpr float Y_TRAVEL = 400.0f;
constexpr uint8_t STEP_TICKS_FAST = 2;     // ticks per half-step at cruise: 1000 steps/s = 18.4 mm/s
constexpr uint8_t STEP_TICKS_SLOW = 4;     // ramp and homing speed
constexpr int RAMP_STEPS = 80;
constexpr int SERVO_DOWN_US = 1167;        // horn at -30 degrees: magnet 10 mm down (piece released)
constexpr int SERVO_UP_US = 1833;          // horn at +30 degrees: magnet cup touching the deck (swap if yours runs backwards)
constexpr uint32_t MAGNET_MS = 600;

// ---- Setup portal ----
constexpr const char* AP_PREFIX = "ChessBoard-";
constexpr const char* AP_PASSWORD = "chessboard";   // WPA2; change it if you like, it is only used during setup

}  // namespace cfg
