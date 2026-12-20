#include "motion.h"

#include <Arduino.h>

#include "config.h"
#include "hw.h"

using rcb::Point;

namespace motion {

enum Kind : uint8_t { GOTO, GOTO_SLOW, MAG_UP, MAG_DOWN, SET_HOME, CHECK_REED };
struct Way {
  Kind kind;
  float x, y;
  int8_t sq;
};

static constexpr int MAX_WAYS = 3 * (rcb::MAX_PATH + 3) + 4;
static Way ways[MAX_WAYS];
static int nWays = 0, idx = 0;
static uint32_t dwellUntil = 0;
static bool running = false, isCal = false;
static const char* job = "";

static int32_t toStepsX(float x) { return lroundf((x - cfg::X_HOME) * rcb::STEPS_PER_MM * cfg::X_DIR); }
static int32_t toStepsY(float y) { return lroundf((y - cfg::Y_HOME) * rcb::STEPS_PER_MM * cfg::Y_DIR); }

Point carriage() {
  int32_t sx, sy;
  hw::position(sx, sy);
  return Point{cfg::X_HOME + sx / (rcb::STEPS_PER_MM * cfg::X_DIR), cfg::Y_HOME + sy / (rcb::STEPS_PER_MM * cfg::Y_DIR)};
}

static void add(Kind k, float x = 0, float y = 0, int8_t sq = -1) {
  if (nWays < MAX_WAYS) ways[nWays++] = Way{k, x, y, sq};
}

static void start(const char* name) {
  idx = 0;
  dwellUntil = 0;
  running = true;
  job = name;
}

void begin() { hw::magnet(false); }

void startHoming() {
  nWays = 0;
  add(MAG_DOWN);
  // Relative moves past the stops: set a fake origin far from them first.
  hw::setPosition(toStepsX(cfg::X_HOME + cfg::X_TRAVEL), toStepsY(cfg::Y_HOME + cfg::Y_TRAVEL));
  add(GOTO_SLOW, cfg::X_HOME, cfg::Y_HOME + cfg::Y_TRAVEL);
  add(GOTO_SLOW, cfg::X_HOME, cfg::Y_HOME);
  add(SET_HOME);
  add(GOTO, rcb::PARK_X[0], rcb::SQ / 2);
  start("homing");
}

void startSelfCheck(uint64_t occ) {
  int sq = -1;
  // An empty square near the middle, so both axes are tested over a long distance.
  const int pref[] = {27, 28, 35, 36, 19, 20, 43, 44};
  for (int s : pref)
    if (!rcb::occHas(occ, s)) { sq = s; break; }
  if (sq < 0) return;
  nWays = 0;
  add(GOTO, rcb::sqX(sq), rcb::sqY(sq));
  add(MAG_UP);
  add(CHECK_REED, 0, 0, sq);
  add(MAG_DOWN);
  start("self-check");
}

void run(const rcb::Plan& plan) {
  nWays = 0;
  for (int i = 0; i < plan.nOps; i++) {
    const rcb::Op& op = plan.ops[i];
    Point a = op.from.xy();
    add(GOTO, a.x, a.y);  // magnet down: the carriage slides under the pieces freely
    add(MAG_UP);
    for (int k = 1; k < op.path.len; k++) add(GOTO, op.path.pts[k].x, op.path.pts[k].y);
    add(MAG_DOWN);
  }
  start("move");
}

void startNudge(int sq) {
  nWays = 0;
  float x = rcb::sqX(sq), y = rcb::sqY(sq);
  add(GOTO, x, y);
  add(MAG_UP);
  for (int i = 0; i < 3; i++) {
    add(GOTO, x + 3, y);
    add(GOTO, x - 3, y);
  }
  add(GOTO, x, y);
  add(MAG_DOWN);
  add(GOTO, rcb::PARK_X[0], y);  // out from under the board: the parking strip has no reed switches
  start("nudge");
}

bool busy() { return running; }
bool calibrated() { return isCal; }

bool poll(uint32_t now, uint64_t occ) {
  if (!running) return false;
  if (hw::moving() || int32_t(now - dwellUntil) < 0) return false;
  if (idx >= nWays) {
    running = false;
    Serial.printf("[gantry] %s done\n", job);
    return true;
  }
  const Way& w = ways[idx++];
  switch (w.kind) {
    case GOTO:
    case GOTO_SLOW: {
      hw::moveTo(toStepsX(w.x), toStepsY(w.y), w.kind == GOTO_SLOW);
      break;
    }
    case MAG_UP:
    case MAG_DOWN:
      hw::magnet(w.kind == MAG_UP);
      dwellUntil = now + cfg::MAGNET_MS;
      break;
    case SET_HOME:
      hw::setPosition(0, 0);
      break;
    case CHECK_REED:
      isCal = rcb::occHas(occ, w.sq);
      Serial.printf("[gantry] self-check %s\n", isCal ? "passed" : "FAILED: reed did not see the magnet");
      break;
  }
  return false;
}

}  // namespace motion
