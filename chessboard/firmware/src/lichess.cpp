#include "lichess.h"

#include <ArduinoJson.h>
#include <stdarg.h>

#include "certs.h"

static const char* HOST = "lichess.org";
static const uint32_t STREAM_SILENCE_MS = 30000;  // Lichess sends a keep-alive newline every few seconds
static const size_t MAX_LINE = 12000;

// ---------------------------------------------------------------- LineStream

bool LineStream::open(const char* path, const String& token) {
  close();
  client_.setCACert(LICHESS_ROOT_CAS);
  client_.setTimeout(10);
  if (!client_.connect(HOST, 443)) return false;
  client_.printf(
      "GET %s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nAccept: application/x-ndjson\r\n"
      "User-Agent: remote-chessboard/0.1\r\nConnection: keep-alive\r\n\r\n",
      path, HOST, token.c_str());
  st_ = HEADERS;
  head_.clear();
  line_.clear();
  chunked_ = false;
  lastByte_ = millis();
  return true;
}

void LineStream::close() {
  if (client_.connected()) client_.stop();
}

bool LineStream::poll(const std::function<void(const std::string&)>& onLine) {
  if (!client_.connected() && !client_.available()) return false;
  uint8_t buf[256];
  int budget = 8;  // at most ~2 KB per loop, so LEDs and the gantry keep running
  while (client_.available() && budget--) {
    int n = client_.read(buf, sizeof buf);
    if (n <= 0) break;
    lastByte_ = millis();
    for (int i = 0; i < n; i++) feed(char(buf[i]), onLine);
  }
  if (millis() - lastByte_ > STREAM_SILENCE_MS) {
    close();
    return false;
  }
  return true;
}

void LineStream::feed(char c, const std::function<void(const std::string&)>& onLine) {
  auto body = [&](char ch) {
    if (ch == '\n') {
      if (!line_.empty()) onLine(line_);
      line_.clear();
    } else if (line_.size() < MAX_LINE) {
      line_ += ch;
    }
  };
  switch (st_) {
    case HEADERS:
      head_ += c;
      if (head_.size() >= 4 && head_.compare(head_.size() - 4, 4, "\r\n\r\n") == 0) {
        // Status line: "HTTP/1.1 200 OK"
        int status = head_.size() > 12 ? atoi(head_.c_str() + 9) : 0;
        if (status != 200) {
          Serial.printf("[lichess] stream HTTP %d\n", status);
          close();
          return;
        }
        std::string lower = head_;
        for (auto& ch : lower) ch = tolower(ch);
        chunked_ = lower.find("transfer-encoding: chunked") != std::string::npos;
        st_ = chunked_ ? CHUNK_SIZE : PLAIN;
        head_.clear();
      } else if (head_.size() > 4096) {
        close();
      }
      break;
    case CHUNK_SIZE:
      if (c == '\n') {
        chunkLeft_ = strtoul(head_.c_str(), nullptr, 16);  // stops at ';' extensions and '\r'
        head_.clear();
        st_ = chunkLeft_ ? CHUNK_DATA : HEADERS;  // size 0 = end of body
        if (!chunkLeft_) close();
      } else {
        head_ += c;
      }
      break;
    case CHUNK_DATA:
      body(c);
      if (--chunkLeft_ == 0) st_ = CHUNK_END;
      break;
    case CHUNK_END:
      if (c == '\n') st_ = CHUNK_SIZE;
      break;
    case PLAIN:
      body(c);
      break;
  }
}

// ---------------------------------------------------------------- Lichess

void Lichess::log(const char* fmt, ...) {
  char buf[160];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof buf, fmt, ap);
  va_end(ap);
  Serial.printf("[lichess] %s\n", buf);
  if (onLog) onLog(buf);
}

void Lichess::begin(const String& token, const String& friendName) {
  token_ = token;
  friend_ = friendName;
  friend_.toLowerCase();
  retryAt_ = 0;
}

void Lichess::poll(uint32_t now) {
  // Moves first: they are small and the opponent is waiting on them.
  while (nPending_ && inGame()) {
    int status = 0;
    String path = "/api/board/game/" + game_.id + "/move/" + pending_[0];
    if (!post(path, &status)) {
      log("could not reach Lichess to send %s, retrying", pending_[0].c_str());
      break;
    }
    if (status != 200) {
      log("Lichess refused %s (HTTP %d); reloading the game", pending_[0].c_str(), status);
      stream_.close();  // the next gameFull is authoritative and resyncs the board
      retryAt_ = 0;
    }
    for (int i = 1; i < nPending_; i++) pending_[i - 1] = pending_[i];
    nPending_--;
  }

  bool alive = stream_.poll([&](const std::string& line) {
    if (streamIsGame_) handleGame(line);
    else handleEvent(line);
  });
  if (alive) return;
  if (int32_t(now - retryAt_) < 0) return;

  // (Re)open: the game stream while a game is on, otherwise the event stream that announces games.
  streamIsGame_ = inGame();
  String path = streamIsGame_ ? "/api/board/game/stream/" + game_.id : String("/api/stream/event");
  if (stream_.open(path.c_str(), token_)) {
    log("connected to %s", path.c_str());
    backoff_ = 2000;
  } else {
    log("connect failed, retry in %u s", unsigned(backoff_ / 1000));
    retryAt_ = now + backoff_;
    backoff_ = min<uint32_t>(backoff_ * 2, 60000);
  }
}

void Lichess::sendMove(const char* uci) {
  if (nPending_ < 4) pending_[nPending_++] = uci;
}

void Lichess::handleEvent(const std::string& line) {
  JsonDocument doc;
  if (deserializeJson(doc, line.data(), line.size())) return;
  const char* type = doc["type"] | "";
  if (!strcmp(type, "gameStart") && !inGame()) {
    game_.id = (const char*)(doc["game"]["gameId"] | "");
    game_.color = strcmp(doc["game"]["color"] | "white", "white") ? 'b' : 'w';
    log("game %s started, playing %s", game_.id.c_str(), game_.color == 'w' ? "white" : "black");
    stream_.close();  // switch to the game stream on the next poll
    retryAt_ = 0;
  } else if (!strcmp(type, "challenge")) {
    String who = (const char*)(doc["challenge"]["challenger"]["id"] | "");
    String id = (const char*)(doc["challenge"]["id"] | "");
    if (friend_.length() && who == friend_ && !inGame()) {
      log("accepting challenge from %s", who.c_str());
      post("/api/challenge/" + id + "/accept");
    }
  }
}

void Lichess::handleGame(const std::string& line) {
  JsonDocument doc;
  if (deserializeJson(doc, line.data(), line.size())) return;
  const char* type = doc["type"] | "";
  JsonVariant state;
  if (!strcmp(type, "gameFull")) {
    game_.fen = (const char*)(doc["initialFen"] | "startpos");
    state = doc["state"];
    if (onGameStart) onGameStart(game_, std::string(state["moves"] | ""));
  } else if (!strcmp(type, "gameState")) {
    state = doc.as<JsonVariant>();
    if (onMoves) onMoves(std::string(state["moves"] | ""));
  } else {
    return;  // chatLine, opponentGone: nothing to do on a board
  }
  const char* status = state["status"] | "started";
  if (strcmp(status, "started") && strcmp(status, "created")) {
    const char* winner = state["winner"] | "";
    String text = String(status) + (*winner ? String(", ") + winner + " wins" : String(""));
    if (onGameEnd) onGameEnd(text);
    game_ = GameInfo();
    stream_.close();
    retryAt_ = millis() + 2000;
  }
}

bool Lichess::post(const String& path, int* status) {
  WiFiClientSecure c;  // second TLS session, closed straight away
  c.setCACert(LICHESS_ROOT_CAS);
  c.setTimeout(10);
  if (!c.connect(HOST, 443)) return false;
  c.printf(
      "POST %s HTTP/1.1\r\nHost: %s\r\nAuthorization: Bearer %s\r\nUser-Agent: remote-chessboard/0.1\r\n"
      "Content-Length: 0\r\nConnection: close\r\n\r\n",
      path.c_str(), HOST, token_.c_str());
  String first = c.readStringUntil('\n');
  if (status) *status = first.length() > 12 ? first.substring(9, 12).toInt() : 0;
  c.stop();
  return first.length() > 0;
}
