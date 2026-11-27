# Blob Brawl

A couch party game for 1–8 players. **The TV shows the arena, and everyone's phone is the controller.**
Nothing to install on the phones: they open a web page by scanning a QR code.

Everyone is a blob on a round floor that keeps shrinking. Steer with the joystick and hit
**DASH** to slam into people. Fall off and you're out. The last blob standing wins the round,
and the first to 3 round wins takes the match. Grab the glowing ⭐ to turn big and heavy for a few seconds.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer on a computer (laptop or desktop) that's on your home Wi-Fi.

```bash
cd party-game
npm install
npm start
```

It prints two addresses, for example:

```
TV screen:   http://192.168.1.20:3000/tv
Phones:      http://192.168.1.20:3000
```

## Get it on the TV

Pick whichever fits your setup:

- **Chromecast / Google TV:** open the TV screen address in **Chrome** on the computer, then
  ⋮ menu → **Cast…** → pick your TV (choose *Cast tab*). Press **F** for fullscreen first.
- **HDMI cable:** plug the laptop into the TV and open the TV address fullscreen (**F**).
- **Smart TV browser:** open the TV address in the TV's own web browser.
- **AirPlay (Mac):** open the TV address in a browser and mirror the screen to an Apple TV.

Click the TV page once so it can play sound.

## Join with phones (you too!)

Everyone, you included, scans the QR code on the TV (or types the address and the 4-letter
room code). The first person to join is the **VIP** and gets the **START** button on
their phone, so nobody has to touch the computer during the game.

- Phones must be on the **same Wi-Fi** as the computer running `npm start`.
- Turn your phone sideways for the best grip: joystick on the left, DASH on the right.
- If a phone locks or reloads, just reopen the page: it rejoins in the same seat.
- Friends can join mid-match; they jump in at the next round.

## Troubleshooting

- **Phones can't load the page:** check they're on the same Wi-Fi (not mobile data or a guest
  network), and allow Node.js through the computer's firewall when asked.
- **Wrong address on the TV/QR code:** if the computer has several network adapters, set it
  yourself: `PUBLIC_URL=http://192.168.1.20:3000 npm start`.
- **Port in use:** `PORT=8080 npm start`.

## How it's built

| File | What it does |
| --- | --- |
| `server.js` | Serves the pages, makes the QR code, and runs the WebSocket relay |
| `rooms.js` | Room codes, joining and rejoining, and passing messages between TV and phones |
| `public/game.js` | Game rules and physics (pure logic, unit tested) |
| `public/tv.js` | The TV: runs the game loop, draws it, plays sounds, and sends each phone its status and vibrations |
| `public/controller.js` | The phone: name/code entry, touch joystick, DASH button, status screens |

The TV runs the game. Phones only send joystick and button input, so there's no lag fighting
between devices. Run the tests with `npm test`.
