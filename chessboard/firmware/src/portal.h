// First-run setup: the board opens a Wi-Fi network "ChessBoard-XXXX"; join it with a phone and a setup page
// asks for home Wi-Fi, the Lichess token and options. Settings live in flash (Preferences).
#pragma once
#include <Arduino.h>

struct Settings {
  String ssid, pass, token, friendName;
  int iteration = 1;
  char promo = 'q';
  bool ledStrip = true;  // edge LEDs fitted (default: yes on Iteration 1, no on the automatic board)
  bool complete() const { return ssid.length() && token.length(); }
};

namespace portal {
Settings load();
// Never returns: serves the setup page until the user saves, then restarts.
[[noreturn]] void run(const Settings& current);
}  // namespace portal
