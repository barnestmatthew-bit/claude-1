# Blob Brawl

A couch party game for 1–8 players. **The TV shows the arena, and everyone's phone is the controller.**
Nothing to install: it's a website. Friends join by scanning a QR code, and the TV can even be
your own phone plugged in with an HDMI cable.

Everyone is a blob on a round floor that keeps shrinking. Steer with the joystick and hit
**DASH** to slam into people. Fall off and you're out. The last blob standing wins the round,
and the first to 3 round wins takes the match. Grab the glowing ⭐ to turn big and heavy for a few seconds.

## Play it

### Option A: a phone plugged into the TV with an HDMI cable (no computer)

1. Plug your phone into the TV with an HDMI adapter (see below) and switch the TV to that HDMI input.
   The TV now mirrors your phone.
2. On that phone, open the game's TV page (see "Putting it online" below for the link):
   `https://barnestmatthew-bit.github.io/claude-1/party-game/public/tv.html`
3. Turn the phone sideways and tap **⛶** for fullscreen.
4. Tap **🎮 I'm playing on this screen**, type your name, and tap **Join**. A joystick and a
   DASH button appear in the corners of the screen, so you play right on the phone that's plugged in.
5. Friends scan the QR code on the TV with their own phones. Their phones become controllers.
6. Tap **START** (or the VIP presses START on their phone).

Tips for the plugged-in phone:

- **Adapter:** iPhone 15 and newer, and most recent Samsung and Google Pixel phones, work with a
  plain **USB-C to HDMI** adapter. Older iPhones need Apple's **Lightning Digital AV Adapter**.
  Many cheaper Android phones have no video output over USB-C, so check yours first.
- Get an adapter with a charging port, and keep the phone charging while you play.
- Turn on **Do Not Disturb** so notifications don't pop up on the TV.
- On iPhone, Safari can't go fullscreen. For a cleaner screen, tap Share → **Add to Home Screen**
  and open the game from that icon.
- The devices need internet (Wi-Fi or mobile data) to find each other. After that, game
  traffic goes directly between the phones.

### Option B: Chromecast, smart TV, or laptop on HDMI

Open the same TV page in Chrome and cast the tab (⋮ → **Cast…** → *Cast tab*), or open it
in the TV's own browser, or on a laptop plugged into the TV. Everyone joins with their phones
by scanning the QR code.

### Option C: run it on your own computer (works with no internet)

```bash
cd party-game
npm install
npm start
```

It prints the TV address (`http://<computer-ip>:3000/tv.html`) and the phone address. This
mode has its own built-in connection broker, so it works on a Wi-Fi network with no internet.
Phones must be on the same Wi-Fi as the computer.

## Putting it online (one-time setup, free)

The game is a plain website, so GitHub Pages can host it:

1. On GitHub, open the repository → **Settings** → **Pages**.
2. Under *Build and deployment*, choose **Deploy from a branch**, pick the branch that has the
   `party-game` folder (e.g. `claude/lucid-tesla-hd3348`, or your main branch once merged),
   folder **/ (root)**, and **Save**.
3. After a minute or two the game is live at
   `https://barnestmatthew-bit.github.io/claude-1/party-game/public/tv.html` (TV) and
   `https://barnestmatthew-bit.github.io/claude-1/party-game/public/` (phones, though the QR code takes them there).

## Troubleshooting

- **"No game with that code":** check the code on the TV. If the TV page was reloaded, give it a few seconds.
- **A phone can't connect:** try switching it between Wi-Fi and mobile data. Some guest or
  office Wi-Fi networks block direct device-to-device connections.
- **Phone screen locked mid-game:** unlock it. It reconnects to the same seat automatically.

## How it's built

| File | What it does |
| --- | --- |
| `public/net.js` | Peer-to-peer connections (WebRTC through [PeerJS](https://peerjs.com)), so no game server is needed |
| `public/rooms.js` | Room codes, joining and rejoining, and passing messages between TV and phones. Runs in the TV's browser |
| `public/pad.js` | Touch joystick and DASH button, used on phones and on the TV screen's own on-screen pad |
| `server.js` | Optional: serves the game and runs a local connection broker for offline play |
| `public/game.js` | Game rules and physics (pure logic, unit tested) |
| `public/tv.js` | The TV: runs the game loop, draws it, plays sounds, and sends each phone its status and vibrations |
| `public/controller.js` | The phone: name/code entry, touch joystick, DASH button, status screens |

The TV page runs the game. Phones only send joystick and button input, so there's no lag
fighting between devices. A free public PeerJS broker introduces the devices to each other,
and after that the phones talk to the TV directly. Run the tests with `npm test`.
