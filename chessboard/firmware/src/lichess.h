// Lichess Board API client: ndjson streams over HTTPS, at most two TLS sessions at once
// (one stream, plus a short-lived one to post a move).
#pragma once
#include <Arduino.h>
#include <WiFiClientSecure.h>

#include <functional>
#include <string>

class LineStream {
 public:
  // Opens GET path and calls onLine for each ndjson line. Non-blocking after the handshake.
  bool open(const char* path, const String& token);
  void close();
  bool connected() { return client_.connected(); }
  // Reads what has arrived. Returns false when the stream died (closed, or silent for too long).
  bool poll(const std::function<void(const std::string&)>& onLine);

 private:
  WiFiClientSecure client_;
  enum { HEADERS, CHUNK_SIZE, CHUNK_DATA, CHUNK_END, PLAIN } st_ = HEADERS;
  std::string head_, line_;
  size_t chunkLeft_ = 0;
  bool chunked_ = false;
  uint32_t lastByte_ = 0;
  void feed(char c, const std::function<void(const std::string&)>& onLine);
};

struct GameInfo {
  String id;
  char color = 'w';  // which side this board plays
  String fen = "startpos";
};

class Lichess {
 public:
  std::function<void(const GameInfo&, const std::string& moves)> onGameStart;
  std::function<void(const std::string& moves)> onMoves;
  std::function<void(const String& text)> onGameEnd;
  std::function<void(const char* msg)> onLog;

  void begin(const String& token, const String& friendName);
  void poll(uint32_t nowMs);
  void sendMove(const char* uci);
  bool inGame() const { return game_.id.length() > 0; }

 private:
  String token_, friend_, me_;
  GameInfo game_;
  LineStream stream_;
  bool streamIsGame_ = false;
  uint32_t retryAt_ = 0, backoff_ = 2000;
  String pending_[4];
  int nPending_ = 0;

  void handleEvent(const std::string& line);
  void handleGame(const std::string& line);
  bool post(const String& path, int* status = nullptr);
  void log(const char* fmt, ...);
};
