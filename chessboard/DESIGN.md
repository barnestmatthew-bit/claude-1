# Remote Chess Board: Design (v3)

Play over-the-board chess with someone far away, using **Lichess** as the online platform.

- **Iteration 1, "Sensing Board":** the board detects your moves and sends them to Lichess. When your
  opponent moves, lights on the board edge show the move and you move their piece yourself.
- **Iteration 2, "Moving Board":** the same board with a slow, cheap magnetic gantry underneath that
  moves your opponent's pieces for you.

Try it before building anything:

- **Simulator** (`chessboard/sim/`): the board's actual logic (sensing, LED prompts, gantry path planning, Lichess)
  running in a browser. See [sim/README.md](sim/README.md).
- **3D mockup** (`chessboard/mockup/dist/mockup.html`): both iterations to scale, assembled or exploded.

## What changed in v3

| | v2 | **v3** | Why |
|---|---|---|---|
| Squares | 40 mm | **50 mm** (club size) | Room for bigger pieces |
| Piece bases | 18 mm | **pawn 20, N/B/R 26, Q/K 28 mm** | Largest sizes the gantry can still thread between pieces (§3.2) |
| Piece heights | small | **pawn 46 → king 84 mm** | Standard-ish club proportions |
| Piece magnets | 6×3 mm | **10×3 mm** | Bigger bases fit them, and they grip the gantry better |
| Soldering | Freehand, ~3 h | **Printed jigs and two-level bus channels, ~1 h** | §2.3 |
| Gantry time | "5–15 s" (estimate) | **~19 s median, 90% under ~42 s** (simulated) | The estimate was optimistic |
| Cost | ≈ $10 + $12 | **≈ $16 + $15** | Bigger board and pieces mean more filament; bigger magnets; a base board |

Still about **93% cheaper** than v1 ($360–510 for both iterations).

---

## 0. Platform: Lichess

Chess.com's public API is read-only, so a homemade board can't send moves to it. Lichess's **Board
API** supports physical boards directly:

- Stream the game: `GET /api/board/game/stream/{gameId}` (newline-delimited JSON)
- Send a move: `POST /api/board/game/{gameId}/move/{uci}`
- Event stream (`/api/stream/event`) tells the board when a challenge is accepted or a game starts.

Your opponent can use the Lichess app on the go, or their own board. Create and accept games in the Lichess
app, and the board joins the active game automatically. Setup needs a personal API token with the `board:play` scope.

---

## 1. Shared architecture

```
┌──────────── Your board (5 V USB) ───────────┐                  ┌──── Opponent ────┐
│ 64 reed switches (8×8 diode matrix) ─┐       │                  │ Their board      │
│ 16 WS2812B edge LEDs  ◄─────────────┤ ESP32-C3│   Wi-Fi/HTTPS    │   or             │
│ 74HC595 (row drive)  ◄──────────────┤ SuperMini◄───────────────►│ Lichess app/web  │
│ (Iter 2) 74HC595 → 2× ULN2003 → 2× 28BYJ-48 │   Lichess Board  │                  │
│ (Iter 2) SG90 servo (magnet lift)  ◄─┘       │   API            │                  │
└──────────────────────────────────────────────┘                  └──────────────────┘
```

Pin budget (ESP32-C3 SuperMini, 13 usable GPIO): 3 for the 74HC595 chain (8 matrix rows, plus 8 stepper coils
in Iteration 2), 8 matrix columns, 1 LED data line, 1 servo PWM = **13**.

The simulator's `sim/core/` folder (`chess.js`, `resolver.js`, `controller.js`, `planner.js`, `geometry.js`) is
written as the firmware's reference implementation: plain data structures, no browser APIs, all unit tested.
Porting it to C++ for the ESP32 is the next software step.

---

## 2. Iteration 1: Sensing Board (≈ $16)

### 2.1 Size and layout

| | mm |
|---|---|
| Square | 50 (board 400 × 400) |
| Parking strip each side (8 pockets) | 50 wide |
| Frame outside | 584 × 454 |
| Height, Iteration 1 / Iteration 2 | ~18 / ~70 |

Layer stack, top to bottom:

1. Paper with the printed squares, laminated with **clear packing tape** (slick, so pieces slide in Iteration 2)
2. 2 mm card (500 × 400, covering the board and both parking strips)
3. **Printed sensor grid**, 2.5 mm thick: 4 board quadrants (200 × 200 mm) + 4 parking-strip halves
   (50 × 200 mm), joined with dovetails. Each square has a pocket for its reed switch and diode, and
   two levels of wire channels (§2.3). The underside is flat for the gantry.
4. **Printed frame ring** holding the 16 edge LEDs, the ESP32 and the USB-C port. At 584 mm it's printed
   in 6 dovetailed segments (4 corners + 2 long sides) to fit the P1S's 256 mm bed.

**Pieces:** printed. Use pause-at-height in Bambu Studio to drop a **10×3 mm magnet** into a pocket in the base,
then resume, so it's sealed inside. Mark north when you insert it, using a printed jig so every piece matches.

| | Pawn | Knight | Bishop | Rook | Queen | King |
|---|---|---|---|---|---|---|
| Base Ø | 20 | 26 | 26 | 26 | 28 | 28 |
| Height | 46 | 58 | 64 | 50 | 76 | 84 |

That's about 200 g of PLA for both sets, printed in two colours. Add a few grams of weight (a washer) in the bases if they feel light.

### 2.2 Sensing: reed switch matrix

- 64 glass reed switches (2×14 mm), one under each square's centre, **8×8 matrix with one 1N4148 diode each** so
  several occupied squares never create ghost readings. A 74HC595 pulls one row low at a time; the ESP32 reads 8 column
  pins with pull-ups. Scan at 100 Hz, debounce about 30 ms.
- **Build a test strip first:** print one row of 8 squares and check that a 10×3 magnet trips the reed through
  card + paper + tape, and doesn't trip the next square. Adjust the pocket depth if needed.

### 2.3 Printed aids that cut the soldering time

Freehand wiring would be about 3 hours of measuring, stripping and soldering 192 joints. Four printed parts
turn most of that into repetitive, quick joints:

1. **Bend-and-tin comb (16 slots).** Each slot holds a reed switch and its diode. A printed radius bends the reed
   leads 3 mm from the glass, where they won't crack. The diode's anode lead crosses the reed lead, so you solder
   16 identical joints in a row, then flip the comb and trim. 64 joints in about 15 minutes.
2. **Snap-in pockets in the grid.** Each reed-and-diode module clicks into its square's pocket in exactly one
   orientation. Its two free leads then lie across that square's row wire and column wire.
3. **Two-level bus channels.** Row wires run in a lower channel, column wires in an upper one, with printed bridges
   holding them 1 mm apart where they cross. So you can use **bare tinned copper wire (0.6 mm)**: no insulation,
   no stripping, and no cutting 16 lengths. Lay each wire full length in one go, then pre-tin it once with the iron.
4. **Edge tension clips.** Small printed clips at the grid edge hold each bus wire straight and taut while you work.

After that, each of the 128 module-to-bus joints is a one-second touch of the iron, because both sides are already
tinned and held in place. Estimate: **about 1 hour total**, and the wiring comes out neat enough to debug.
The jigs use about 30 g of PLA.

### 2.4 Showing the opponent's move with 16 edge LEDs

Eight LEDs run along the near edge (files a–h) and eight along the left edge (ranks 1–8). One file LED plus
one rank LED marks a square. The board shows one step at a time and moves on as the sensors see you do it:

| Colour | Means |
|---|---|
| Lime | Pick this piece up |
| White | Put it down here |
| Red | Take this piece off the board |
| Amber | Something is out of place (cycles through each wrong square) |
| Green | Your move was read and sent |

Captures show red first, then lime, then white. Castling shows the king and then the rook.

### 2.5 Reading your move

The board finds the move from which squares are occupied and which were lifted
(`sim/core/resolver.js`):

- It commits once the occupancy has been still for **300 ms** and matches exactly one legal move.
- **Captures:** a capture leaves the target square occupied, which looks exactly like "the capturing piece is still
  in your hand". So a capture only counts once the captured piece has actually been lifted off its square.
- **Castling:** move the king first. If the rook moves first, it looks like a legal rook move, so the board waits
  **1.2 s** before committing it, giving the king time to follow.
- **Promotion:** the board auto-queens by default (you can choose a different piece in settings). Swap the pawn for
  a queen by hand: the sensors can't tell the difference, so it doesn't matter when you do it.
- **No match after 2 s:** the board lights the squares that changed (amber) until you finish the move or put the piece back.

### 2.6 Iteration 1 bill of materials

| Part | Qty | ~Cost |
|---|---|---|
| ESP32-C3 SuperMini | 1 | $2.00 |
| Reed switches 2×14 mm (from a 100-pack) | 64 | $2.00 |
| 1N4148 diodes (from a 100-pack) | 64 | $0.40 |
| 74HC595 | 1 | $0.10 |
| WS2812B LEDs (cut from a 60/m strip) | 16 | $0.80 |
| Neodymium magnets 10×3 mm (from a 100-pack) | 34 | $1.40 |
| Tinned copper wire 0.6 mm, 10 m | 1 | $1.00 |
| PLA: grid ~170 g, frame ~130 g, pieces ~200 g, jigs ~30 g | ~530 g | $8.00 |
| Card, paper, packing tape | — | $0.50 |
| USB charger + cable | — | $0 (you already have one) |
| **Total** | | **≈ $16** |

---

## 3. Iteration 2: Moving Board (≈ $15 more)

Everything from Iteration 1 stays. A gantry is added underneath, in a base about 62 mm deep.

### 3.1 Mechanism

- **Base:** 3 mm hardboard (or a stiff corrugated box) with printed corner brackets. The base is too big to print
  cheaply, and it carries no load.
- **Motors:** two **28BYJ-48 5 V** geared steppers with ULN2003 boards. Their coils are driven through a second
  74HC595 chained after the row driver.
- **Drive: printed rack and pinion.** There are no belts to buy or tension.
  - **Y axis:** racks along both long sides. They double as V-rails. The beam carries a **4 mm steel cross shaft** with a
    pinion at each end, turned by the Y motor, so both ends of the beam move together and it can't twist.
  - **X axis:** a rack along the beam. The carriage rides on it with the X motor on board.
- **Gripper:** an **SG90 servo** raises a **15×5 mm N52 magnet** to about 1 mm under the sensor grid to grab a piece,
  and drops it about 10 mm to let go. No electromagnet and no 12 V supply: **everything runs from one 5 V USB charger**
  (about 2 A peak, and the motor coils are switched off when idle).
- **Homing:** drive slowly into printed end stops (the 28BYJ-48 simply skips steps when stalled), raise the magnet over a1,
  and **check the position with a1's reed switch**.

Magnet gap, carriage magnet to piece magnet: about 1 mm air + 2.5 mm grid + 2.2 mm card, paper and tape ≈ 5.7 mm.
Check that the 15×5 magnet pulls a 10×3 magnet reliably through that on the test strip.

### 3.2 Path planning and piece size

Moves along a clear line go straight from square centre to square centre. Knights and blocked moves travel along the
**lines between squares**. Every point a piece passes must keep its base at least 1 mm from every other base
(`sim/core/planner.js`: A* on a half-square grid, then straightened wherever a direct line is clear).

Between two occupied neighbours, a line passes 25 mm from each of their centres. So **moving base + neighbour's base ≤ 48 mm**.
This is why pawns are smaller than the other pieces: every piece fits between two pawns (28 + 20 = 48),
which is what the opening needs. Two big pieces side by side force a detour.

Measured by playing 150 random games (about 6,000 opponent moves) through the planner:

| Bases (pawn / N, B, R / Q, K) | Moves the gantry can't route safely | Gantry time per move, median / 90th percentile |
|---|---|---|
| 18 / 18 / 18 (v2) | 0% | 19 s / 42 s |
| **20 / 26 / 28 (v3)** | **0.07%** | **19 s / 42 s** |
| 22 / 28 / 30 | 1.6% (e.g. Ng8-f6 in the opening) | 19 s / 43 s |

So v3's sizes are the largest that keep the gantry working. When it can't route a move (rare), the board falls
back to the Iteration 1 LED prompts and you move that piece by hand.

| Move | What the gantry does |
|---|---|
| Capture | Parks the captured piece in the nearest free pocket first, then makes the move |
| Castling | Moves the king, then takes the rook around it along a grid line |
| En passant | Parks the captured pawn, then moves |
| Promotion | Moves the pawn, then asks you (LEDs plus the status message) to swap it for a queen |

**Parking pockets belong to the gantry:** it only parks pieces it captured on your opponent's behalf. Put pieces
you capture beside the board. The pockets aren't sensed, so the board has to know what's in them.
The 16 pockets are enough, because your opponent can capture at most 15 of your pieces.

### 3.3 Sensors during movement

Reed switch readings are ignored while the carriage moves, because its magnet trips them. Afterwards the board checks
the occupancy. If it doesn't match, it falls back to LED prompts so you can fix it.

### 3.4 Iteration 2 added bill of materials

| Part | Qty | ~Cost |
|---|---|---|
| 28BYJ-48 5 V stepper + ULN2003 board | 2 | $3.00 |
| SG90 micro servo | 1 | $1.00 |
| N52 magnet 15×5 mm | 1 | $0.60 |
| 74HC595 (coil driver) | 1 | $0.10 |
| 4 mm steel rod, 600 mm | 1 | $1.20 |
| M3 screws | — | $0.50 |
| PLA: racks, rails, beam, carriage, pinions ~320 g, corner brackets ~60 g | ~380 g | $5.70 |
| 3 mm hardboard base (or a box) | 1 | $3.00 |
| **Total** | | **≈ $15** |

---

## 4. Play modes

| You | Opponent | How |
|---|---|---|
| Board | Board | Both log in to Lichess; one challenges the other by username |
| Board | Lichess app / website | The opponent plays on Lichess as usual |
| Lichess app (on the go) | Board | The same in reverse |
| Board | Random online player | Seek a game in the Lichess app; the board joins it |

Time controls: correspondence or long rapid (15+10 or slower). In Iteration 2, the gantry moves pieces on your
time, between your opponent's move and yours, so leave some slack.

---

## 5. Milestones

**Iteration 1**
1. ~~Simulator with the move resolver, LED prompts and tests~~ ✅ (`chessboard/sim`)
2. Play a real Lichess game from the simulator (needs your token; see sim/README.md)
3. Order parts (about $20 out of pocket with pack sizes). Print a **one-row test strip** and the bend-and-tin comb
4. Port `sim/core` to ESP32 C++ (PlatformIO), run the same tests on desktop
5. Print the grid and frame, wire the matrix, play a real remote game
6. Print pieces with sealed magnets

**Iteration 2**
7. Print one axis and check speed and grip through the full layer stack
8. Full gantry and homing; planner already tested in the simulator
9. Integrate, with sensor checks after every move

---

## 6. Risks

- **Reed sensitivity / crosstalk** depends on magnet orientation and pocket depth. Tune them on the test strip.
- **Glass reeds are fragile.** The bend-and-tin comb bends the leads at a safe distance. Buying a 100-pack leaves 36 spares.
- **Gantry speed:** a typical move takes about 19 s. Upgrading to NEMA 17 + A4988 (about +$15, needs a 12 V supply)
  would make it 3–4× faster with the same racks.
- **Magnet grip through ~5.7 mm:** check it before printing the full grid. If it slips, make the grid 1.6 mm thick, or use a 20×5 carriage magnet.
- **Piece clearance is 1 mm.** If pieces brush each other in practice, raise `MARGIN` in `geometry.js`. More moves will
  then fall back to LED prompts, or you can make the pieces 1–2 mm smaller.
