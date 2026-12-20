# Remote Chess Board: Design (v3.3)

Play over-the-board chess with someone far away, using **Lichess** as the online platform.

- **Iteration 1, "Sensing Board":** the board detects your moves and sends them to Lichess. When your
  opponent moves, lights on the board edge show the move and you move their piece yourself.
- **Iteration 2, "Moving Board":** the same board with a slow, cheap magnetic gantry underneath that
  moves your opponent's pieces for you.

Try it before building anything:

- **Simulator** (`chessboard/sim/`): the board's actual logic (sensing, LED prompts, gantry path planning, Lichess)
  running in a browser. See [sim/README.md](sim/README.md).
- **3D mockup** (`chessboard/mockup/dist/mockup.html`): both iterations to scale, assembled or exploded.
- **Firmware** (`chessboard/firmware/`): ESP32-C3 code. The board logic is the simulator's, ported to C++ and tested.
- **CAD** (`chessboard/cad/`): every printed part of both boards modelled in Python (manifold3d), assembled with the
  bought parts, and checked by 243 tests: no collisions anywhere the gantry can go, rack and pinion mesh, magnet
  heights, homing contacts, every part fits the P1S. `build.py` writes the STLs; see [cad/README.md](cad/README.md).
- **Price list** ([PRICES.md](PRICES.md)), generated from the CAD's filament and the parts list.
- **Three ornate designs** for the frame (§7).

## What changed in v3.3

| | v3.2 | **v3.3** | Why |
|---|---|---|---|
| Shape | 584 × 454, parking strips at the sides | **Square, 584 × 584**: a 500 × 500 deck (board + 50 mm band all round) in a 42 mm frame ring | You asked for square. The new front and back bands are **capture trays** for the pieces you take by hand |
| Base | Iteration 1 on a thin printed base; Iteration 2 a separate frame with tie bars, the board on 4 pegs | **One construction for both**: 6 mm walls (12 mm tall for Iteration 1, 68 mm for Iteration 2) under one ring. Walls drop into a groove under the ring; corners slide together on dovetails | One design to print, and the ring locks the walls square |
| Gantry | Described, with only a fit test in CAD | **Fully modelled** (`cad/gantry.py`): rack-and-rail bars, beam with half-lap joints, shoes with keepers, carriage, servo lifter, electronics cradles | Every part checked against every other and against the real motors, servo and boards (§3.1) |
| Magnet lift | Flexure arm | **Scotch yoke**: the servo horn's pin runs in a slot in the magnet plunger; ±30° gives 10 mm of lift | Exact height from the CAD; tested through the whole stroke |
| Firmware | Home position placeholders | `X_HOME = -27`, `Y_HOME = 12`, servo 1167/1833 µs, **from the CAD** (a test keeps them in step) | |
| Cost | Iteration 1 ≈ $21, automatic ≈ $34 | **Iteration 1 ≈ $33, automatic built directly ≈ $51, upgrade ≈ $21** | The square frame, trays and the tall walls add about 1.4 kg of PLA. Still ≈ 88–90% below v1 ([PRICES.md](PRICES.md)) |

## What changed in v3.2

| | v3.1 | **v3.2** | Why |
|---|---|---|---|
| Playing surface | Paper squares under packing tape, on 2 mm card | **Printed top**: a light 1.2 mm skin with 32 dark tiles inlaid flush; parking strips printed with dark dots | Durable, slick and good-looking; the magnet gap shrinks by 1 mm (§2.1) |
| Automatic board's LEDs | 16 edge LEDs | **None.** One status light, a phone page, and the gantry wiggles any piece you need to move | No LED strip to cut, solder and route through the frame (§3.4) |
| Firmware | Type-checked only | **Builds for the ESP32-C3** (Arduino-ESP32 4.0): 15% RAM, 66% flash | The real compiler caught one name clash; fixed |
| Cost | ≈ $17 + $14 | **Iteration 1 ≈ $21. Automatic board built directly ≈ $34** | The printed top costs about $5 of PLA (§2.6, §3.5) |

## What changed in v3.1

| | v3 | **v3.1** | Why |
|---|---|---|---|
| Firmware | Simulator only | **ESP32 firmware**: core logic host-tested (70 checks, perft-verified); Lichess client, setup page, scanning, gantry | §1 |
| Wire layout | Two wire levels on top with printed bridges | **Columns on top, rows underneath**, one hole per square | The plate itself insulates the crossings; no bridges to print or wires to thread |
| Reed position | Centred | **Offset 5 mm, chosen on the test strip** (0 / 3 / 5 / 7 mm) | A flat reed centred under a vertical magnet can have a dead spot |
| Y drive | One motor + 4 mm steel cross shaft | **One motor per beam end**, same signals | No rod to cut, no bearings or couplers, and homing re-squares the beam |
| Gantry fixings | M3 screws, hardboard base | **No screws**: keyed, numbered parts; press-fit pinions; crush-rib motor sockets | §3.6: about 1 hour, no tools besides a flush cutter |
| Gantry wiring | Soldered to the main board | **Plug-in**: the hub is built with Iteration 1; the gantry uses Dupont ribbon and a mini breadboard | Iteration 2 needs no soldering |
| Magnet height | Servo stops ~1 mm under the grid | **Felt skid rides on the grid**; a printed flexure takes up the slack | Nothing to adjust |
| Pinion | 20 mm | **24 mm** (module 1, 24 teeth) | ~18 mm/s at the 28BYJ-48's ~15 rpm |
| Cost | ≈ $16 + $15 | **≈ $17 + $14** | A stripboard hub was missing from v3's list; no steel rod or hardboard now |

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
│ (Iter 2) 74HC595 → 3× ULN2003 → 3× 28BYJ-48 │   Lichess Board  │                  │
│ (Iter 2) SG90 servo (magnet lift)  ◄─┘       │   API            │                  │
└──────────────────────────────────────────────┘                  └──────────────────┘
```

Pin budget (ESP32-C3 SuperMini, 13 usable GPIO): 3 for the 74HC595 chain (8 matrix rows, plus 8 stepper coils
in Iteration 2), 8 matrix columns, 1 LED data line, 1 servo PWM = **13**.

The simulator's `sim/core/` folder (`chess.js`, `resolver.js`, `controller.js`, `planner.js`, `geometry.js`) is
the reference implementation. `firmware/lib/core/` is its C++ port, with the same tests run on a PC
(`make -C chessboard/firmware/test`): perft to depth 4, resolver, controller and planner cases. The rest of the firmware
(`firmware/src/`) drives the hardware:

- **Scanning.** A 2 kHz timer owns the 595 chain: one rank per tick (250 full scans a second) plus stepper half-steps.
- **Lichess.** One ndjson stream at a time over HTTPS (certificates checked), plus a short-lived connection per move
  sent. The board resyncs from the server whenever they disagree.
- **Setup page.** On first boot, or if you power up with pieces on a1 and h8 only, the board opens its own Wi-Fi
  network so you can enter your Wi-Fi and Lichess token.

It is type-checked against stub headers but **not yet built with the ESP32 toolchain or run on hardware**
(see `firmware/README.md`).

---

## 2. Iteration 1: Sensing Board (≈ $33)

### 2.1 Size and layout

| | mm |
|---|---|
| Square | 50 (board 400 × 400) |
| Deck | 500 × 500: the board plus a 50 mm band all round |
| Parking band each side (8 pockets, the gantry's) | 50 wide |
| Capture tray front and back (your captures) | 50 wide |
| Frame ring | 42 wide, top flush with the deck (ornament adds up to 2.4 mm) |
| Frame outside | **584 × 584** |
| Height to the playing surface, Iteration 1 / Iteration 2 | 19 / 75 |

Layer stack, top to bottom:

1. **Printed top**, 1.2 mm (`cad/stl/iteration*/deck/skin_quadrant_x4.stl` + `dark_tile_x32.stl`):
   - Four identical light skins, because the pattern repeats every 4 squares. Each has 0.8 mm pockets where the dark
     squares go, and 32 dark tiles press in flush.
   - Print both with **ironing** on the top surface. The result is smooth enough for the gantry to slide pieces, and
     no AMS is needed.
   - A dab of glue holds each tile. Double-sided tape holds the skins to the grid.
   - The skin seams land on square edges, where they disappear.
   - With an AMS you can instead print each skin and its tiles together as one two-colour part.
2. **Deck bands**, 4.0 mm, flush with the top: the parking bands left and right (`band_side_*`, a dark inlaid dot
   (`parking_dot_x16`) marks each pocket) and the capture trays front and back (`tray_*`). Each band has a rebate
   under its inner edge that a tab on the grid's outer edge fills, so the deck's underside is one flat plane. Row
   wires run out under the side bands and column wires under the front tray, in recessed grooves.
3. **Printed sensor grid**, 2.8 mm thick: 4 board quadrants (200 × 200 mm, `grid_SW/SE/NW/NE`) joined by
   dovetails on the inside edges. Each square has an
   L-shaped pocket for its reed switch and diode. Column wires run in channels on top, row wires in grooves
   underneath (§2.3). The underside stays flat for the gantry: solder joints sit in counterbores.
4. **Printed frame ring**, 8 dovetailed segments (4 L-shaped corners, 192 × 192, and 4 straight middles) to fit the
   P1S's bed. A 4 mm ledge round its inside carries the deck's edge. Iteration 1: a channel underneath for the 16 edge
   LEDs, with a window over each. Iteration 2: a light pipe for the status LED in the front-left corner.
5. **Walls**, 6 mm thick, each side cut in 3 segments. A tenon along their top drops into a groove under the ring;
   the front and back walls slide down into dovetails in the side walls' corner blocks; U-clips join segments at the
   bottom. Iteration 1's walls are 12 mm tall, with 9 printed feet under the deck's middle.

**Pieces:** printed. Use pause-at-height in Bambu Studio to drop a **10×3 mm magnet** into a pocket in the base,
then resume, so it's sealed inside. Mark north when you insert it, using a printed jig so every piece matches.

| | Pawn | Knight | Bishop | Rook | Queen | King |
|---|---|---|---|---|---|---|
| Base Ø | 20 | 26 | 26 | 26 | 28 | 28 |
| Height | 46 | 58 | 64 | 50 | 76 | 84 |

That's about 160 g of PLA for both sets (`cad/pieces.py`), printed in two colours. Nothing on a piece is wider than its
base, so the planner's circles are the real footprint; the tests check this and that each piece can lean more than
20° before it tips. Add a few grams of weight (a washer) in the bases if they feel light.

### 2.2 Sensing: reed switch matrix

- 64 glass reed switches (2×14 mm), one under each square's centre, **8×8 matrix with one 1N4148 diode each** so
  several occupied squares never create ghost readings. A 74HC595 pulls one row low at a time; the ESP32 reads 8 column
  pins with pull-ups. Scan at 250 Hz, debounce about 30 ms.
- **Build the test strip first** (`cad/stl/test_strip_4sq.stl`, 27 g). Its four squares place the reed 0, 3, 5 and
  7 mm off-centre (count the dimples). A reed lying flat under a vertical magnet can have a dead spot right at its
  centre, because both blades see the same pole. Lay a top skin (or any 1.2 mm print) on it, then slide a magnet puck
  (`magnet_puck_20/28.stl`) across each square. Keep the offset that trips cleanly anywhere near the centre, and
  doesn't trip from the next square. Set it as `REED_OFFSET` in `cad/printables.py` (default 5) and regenerate the
  quadrants.

### 2.3 Printed aids that cut the soldering time

Freehand wiring is about 3 hours of measuring, stripping and soldering 192 joints. Instead, the printed parts set every
wire and lead in place, so each joint is a quick touch of the iron.

**1. Bend comb and press bar** (`reed_bend_comb.stl`, `reed_press_bar.stl`). The comb holds 8 modules in exactly the
shape the grid pocket wants:

- Each reed's right lead wraps a printed post 4 mm from the glass, where it can't crack the seal.
- The diode's anode lead lies beside it in the same groove.
- Press the bar down to seat all the leads, then solder the 8 anode joints in a row.
- The cathode lead pokes through a hole in the comb. Cut it flush underneath, which leaves the right length to reach
  the row wire.

Do 8 at a time, 8 times: 64 modules in about 15 minutes.

**2. L-shaped pockets.** Each module drops into its square's pocket only one way round. The left reed lead then lies
across the column wire's channel, and the cathode lead goes down through the square's hole.

**3. Wires on opposite faces.** The two buses never touch, so you can use **bare tinned copper wire (0.6 mm)**: no
insulation and no stripping.

- **Columns:** 8 wires on top, one straight channel per file.
- **Rows:** 8 wires in grooves underneath, one per rank.
- The 2.8 mm plate insulates every crossing, so there are no bridges to print or wires to thread.
- Each wire runs full length across both quadrants (the dovetails avoid the channels). Tape the ends, then tin it once.

**4. Counterbores under every hole** keep the cathode-to-row solder joint below the flat underside, so the gantry's
skid never catches on it.

Result: 64 bench joints in the comb, then 128 one-second joints on wires that are already tinned and held in place.
**About 1 hour in total.** The jigs, test strip and pucks use about 70 g of PLA.

**5. The hub** (build it now, even if Iteration 2 comes later). One small stripboard holds:

- the ESP32-C3 on header sockets;
- **both** 74HC595s in sockets;
- a 3-pin LED header;
- 8 + 8 matrix wires;
- a 13-pin **gantry header**: 8 coil lines, servo, 2× 5 V, 2× GND.

The second 595 costs $0.10 and does nothing in Iteration 1, but with it in place Iteration 2 is entirely plug-in.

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

Full list with pack prices in [PRICES.md](PRICES.md), generated from the CAD. In short:

| | ~Cost |
|---|---|
| Bought parts: ESP32-C3, 64 reeds + diodes, 2× 74HC595, stripboard hub, 16 LEDs, 34 magnets, wire, felt, tape | $9.26 |
| PLA from the CAD: deck 933 g, ring 345 g, walls + feet 160 g, pieces 159 g (1.6 kg at $15/kg) | $23.96 |
| **Total** | **≈ $33** |

---

## 3. Iteration 2: Moving Board (≈ $21 more)

Everything from Iteration 1 stays except the edge LEDs (§3.4). The 12 mm walls are swapped for 68 mm walls and a
gantry goes underneath.

### 3.1 Mechanism, designed for assembly

Goals of this pass:

- no screws, no cut metal and no soldering;
- every printed part fits only one place, one way round;
- nothing to adjust, because the firmware calibrates itself.

All of it is in `cad/` (`frame.py`, `gantry.py`), and `cad/tests` checks it (§3.7).

- **Frame.** The same walls-and-ring construction as Iteration 1, with 68 mm walls. A dovetail slot along each side
  wall's inner face takes three **rack-and-rail bars**: a rail lip at z 8–12 and module-1 rack teeth above it, facing
  the board. Each bar is exactly 52 teeth long, so the teeth stay in phase across the joints, and the joints are offset
  from the wall joints so the bars also splice the wall segments. Clip-on stops at the front end are the Y homing
  stops.
- **Y drive: one 28BYJ-48 at each end of the beam**, upside down in a **shoe**, its 24-tooth pinion meshing with the
  rack below it.
  - The shoe's jaw rests on the rail, and a **keeper** slides under the rail lip so the beam can't lift.
  - Both ULN2003 boards take the same four coil lines from the second 595, with the right-hand one wired in mirror
    order on the mini breadboard (§3.6).
  - **Homing drives both shoes into the front stops every time**, which re-squares the beam.
- **Beam.** 20 × 18 mm, in 3 segments joined by half-laps (the bottom half of one under the top half of the next) and
  two 4 mm printed pins each. The X rack runs along its back face; grooves front and back take the carriage's lips. The
  ends sit between the shoes' cheeks on a cross pin.
- **Carriage.** A saddle over the beam with lips in its grooves. It carries the X motor (shaft up, behind the beam),
  the magnet sleeve (in front), the servo, and a tray under the servo for the X ULN2003 board.
- **Motors** press into crush-ribbed collars; two pins locate the ears. **Pinions** have a D-flat bore and a lead-in
  chamfer. The tests allow the ribs' 0.1 mm squeeze and nothing else.
- **Lifter.** The 15×5 mm N52 magnet sits in a cup on a plunger that slides in the sleeve. The SG90's horn carries a
  pin in a slot across the plunger (a scotch yoke): +30° lifts the cup so its 0.5 mm felt just touches the deck's
  underside, −30° drops it 10 mm and lets go of the piece. If your felt doesn't touch (print tolerance), trim
  `SERVO_UP_US` by ±20 µs (about ±0.3 mm).
- **Electronics on the gantry.** The mini breadboard (the beam's junction) sits in a tray in front of the left shoe, a
  ULN2003 board in a tray behind each shoe, and the X motor's ULN2003 under the servo. All of them are in the
  collision tests. The hub (ESP32 + 595s) stays on the table under the front capture tray.
- **Power.** Everything runs from one 5 V USB charger: about 2 A peak, and coils switch off whenever the gantry stops.
- **Homing and self-check** (firmware). Drive slowly until the carriage touches the left shoe (magnet at x −27) and
  both shoes touch their stops (magnet at y 12): a stalled 28BYJ-48 just skips. Then raise the magnet under an empty
  centre square and **confirm its reed switch closes**. If it doesn't, the serial log says so and the board falls back
  to hand prompts.

Magnet gap, carriage magnet to piece magnet: 0.5 mm felt + 2.8 mm grid + 1.2 mm printed top ≈ 4.5 mm.
Check that the 15×5 magnet pulls a 10×3 magnet reliably through that on the test strip before printing the gantry.

**Fit test first** (`cad/stl/aids/gantry_fit_test_x1.stl` + `iteration2/gantry/pinion_x_x1.stl`, 18 g):

- a plate with the motor socket and a 20-tooth rack;
- push the motor in and the pinion on, then run it from the board to check the mesh, the shaft fit and the speed.
- The STL's rack and pinion are checked in CAD: they roll through a full tooth with zero overlap and about 0.27 mm of
  radial play.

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
back to hand prompts (§3.4) and you move that piece yourself.

| Move | What the gantry does |
|---|---|
| Capture | Parks the captured piece in the nearest free pocket first, then makes the move |
| Castling | Moves the king, then takes the rook around it along a grid line |
| En passant | Parks the captured pawn, then moves |
| Promotion | Moves the pawn, then asks you (status light and phone page) to swap it for a queen |

**Parking pockets belong to the gantry:** it only parks pieces it captured on your opponent's behalf. Put pieces
you capture in the **capture trays** at the front and back of the deck. The pockets aren't sensed, so the board has to know what's in them.
The 16 pockets are enough, because your opponent can capture at most 15 of your pieces.

### 3.3 Sensors during movement

Reed switch readings are ignored while the carriage moves, because its magnet trips them. Afterwards the board checks
the occupancy. If it doesn't match, it falls back to hand prompts (§3.4) so you can fix it.

### 3.4 No edge LEDs on the automatic board

The gantry makes almost every opponent move itself, so the 16 edge LEDs would sit dark nearly all game. Leave them
out: no LED strip to cut, solder and route through the frame. The firmware (setup page: Edge LEDs → Not fitted)
uses three things instead:

- **One status light.** This is the SuperMini's own blue LED on GPIO 8 (the pin the strip used), seen through a light
  pipe in the frame corner:
  - slow blink: your move;
  - fast blink: the board needs your hand;
  - double blink: no Wi-Fi;
  - one long flash: your move was sent.
- **The gantry points.** When you must move a piece by hand (an unroutable move, a promotion swap, or a piece out
  of place), the gantry grabs that piece and **wiggles it** a few times, then drops the magnet and moves out of the
  way so the sensors read your hands. It repeats every 15 s until you act.
- **The phone page.** Browse to `http://chessboard.local` on your home Wi-Fi to see the position, the highlighted
  square, and a plain-English instruction such as "Put a queen on e8". Both versions of the board serve it.

Iteration 1 keeps its LEDs. You make every opponent move yourself there, so the LEDs are its main display.

### 3.5 Iteration 2 added bill of materials

Full list in [PRICES.md](PRICES.md). In short:

| | ~Cost |
|---|---|
| 3× 28BYJ-48 + ULN2003, SG90, 15×5 magnet, mini breadboard, Dupont ribbon | $8.65 |
| PLA: 68 mm walls 576 g + gantry 261 g | $12.56 |
| **Upgrade from Iteration 1** | **≈ $21** |
| **Automatic board built directly** (no LED strip) | **≈ $51** |

The coil-driver 595 is already on the hub from Iteration 1. No screws, no rod, no base board.

### 3.6 Assembly, step by step (about 1½ hours)

Print everything in `cad/stl/iteration2/` (each file name ends in how many to print; parts marked "one mirrored" in
`filament.csv` are printed once as is and once mirrored in Bambu Studio).

1. **Walls.** Push each side's 3 segments together and slide the 3 rack-and-rail bars into the inner dovetail: the
   bars bridge the wall joints. Slide the front and back walls down into the side walls' corner blocks. Push a U-clip
   over the bottom of every wall joint. Clip the two Y stops onto the rails at the front.
2. **Shoes.** Press a Y motor into each shoe, can up, and push a pinion onto its shaft. Put a ULN2003 board in the tray
   behind each shoe (the left shoe also takes the breadboard in front) and plug in the motor's cable.
3. **Beam.** Join the 3 segments at the half-laps and push in the pins. Fit the X motor, pinion, servo, plunger, magnet
   and felt to the carriage and the X ULN2003 into its tray, then slide the carriage onto the beam from one end.
4. **Beam into frame.** Pin the beam ends between the shoes' cheeks. Lower the assembly so the jaws sit on the rails
   and both pinions mesh, then slide each keeper in under its rail lip.
5. **Wiring.** Three runs of plug-in jumpers:

   | From | To | Wires |
   |---|---|---|
   | Hub gantry header | Breadboard on the left shoe (13-wire ribbon in a loose loop) | X1–X4, Y1–Y4, servo, 2× 5 V, 2× GND |
   | Breadboard | Left Y ULN2003 | Y1, Y2, Y3, Y4 → IN1–IN4, plus 5 V and GND |
   | Breadboard | Right Y ULN2003 (mirrored), along the beam | Y4, Y3, Y2, Y1 → IN1–IN4, plus 5 V and GND |
   | Breadboard | Carriage (9-wire ribbon loop) | X1–X4 → X ULN2003 IN1–IN4; servo signal; 2× 5 V; 2× GND |

6. **Deck and ring.** Lay the ring segments upside down, tap the dovetails together, then lower the walls into the
   ring's groove and turn the whole frame over. Drop the deck in (grid quadrants with skins and tiles, then the bands
   and trays) onto the ring's ledge. In the setup page, choose "Iteration 2" (Edge LEDs: Not fitted). At power-up the
   gantry homes and runs its self-check.

If an axis runs backwards, flip `X_DIR` or `Y_DIR` in `firmware/src/config.h`. If the right-hand Y motor fights the
left, its four jumpers are not mirrored.

### 3.7 What the CAD tests check

`cad/tests` (pytest, 243 checks, about 10 s):

- every printed part is a clean solid in one piece and fits the P1S;
- nothing collides at rest, for both boards;
- the gantry collides with nothing at all 64 squares, 16 parking pockets, home and the far corners, with the magnet up
  and down, and through the whole lift stroke. The motors, servo, ULN2003 boards and breadboard are included as their
  real envelopes;
- the Y and X pinions, turned by travel ÷ radius, stay meshed with no overlap along the whole travel and across every
  rack and beam joint;
- the felt just reaches the deck when the magnet is up, and drops 10 mm; the servo swings ±30° and the lift pin never
  leaves its slot;
- homing contacts are where the firmware's `X_HOME`/`Y_HOME` say; the firmware's servo pulses and steps per mm match
  the CAD;
- pieces match the simulator's sizes, are never wider than their base, have a sealed magnet pocket, and don't tip
  before 20°;
- the deck parts tile the 500 × 500 top exactly once.

The tests caught seven real clashes while the gantry was being modelled, such as the carriage hitting the X rack teeth
and the motor ears hitting their collar. Changing an old value back makes 91 of them fail.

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
3. Order parts (about $53 out of pocket with whole packs and two spools; [PRICES.md](PRICES.md)). Print the
   **test strip**, magnet pucks and bend comb (`cad/stl/aids/`); pick the reed offset
4. ~~Port `sim/core` to ESP32 C++ (PlatformIO), run the same tests on desktop, build for the ESP32-C3~~ ✅
   (`firmware/`; still to do: flash it and test on hardware)
5. Print the grid and frame, wire the matrix, play a real remote game
6. Print pieces with sealed magnets

**Iteration 2**
7. ~~Model the whole gantry in CAD and test it for collisions and mesh~~ ✅ (`cad/`, 243 tests)
8. Print the **gantry fit test**; check the mesh, the speed, and the magnet's grip through the full layer stack
9. Print and build the full gantry; homing; planner already tested in the simulator
10. Integrate, with sensor checks after every move

---

## 6. Risks

- **Reed sensitivity / crosstalk** depends on magnet orientation and reed offset. The test strip tries four offsets.
- **Firmware is untested on hardware.** The board logic is host-tested and everything compiles for the ESP32-C3, but
  the hardware layer, Lichess client, setup page and status page have not run on a real board. Expect a debugging
  session on first flash.
- **Ironed PLA sliding:** if pieces drag on the printed top, add felt under the pieces (adds ~1 mm to the magnet gap)
  or wipe the top with a dry PTFE spray.
- **Two Y motors can slip apart** if one end binds. Homing squares the beam again, and the self-check catches a bad
  position. If it happens often, home before every move (adds about 10 s).
- **Glass reeds are fragile.** The bend comb bends the leads at a safe distance. Buying a 100-pack leaves 36 spares.
- **Gantry speed:** a typical move takes about 19 s. Upgrading to NEMA 17 + A4988 (about +$15, needs a 12 V supply)
  would make it 3–4× faster with the same racks (two drivers would share the Y step signal).
- **Magnet grip through ~4.5 mm:** check it on the test strip before printing the full grid. If it slips, use a
  20×5 carriage magnet.
- **The CAD is checked, the prints are not.** The tests prove the parts fit each other on paper, at nominal size. Real
  prints differ by a few tenths: sliding fits use 0.15 mm a side, which suits a P1S with Bambu PLA. Print the fit test
  and one wall joint first.
- **Bought-part sizes vary.** The motor, servo and board envelopes in `cad/vendor.py` come from datasheets; measure
  yours and rerun the tests.
- **Piece clearance is 1 mm.** If pieces brush each other in practice, raise `MARGIN` in `geometry.js`. More moves will
  then fall back to LED prompts, or you can make the pieces 1–2 mm smaller.

---

## 7. Three ornate designs

`cad/designs.py` adds relief to the ring's top (up to 2.4 mm) and carves a 1 mm-deep frieze into the walls' outer
faces. The deck, pieces and mechanism are the same for all three. The relief is cut again for the Iteration 1 LED
windows and the status light, so it never blocks them; on Iteration 2's side walls the carving stays above the rack slot.

| Design | Ring | Walls | Suggested PLA |
|---|---|---|---|
| **Regency** | Bead-and-reel border, running leaf scroll with berries, 8-petal rosettes in the corners | Egg-and-dart frieze over fluting | Wood-fill or walnut-brown matte; ivory deck, brown tiles |
| **Art Deco** | Stepped (ziggurat) profile with chevrons, sunburst fans in the corners | Tall flutes under stepped tops | Silk gold; cream deck, black tiles |
| **Alhambra** | Interlaced 8-point stars and lattice, 16-point medallions in the corners (the status light sits in one) | Arcade of horseshoe arches under a star frieze | Teal or terracotta; sand deck, clay tiles |

![The three designs](images/designs.png)

The 3D mockup has a Plain / Regency / Art Deco / Alhambra switch: its frame ring and walls are the CAD meshes
(`cad/export_mockup.py`), so what you see there is what prints.

`python cad/build.py --design regency` (or `deco`, `alhambra`) writes that design's ring and walls into
`cad/stl/<design>/`. Each adds about 40–60 g of PLA. Print the ring at 0.12 mm layers for the detail.
