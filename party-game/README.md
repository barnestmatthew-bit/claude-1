# Couch Clash

Party games for 1–8 players. **The TV shows the game, and everyone's phone is the controller.**
Nothing to install: it's a website. Friends join by scanning a QR code, and the TV can even be
your own phone plugged in with an HDMI cable.

Pick a game in the lobby (the VIP can also pick from their phone). Everyone stays connected
when you switch games.

### 💥 Blob Brawl
Everyone is a blob on a round floor that keeps shrinking. Steer with the joystick and hit
**DASH** to slam into people. Fall off and you're out. The last blob standing wins the round,
and the first to 3 round wins takes the match. Grab the glowing ⭐ to turn big and heavy.

### 🏎️ Turbo Tumble
Kart racing on three long courses, 3 laps per race (about 25–30 seconds a lap), 3 races per
Grand Prix (10, 8, 6, 5… points by place):

- **Canyon Run** (desert): two canyon jumps, quicksand pits on an S-bend, a sweeper arm.
- **Lava Works** (volcanic): a jump over a lava river, a slalom between lava pits, twin sweepers.
- **Lakeside Bridges** (green): a jump, two narrow bridges over the lake with no barriers, sweepers.

The road climbs and dips (climbing slows you, going downhill speeds you up). Barriers line
the track except over jumps and on bridges, and the scenery is solid.

**Dying and respawning:** take a jump too slowly and you drop into the canyon; drive off a
bridge and you're in the lake; drive into a pit and you're gone. You're out for a moment, then
you respawn just before that obstacle, see-through and untouchable for 2 seconds.

Karts drive themselves: **drag the wheel** on your phone to steer (or switch on **📱 Tilt** and
turn the phone like a wheel) and hold **BRAKE**. Drive through the ✦ crystals: a roulette spins,
then press **ITEM**:

- 🚀 **Rocket boost**: a big burst of speed
- 🔥 **Triple turbo**: three shorter boosts
- 🛢️ **Oil slick**: dropped behind you; whoever drives over it spins out
- 💣 **Bouncing bomb**: thrown ahead, bounces off the barriers, blasts karts away (into a pit, maybe)
- 🎯 **Homing missile**: hunts down the kart directly ahead of you and wipes it out
- ☠️ **Spike mine**: dropped behind you; whoever hits it is wiped out
- 🛡️ **Shield**: blocks the next hit for 8 seconds
- 🌀 **Shockwave**: spins out and knocks back everyone close to you
- Sweeper arms spin across the road and knock you away; time your run past them.

Leaders get more defensive items; the back of the pack gets missiles, shockwaves and turbos.
A shield also saves you from a missile or mine. Orange boost pads (handy before jumps) give a
free speed burst. The overhead view follows the pack. Results show finish times and best laps.

### 🎨 Paint Blasters (in beta)
A first-person paintball arena, split-screen on the TV like the 3D racer. Left thumb moves,
drag on the right half of the phone to look (or tap **📱 Aim** and point the phone), and hold
the **FIRE** trigger: there's a big one on the top-right edge where your index finger rests, and
a second one for your thumb. Three hits splat someone; you respawn after 3 seconds somewhere
quiet, untouchable for a moment. Paint stays on the walls and floor. Pickups: ⚡ rapid fire,
🔱 triple shot, ❤️ health. First to 10 splats, or the leader after 3 minutes, wins.

About the volume button: web pages can't normally read a phone's volume buttons (the phone
keeps them for the volume), so the trigger is on screen. If a device does pass the volume-up
key to the page (some Bluetooth camera remotes and Android setups), it works as the trigger too.

### 🎥 Turbo Tumble 3D (in beta)
The same race from behind your own kart, with the TV split into a view per player: top and bottom for
2, quarters for 3–4 (the spare quarter shows the whole track), and smaller views for up to 8.
Each view shows your place, lap, race clock and item. A floating arrow marks your own kart, and
karts between your camera and you turn see-through in your view. A mini-map sits where the views
meet. Tap **👁 My view** on your phone to see your own driver view right there, behind the
controls (the TV streams the race to your phone).

### 🃏 Chroma Clash (in beta)
A color-matching card game for 2–8 players. The TV shows the table; **your cards are on your
phone**, so nobody sees your hand. On your turn, tap a card that matches the top card's
**color**, **number** or **symbol**, or tap **DRAW**. Prism cards are wild: you pick the next
color. Action cards: **Block** (next player misses a turn), **Flip** (reverses the direction),
**+2** and **Prism +4** (next player draws and misses a turn). Down to your last card? Tap
**CLASH!** before the next player moves, or anyone can tap **CATCH!** and you draw 2.
Emptying your hand scores the cards left in everyone else's (numbers at face value, action
cards 20, Prism cards 50); first to 200 wins. Playing alone deals in two bots, and if a phone
drops out, its turns play themselves until it's back. Each hand is private, so nobody plays on
the TV's own screen in this game.

## Hosting without playing

- **The TV screen itself** never plays unless someone taps **🎮 I'm playing on this screen** in
  the lobby. Changed your mind? Tap **✋ Stop playing here** and the screen is just the TV again.
  So a spare phone or tablet plugged into the TV can simply be the console.
- **A host phone:** on the join screen, tap **🎛 Host only (don't play)** instead of JOIN. That
  phone runs the show (pick the game, START, end a match early, PLAY AGAIN) but isn't a player:
  no kart, blob or split-screen view. While a host is connected they're in charge; otherwise the
  first player (the VIP) is. A second host phone waits as backup.

## Live and beta

- **Live:** `.../party-game/public/tv.html`. This is what you play; it only changes on a release.
- **Beta:** `.../party-game/beta/tv.html` (marked BETA). New games and changes land here first.
- To release beta as the live game: `npm run release` (tests beta, then copies it over), then commit and push.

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
- **A phone can't connect:** phones try two routes at once: **⚡ direct** (fastest) and
  **📡 relay** (through a public message relay, which works even on Wi-Fi that blocks
  device-to-device traffic, or on mobile data). The route in use shows at the top of the phone.
  The TV lobby shows which routes it has under the room code (`direct ✓ · relay ✓`).
  If both show ✗, the TV device has no internet.
- **Still seeing the old version after an update:** browsers can keep an old copy for a few
  minutes. Open pages check for a new version every minute: the TV reloads itself when it's in
  the lobby, and phones show an **⬆ Update** button (one tap, and you rejoin automatically). To
  get it immediately, open the link in a private/incognito tab.
- **Phone screen locked mid-game:** unlock it. It reconnects to the same seat automatically.

## How it's built

| File | What it does |
| --- | --- |
| `public/net.js` | Peer-to-peer connections (WebRTC through [PeerJS](https://peerjs.com)), so no game server is needed |
| `public/rooms.js` | Room codes, joining and rejoining, and passing messages between TV and phones. Runs in the TV's browser |
| `public/pad.js` | Touch joystick and DASH button, used on phones and on the TV screen's own on-screen pad |
| `server.js` | Optional: serves the game and runs a local connection broker for offline play |
| `public/tv.js` | The TV "console": hosts the room, the player list, the lobby and game picker, and runs the current game |
| `public/controller.js` | The phone: name/code entry, joystick, action button and status screens. It adapts to whichever game is on |
| `public/games/*-rules.js` | Each game's rules and physics (pure logic, unit tested) |
| `public/games/brawl.js`, `race.js` | Each game's drawing, sounds and phone feedback |
| `beta/games/chroma.js`, `chroma-rules.js`, `chroma-cards.js` | Chroma Clash: the table on the TV, the rules (unit tested), and the card faces the phones draw |

The TV page runs the game. Phones only send joystick and button input, so there's no lag
fighting between devices. A free public PeerJS broker introduces the devices to each other so
they can talk directly; if that's blocked, they talk through a public MQTT message relay
instead (`public/mqtt.js`). The local server (`npm start`) runs its own broker and relay. Run the tests with `npm test`.

### Adding a game

Add `public/games/<name>.js` exporting `meta` and `create(api)` (see `brawl.js` for the
interface), and list it in `GAMES` at the top of `public/tv.js`. The phones need no changes:
the TV tells them what the stick and button are called. A game whose phones need their own
screen (like a hand of cards) sets `meta.cards`, sends each phone its private view with
`api.toPhone(id, {t:'cards', ...})`, and takes moves in `action(id, move)`.
