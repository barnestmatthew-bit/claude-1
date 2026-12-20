#include "portal.h"

#include <DNSServer.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>

#include "config.h"
#include "hw.h"

namespace portal {

Settings load() {
  Preferences p;
  p.begin("rcb", true);
  Settings s;
  s.ssid = p.getString("ssid", "");
  s.pass = p.getString("pass", "");
  s.token = p.getString("token", "");
  s.friendName = p.getString("friend", "");
  s.iteration = p.getInt("iter", 1);
  s.promo = char(p.getInt("promo", 'q'));
  int leds = p.getInt("leds", -1);
  s.ledStrip = leds < 0 ? s.iteration == 1 : leds == 1;
  p.end();
  return s;
}

static String esc(const String& s) {
  String o;
  for (char c : s) {
    if (c == '<') o += "&lt;";
    else if (c == '>') o += "&gt;";
    else if (c == '"') o += "&quot;";
    else if (c == '&') o += "&amp;";
    else o += c;
  }
  return o;
}

// Atlas "lichen" palette: dark, one lime accent, pill controls, mono capital labels.
static String page(const Settings& s, const String& note) {
  String h = F(
      "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'><title>Board setup</title>"
      "<style>body{background:#262626;color:#EBECEE;font:16px system-ui;margin:0;padding:28px;max-width:440px}"
      "h1{font-weight:300;font-size:44px;margin:0 0 4px}p{color:#B3B5B8}label{display:block;margin:18px 0 6px;"
      "font:600 11px ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;color:#B3B5B8}"
      "input,select{width:100%;box-sizing:border-box;background:#333334;color:#EBECEE;border:1px solid #3F3F40;"
      "border-radius:14px;padding:12px 14px;font:inherit}button{margin-top:26px;width:100%;background:#C4E326;"
      "color:#1E2208;border:0;border-radius:999px;padding:14px;font:600 16px system-ui}</style>"
      "<h1>Board setup</h1>");
  h += "<p>" + note + "</p><form method=post action=/save>";
  h += "<label>Home Wi-Fi name</label><input name=ssid value=\"" + esc(s.ssid) + "\">";
  h += "<label>Wi-Fi password</label><input name=pass type=password placeholder='unchanged if empty'>";
  h += "<label>Lichess token (board:play)</label><input name=token type=password placeholder='" +
       String(s.token.length() ? "saved; leave empty to keep" : "lip_...") + "'>";
  h += "<label>Auto-accept challenges from (optional)</label><input name=friend value=\"" + esc(s.friendName) +
       "\" placeholder='lichess username'>";
  h += "<label>Board</label><select name=iter><option value=1" + String(s.iteration == 1 ? " selected" : "") +
       ">Iteration 1: LEDs show the opponent's move</option><option value=2" +
       String(s.iteration == 2 ? " selected" : "") + ">Iteration 2: gantry moves it</option></select>";
  h += "<label>Edge LEDs</label><select name=leds><option value=1" + String(s.ledStrip ? " selected" : "") +
       ">Fitted</option><option value=0" + String(s.ledStrip ? "" : " selected") +
       ">Not fitted: use the status light and the phone page</option></select>";
  h += "<label>Promote to</label><select name=promo>";
  const char* names[] = {"q", "Queen", "r", "Rook", "b", "Bishop", "n", "Knight"};
  for (int i = 0; i < 8; i += 2)
    h += String("<option value=") + names[i] + (s.promo == names[i][0] ? " selected>" : ">") + names[i + 1] + "</option>";
  h += "</select><button>Save and restart</button></form>";
  return h;
}

void run(const Settings& current) {
  hw::ledsAll(0x403000);  // all LEDs dim amber: setup mode
  String ap = String(cfg::AP_PREFIX) + String(uint32_t(ESP.getEfuseMac() >> 24) & 0xFFFF, HEX);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(ap.c_str(), cfg::AP_PASSWORD);
  Serial.printf("[portal] join Wi-Fi %s (password %s), open http://%s\n", ap.c_str(), cfg::AP_PASSWORD,
                WiFi.softAPIP().toString().c_str());

  DNSServer dns;
  dns.start(53, "*", WiFi.softAPIP());  // any name resolves to the board, so phones show the page
  WebServer server(80);
  Settings s = current;
  server.on("/save", HTTP_POST, [&]() {
    Preferences p;
    p.begin("rcb", false);
    p.putString("ssid", server.arg("ssid"));
    if (server.arg("pass").length()) p.putString("pass", server.arg("pass"));
    if (server.arg("token").length()) p.putString("token", server.arg("token"));
    String f = server.arg("friend");
    f.trim();
    p.putString("friend", f);
    p.putInt("iter", server.arg("iter").toInt() == 2 ? 2 : 1);
    p.putInt("leds", server.arg("leds") == "1" ? 1 : 0);
    p.putInt("promo", server.arg("promo").length() ? server.arg("promo")[0] : 'q');
    p.end();
    server.send(200, "text/html", page(load(), "Saved. The board restarts and joins your Wi-Fi."));
    delay(1500);
    ESP.restart();
  });
  server.onNotFound([&]() {
    server.send(200, "text/html",
                page(s, s.complete() ? "Change anything, then save." : "Connect the board to Wi-Fi and Lichess."));
  });
  server.begin();
  for (;;) {
    dns.processNextRequest();
    server.handleClient();
    delay(2);
  }
}

}  // namespace portal
