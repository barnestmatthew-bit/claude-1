# Remote Chess Board: Design

Play over-the-board chess with someone far away. Each player has a physical board (or an app), and
moves go back and forth over the internet.

- **Iteration 1, "Sensing Board":** the board detects your moves and sends them. When your opponent
  moves, LEDs show the move and you move their piece yourself.
- **Iteration 2, "Moving Board":** the same board with a magnetic XY gantry underneath that moves
  your opponent's pieces for you.

Both iterations can play board vs. board, board vs. phone app, or board vs. an online chess site.

---

## 0. Key decision: chess.com vs. Lichess

| | chess.com | Lichess |
|---|---|---|
| Public API can **send moves**? | **No.** The public API (PubAPI) is read-only. Only licensed manufacturers such as Square Off, Chessnut and DGT get private access. | **Yes.** The Board API is built for physical boards: stream a game, send moves, seek opponents, accept challenges. |
| Cost / licensing | Partnership needed | Free, open source, OAuth personal token |
| ToS risk for a DIY board | Driving the website with a browser bot breaks its terms and could get the account banned | None. This is the intended use. |

**Decision:** build on **Lichess** first. Lichess is also the "server": it handles opponents, clocks,
move legality and game history, so I don't need to run my own backend at the start. Your friend can play
from the Lichess phone app or from their own board. Keep chess.com as a stretch goal: a hobby project can
only reach it through a partnership, or by importing finished games as PGN to review them.

The board's code talks to a small **"game transport" interface**. Lichess is the first implementation of
that interface. A self-hosted relay for private games can be added later without touching the firmware's
board logic.

---

## 1. Shared architecture (both iterations)

```
 ┌──────────────── Your board ────────────────┐                 ┌──── Opponent ────┐
 │ Hall sensors (64) ─┐                         │                 │ Their board      │
 │ LEDs (64)  ◄──────┤  ESP32                  │  Wi-Fi/HTTPS    │   or             │
 │ Buttons / OLED ◄──┤  - scan & debounce      │ ◄─────────────► │ Lichess app/web  │
 │ (Iter 2) Gantry ◄─┘  - move inference       │    Lichess      │   or             │
 │                      - chess rules          │   Board API     │ (later) your own │
 │                      - transport client     │                 │ relay server     │
 └──────────────────────────────────────────────┘                 └──────────────────┘
          ▲  BLE (setup only: Wi-Fi credentials, Lichess token, choose game)
          │
     Companion phone app / web page
```

- **Microcontroller: ESP32-S3.** It has Wi-Fi and BLE, enough RAM to stream TLS from Lichess, and is cheap.
  The board connects to Lichess on its own over Wi-Fi, so your phone is not needed during play.
- **Chess logic on the board:** a small move generator in C++ (for example a port of
  `thc-chess-library` or a minimal legal-move generator). The board must know the legal moves to turn
  sensor changes into a move.
- **Companion app:** for the MVP, a web page served by the ESP32 itself (captive portal) to enter Wi-Fi
  details and paste a Lichess API token. Later, a phone app (React Native or Flutter) can add game
  browsing and "play from the app" mode.

---

## 2. Iteration 1: Sensing Board

### 2.1 How the board sees pieces

| Option | Detects | Cost (64 sq) | Notes |
|---|---|---|---|
| **Hall-effect sensor + magnet in each piece** ✅ | Occupied / empty | ~$20 | Robust and cheap. **The magnets are reused by the Iteration 2 gantry.** |
| Reed switches + magnets | Occupied / empty | ~$15 | Fragile glass. Can be triggered by the gantry magnet. |
| RFID/NFC per square | Which piece | $150+ | Needs a multiplexed antenna. Overkill, because game state tells you which piece it is. |
| Overhead camera + CV | Which piece | ~$30 | Lighting and hands get in the way, and the camera arm is awkward. |

**Choice:** digital, omnipolar or unipolar Hall switches (for example DRV5032 or A3144) under each square,
with a 6×3 mm neodymium magnet in the base of every piece. Occupancy is enough: given the
previous position and the list of legal moves, the change in occupancy tells you which move was played.

**Readout:** 8 × `74HC165` shift registers chained in series give 64 inputs on 3 GPIO pins, read
at about 100 Hz. Alternatively, 4 × `MCP23017` over I²C.

**Display:** a 64-LED WS2812B (NeoPixel) grid, one LED per square, shining through a translucent board
top or a small hole. A small OLED and 2–3 buttons handle menus, resign, draw offers and promotion choice.

### 2.2 Turning sensor changes into moves

The board tracks *lift* and *place* events and resolves a move once the occupancy is stable
(about 300 ms with no change):

| Move type | Event pattern |
|---|---|
| Normal | lift A → place B |
| Capture | lift A, lift B (either order) → place B |
| Castling | king + rook lifted and placed (4 events) → match the castling move |
| En passant | lift A, lift captured-pawn square → place B |
| Promotion | pawn reaches the last rank → OLED/app asks which piece (default: queen) |
| Touched and put back | lift A → place A → no move |

Algorithm: after stability, `diff = occupancy_now XOR occupancy_at_turn_start`. Find the single legal
move whose expected occupancy equals `occupancy_now`. If none matches, blink the changed squares red
and wait. This also catches illegal moves.

### 2.3 Applying the opponent's move (you move their piece)

1. A move arrives from Lichess, for example `g8f6`.
2. The LEDs light **from-square** in blue and **to-square** in green. For a capture, the to-square
   blinks red until it is cleared.
3. The board watches the sensors until the occupancy matches the expected position, then switches
   the LEDs off and starts your turn.
4. If you knock pieces over or set them wrong, a "sync" mode lights every square whose occupancy is
   wrong.

### 2.4 Game flow

```
Boot → Wi-Fi → Lichess token OK?
  → choose: [Challenge friend by username] [Accept incoming challenge] [Seek random opponent]
  → Setup check: all 32 start squares occupied? (LEDs show missing squares)
  → Loop:
       my turn:   detect move → POST /api/board/game/{id}/move/{uci}
       their turn: stream /api/board/game/stream/{id} → show move → wait until physically done
  → Game end: LED animation; result on OLED
```

Clocks: show both clocks on the OLED. The time for the move you make *for* your opponent on your own board
counts on your clock, so leave a little slack. Correspondence or longer time controls suit this board best.

### 2.5 Iteration 1 bill of materials (approx.)

| Part | Qty | ~Cost |
|---|---|---|
| ESP32-S3 dev board | 1 | $10 |
| Hall switches (DRV5032 / A3144) | 64 | $20 |
| 74HC165 shift registers | 8 | $5 |
| WS2812B LEDs (strip or PCB) | 64 | $15 |
| Neodymium magnets 6×3 mm | 32 (+spares) | $10 |
| OLED 128×64 + buttons | 1 | $8 |
| Custom PCB (2 × 4-row halves, or 8 strips) | 1 set | $30–60 |
| Board top (3 mm wood veneer or acrylic), frame | — | $30–60 |
| Chess pieces (drill and glue the magnets in) | 1 set | $20–40 |
| USB-C 5 V / 3 A supply | 1 | $10 |
| **Total** | | **≈ $160–240** |

Square size: 45–55 mm. Pieces must be no wider than about 70% of a square. That matters in Iteration 2.

---

## 3. Iteration 2: Moving Board

The Iteration 1 board is kept as it is. A motion system is added beneath it.

### 3.1 Mechanism

- **CoreXY gantry** under the board top. Two NEMA 17 steppers, GT2 belts and linear rails or V-slot.
  CoreXY keeps both motors fixed to the frame, so the moving carriage is light and the build stays
  low (about 50–70 mm under the board).
- **Carriage:** a 12 V lifting **electromagnet** (20–25 mm, about 2.5–5 kg hold) on a small servo or
  solenoid, so it can drop away from the underside of the board when it travels empty. Switch it with a MOSFET.
  PWM the magnet power to tune the grip.
- **Drivers:** TMC2209 (quiet StealthChop) on a small controller (BTT SKR Pico, or driven
  directly by the ESP32). Sensorless homing or two microswitches.
- **Board top:** at most 3 mm thick, with **felt pads** under every piece so they slide quietly.
  Iteration 2 sets the magnet size in the pieces: test magnet strength against the top's thickness before you commit.
- **Capture parking:** a 2-column "graveyard" strip on each side of the board (outside the 8×8 grid)
  where captured pieces are parked in known slots. This makes auto-setup possible later.

### 3.2 Path planning

| Move | Path |
|---|---|
| Clear straight or diagonal line | Move centre to centre directly |
| Knight, or a blocked path | Move from the centre to a **square edge or corner**, travel along the grid lines between pieces, then step into the destination centre |
| Capture | First move the captured piece to its graveyard slot along the grid lines, then make the move |
| Castling | King moves first, then the rook travels along the grid line around the king |
| En passant | Remove the captured pawn first, then move |
| Promotion | Park the pawn and fetch the promotion piece from the graveyard if one is there. Otherwise light the square and ask the human to swap it in. |

Travelling along grid lines works only if the pieces are small enough to pass between neighbours. That is
why the bases must be at most about 70% of the square width. Use A* on a doubled grid (centres plus edges)
to find the route.

### 3.3 Interaction with the sensors

- Ignore Hall readings **while the gantry is moving**, because the electromagnet trips the sensors.
  Afterwards, check that the occupancy matches what is expected. If a piece slipped, retry once,
  then ask the human (LED sync mode).
- Calibration: home the gantry, then visit the four corner squares and store the offsets, so square
  centres stay accurate even if the board top shifts.

### 3.4 Extras that become possible

- **Auto-setup:** reset all pieces to the start position at the beginning of a game. Pieces and squares
  are not identified, so this needs either a known layout of the graveyard after the game, or a short
  "piece ID" step in the app.
- **Take back / review:** replay a game physically.
- **Play vs. engine** while offline (Stockfish on a server, or the Lichess AI).

### 3.5 Iteration 2 added bill of materials (approx.)

| Part | Qty | ~Cost |
|---|---|---|
| NEMA 17 steppers | 2 | $30 |
| TMC2209 drivers + controller board | 1 | $35 |
| GT2 belts, pulleys, idlers | 1 kit | $20 |
| Linear rails / V-slot + carriages | 1 set | $50–80 |
| 12 V electromagnet + MOSFET + servo lift | 1 | $15 |
| 12 V / 5 A supply + buck converter to 5 V | 1 | $25 |
| Felt pads, deeper enclosure | — | $30–60 |
| **Added total** | | **≈ $200–270** |

---

## 4. Play modes (both iterations)

| You | Opponent | How |
|---|---|---|
| Board | Board | Both boards log into Lichess. One challenges the other by username. |
| Board | Lichess app / website | The opponent just plays on Lichess as usual. |
| Lichess app (on the go) | Board | Same thing in reverse: the person at home uses the board. |
| Board | Random online player | Seek a game on Lichess (rapid or classical). |
| Board | chess.com | **Not possible directly** (see §0). The only realistic routes are a partnership or using an existing licensed board. |

---

## 5. Software components

```
chessboard/
├── firmware/            ESP32 (PlatformIO, C++)
│   ├── sensors/         74HC165 scan, debounce, occupancy bitboard
│   ├── leds/            WS2812B renderer: move hints, sync mode, animations
│   ├── chess/           legal moves, FEN/UCI, occupancy→move resolver
│   ├── transport/       GameTransport interface; LichessTransport (HTTPS + ND-JSON stream)
│   ├── ui/              OLED menus, buttons
│   └── motion/          (Iteration 2) CoreXY kinematics, path planner, magnet control
├── app/                 Setup portal (served by the ESP32) → later a phone app
├── relay/  (optional)   Self-hosted WebSocket relay for private board-to-board games
└── sim/                 Desktop simulator: fake sensors + a virtual board in the browser
```

**Build the simulator first.** A browser page that emulates the 64 sensors and the LEDs lets you test
move resolution, all the edge cases and the Lichess integration before any hardware exists. The
firmware's `chess/` and `transport/` code should compile for both the ESP32 and the desktop.

---

## 6. Milestones

**Iteration 1**
1. Simulator plus occupancy→move resolver, with unit tests for every move type in §2.2.
2. Lichess integration from the simulator: challenge a friend and play a full game.
3. Hardware: one 8-square test strip (sensors + LEDs) to tune magnet size and sensor height.
4. Full 8×8 PCB and enclosure, then play a real remote game.
5. Polish: setup portal, OLED menus, clocks, reconnecting after Wi-Fi drops.

**Iteration 2**
6. Bench-test the gantry: move one piece across the 3 mm top. Tune the magnet, the felt and the speed.
7. Path planner in the simulator, with knight moves, captures to the graveyard and castling.
8. Integrate the gantry into the board and verify each move with the sensors.
9. Extras: auto-setup, engine play, take-back replay.

---

## 7. Risks and open questions

- **Sensor crosstalk:** neighbouring piece magnets could trip the next square's sensor. Test spacing
  and magnet strength on the test strip in milestone 3.
- **Gantry magnet vs. hall sensors:** handled by ignoring the sensors during motion, but check that nothing
  stays latched.
- **Noise:** steppers with TMC2209 in StealthChop plus felt pads should be quiet enough for a living room.
- **Lichess rate limits:** the Board API is meant for humans playing; one game stream per board is fine.
- **Open questions for you:**
  1. Is Lichess OK as the platform, given chess.com's limits?
  2. Budget and tools: do you have a 3D printer, a soldering iron, or access to a laser cutter?
  3. Board size and piece style (do you already have a set to fit magnets into)?
  4. Which time controls do you mainly want: casual or correspondence, or timed rapid?
