// Minimal legal-move chess engine: a C++ port of chessboard/sim/core/chess.js.
// Square = rank * 8 + file, a1 = 0, h8 = 63. Pieces are FEN letters, uppercase white, 0 = empty.
#pragma once
#include <stdint.h>
#include <string>

namespace rcb {

constexpr const char* START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

enum Castle : uint8_t { CASTLE_WK = 1, CASTLE_WQ = 2, CASTLE_BK = 4, CASTLE_BQ = 8 };
enum Flag : char { FLAG_NORMAL = 'n', FLAG_DOUBLE = 'd', FLAG_EP = 'e', FLAG_CASTLE_K = 'K', FLAG_CASTLE_Q = 'Q' };

struct Move {
  int8_t from = -1, to = -1, capSq = -1;  // capSq: square of the captured piece (differs for en passant)
  char piece = 0, captured = 0, promo = 0;
  char flag = FLAG_NORMAL;
  bool isCastle() const { return flag == FLAG_CASTLE_K || flag == FLAG_CASTLE_Q; }
};

struct Position {
  char board[64] = {0};
  char turn = 'w';
  uint8_t castling = 0;
  int8_t ep = -1;
  int half = 0, full = 1;
};

constexpr int MAX_MOVES = 256;

inline int fileOf(int sq) { return sq & 7; }
inline int rankOf(int sq) { return sq >> 3; }
inline char colorOf(char p) { return p ? (p >= 'A' && p <= 'Z' ? 'w' : 'b') : 0; }
inline char typeOf(char p) { return p ? (p >= 'A' && p <= 'Z' ? char(p + 32) : p) : 0; }
int typeIndex(char p);                       // p n b r q k -> 0..5
void sqName(int sq, char out[3]);
int sqIndex(const char* name);

bool parseFEN(const char* fen, Position& pos);
std::string toFEN(const Position& pos);

bool isAttacked(const Position& pos, int sq, char by);
int kingSquare(const Position& pos, char color);
bool inCheck(const Position& pos, char color);
bool inCheck(const Position& pos);

int pseudoMoves(const Position& pos, Move* out);
int legalMoves(const Position& pos, Move* out);
Position makeMove(const Position& pos, const Move& m);
void castleRook(const Move& m, int& from, int& to);

void moveToUci(const Move& m, char out[6]);
bool uciToMove(const Position& pos, const char* uci, Move& out);

struct Status {
  bool over = false;
  const char* result = "";
  const char* reason = "";
};
Status status(const Position& pos);

uint64_t perft(const Position& pos, int depth);

// Occupancy: what the reed-switch matrix sees. Bit `sq` is set when a piece stands there.
uint64_t occupancyOf(const Position& pos);
inline bool occHas(uint64_t occ, int sq) { return (occ >> sq) & 1ULL; }
inline uint64_t sqBit(int sq) { return 1ULL << sq; }

}  // namespace rcb
