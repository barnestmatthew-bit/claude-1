// Iteration 2 path planner. Port of chessboard/sim/core/planner.js.
#pragma once
#include "chess.h"
#include "geometry.h"

namespace rcb {

struct Point { float x, y; };

struct Obstacle { float x, y, r; };

constexpr int MAX_PATH = 40;
struct Path {
  Point pts[MAX_PATH];
  int len = 0;
};

// Route for a piece of base radius `rm` from start to goal (both on the half-square lattice).
bool findPath(const Obstacle* obs, int nObs, float rm, Point start, Point goal, Path& out);
float pathLength(const Path& p);

// Where a piece is: a board square or a parking slot.
struct Loc {
  int8_t sq = -1, slot = -1;
  Point xy() const { return sq >= 0 ? Point{sqX(sq), sqY(sq)} : Point{parkX(slot), parkY(slot)}; }
};

struct Op {
  char piece = 0;
  Loc from, to;
  Path path;
};

struct Plan {
  bool ok = false;
  Op ops[3];
  int nOps = 0;
  float seconds = 0;
  int8_t swapSq = -1;  // promotion without a parked piece: ask the player to swap the pawn here
  char swapPiece = 0;
};

// board: pieces as the firmware believes they stand; slots: what the gantry has parked (0 = empty).
bool planMove(const char board[64], const char slots[PARK_SLOTS], const Move& m, Point carriage, Plan& out);

}  // namespace rcb
