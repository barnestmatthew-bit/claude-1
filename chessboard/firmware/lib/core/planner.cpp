#include "planner.h"

#include <math.h>
#include <string.h>

namespace rcb {

static constexpr float STEP = SQ / 2;
static constexpr int NX = 19, NY = 15;                 // x: -25..425, y: 25..375
static inline float LX(int i) { return -STEP + STEP * i; }
static inline float LY(int j) { return STEP + STEP * j; }
static constexpr float EPS = 1e-4f;

static float segDist(float px, float py, Point a, Point b) {
  float dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
  float t = len2 > 0 ? ((px - a.x) * dx + (py - a.y) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return hypotf(a.x + t * dx - px, a.y + t * dy - py);
}

static bool clear(const Obstacle* obs, int n, float rm, Point a, Point b) {
  for (int i = 0; i < n; i++)
    if (segDist(obs[i].x, obs[i].y, a, b) + EPS < rm + obs[i].r + MARGIN) return false;
  return true;
}

float pathLength(const Path& p) {
  float s = 0;
  for (int i = 1; i < p.len; i++) s += hypotf(p.pts[i].x - p.pts[i - 1].x, p.pts[i].y - p.pts[i - 1].y);
  return s;
}

bool findPath(const Obstacle* obs, int nObs, float rm, Point start, Point goal, Path& out) {
  out.len = 0;
  if (clear(obs, nObs, rm, start, goal)) {
    out.pts[0] = start; out.pts[1] = goal; out.len = 2;
    return true;
  }
  const int N = NX * NY;
  static float g[NX * NY];
  static int16_t came[NX * NY];
  static bool closed[NX * NY], open[NX * NY];
  for (int i = 0; i < N; i++) { g[i] = 1e9f; came[i] = -1; closed[i] = open[i] = false; }
  auto idx = [](Point p) { return int(lroundf((p.y - LY(0)) / STEP)) * NX + int(lroundf((p.x - LX(0)) / STEP)); };
  auto pt = [](int k) { return Point{LX(k % NX), LY(k / NX)}; };
  int s = idx(start), goalK = idx(goal);
  if (s < 0 || s >= N || goalK < 0 || goalK >= N) return false;
  auto h = [&](int k) { Point p = pt(k); return hypotf(p.x - goal.x, p.y - goal.y); };
  g[s] = 0;
  open[s] = true;
  for (;;) {
    int best = -1;
    float bestF = 1e9f;
    for (int k = 0; k < N; k++)
      if (open[k] && g[k] + h(k) < bestF) { bestF = g[k] + h(k); best = k; }
    if (best < 0) return false;
    if (best == goalK) break;
    open[best] = false;
    closed[best] = true;
    int bi = best % NX, bj = best / NX;
    for (int di = -1; di <= 1; di++)
      for (int dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        int ni = bi + di, nj = bj + dj;
        if (ni < 0 || nj < 0 || ni >= NX || nj >= NY) continue;
        int nk = nj * NX + ni;
        if (closed[nk] || !clear(obs, nObs, rm, pt(best), pt(nk))) continue;
        float cost = g[best] + hypotf(float(di), float(dj)) * STEP;
        if (cost < g[nk]) { g[nk] = cost; came[nk] = int16_t(best); open[nk] = true; }
      }
  }
  // Walk back, then straighten wherever a direct line is clear.
  int chain[NX * NY], len = 0;
  for (int k = goalK; k >= 0; k = came[k]) chain[len++] = k;
  Point raw[NX * NY];
  for (int i = 0; i < len; i++) raw[i] = pt(chain[len - 1 - i]);
  raw[0] = start;
  raw[len - 1] = goal;
  int i = 0;
  out.pts[out.len++] = raw[0];
  while (i < len - 1) {
    int j = len - 1;
    while (j > i + 1 && !clear(obs, nObs, rm, raw[i], raw[j])) j--;
    if (out.len >= MAX_PATH) return false;
    out.pts[out.len++] = raw[j];
    i = j;
  }
  return true;
}

namespace {
struct World {
  char board[64];
  char slots[PARK_SLOTS];
  char& at(const Loc& l) { return l.sq >= 0 ? board[l.sq] : slots[l.slot]; }
};
}  // namespace

bool planMove(const char boardIn[64], const char slotsIn[PARK_SLOTS], const Move& m, Point carriage, Plan& out) {
  out = Plan();
  World w;
  memcpy(w.board, boardIn, 64);
  memcpy(w.slots, slotsIn, PARK_SLOTS);

  auto moveOp = [&](Loc from, Loc to) {
    char pc = w.at(from);
    if (!pc || out.nOps >= 3) return false;
    Obstacle obs[64 + PARK_SLOTS];
    int n = 0;
    for (int sq = 0; sq < 64; sq++)
      if (w.board[sq] && !(from.sq == sq)) obs[n++] = {sqX(sq), sqY(sq), BASE[typeIndex(w.board[sq])] / 2};
    for (int s = 0; s < PARK_SLOTS; s++)
      if (w.slots[s] && !(from.slot == s)) obs[n++] = {parkX(s), parkY(s), BASE[typeIndex(w.slots[s])] / 2};
    Op& op = out.ops[out.nOps];
    if (!findPath(obs, n, BASE[typeIndex(pc)] / 2, from.xy(), to.xy(), op.path)) return false;
    op.piece = pc;
    op.from = from;
    op.to = to;
    w.at(from) = 0;
    w.at(to) = pc;
    out.nOps++;
    return true;
  };

  auto park = [&](int sq) {
    // Try free slots nearest first.
    bool tried[PARK_SLOTS] = {false};
    for (;;) {
      int best = -1;
      float bestD = 1e9f;
      for (int s = 0; s < PARK_SLOTS; s++) {
        if (w.slots[s] || tried[s]) continue;
        float d = hypotf(parkX(s) - sqX(sq), parkY(s) - sqY(sq));
        if (d < bestD) { bestD = d; best = s; }
      }
      if (best < 0) return false;
      tried[best] = true;
      Loc from; from.sq = int8_t(sq);
      Loc to; to.slot = int8_t(best);
      if (moveOp(from, to)) return true;
    }
  };

  auto L = [](int sq) { Loc l; l.sq = int8_t(sq); return l; };
  bool ok = true;
  if (m.isCastle()) {
    int rf, rt;
    castleRook(m, rf, rt);
    ok = moveOp(L(m.from), L(m.to)) && moveOp(L(rf), L(rt));
  } else {
    if (m.captured) ok = park(m.flag == FLAG_EP ? m.capSq : m.to);
    if (ok && m.promo) {
      int slot = -1;
      for (int s = 0; s < PARK_SLOTS; s++) if (w.slots[s] == m.promo) { slot = s; break; }
      if (slot >= 0 && park(m.from)) {
        Loc from; from.slot = int8_t(slot);
        ok = moveOp(from, L(m.to));
      } else {
        ok = moveOp(L(m.from), L(m.to));
        out.swapSq = m.to;
        out.swapPiece = m.promo;
      }
    } else if (ok) {
      ok = moveOp(L(m.from), L(m.to));
    }
  }
  if (!ok) { out = Plan(); return false; }

  float t = 0;
  Point cur = carriage;
  for (int i = 0; i < out.nOps; i++) {
    Point a = out.ops[i].from.xy();
    t += hypotf(a.x - cur.x, a.y - cur.y) / GANTRY_SPEED + MAGNET_TIME;
    t += pathLength(out.ops[i].path) / GANTRY_SPEED + MAGNET_TIME;
    cur = out.ops[i].to.xy();
  }
  out.seconds = t;
  out.ok = true;
  return true;
}

}  // namespace rcb
