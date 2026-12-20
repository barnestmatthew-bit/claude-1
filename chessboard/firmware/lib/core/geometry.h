// Physical dimensions in millimetres. Must match chessboard/sim/core/geometry.js.
// Origin = outer corner of square a1, x toward the h-file, y toward rank 8.
#pragma once

namespace rcb {

constexpr float SQ = 50.0f;           // square size
constexpr float BOARD = SQ * 8;       // 400 mm playing area

// Piece base diameters, indexed by piece type (see typeIndex()).
//                          p      n      b      r      q      k
constexpr float BASE[6] = {20.0f, 26.0f, 26.0f, 26.0f, 28.0f, 28.0f};
constexpr float MARGIN = 1.0f;        // gap kept between bases while the gantry moves a piece

// Parking pockets: one column of 8 on each side of the board.
constexpr float PARK_X[2] = {-SQ / 2, BOARD + SQ / 2};
constexpr int PARK_SLOTS = 16;
inline float parkX(int slot) { return PARK_X[slot / 8]; }
inline float parkY(int slot) { return SQ / 2 + SQ * (slot % 8); }

inline float sqX(int sq) { return SQ / 2 + SQ * (sq & 7); }
inline float sqY(int sq) { return SQ / 2 + SQ * (sq >> 3); }

// Gantry: 28BYJ-48 (4096 half-steps per output turn) through a 24-tooth module-1 printed pinion
// (24 mm pitch diameter). ~15 RPM is a safe 5 V speed: 15/60 * pi * 24 = 18.8 mm/s.
constexpr float PINION_PITCH_D = 24.0f;
constexpr float HALF_STEPS_PER_REV = 4096.0f;
constexpr float STEPS_PER_MM = HALF_STEPS_PER_REV / (3.14159265f * PINION_PITCH_D);
constexpr float GANTRY_SPEED = 18.0f;  // mm per second
constexpr float MAGNET_TIME = 0.6f;    // seconds for the servo to raise or drop the magnet

}  // namespace rcb
