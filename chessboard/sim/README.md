# Remote chess board simulator

A browser simulation of the physical board. It runs the same logic the ESP32 firmware will run:
reed-switch sensing, the 16 edge LEDs, the Iteration 2 gantry, and the Lichess connection.

## Run it

```bash
cd chessboard/sim
python3 -m http.server 8000
# open http://localhost:8000
```

There's no build step. It uses plain ES modules.

## Modes

- **Two boards:** your board and a friend's board side by side, linked as if they were in two houses.
  Your board uses LED prompts (Iteration 1); your friend's uses the gantry (Iteration 2). Switch either one with
  the **LEDs / Gantry** control.
- **Against a bot:** one board against a simple random-capturing bot.
- **Lichess:** connects one board to your real Lichess account. Create a personal token with the
  **board:play** scope at lichess.org/account/oauth/token/create and paste it in. The token stays in the page's
  memory and is only sent to lichess.org. Start or accept a game in the Lichess app and the board joins it,
  or send a 15+10 challenge to a friend from here.
  *Not yet tested against the live site: the development environment couldn't reach lichess.org.*

## How to play on the simulated board

- **Drag** a piece to move it. Lifting it is what the reed switch sees, so the board reacts the moment you pick it up.
- **Drop a piece on another piece** to capture: the captured piece goes beside the board first, then yours lands.
- Pieces dragged off the board go **beside the board**. Drag them back from there, for example a spare queen for a promotion.
- When your opponent moves, the edge LEDs walk you through it: lime = pick up, white = put down,
  red = take off, amber = something is out of place. In gantry mode, watch the carriage (the ring under the board)
  carry the piece along its dashed path.
- **Reed matrix** shows the raw 8×8 sensor reading; that's all the board knows.

## Code

```
core/        Firmware reference: no browser APIs, unit tested
  chess.js       legal moves, FEN, UCI (perft-verified)
  resolver.js    occupancy → move; opponent move → LED steps
  controller.js  the board's state machine (setup, your turn, prompts, gantry)
  planner.js     gantry path planning with base-size clearances
  geometry.js    physical dimensions shared with the 3D mockup
transport/   Two-board link, bot, Lichess Board API
ui/          The page (uses the Atlas design tokens, palette "lichen")
tests/       node --test tests/*.test.mjs
```
