// Remote chess board firmware (ESP32-C3 SuperMini, Arduino framework).
// Board logic lives in lib/core (host-tested); this file wires it to the sensors, LEDs, gantry and Lichess.
#include <Arduino.h>
#include <WiFi.h>

#include <string>
#include <vector>

#include "config.h"
#include "controller.h"
#include "hw.h"
#include "lichess.h"
#include "motion.h"
#include "portal.h"

static Settings settings;
static Lichess lichess;

// ---------------------------------------------------------------- controller hooks
struct BoardHooks : rcb::Hooks {
  std::string* known = nullptr;
  void send(const char* uci) override {
    if (!known->empty()) *known += ' ';
    *known += uci;
    lichess.sendMove(uci);
  }
  void log(const char* msg) override { Serial.printf("[board] %s\n", msg); }
  void robot(const rcb::Plan& plan) override;
};

static BoardHooks hooks;
static rcb::Controller board(hooks);

// Moves as the board has them (sent by us or received), space separated like Lichess sends them.
static std::string known;
static String gameId, gameFen;
static char myColor = 'w';

enum GantryPhase { G_OFF, G_HOMING, G_CHECK, G_READY, G_MOVING };
static GantryPhase gantry = G_OFF;
static bool planWaiting = false;
static rcb::Plan waitingPlan;

void BoardHooks::robot(const rcb::Plan& plan) {
  if (gantry == G_READY) {
    gantry = G_MOVING;
    motion::run(plan);
  } else {
    waitingPlan = plan;  // still homing: run it as soon as the gantry is ready
    planWaiting = true;
  }
}

// ---------------------------------------------------------------- Lichess -> board sync
static std::vector<std::string> split(const std::string& s) {
  std::vector<std::string> out;
  size_t i = 0;
  while (i < s.size()) {
    size_t j = s.find(' ', i);
    if (j == std::string::npos) j = s.size();
    if (j > i) out.push_back(s.substr(i, j - i));
    i = j + 1;
  }
  return out;
}

static char startTurn() {
  if (gameFen == "startpos" || gameFen.length() == 0) return 'w';
  int sp = gameFen.indexOf(' ');
  return sp > 0 && gameFen[sp + 1] == 'b' ? 'b' : 'w';
}

// Restart the controller from the server's move list. The board then lights any squares that do not match.
static void resync(const std::string& moves) {
  known = moves;
  std::vector<std::string> list = split(moves);
  std::vector<const char*> ptrs;
  for (auto& m : list) ptrs.push_back(m.c_str());
  board.startGame(gameFen.c_str(), ptrs.data(), int(ptrs.size()), myColor, millis());
}

static void sync(const std::string& moves) {
  if (moves == known) return;
  std::string prefix = known.empty() ? "" : known + " ";
  if (moves.compare(0, prefix.size(), prefix) == 0 && moves.find(' ', prefix.size()) == std::string::npos) {
    // Exactly one new move. Whose is it?
    size_t index = split(known).size();
    char side = (index % 2 == 0) ? startTurn() : (startTurn() == 'w' ? 'b' : 'w');
    if (side != myColor) {
      known = moves;
      board.opponentMove(moves.c_str() + prefix.size(), millis());
      return;
    }
  } else if (known.compare(0, moves.size(), moves) == 0) {
    return;  // our move is on its way to the server
  }
  Serial.println("[board] board and server disagree; resyncing");
  resync(moves);
}

// ---------------------------------------------------------------- setup / loop
static void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(settings.ssid.c_str(), settings.pass.c_str());
  Serial.printf("[wifi] joining %s\n", settings.ssid.c_str());
}

void setup() {
  Serial.begin(115200);
  delay(300);
  settings = portal::load();
  hw::begin(settings.iteration == 2);
  hooks.known = &known;
  board.setIteration(settings.iteration);
  board.setPromoTo(settings.promo);

  // Setup gesture: power up with pieces on a1 and h8 only (or with nothing saved yet) to open the setup page.
  uint32_t t0 = millis();
  while (!hw::ready() && millis() - t0 < 200) delay(5);
  delay(50);
  uint64_t occ = hw::occupancy(millis());
  delay(cfg::DEBOUNCE_MS + 10);
  occ = hw::occupancy(millis());
  if (!settings.complete() || occ == (rcb::sqBit(0) | rcb::sqBit(63))) portal::run(settings);

  connectWifi();
  lichess.begin(settings.token, settings.friendName);
  lichess.onGameStart = [](const GameInfo& g, const std::string& moves) {
    if (g.id != gameId) {
      gameId = g.id;
      gameFen = g.fen;
      myColor = g.color;
      resync(moves);
    } else if (moves != known) {
      resync(moves);  // reconnected: the full game is the truth
    }
  };
  lichess.onMoves = sync;
  lichess.onGameEnd = [](const String& text) {
    board.endGame(text.c_str(), millis());
    gameId = "";
  };

  if (settings.iteration == 2) {
    motion::begin();
    motion::startHoming();
    gantry = G_HOMING;
  }
}

void loop() {
  uint32_t now = millis();
  uint64_t occ = hw::occupancy(now);
  board.setOccupancy(occ, now);

  if (WiFi.status() == WL_CONNECTED) lichess.poll(now);

  if (gantry != G_OFF && motion::poll(now, occ)) {
    if (gantry == G_HOMING) {
      gantry = G_CHECK;
      motion::startSelfCheck(occ);
      if (!motion::busy()) gantry = G_READY;  // board full: nothing to check against
    } else if (gantry == G_CHECK) {
      gantry = G_READY;
    } else if (gantry == G_MOVING) {
      gantry = G_READY;
      board.robotDone(now, motion::carriage());
    }
    if (gantry == G_READY && planWaiting) {
      planWaiting = false;
      gantry = G_MOVING;
      motion::run(waitingPlan);
    }
  }

  board.tick(now);
  if (WiFi.status() != WL_CONNECTED) {
    // No Wi-Fi: a slow amber pulse on the a-file LED.
    uint8_t roles[16] = {0};
    roles[0] = (now / 700) % 2 ? rcb::LED_FIX : rcb::LED_OFF;
    hw::showLeds(roles);
  } else {
    hw::showLeds(board.leds());
  }
  delay(2);
}
