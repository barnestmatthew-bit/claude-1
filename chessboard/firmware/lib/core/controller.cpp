#include "controller.h"

#include <stdarg.h>
#include <stdio.h>
#include <string.h>

namespace rcb {

static const char* pieceName(char p) {
  switch (typeOf(p)) {
    case 'p': return "pawn";
    case 'n': return "knight";
    case 'b': return "bishop";
    case 'r': return "rook";
    case 'q': return "queen";
    case 'k': return "king";
  }
  return "piece";
}

// "e4, d5, …" for up to 4 squares of a mask.
static void names(uint64_t mask, char* out, size_t cap) {
  out[0] = 0;
  int shown = 0, total = 0;
  for (int sq = 0; sq < 64; sq++) {
    if (!occHas(mask, sq)) continue;
    total++;
    if (shown == 4) continue;
    char n[3];
    sqName(sq, n);
    size_t len = strlen(out);
    snprintf(out + len, cap - len, "%s%s", shown ? ", " : "", n);
    shown++;
  }
  if (total > 4) strncat(out, "...", cap - strlen(out) - 1);
}

static int count(uint64_t m) {
  int c = 0;
  for (; m; m &= m - 1) c++;
  return c;
}

static int nth(uint64_t m, int k) {
  for (int sq = 0; sq < 64; sq++)
    if (occHas(m, sq) && k-- == 0) return sq;
  return -1;
}

void Controller::setStatus(const char* title, const char* fmt, ...) {
  snprintf(title_, sizeof title_, "%s", title);
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(detail_, sizeof detail_, fmt, ap);
  va_end(ap);
}

void Controller::startGame(const char* fen, const char* const* moves, int nMoves, char myColor, uint32_t t) {
  parseFEN(fen && strcmp(fen, "startpos") ? fen : START_FEN, pos_);
  for (int i = 0; i < nMoves; i++) {
    Move m;
    if (uciToMove(pos_, moves[i], m)) pos_ = makeMove(pos_, m);
  }
  myColor_ = myColor;
  memset(slots, 0, sizeof slots);
  queueLen_ = 0;
  lastOpp_[0] = 0;
  state_ = ST_SETUP;
  hooks_.log(myColor == 'w' ? "Game started. You are white." : "Game started. You are black.");
  update(t);
}

void Controller::setOccupancy(uint64_t occ, uint32_t t) {
  if (occ == occ_) return;
  occ_ = occ;
  if (state_ == ST_MY_TURN) {
    lifted_ |= turnStartOcc_ & ~occ;
    if (occ == turnStartOcc_) lifted_ = 0;
    lastChange_ = t;
  }
  if (state_ != ST_ROBOT) update(t);
}

void Controller::opponentMove(const char* uci, uint32_t t) {
  if (queueLen_ < 4) {
    snprintf(queue_[queueLen_++], 6, "%s", uci);
  }
  if (state_ == ST_WAITING) update(t);
}

void Controller::robotDone(uint32_t t, Point c) {
  if (state_ != ST_ROBOT) return;
  carriage = c;
  for (int i = 0; i < plan_.nOps; i++) {
    const Op& op = plan_.ops[i];
    if (op.from.slot >= 0) slots[op.from.slot] = 0;
    if (op.to.slot >= 0) slots[op.to.slot] = op.piece;
  }
  if (occ_ == target_) {
    finishOpponentMove(t);
  } else {
    hooks_.log("Gantry finished but the board does not match. Asking for a hand.");
    startPrompt(t);
  }
}

void Controller::endGame(const char* text, uint32_t t) {
  state_ = ST_OVER;
  setStatus("Game over", "%s", text);
  char msg[96];
  snprintf(msg, sizeof msg, "Game over: %s", text);
  hooks_.log(msg);
  update(t);
}

void Controller::tick(uint32_t t) {
  if (state_ != ST_ROBOT) update(t);
}

void Controller::update(uint32_t t) {
  uint8_t leds[16] = {0};
  auto show = [&](int sq, LedRole role) { leds[fileOf(sq)] = role; leds[8 + rankOf(sq)] = role; };
  auto cycle = [&](uint64_t mask, LedRole role) {
    int n = count(mask);
    if (n) show(nth(mask, int((t / CYCLE_MS) % n)), role);
  };
  char list[40];

  switch (state_) {
    case ST_IDLE:
    case ST_OVER:
    case ST_ROBOT:
      if (state_ == ST_ROBOT) {
        setStatus("Gantry moving", "They played %s. About %d s.", oppUci_, int(plan_.seconds + 0.99f));
      }
      break;

    case ST_SETUP: {
      uint64_t wrong = wrongSquares(occ_, occupancyOf(pos_));
      if (!wrong) { enterTurn(t); return; }
      cycle(wrong, LED_FIX);
      names(wrong, list, sizeof list);
      setStatus("Set up the board", "%d square%s wrong: %s", count(wrong), count(wrong) > 1 ? "s" : "", list);
      break;
    }

    case ST_WAITING: {
      if (queueLen_) { handleOpponentMove(t); return; }
      uint64_t wrong = wrongSquares(occ_, occupancyOf(pos_));
      if (wrong) {
        cycle(wrong, LED_FIX);
        names(wrong, list, sizeof list);
        setStatus("Put it back", "It's your opponent's turn. Fix %s.", list);
      } else {
        setStatus("Opponent's turn", "Waiting for their move...");
      }
      break;
    }

    case ST_MY_TURN: {
      if (flashUntil_ > t) show(flashSq_, LED_OK);
      if (occ_ == turnStartOcc_) {
        if (lastOpp_[0]) setStatus("Your move", "They played %s.", lastOpp_);
        else setStatus("Your move", "Make your move on the board.");
        break;
      }
      uint32_t still = t - lastChange_;
      Move m;
      if (resolveMove(pos_, occ_, lifted_, promoTo_, m)) {
        uint32_t need = isCastlingRookPrefix(pos_, m) ? CASTLE_SETTLE_MS : SETTLE_MS;
        if (still >= need) { commitMyMove(m, t); return; }
        setStatus("Your move", "Reading the board...");
      } else if (still >= HINT_MS) {
        uint64_t changed = wrongSquares(occ_, turnStartOcc_);
        cycle(changed, LED_FIX);
        names(changed, list, sizeof list);
        setStatus("Not a legal move", "Finish the move, or put back %s.", list);
      } else {
        setStatus("Your move", "Piece in hand...");
      }
      break;
    }

    case ST_PROMPT: {
      if (occ_ == target_) { finishOpponentMove(t); return; }
      stepIdx_ = advanceSteps(steps_, nSteps_, stepIdx_, occ_);
      uint64_t involved = 0;
      for (int i = 0; i < nSteps_; i++) involved |= sqBit(steps_[i].sq);
      uint64_t stray = wrongSquares(occ_, startOcc_, involved);
      if (stray) {
        cycle(stray, LED_FIX);
        names(stray, list, sizeof list);
        setStatus("Put it back", "%s changed by mistake.", list);
      } else if (stepIdx_ < nSteps_) {
        const Step& s = steps_[stepIdx_];
        show(s.sq, s.kind == STEP_REMOVE ? LED_REMOVE : s.kind == STEP_LIFT ? LED_LIFT : LED_PLACE);
        char n[3];
        sqName(s.sq, n);
        char title[40];
        snprintf(title, sizeof title, "They played %s", oppUci_);
        if (s.kind == STEP_REMOVE) setStatus(title, "Take the piece on %s off the board.", n);
        else if (s.kind == STEP_LIFT) setStatus(title, "Pick up the %s on %s.", pieceName(pos_.board[s.sq]), n);
        else if (s.promo) setStatus(title, "Put a %s on %s.", pieceName(s.promo), n);
        else setStatus(title, "Put it down on %s.", n);
      } else {
        uint64_t wrong = wrongSquares(occ_, target_);
        cycle(wrong, LED_FIX);
        names(wrong, list, sizeof list);
        setStatus("Almost", "Check %s.", list);
      }
      break;
    }
  }
  memcpy(leds_, leds, sizeof leds_);
}

void Controller::enterTurn(uint32_t t) {
  Status st = status(pos_);
  if (st.over) {
    char text[48];
    snprintf(text, sizeof text, "%s by %s", st.result, st.reason);
    endGame(text, t);
    return;
  }
  if (pos_.turn == myColor_) {
    state_ = ST_MY_TURN;
    turnStartOcc_ = occupancyOf(pos_);
    lifted_ = 0;
    lastChange_ = t;
  } else {
    state_ = ST_WAITING;
  }
  update(t);
}

void Controller::commitMyMove(const Move& m, uint32_t t) {
  char uci[6];
  moveToUci(m, uci);
  pos_ = makeMove(pos_, m);
  char msg[24];
  snprintf(msg, sizeof msg, "You played %s", uci);
  hooks_.log(msg);
  hooks_.send(uci);
  flashSq_ = m.to;
  flashUntil_ = t + 600;
  state_ = ST_WAITING;
  update(t);
}

void Controller::handleOpponentMove(uint32_t t) {
  char uci[6];
  memcpy(uci, queue_[0], 6);
  for (int i = 1; i < queueLen_; i++) memcpy(queue_[i - 1], queue_[i], 6);
  queueLen_--;
  Move m;
  if (!uciToMove(pos_, uci, m)) {
    char msg[48];
    snprintf(msg, sizeof msg, "Ignored an illegal move from the server: %s", uci);
    hooks_.log(msg);
    update(t);
    return;
  }
  oppMove_ = m;
  memcpy(oppUci_, uci, 6);
  startOcc_ = occupancyOf(pos_);
  nextPos_ = makeMove(pos_, m);
  target_ = occupancyOf(nextPos_);
  char msg[32];
  snprintf(msg, sizeof msg, "Opponent played %s", uci);
  hooks_.log(msg);
  if (iteration_ == 2) {
    if (planMove(pos_.board, slots, m, carriage, plan_)) {
      state_ = ST_ROBOT;
      update(t);
      hooks_.robot(plan_);
      return;
    }
    hooks_.log("No safe path for the gantry. Asking for a hand instead.");
  }
  startPrompt(t);
}

void Controller::startPrompt(uint32_t t) {
  nSteps_ = promptSteps(oppMove_, steps_);
  stepIdx_ = 0;
  state_ = ST_PROMPT;
  update(t);
}

void Controller::finishOpponentMove(uint32_t t) {
  pos_ = nextPos_;
  memcpy(lastOpp_, oppUci_, 6);
  enterTurn(t);
}

}  // namespace rcb
