# Remote Chess Board: Design (v2, low-cost)

Play over-the-board chess with someone far away, using **Lichess** as the online platform.

- **Iteration 1, "Sensing Board":** the board detects your moves and sends them to Lichess. When your
  opponent moves, lights on the board edge show the move and you move their piece yourself.
- **Iteration 2, "Moving Board":** the same board with a slow, cheap magnetic gantry underneath that
  moves your opponent's pieces for you.

**Cost target:** 95% below v1 (v1: ~$160–240 for Iteration 1, plus ~$200–270 for Iteration 2).

| | v1 | **v2** | Cut |
|---|---|---|---|
| Iteration 1 | $160–240 | **≈ $10** | ~95% |
| Iteration 2 (added) | $200–270 | **≈ $12** | ~95% |
| Both | $360–510 | **≈ $22** | ~95% |

Prices are per-part AliExpress-style prices (Dec 2026 estimates). Parts come in packs, so what you
pay up front is somewhat higher (about $30–35 for both iterations), but you get spares. Filament is
counted at about $15/kg.

### Where the savings come from

| v1 | v2 | Saving |
|---|---|---|
| ESP32-S3 dev board | ESP32-C3 SuperMini | $8 |
| 64 Hall sensors + 8 shift registers | 64 reed switches + diodes in an 8×8 matrix | $20 |
| 64 LEDs, one per square | **16 LEDs** on the board edge (8 files + 8 ranks) | $14 |
| OLED + buttons | Lichess app/web for menus; board just plays | $8 |
| Custom PCB | Hand-wired matrix in a **3D-printed sensor grid** | $30–60 |
| Wood/acrylic top + frame | Cardboard + printed paper squares + packing tape, printed frame | $30–60 |
| Bought chess set | **Printed pieces with magnets sealed inside** (pause-at-height) | $20–40 |
| Separate 5 V supply | A USB charger you already own | $10 |
| NEMA 17 + TMC2209 + rails + belts | **2× 28BYJ-48 steppers + ULN2003**, printed racks and rails | $120+ |
| 12 V electromagnet + 12 V PSU | **Permanent magnet lifted by an SG90 servo**, all on 5 V USB | $35 |
| Homing switches | Stall-home into a hard stop, then confirm with the reed sensors | $2 |

What you give up: Iteration 2 moves pieces slowly (about 15–20 mm/s, so roughly 5–15 s per move and up to
about 30 s for a capture). Pieces are smaller than a club set. It takes an evening of hand-wiring.

---

## 0. Platform: Lichess

Chess.com's public API is read-only, so a homemade board can't send moves to it. Lichess's **Board
API** supports physical boards directly:

- Stream the game: `GET /api/board/game/stream/{gameId}` (newline-delimited JSON)
- Send a move: `POST /api/board/game/{gameId}/move/{uci}`
- Plus challenges, seeks, resign, draw offers and incoming events.

Lichess handles opponents, clocks, legal moves and game history. Your opponent can use the Lichess
phone app on the go, or their own board. **No custom phone app is needed.** The ESP32 shows a small
setup page for Wi-Fi details and your Lichess API token. You create and accept games in the Lichess
app, and the board joins whichever game is active.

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

### Pin budget (ESP32-C3 SuperMini, 13 usable GPIO)

| Function | Pins |
|---|---|
| 74HC595 chain (data, clock, latch): 8 matrix rows, plus (Iter 2) 8 stepper coil outputs | 3 |
| Matrix columns (inputs, internal pull-ups) | 8 |
| WS2812B data | 1 |
| (Iter 2) servo PWM | 1 |
| **Total** | **13** ✅ |

---

## 2. Iteration 1: Sensing Board (≈ $10)

### 2.1 Physical layout

- **Squares: 40 mm.** Board 320 × 320 mm. That's larger than the P1S's 256 mm bed, so the printed
  parts come in **4 quadrants** (160 × 160 mm each) that join with dovetails.
- **Layer stack, top to bottom:**
  1. Paper with the printed squares, laminated with **clear packing tape** (it's slick, which helps
     pieces slide in Iteration 2)
  2. 2 mm cardboard or foam board (free from a box, or $1)
  3. **Printed sensor grid**, 2.5 mm thick, 4 quadrants: a lattice with one reed-switch pocket in the
     centre of each square, and channels for the row and column wires and diodes. Its underside is
     flat, so the Iteration 2 carriage can run beneath it.
  4. Printed perimeter frame, which also holds the 16 edge LEDs and the ESP32 in a side pocket
- **Pieces:** printed. Use a design with a pocket in the base, pause the print at that height in
  Bambu Studio, drop in a **6×3 mm magnet**, and resume. The magnet ends up sealed inside, with no glue. Print one set
  in white and one in black. **Base diameter ≤ 18 mm** (see §3.2). About 80 g for both sets.

### 2.2 Sensing: reed switch matrix

- 64 glass reed switches (2×14 mm), one under each square centre, all with the **same polarity orientation** of
  piece magnets (mark the magnet's north side on each piece when you insert it, and print in a jig).
- **8×8 matrix, one 1N4148 diode per switch**, so several pieces down never create "ghost"
  readings. The 74HC595 pulls one row low at a time, and the ESP32 reads 8 column pins with pull-ups.
  A full scan takes under 1 ms. Scan at 100 Hz and debounce over about 30 ms.
- The reed switches use no power when idle. The whole board draws about 100 mA.
- **Build a test strip first:** print one row of 8 squares, check that a 6×3 magnet trips the reed
  through 2 mm of card + tape reliably, and that it doesn't trip a neighbouring square. Adjust the pocket depth if needed.

Wiring: 8 row wires + 8 column wires + 64 diodes. Use 0.2 mm enamelled wire or a salvaged ribbon
cable, pressed into the printed channels. This is a 2–3 hour soldering job.

### 2.3 Showing the opponent's move with 16 edge LEDs

Eight LEDs along the file edge (a–h) and eight along the rank edge (1–8). One square = one file LED
+ one rank LED. The board shows **one square at a time** and moves on as the sensors see you act:

1. **Blue** at file + rank of the **from-square** → when you lift that piece, the board moves to step 2
2. **Green** at the **to-square** → when you place it there, done
3. Capture: a **red** step first, "remove the piece on this square"
4. Castling and en passant: the extra steps are added in order (e.g. king, then rook)
5. **Sync mode:** if the occupancy doesn't match, the board cycles through each wrong square in amber

### 2.4 Turning sensor changes into moves (unchanged from v1)

When the occupancy has been stable for about 300 ms, find the **single legal move** whose resulting
occupancy matches what the sensors see. That covers normal moves, captures (lift, lift, place),
castling, en passant, and touching a piece then putting it back. No match → sync mode. Promotion: the board picks a queen automatically
(Lichess "auto-queen"). To choose a different piece, set it in the setup page before the game, or as a
later feature tap the promoted square twice to cycle the piece type.

### 2.5 Iteration 1 bill of materials

| Part | Qty | ~Cost |
|---|---|---|
| ESP32-C3 SuperMini | 1 | $2.00 |
| Reed switches 2×14 mm (from a 100-pack ~$3) | 64 | $2.00 |
| 1N4148 diodes (from a 100-pack) | 64 | $0.40 |
| 74HC595 | 1 | $0.10 |
| WS2812B LEDs (cut from a 60/m strip) | 16 | $0.80 |
| Neodymium magnets 6×3 mm (from a 100-pack) | 34 | $0.85 |
| Enamelled / ribbon wire | — | $0.50 |
| PLA: sensor grid ~90 g + frame ~60 g + pieces ~80 g | ~230 g | $3.45 |
| Cardboard, paper, packing tape | — | $0–0.50 |
| USB charger + cable | — | $0 (you already have one) |
| **Total** | | **≈ $10** |

---

## 3. Iteration 2: Moving Board (≈ $12 more)

Everything from Iteration 1 stays. Iteration 2 adds a printed Cartesian gantry under the sensor grid,
which makes a printed base about 60 mm deep.

### 3.1 Mechanism

- **Motors:** two **28BYJ-48 5 V** geared steppers with ULN2003 driver boards (about $1.50 each). They
  are slow and weak, but pulling a 10 g piece over packing tape takes almost no force. The coils are
  driven through a **second 74HC595** chained after the row driver, so no extra pins are used.
- **Drive: printed rack and pinion** instead of belts, so there's nothing to tension or buy.
  - **Y axis:** a printed rack along both sides of the base. The Y motor turns a **cross shaft** (a 4 mm steel rod or
    M4 threaded rod from a hardware store, about $1) with a printed pinion at each end, so both
    sides of the beam move together and it can't twist.
  - **X axis:** the X motor rides on the beam, with its pinion on a rack along the beam.
  - With a 20 mm pinion at about 15–20 RPM, the carriage moves at **15–20 mm/s**.
- **Rails:** printed V-rails with PLA sliding on PLA and a little dry PTFE lube or candle wax. Optional:
  8× 623ZZ bearings as rollers (+$1) for smoother running.
- **Gripper:** an **SG90 servo** raises a **15×5 mm N52 magnet** up to about 1 mm below the sensor grid to "grab",
  and lowers it about 10 mm to "release". A permanent magnet plus a servo replaces the
  electromagnet and its 12 V supply, so **the whole board runs from one 5 V USB charger** (≈ 2 A peak; motor coils are
  switched off when idle).
- **Homing:** drive slowly into printed end stops. A 28BYJ-48 just skips steps harmlessly when it stalls,
  so it needs no switches. Then raise the magnet, move to square a1 and **confirm the position with the
  reed switch there**. The sensor matrix doubles as a position check.

Gap budget, carriage magnet to piece magnet: about 1 mm air + 2.5 mm grid + 2 mm card + paper and tape ≈ **5.5 mm**.
That is within reach of an N52 15×5 magnet pulling a 6×3 magnet, but **check it on the test strip**. If it
slips, reduce the grid thickness to 1.6 mm, or use a 20×5 carriage magnet.

### 3.2 Path planning

| Move | Path |
|---|---|
| Clear straight or diagonal line | Centre to centre |
| Knight, or a blocked line | Step onto the **line between squares**, travel along the grid lines, step into the destination |
| Capture | Take the captured piece off the board to the **parking strip** along the board edge, then make the move |
| Castling | King first, then the rook travels along the grid line around the king |
| En passant | Remove the captured pawn, then move |
| Promotion | Park the pawn, then light the square and ask the human to put in the new piece |

**Size correction from v1:** v1 said piece bases could be up to about 70% of a square. That was wrong.
A piece travelling along the line between two occupied squares passes their centres at half a square's distance.
So the two bases must together be less than half a square: **base ≤ 45% of the square** →
**18 mm bases on 40 mm squares**. This is why the board uses 40 mm squares with small pieces.

Routes come from A* on a 17×17 grid of square centres and the lines between them.

Parking: a 40 mm strip along each side, inside the frame, with 16 slots per side. The gantry covers it, so the frame is
about 400 × 320 mm overall.

### 3.3 Sensors during movement

Ignore the reed switches while the carriage is moving, because its magnet trips them. After each move,
check that the occupancy matches what's expected. If not, retry once, then fall back to the
Iteration 1 LED prompts and let the human fix it.

### 3.4 Iteration 2 added bill of materials

| Part | Qty | ~Cost |
|---|---|---|
| 28BYJ-48 5 V stepper + ULN2003 board | 2 | $3.00 |
| SG90 micro servo | 1 | $1.00 |
| N52 magnet 15×5 mm | 1 | $0.60 |
| 74HC595 (coil driver) | 1 | $0.10 |
| 4 mm rod / M4 threaded rod, about 400 mm | 1 | $1.00 |
| M3 screws (assortment, or ones you have) | — | $0.50 |
| PLA: base, racks, rails, beam, carriage, pinions | ~350 g | $5.25 |
| 623ZZ bearings (optional) | 8 | ($1.00) |
| **Total** | | **≈ $11.50–12.50** |

---

## 4. Play modes

| You | Opponent | How |
|---|---|---|
| Board | Board | Both log in to Lichess; one challenges the other by username |
| Board | Lichess app / website | The opponent plays on Lichess as usual |
| Lichess app (on the go) | Board | Same thing in reverse |
| Board | Random online player | Seek a game in the Lichess app; the board joins it |

Time controls: correspondence or long rapid (15+10 or slower) suit Iteration 1 best. In Iteration 2,
the gantry's time moving pieces falls between your moves, so it does **not** use your clock time.

---

## 5. Software layout

```
chessboard/
├── firmware/          ESP32-C3 (PlatformIO, Arduino framework, C++)
│   ├── matrix/        74HC595 row drive, column read, debounce → 64-bit occupancy
│   ├── leds/          16-LED edge display: step prompts, sync mode
│   ├── chess/         legal moves, FEN/UCI, occupancy→move resolver
│   ├── lichess/       HTTPS client, ND-JSON game stream, move POST
│   ├── portal/        setup page (Wi-Fi + token)
│   └── motion/        (Iter 2) stepper sequencing, servo, A* path planner, homing
├── cad/               Printable parts (sensor grid quadrants, frame, pieces, gantry)
└── sim/               Browser simulator: click squares to fake sensors, see the edge LEDs
```

The simulator comes first: test the move logic and a full Lichess game before buying anything.

---

## 6. Milestones

**Iteration 1**
1. Simulator plus move resolver, with tests for every move type
2. Play a full Lichess game from the simulator
3. Order parts (≈ $15 out of pocket with pack sizes). Print a **one-row test strip** to tune reed and magnet distance
4. Print the 4 grid quadrants and the frame, wire the matrix, and play a real remote game
5. Print pieces with magnets sealed in

**Iteration 2**
6. Print one axis (rack + rail + 28BYJ-48) and check speed and pull through the full stack
7. Full gantry, homing, and path planner tested in the simulator
8. Integrate the gantry, with sensor checks after each move

---

## 7. Risks

- **Reed sensitivity / crosstalk:** depends on magnet orientation and depth. Tune with the test strip (milestone 3).
- **Glass reeds are fragile:** buy a 100-pack (that leaves 36 spares) and seat them gently.
- **Speed in Iteration 2:** 28BYJ-48 motors are slow. If that becomes annoying, upgrading to NEMA 17 + A4988 would
  cost about $15 and needs a 12 V supply. The rack-and-pinion design stays the same.
- **Magnet coupling through 5.5 mm:** check it before printing the full grid. Ways to fix it are listed in §3.1.
