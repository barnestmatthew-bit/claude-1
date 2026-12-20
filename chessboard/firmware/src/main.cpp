// Remote chess board firmware (ESP32-C3 SuperMini, Arduino framework).
// Board logic lives in lib/core (host-tested); this file wires it to the sensors, LEDs, gantry and Lichess.
#include <Arduino.h>
#include <ESPmDNS.h>
#include <WebServer.h>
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

enum GantryPhase { G_OFF, G_HOMING, G_CHECK, G_READY, G_MOVING, G_NUDGE };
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

static void syncMoves(const std::string& moves) {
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

// ---------------------------------------------------------------- status page and status light
// http://chessboard.local on the home network: the position, the square that needs attention and what to do.
// This is how a board without edge LEDs (the automatic board) tells you what it wants.
static WebServer web(80);
static bool webUp = false;

// The square the controller is pointing at (one file LED + one rank LED), or -1.
static int litSquare(uint8_t* role = nullptr) {
  const uint8_t* l = board.leds();
  int f = -1, r = -1;
  for (int i = 0; i < 8; i++) {
    if (l[i] && f < 0) f = i;
    if (l[8 + i] && r < 0) r = i;
  }
  if (f < 0 || r < 0) return -1;
  if (role) *role = l[f];
  return r * 8 + f;
}

static void handleStatus() {
  static const char* GLYPH = "KQRBNPkqrbnp";
  static const char* UNI[] = {"&#9812;", "&#9813;", "&#9814;", "&#9815;", "&#9816;", "&#9817;",
                              "&#9818;", "&#9819;", "&#9820;", "&#9821;", "&#9822;", "&#9823;"};
  uint8_t role = 0;
  int lit = litSquare(&role);
  static const char* ROLE_COLOR[] = {"", "#C4E326", "#EBECEE", "#F07A6A", "#E9C14C", "#9FD36A"};
  String h = F("<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
               "<meta http-equiv=refresh content=2><title>Chess board</title><style>"
               "body{background:#262626;color:#EBECEE;font:16px system-ui;margin:0;padding:24px;max-width:460px}"
               ".l{font:600 11px ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:#B3B5B8}"
               "h1{font-weight:300;font-size:40px;margin:6px 0}p{color:#B3B5B8;margin:0 0 18px}"
               "table{border-collapse:collapse;border-radius:18px;overflow:hidden;width:100%}"
               "td{width:12.5%;aspect-ratio:1;text-align:center;font-size:30px;padding:0;color:#111}"
               ".a{background:#B3B5B8}.b{background:#5E6063}</style><div class=l>Remote chess board</div><h1>");
  h += board.title();
  h += "</h1><p>";
  h += board.detail();
  h += "</p><table>";
  const rcb::Position& pos = board.position();
  for (int r = 7; r >= 0; r--) {
    h += "<tr>";
    for (int f = 0; f < 8; f++) {
      int sq = r * 8 + f;
      h += "<td class=";
      h += (r + f) % 2 ? "a" : "b";
      if (sq == lit) h += String(" style='box-shadow:inset 0 0 0 4px ") + ROLE_COLOR[role < 6 ? role : 0] + "'";
      h += ">";
      const char* g = pos.board[sq] ? strchr(GLYPH, pos.board[sq]) : nullptr;
      if (g) h += UNI[g - GLYPH];
      h += "</td>";
    }
    h += "</tr>";
  }
  h += "</table>";
  web.send(200, "text/html", h);
}

// One light, four patterns: slow blink = your move; fast blink = the board needs your hand (see the phone page);
// double blink = no Wi-Fi; a solid flash = your move was sent.
static void statusLight(uint32_t now) {
  uint8_t role = 0;
  litSquare(&role);
  rcb::State st = board.state();
  const char* t = board.title();
  bool hand = st == rcb::ST_PROMPT || st == rcb::ST_SETUP || !strcmp(t, "Put it back") || !strcmp(t, "Not a legal move");
  bool on;
  if (WiFi.status() != WL_CONNECTED) on = now % 1000 < 100 || (now % 1000 >= 200 && now % 1000 < 300);
  else if (role == rcb::LED_OK) on = true;
  else if (hand) on = (now / 125) % 2;
  else if (st == rcb::ST_MY_TURN) on = (now / 500) % 2;
  else on = false;
  hw::statusLed(on);
}

// Boards without LEDs: when a move needs your hand, the gantry wiggles the piece to move.
static int nudgedSq = -1;
static uint32_t nudgedAt = 0;
static void maybeNudge(uint32_t now, uint64_t occ) {
  if (settings.ledStrip || gantry != G_READY || board.state() != rcb::ST_PROMPT) return;
  uint8_t role = 0;
  int sq = litSquare(&role);
  if (sq < 0) return;
  bool hasPiece = role == rcb::LED_LIFT || role == rcb::LED_REMOVE || (role == rcb::LED_FIX && rcb::occHas(occ, sq));
  if (!hasPiece || (sq == nudgedSq && now - nudgedAt < 15000)) return;
  nudgedSq = sq;
  nudgedAt = now;
  gantry = G_NUDGE;
  motion::startNudge(sq);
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
  hw::begin(settings.iteration == 2, settings.ledStrip);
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
  lichess.onMoves = syncMoves;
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
  // While the gantry wiggles a piece its magnet would confuse the sensors, so the board waits for it.
  if (gantry != G_NUDGE) board.setOccupancy(occ, now);

  if (WiFi.status() == WL_CONNECTED) {
    if (!webUp) {
      MDNS.begin("chessboard");
      web.on("/", handleStatus);
      web.begin();
      webUp = true;
      Serial.printf("[wifi] status page: http://chessboard.local or http://%s\n", WiFi.localIP().toString().c_str());
    }
    web.handleClient();
    lichess.poll(now);
  }

  if (gantry != G_OFF && motion::poll(now, occ)) {
    if (gantry == G_HOMING) {
      gantry = G_CHECK;
      motion::startSelfCheck(occ);
      if (!motion::busy()) gantry = G_READY;  // board full: nothing to check against
    } else if (gantry == G_CHECK) {
      gantry = G_READY;
    } else if (gantry == G_NUDGE) {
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
  maybeNudge(now, occ);
  statusLight(now);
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
