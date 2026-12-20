// Host tests for lib/core, mirroring chessboard/sim/tests/core.test.mjs.
// Build and run:  make -C chessboard/firmware/test   (or: pio test -e native)
#include <stdio.h>
#include <string.h>

#include "controller.h"

using namespace rcb;

static int failures = 0, checks = 0;
#define CHECK(cond)                                                     \
  do {                                                                  \
    checks++;                                                           \
    if (!(cond)) { failures++; printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond); } \
  } while (0)
#define CHECK_EQ(a, b)                                                  \
  do {                                                                  \
    checks++;                                                           \
    auto _a = (a); auto _b = (b);                                       \
    if (!(_a == _b)) {                                                  \
      failures++;                                                       \
      printf("  FAIL %s:%d  %s == %s  (%lld vs %lld)\n", __FILE__, __LINE__, #a, #b, (long long)_a, (long long)_b); \
    }                                                                   \
  } while (0)
#define CHECK_STR(a, b) CHECK(strcmp((a), (b)) == 0)

static const char* KIWIPETE = "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1";
static uint64_t B(const char* n) { return sqBit(sqIndex(n)); }
static Position fen(const char* f) { Position p; parseFEN(f, p); return p; }
static Position play(Position p, std::initializer_list<const char*> ucis) {
  for (auto u : ucis) { Move m; if (!uciToMove(p, u, m)) { printf("  bad move %s\n", u); failures++; } p = makeMove(p, m); }
  return p;
}
static const char* uci(const Move& m) { static char b[6]; moveToUci(m, b); return b; }
static Move mv(const Position& p, const char* u) { Move m; uciToMove(p, u, m); return m; }

#define TEST(name) static void name()

TEST(fen_round_trip) {
  CHECK(toFEN(fen(START_FEN)) == START_FEN);
  CHECK(toFEN(fen(KIWIPETE)) == KIWIPETE);
}

TEST(perft_all) {
  Position s = fen(START_FEN);
  CHECK_EQ(perft(s, 1), 20ull); CHECK_EQ(perft(s, 2), 400ull);
  CHECK_EQ(perft(s, 3), 8902ull); CHECK_EQ(perft(s, 4), 197281ull);
  Position k = fen(KIWIPETE);
  CHECK_EQ(perft(k, 1), 48ull); CHECK_EQ(perft(k, 2), 2039ull); CHECK_EQ(perft(k, 3), 97862ull);
  CHECK_EQ(perft(fen("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"), 4), 43238ull);
}

TEST(mate_and_stalemate) {
  Status s = status(play(fen(START_FEN), {"f2f3", "e7e5", "g2g4", "d8h4"}));
  CHECK(s.over); CHECK_STR(s.result, "0-1"); CHECK_STR(s.reason, "checkmate");
  CHECK_STR(status(fen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")).reason, "stalemate");
}

TEST(castling_notation) {
  Position p = fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  CHECK_EQ(mv(p, "e1g1").flag, 'K');
  CHECK_EQ(mv(p, "e1h1").flag, 'K');
  CHECK_STR(uci(mv(p, "e1a1")), "e1c1");
}

TEST(resolver_normal) {
  Position p = fen(START_FEN);
  Move m;
  CHECK(resolveMove(p, (occupancyOf(p) & ~B("e2")) | B("e4"), B("e2"), 'q', m));
  CHECK_STR(uci(m), "e2e4");
}

TEST(resolver_capture_needs_lift) {
  Position p = play(fen(START_FEN), {"e2e4", "d7d5"});
  uint64_t holding = occupancyOf(p) & ~B("e4");
  Move m;
  CHECK(!resolveMove(p, holding, B("e4"), 'q', m));
  CHECK(resolveMove(p, holding, B("e4") | B("d5"), 'q', m));
  CHECK_STR(uci(m), "e4d5");
}

TEST(resolver_special) {
  Position ep = play(fen(START_FEN), {"e2e4", "a7a6", "e4e5", "d7d5"});
  Move m;
  CHECK(resolveMove(ep, (occupancyOf(ep) & ~B("e5") & ~B("d5")) | B("d6"), B("e5") | B("d5"), 'q', m));
  CHECK_STR(uci(m), "e5d6");

  Position c = fen("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
  CHECK(resolveMove(c, (occupancyOf(c) & ~B("e1") & ~B("h1")) | B("g1") | B("f1"), B("e1") | B("h1"), 'q', m));
  CHECK_EQ(m.flag, 'K');
  CHECK(resolveMove(c, (occupancyOf(c) & ~B("h1")) | B("f1"), B("h1"), 'q', m));
  CHECK_STR(uci(m), "h1f1");
  CHECK(isCastlingRookPrefix(c, m));

  Position pr = fen("8/4P3/8/8/8/8/k7/4K3 w - - 0 1");
  uint64_t promoted = (occupancyOf(pr) & ~B("e7")) | B("e8");
  CHECK(resolveMove(pr, promoted, B("e7"), 'q', m)); CHECK_STR(uci(m), "e7e8q");
  CHECK(resolveMove(pr, promoted, B("e7"), 'n', m)); CHECK_STR(uci(m), "e7e8n");
}

TEST(prompt_steps) {
  Position p = play(fen(START_FEN), {"e2e4", "d7d5"});
  Step st[4];
  int n = promptSteps(mv(p, "e4d5"), st);
  CHECK_EQ(n, 3);
  CHECK_EQ(st[0].kind, STEP_REMOVE); CHECK_EQ(st[1].kind, STEP_LIFT); CHECK_EQ(st[2].kind, STEP_PLACE);
  uint64_t occ = occupancyOf(p);
  int i = advanceSteps(st, n, 0, occ); CHECK_EQ(i, 0);
  occ &= ~B("d5"); i = advanceSteps(st, n, i, occ); CHECK_EQ(i, 1);
  occ &= ~B("e4"); i = advanceSteps(st, n, i, occ); CHECK_EQ(i, 2);
  occ |= B("d5");  i = advanceSteps(st, n, i, occ); CHECK_EQ(i, 3);
}

struct Rig : Hooks {
  char sent[8][6]; int nSent = 0; int robots = 0;
  void send(const char* u) override { if (nSent < 8) snprintf(sent[nSent++], 6, "%s", u); }
  void robot(const Plan&) override { robots++; }
};

TEST(controller_flow) {
  Rig r; Controller c(r);
  uint32_t t = 0;
  c.startGame(nullptr, nullptr, 0, 'w', t);
  CHECK_EQ(c.state(), ST_SETUP);
  uint64_t start = occupancyOf(fen(START_FEN));
  c.setOccupancy(start, t += 10);
  CHECK_EQ(c.state(), ST_MY_TURN);
  c.setOccupancy(start & ~B("e2"), t += 100);
  c.setOccupancy((start & ~B("e2")) | B("e4"), t += 400);
  c.tick(t += SETTLE_MS - 1);
  CHECK_EQ(r.nSent, 0);
  c.tick(t += 2);
  CHECK_EQ(r.nSent, 1); CHECK_STR(r.sent[0], "e2e4");
  CHECK_EQ(c.state(), ST_WAITING);

  uint64_t occ = (start & ~B("e2")) | B("e4");
  c.opponentMove("e7e5", t += 10);
  CHECK_EQ(c.state(), ST_PROMPT);
  CHECK_EQ(c.leds()[4], LED_LIFT);
  CHECK_EQ(c.leds()[8 + 6], LED_LIFT);
  occ &= ~B("e7"); c.setOccupancy(occ, t += 500);
  CHECK_EQ(c.leds()[8 + 4], LED_PLACE);
  occ |= B("e5"); c.setOccupancy(occ, t += 500);
  CHECK_EQ(c.state(), ST_MY_TURN);
}

TEST(controller_rook_first_castle) {
  Rig r; Controller c(r);
  uint32_t t = 0;
  const char* f = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1";
  c.startGame(f, nullptr, 0, 'w', t);
  uint64_t occ = occupancyOf(fen(f));
  c.setOccupancy(occ, t);
  occ &= ~B("h1"); c.setOccupancy(occ, t += 100);
  occ |= B("f1");  c.setOccupancy(occ, t += 300);
  c.tick(t += SETTLE_MS + 50);
  CHECK_EQ(r.nSent, 0);
  occ &= ~B("e1"); c.setOccupancy(occ, t += 300);
  occ |= B("g1");  c.setOccupancy(occ, t += 300);
  c.tick(t += SETTLE_MS + 10);
  CHECK_EQ(r.nSent, 1); CHECK_STR(r.sent[0], "e1g1");
}

TEST(controller_fix_prompt) {
  Rig r; Controller c(r);
  c.startGame(nullptr, nullptr, 0, 'b', 0);
  uint64_t start = occupancyOf(fen(START_FEN));
  c.setOccupancy(start, 1);
  CHECK_EQ(c.state(), ST_WAITING);
  c.setOccupancy(start & ~B("b8"), 2);
  CHECK_EQ(c.leds()[1], LED_FIX);
  CHECK_EQ(c.leds()[8 + 7], LED_FIX);
}

TEST(controller_iteration2) {
  Rig r; Controller c(r, 2);
  c.startGame(nullptr, nullptr, 0, 'b', 0);
  uint64_t start = occupancyOf(fen(START_FEN));
  c.setOccupancy(start, 1);
  c.opponentMove("g1f3", 2);
  CHECK_EQ(c.state(), ST_ROBOT);
  CHECK_EQ(r.robots, 1);
  c.setOccupancy((start & ~B("g1")) | B("f3"), 3);
  c.robotDone(4, Point{sqX(sqIndex("f3")), sqY(sqIndex("f3"))});
  CHECK_EQ(c.state(), ST_MY_TURN);
}

TEST(planner_cases) {
  char slots[PARK_SLOTS] = {0};
  Plan plan;
  Position p = fen(START_FEN);
  CHECK(planMove(p.board, slots, mv(p, "g1f3"), Point{0, 0}, plan));
  CHECK(plan.ok);
  CHECK(plan.ops[0].path.len >= 3);

  Position q = play(fen(START_FEN), {"e2e4", "d7d5"});
  CHECK(planMove(q.board, slots, mv(q, "e4d5"), Point{0, 0}, plan));
  CHECK_EQ(plan.nOps, 2);
  CHECK(plan.ops[0].to.slot >= 0);
  CHECK_EQ(plan.ops[1].to.sq, sqIndex("d5"));

  // Queen between two rooks 50 mm apart: 14 + 13 + 1 > 25, so it must go around.
  int d4 = sqIndex("d4"), e4 = sqIndex("e4");
  Obstacle obs[2] = {{sqX(d4), sqY(d4), BASE[3] / 2}, {sqX(e4), sqY(e4), BASE[3] / 2}};
  Path path;
  CHECK(findPath(obs, 2, BASE[4] / 2, Point{200, 100}, Point{200, 250}, path));
  CHECK(path.len > 2);
}

int main() {
  struct { const char* name; void (*fn)(); } tests[] = {
    {"FEN round trip", fen_round_trip}, {"perft", perft_all}, {"mate and stalemate", mate_and_stalemate},
    {"castling notation", castling_notation}, {"resolver: normal", resolver_normal},
    {"resolver: capture needs lift", resolver_capture_needs_lift}, {"resolver: ep/castle/promo", resolver_special},
    {"prompt steps", prompt_steps}, {"controller: flow", controller_flow},
    {"controller: rook-first castle", controller_rook_first_castle}, {"controller: fix prompt", controller_fix_prompt},
    {"controller: iteration 2", controller_iteration2}, {"planner", planner_cases},
  };
  for (auto& t : tests) {
    int before = failures;
    t.fn();
    printf("%s %s\n", failures == before ? "ok  " : "FAIL", t.name);
  }
  printf("\n%d checks, %d failed\n", checks, failures);
  return failures ? 1 : 0;
}
