// Iteration 2: runs a gantry Plan from the planner as a list of waypoints, without blocking loop().
#pragma once
#include "planner.h"

namespace motion {

void begin();
// Drive into both end stops (the 28BYJ-48 just slips its gear mesh briefly), then set the origin.
void startHoming();
// Raise the magnet under an empty square and check that its reed switch closes: confirms the calibration.
void startSelfCheck(uint64_t occupancy);

void run(const rcb::Plan& plan);
// Boards without LEDs: wiggle the piece on sq a few times so the player sees which one to move, then drop the magnet
// and wait beside the board, so the reed switches read the player's hand moves cleanly.
void startNudge(int sq);
// Call every loop. Returns true once, when a plan (or homing) has finished.
bool poll(uint32_t nowMs, uint64_t occupancy);

bool busy();
bool calibrated();
rcb::Point carriage();

}  // namespace motion
