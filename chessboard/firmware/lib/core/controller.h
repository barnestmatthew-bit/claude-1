// The board's state machine. Port of chessboard/sim/core/controller.js.
// Inputs: occupancy from the reed matrix, opponent moves, time in ms.
// Outputs (through Hooks): moves to send, log lines, gantry plans; and the 16 LED roles + status text.
#pragma once
#include "chess.h"
#include "planner.h"
#include "resolver.h"

namespace rcb {

constexpr uint32_t SETTLE_MS = 300;
constexpr uint32_t CASTLE_SETTLE_MS = 1200;
constexpr uint32_t HINT_MS = 2000;
constexpr uint32_t CYCLE_MS = 700;

enum LedRole : uint8_t { LED_OFF = 0, LED_LIFT, LED_PLACE, LED_REMOVE, LED_FIX, LED_OK };

enum State : uint8_t { ST_IDLE, ST_SETUP, ST_MY_TURN, ST_WAITING, ST_PROMPT, ST_ROBOT, ST_OVER };

struct Hooks {
  virtual ~Hooks() = default;
  virtual void send(const char* /*uci*/) {}
  virtual void log(const char* /*msg*/) {}
  virtual void robot(const Plan& /*plan*/) {}
};

class Controller {
 public:
  explicit Controller(Hooks& hooks, int iteration = 1) : hooks_(hooks), iteration_(iteration) {}

  void startGame(const char* fen, const char* const* moves, int nMoves, char myColor, uint32_t t);
  void setOccupancy(uint64_t occ, uint32_t t);
  void opponentMove(const char* uci, uint32_t t);
  void robotDone(uint32_t t, Point carriage);
  void endGame(const char* text, uint32_t t);
  void tick(uint32_t t);

  void setIteration(int n) { iteration_ = n; }
  void setPromoTo(char p) { promoTo_ = p; }

  State state() const { return state_; }
  const uint8_t* leds() const { return leds_; }   // [0..7] files a-h, [8..15] ranks 1-8
  const char* title() const { return title_; }
  const char* detail() const { return detail_; }
  const Position& position() const { return pos_; }
  char myColor() const { return myColor_; }
  uint64_t occupancy() const { return occ_; }

 private:
  void update(uint32_t t);
  void enterTurn(uint32_t t);
  void commitMyMove(const Move& m, uint32_t t);
  void handleOpponentMove(uint32_t t);
  void startPrompt(uint32_t t);
  void finishOpponentMove(uint32_t t);
  void setStatus(const char* title, const char* fmt, ...);

  Hooks& hooks_;
  int iteration_;
  char promoTo_ = 'q';
  State state_ = ST_IDLE;
  Position pos_, nextPos_;
  char myColor_ = 'w';
  uint64_t occ_ = 0, turnStartOcc_ = 0, lifted_ = 0, startOcc_ = 0, target_ = 0;
  uint32_t lastChange_ = 0, flashUntil_ = 0;
  int8_t flashSq_ = -1;
  uint8_t leds_[16] = {0};
  char title_[40] = "No game";
  char detail_[96] = "Start a game to begin.";
  char lastOpp_[6] = "";

  // Opponent move being shown or carried out.
  Move oppMove_;
  char oppUci_[6] = "";
  Step steps_[4];
  int nSteps_ = 0, stepIdx_ = 0;
  Plan plan_;

  // Moves received while busy.
  char queue_[4][6];
  int queueLen_ = 0;

 public:
  // What the gantry has parked (Iteration 2), and where the carriage is.
  char slots[PARK_SLOTS] = {0};
  Point carriage{0, 0};
};

}  // namespace rcb
