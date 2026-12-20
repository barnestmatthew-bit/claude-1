#include "chess.h"

#include <stdio.h>
#include <string.h>

namespace rcb {

static const int KNIGHT[8][2] = {{1, 2}, {2, 1}, {2, -1}, {1, -2}, {-1, -2}, {-2, -1}, {-2, 1}, {-1, 2}};
static const int KING[8][2] = {{1, 0}, {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1}, {0, -1}, {1, -1}};
static const int ROOK_DIRS[4][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
static const int BISHOP_DIRS[4][2] = {{1, 1}, {1, -1}, {-1, 1}, {-1, -1}};

static inline int at(int f, int r) { return (f >= 0 && f < 8 && r >= 0 && r < 8) ? r * 8 + f : -1; }
static inline char other(char c) { return c == 'w' ? 'b' : 'w'; }
static inline char asColor(char t, char c) { return c == 'w' ? char(t - 32) : t; }

int typeIndex(char p) {
  switch (typeOf(p)) {
    case 'p': return 0;
    case 'n': return 1;
    case 'b': return 2;
    case 'r': return 3;
    case 'q': return 4;
    case 'k': return 5;
  }
  return 0;
}

void sqName(int sq, char out[3]) {
  out[0] = char('a' + (sq & 7));
  out[1] = char('1' + (sq >> 3));
  out[2] = 0;
}

int sqIndex(const char* n) { return (n[0] - 'a') + (n[1] - '1') * 8; }

bool parseFEN(const char* fen, Position& pos) {
  pos = Position();
  int rank = 7, file = 0;
  const char* c = fen;
  for (; *c && *c != ' '; c++) {
    if (*c == '/') { rank--; file = 0; continue; }
    if (*c >= '1' && *c <= '8') { file += *c - '0'; continue; }
    if (rank < 0 || file > 7) return false;
    pos.board[rank * 8 + file++] = *c;
  }
  if (rank != 0) return false;
  while (*c == ' ') c++;
  pos.turn = *c == 'b' ? 'b' : 'w';
  while (*c && *c != ' ') c++;
  while (*c == ' ') c++;
  for (; *c && *c != ' '; c++) {
    if (*c == 'K') pos.castling |= CASTLE_WK;
    if (*c == 'Q') pos.castling |= CASTLE_WQ;
    if (*c == 'k') pos.castling |= CASTLE_BK;
    if (*c == 'q') pos.castling |= CASTLE_BQ;
  }
  while (*c == ' ') c++;
  if (*c && *c != '-' && c[1]) pos.ep = int8_t(sqIndex(c));
  while (*c && *c != ' ') c++;
  int half = 0, full = 1;
  if (*c) sscanf(c, "%d %d", &half, &full);
  pos.half = half;
  pos.full = full;
  return true;
}

std::string toFEN(const Position& pos) {
  std::string s;
  for (int r = 7; r >= 0; r--) {
    int empty = 0;
    for (int f = 0; f < 8; f++) {
      char p = pos.board[r * 8 + f];
      if (!p) { empty++; continue; }
      if (empty) { s += char('0' + empty); empty = 0; }
      s += p;
    }
    if (empty) s += char('0' + empty);
    if (r) s += '/';
  }
  s += ' ';
  s += pos.turn;
  s += ' ';
  if (!pos.castling) s += '-';
  if (pos.castling & CASTLE_WK) s += 'K';
  if (pos.castling & CASTLE_WQ) s += 'Q';
  if (pos.castling & CASTLE_BK) s += 'k';
  if (pos.castling & CASTLE_BQ) s += 'q';
  s += ' ';
  if (pos.ep >= 0) { char n[3]; sqName(pos.ep, n); s += n; } else s += '-';
  char tail[24];
  snprintf(tail, sizeof tail, " %d %d", pos.half, pos.full);
  return s + tail;
}

bool isAttacked(const Position& pos, int sq, char by) {
  const char* b = pos.board;
  int f = fileOf(sq), r = rankOf(sq);
  auto is = [&](int s, char t) { return s >= 0 && b[s] && colorOf(b[s]) == by && typeOf(b[s]) == t; };
  int pr = by == 'w' ? r - 1 : r + 1;
  if (is(at(f - 1, pr), 'p') || is(at(f + 1, pr), 'p')) return true;
  for (auto& d : KNIGHT) if (is(at(f + d[0], r + d[1]), 'n')) return true;
  for (auto& d : KING) if (is(at(f + d[0], r + d[1]), 'k')) return true;
  auto slide = [&](const int (*dirs)[2], char t1, char t2) {
    for (int i = 0; i < 4; i++) {
      for (int k = 1;; k++) {
        int s = at(f + dirs[i][0] * k, r + dirs[i][1] * k);
        if (s < 0) break;
        if (b[s]) {
          if (colorOf(b[s]) == by && (typeOf(b[s]) == t1 || typeOf(b[s]) == t2)) return true;
          break;
        }
      }
    }
    return false;
  };
  return slide(ROOK_DIRS, 'r', 'q') || slide(BISHOP_DIRS, 'b', 'q');
}

int kingSquare(const Position& pos, char color) {
  char k = color == 'w' ? 'K' : 'k';
  for (int i = 0; i < 64; i++) if (pos.board[i] == k) return i;
  return -1;
}

bool inCheck(const Position& pos, char color) {
  int k = kingSquare(pos, color);
  return k >= 0 && isAttacked(pos, k, other(color));
}
bool inCheck(const Position& pos) { return inCheck(pos, pos.turn); }

int pseudoMoves(const Position& pos, Move* out) {
  int n = 0;
  const char* b = pos.board;
  const char us = pos.turn, them = other(us);
  auto add = [&](int from, int to, char flag = FLAG_NORMAL, int capSq = -2, char promo = 0) {
    Move m;
    m.from = int8_t(from);
    m.to = int8_t(to);
    m.piece = b[from];
    m.flag = flag;
    m.promo = promo;
    if (capSq == -2) capSq = b[to] ? to : -1;
    m.capSq = int8_t(capSq);
    m.captured = capSq >= 0 ? b[capSq] : 0;
    out[n++] = m;
  };
  for (int sq = 0; sq < 64; sq++) {
    char p = b[sq];
    if (!p || colorOf(p) != us) continue;
    int f = fileOf(sq), r = rankOf(sq);
    char t = typeOf(p);
    if (t == 'p') {
      int dir = us == 'w' ? 1 : -1, startRank = us == 'w' ? 1 : 6, lastRank = us == 'w' ? 7 : 0;
      auto push = [&](int to) {
        if (rankOf(to) == lastRank) {
          for (char pr : {'q', 'r', 'b', 'n'}) add(sq, to, FLAG_NORMAL, -2, asColor(pr, us));
        } else {
          add(sq, to);
        }
      };
      int one = at(f, r + dir);
      if (one >= 0 && !b[one]) {
        push(one);
        int two = at(f, r + 2 * dir);
        if (r == startRank && !b[two]) add(sq, two, FLAG_DOUBLE);
      }
      for (int df : {-1, 1}) {
        int to = at(f + df, r + dir);
        if (to < 0) continue;
        if (b[to] && colorOf(b[to]) == them) push(to);
        else if (to == pos.ep) add(sq, to, FLAG_EP, at(f + df, r));
      }
    } else if (t == 'n' || t == 'k') {
      const int (*dirs)[2] = t == 'n' ? KNIGHT : KING;
      for (int i = 0; i < 8; i++) {
        int to = at(f + dirs[i][0], r + dirs[i][1]);
        if (to >= 0 && colorOf(b[to]) != us) add(sq, to);
      }
      if (t == 'k') {
        int home = us == 'w' ? 4 : 60;
        uint8_t kc = us == 'w' ? CASTLE_WK : CASTLE_BK, qc = us == 'w' ? CASTLE_WQ : CASTLE_BQ;
        char rook = us == 'w' ? 'R' : 'r';
        if (sq == home && !inCheck(pos, us)) {
          if ((pos.castling & kc) && !b[home + 1] && !b[home + 2] && b[home + 3] == rook &&
              !isAttacked(pos, home + 1, them) && !isAttacked(pos, home + 2, them))
            add(sq, home + 2, FLAG_CASTLE_K);
          if ((pos.castling & qc) && !b[home - 1] && !b[home - 2] && !b[home - 3] && b[home - 4] == rook &&
              !isAttacked(pos, home - 1, them) && !isAttacked(pos, home - 2, them))
            add(sq, home - 2, FLAG_CASTLE_Q);
        }
      }
    } else {
      auto slide = [&](const int (*dirs)[2], int count) {
        for (int i = 0; i < count; i++) {
          for (int k = 1;; k++) {
            int to = at(f + dirs[i][0] * k, r + dirs[i][1] * k);
            if (to < 0) break;
            if (b[to]) { if (colorOf(b[to]) == them) add(sq, to); break; }
            add(sq, to);
          }
        }
      };
      if (t == 'r' || t == 'q') slide(ROOK_DIRS, 4);
      if (t == 'b' || t == 'q') slide(BISHOP_DIRS, 4);
    }
  }
  return n;
}

void castleRook(const Move& m, int& from, int& to) {
  if (m.flag == FLAG_CASTLE_K) { from = m.from + 3; to = m.from + 1; }
  else { from = m.from - 4; to = m.from - 1; }
}

Position makeMove(const Position& pos, const Move& m) {
  Position n = pos;
  char us = pos.turn;
  n.board[m.to] = m.promo ? m.promo : pos.board[m.from];
  n.board[m.from] = 0;
  if (m.flag == FLAG_EP) n.board[m.capSq] = 0;
  if (m.isCastle()) {
    int rf, rt;
    castleRook(m, rf, rt);
    n.board[rt] = n.board[rf];
    n.board[rf] = 0;
  }
  if (typeOf(m.piece) == 'k') n.castling &= us == 'w' ? ~(CASTLE_WK | CASTLE_WQ) : ~(CASTLE_BK | CASTLE_BQ);
  for (int s : {int(m.from), int(m.to)}) {
    if (s == 0) n.castling &= ~CASTLE_WQ;
    if (s == 7) n.castling &= ~CASTLE_WK;
    if (s == 56) n.castling &= ~CASTLE_BQ;
    if (s == 63) n.castling &= ~CASTLE_BK;
  }
  n.turn = other(us);
  n.ep = m.flag == FLAG_DOUBLE ? int8_t((m.from + m.to) / 2) : int8_t(-1);
  n.half = (typeOf(m.piece) == 'p' || m.captured) ? 0 : pos.half + 1;
  n.full = us == 'b' ? pos.full + 1 : pos.full;
  return n;
}

int legalMoves(const Position& pos, Move* out) {
  Move tmp[MAX_MOVES];
  int n = pseudoMoves(pos, tmp), k = 0;
  for (int i = 0; i < n; i++)
    if (!inCheck(makeMove(pos, tmp[i]), pos.turn)) out[k++] = tmp[i];
  return k;
}

void moveToUci(const Move& m, char out[6]) {
  sqName(m.from, out);
  sqName(m.to, out + 2);
  out[4] = m.promo ? typeOf(m.promo) : 0;
  out[5] = 0;
}

// Accepts standard UCI ("e1g1") and king-takes-rook castling ("e1h1").
bool uciToMove(const Position& pos, const char* uci, Move& out) {
  if (strlen(uci) < 4) return false;
  int from = sqIndex(uci), to = sqIndex(uci + 2);
  if (from < 0 || from > 63 || to < 0 || to > 63) return false;
  char promo = uci[4];
  char piece = pos.board[from];
  if (typeOf(piece) == 'k' && pos.board[to] && colorOf(pos.board[to]) == colorOf(piece) && typeOf(pos.board[to]) == 'r')
    to = to > from ? from + 2 : from - 2;
  Move moves[MAX_MOVES];
  int n = legalMoves(pos, moves);
  for (int i = 0; i < n; i++) {
    const Move& m = moves[i];
    if (m.from != from || m.to != to) continue;
    if (m.promo ? (promo && typeOf(m.promo) == promo) : !promo) { out = m; return true; }
  }
  return false;
}

Status status(const Position& pos) {
  Move moves[MAX_MOVES];
  Status s;
  if (!legalMoves(pos, moves)) {
    s.over = true;
    if (inCheck(pos)) { s.result = pos.turn == 'w' ? "0-1" : "1-0"; s.reason = "checkmate"; }
    else { s.result = "1/2-1/2"; s.reason = "stalemate"; }
    return s;
  }
  if (pos.half >= 100) { s.over = true; s.result = "1/2-1/2"; s.reason = "fifty-move rule"; return s; }
  int count = 0;
  char last = 0;
  for (char p : pos.board) if (p && typeOf(p) != 'k') { count++; last = typeOf(p); }
  if (count == 0 || (count == 1 && (last == 'n' || last == 'b'))) {
    s.over = true; s.result = "1/2-1/2"; s.reason = "insufficient material";
  }
  return s;
}

uint64_t perft(const Position& pos, int depth) {
  if (depth == 0) return 1;
  Move moves[MAX_MOVES];
  int n = legalMoves(pos, moves);
  if (depth == 1) return uint64_t(n);
  uint64_t total = 0;
  for (int i = 0; i < n; i++) total += perft(makeMove(pos, moves[i]), depth - 1);
  return total;
}

uint64_t occupancyOf(const Position& pos) {
  uint64_t occ = 0;
  for (int sq = 0; sq < 64; sq++) if (pos.board[sq]) occ |= sqBit(sq);
  return occ;
}

}  // namespace rcb
