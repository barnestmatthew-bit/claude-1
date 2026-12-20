# Remote Chess Board: Design (v3.2)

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
- **Printables** (`chessboard/cad/`): a script that generates the STLs: test strip, grid quadrants, soldering comb,
  magnet pucks and the gantry fit test.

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

## 2. Iteration 1: Sensing Board (≈ $21)

### 2.1 Size and layout

| | mm |
|---|---|
| Square | 50 (board 400 × 400) |
| Parking strip each side (8 pockets) | 50 wide |
| Frame outside | 584 × 454 |
| Height, Iteration 1 / Iteration 2 | ~18 / ~70 |

Layer stack, top to bottom:

1. **Printed top**, 1.2 mm (`cad/stl/top_skin_quadrant_x4.stl` + `top_dark_tile_x32.stl`):
   - Four identical light skins, because the pattern repeats every 4 squares. Each has 0.8 mm pockets where the dark
     squares go, and 32 dark tiles press in flush.
   - Print both with **ironing** on the top surface. The result is smooth enough for the gantry to slide pieces, and
     no AMS is needed.
   - A dab of glue holds each tile. Double-sided tape holds the skins to the grid.
   - The skin seams land on square edges, where they disappear.
   - With an AMS you can instead print each skin and its tiles together as one two-colour part.
2. **Parking strips**, 4.0 mm, one part each (`parking_strip_x4.stl`): flush with the top, with a dark inlaid dot
   (`parking_dot_x16.stl`) marking each pocket.
3. **Printed sensor grid**, 2.8 mm thick: 4 board quadrants (200 × 200 mm, `cad/stl/grid_quadrant_*.stl`) joined by
   dovetails on the inside edges only. Each square has an
   L-shaped pocket for its reed switch and diode. Column wires run in channels on top, row wires in grooves
   underneath (§2.3). The underside stays flat for the gantry: solder joints sit in counterbores.
4. **Printed frame ring** holding the 16 edge LEDs (Iteration 1 only), the ESP32 and the USB-C port. At 584 mm it's printed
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

| Part | Qty | ~Cost |
|---|---|---|
| ESP32-C3 SuperMini | 1 | $2.00 |
| Reed switches 2×14 mm (from a 100-pack) | 64 | $2.00 |
| 1N4148 diodes (from a 100-pack) | 64 | $0.40 |
| 74HC595 (rows, plus the gantry's coil driver, fitted now) | 2 | $0.20 |
| Stripboard, 2 DIP-16 sockets, header pins (the hub) | 1 | $0.60 |
| WS2812B LEDs (cut from a 60/m strip) | 16 | $0.80 |
| Neodymium magnets 10×3 mm (from a 100-pack) | 34 | $1.40 |
| Tinned copper wire 0.6 mm, 10 m | 1 | $1.00 |
| PLA: grid ~170 g, frame ~130 g, pieces ~200 g, jigs + test strip ~70 g | ~570 g | $8.50 |
| PLA: printed top (skins + tiles ~240 g, parking strips ~90 g) | ~330 g | $5.00 |
| Double-sided tape, a little glue | — | $0.50 |
| USB charger + cable | — | $0 (you already have one) |
| **Total** | | **≈ $21** |

---

## 3. Iteration 2: Moving Board (≈ $14 more)

Everything from Iteration 1 stays except the edge LEDs (§3.4). A gantry is added underneath, in a base about 62 mm deep.

### 3.1 Mechanism, designed for assembly

Goals of this pass:

- no screws, no cut metal and no soldering;
- every printed part fits only one place, one way round;
- nothing to adjust, because the firmware calibrates itself.

- **Frame instead of a base.** Two printed side walls, each 2 segments, carry the Y racks on their inner faces. Two
  tie bars (3 segments each) run front and back. The walls slot into the ties with one-way T-keys, so the frame comes
  out square without measuring. It stands on the table: no hardboard. The Iteration 1 board lifts on and off, located
  by 4 pegs.
- **Racks.** Rack and pinion are module 1. Each wall segment is exactly 72 teeth (226.2 mm) long, so the teeth stay in
  phase across joints. Segments join with a keyed lap and a printed pin, and are numbered 1→2.
- **Y drive: one 28BYJ-48 at each end of the beam**, each with its own 24-tooth pinion on its own rack.
  - Both ULN2003 boards take the same four coil lines from the second 595, with the right-hand one wired in mirror
    order on the mini breadboard (diagram in §3.6).
  - This replaces v3's 4 mm steel cross shaft and its bearings and couplers.
  - The two ends can't drift apart for long: **homing drives both ends into the front stop every time**, which
    re-squares the beam.
- **Beam.** A U-channel in 3 keyed segments, with the X rack along its top. The carriage slides in from the end and an
  end cap clicks on, so it's captured and can't fall off.
- **Motors** drop into crush-ribbed sockets (the can is a press fit, two pins locate the ears). **Pinions** have a
  D-flat bore that presses onto the motor shaft, chamfered so it starts straight. **ULN2003 boards and the servo**
  clip into printed cradles.
- **Gripper.** An SG90 servo lifts a **15×5 mm N52 magnet** on a printed flexure arm. A felt pad on the magnet rides
  lightly on the grid's flat underside, and the flexure absorbs any extra servo travel, so there's **no height to set**.
  Dropping it about 10 mm lets go of the piece.
- **Power.** Everything runs from one 5 V USB charger: about 2 A peak, and coils switch off whenever the gantry stops.
- **Homing and self-check** (firmware). Drive slowly into the front-left stops (a stalled 28BYJ-48 just skips), then
  raise the magnet under an empty centre square and **confirm its reed switch closes**. If it doesn't, the serial log
  says so and the board falls back to LED prompts.

Magnet gap, carriage magnet to piece magnet: 0.5 mm felt + 2.8 mm grid + 1.2 mm printed top ≈ 4.5 mm.
Check that the 15×5 magnet pulls a 10×3 magnet reliably through that on the test strip before printing the gantry.

**Fit test first** (`cad/stl/gantry_fit_test.stl` + `gantry_pinion_m1_z24.stl`, 18 g):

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
you capture beside the board. The pockets aren't sensed, so the board has to know what's in them.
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

| Part | Qty | ~Cost |
|---|---|---|
| 28BYJ-48 5 V stepper + ULN2003 board | 3 | $4.50 |
| SG90 micro servo | 1 | $1.00 |
| N52 magnet 15×5 mm + a felt pad | 1 | $0.80 |
| 170-point mini breadboard (the beam's junction) | 1 | $0.50 |
| Dupont jumper ribbon, 40 cm (peel off 13 + 9 wires) | 1 | $1.00 |
| PLA: walls with racks ~160 g, tie bars ~105 g, beam ~90 g, carriage, pinions and clips ~60 g | ~415 g | $6.20 |
| **Total** | | **≈ $14** |

The coil-driver 595 is already on the hub from Iteration 1. No screws, no rod, no base board.

**Building the automatic board directly** (skipping Iteration 1): Iteration 1's parts minus the LED strip, plus the
above. That's ≈ $21 − $0.80 + $14 ≈ **$34**, still about 92% below v1.

### 3.6 Assembly, step by step (about 1 hour)

Print plates for the P1S: walls (2 plates), tie bars (1), beam (1), and carriage + pinions + clips (1). Every part is
embossed with its number and an arrow pointing to the front.

1. **Frame.** Push wall segments 1→2 together on each side and pin them. Slide the four tie bars onto the walls' T-keys.
   The keys only fit one way, and the frame squares itself.
2. **Y motors.** Press a motor into the socket at each beam end and push a pinion onto each shaft until it's flush.
   Clip a ULN2003 board into the cradle beside each motor, and plug each motor's own 5-pin cable into its board.
3. **Carriage.** Fit the X motor and pinion the same way, clip in the servo, then press the magnet into the flexure arm
   and stick on the felt. Clip the third ULN2003 board on top. Slide the carriage onto the beam and click the end cap
   on.
4. **Beam into frame.** Lower the beam so its shoes sit on the wall rails and both pinions mesh. It only goes in with
   the arrows pointing to the front.
5. **Wiring.** Clip the mini breadboard onto the beam, then make three runs of plug-in jumpers:

   | From | To | Wires |
   |---|---|---|
   | Hub gantry header | Beam breadboard (13-wire ribbon in a loose loop under the beam) | X1–X4, Y1–Y4, servo, 2× 5 V, 2× GND |
   | Beam breadboard | Left Y ULN2003 | Y1, Y2, Y3, Y4 → IN1–IN4, plus 5 V and GND |
   | Beam breadboard | Right Y ULN2003 (mirrored) | Y4, Y3, Y2, Y1 → IN1–IN4, plus 5 V and GND |
   | Beam breadboard | Carriage (9-wire ribbon loop) | X1–X4 → X ULN2003 IN1–IN4; servo signal; 2× 5 V; 2× GND |

   Then clip the lid over the breadboard so the jumpers can't work loose.
6. **Board on top.** Set the Iteration 1 board on its four pegs. In the setup page, choose "Iteration 2" (Edge LEDs: Not fitted). At power-up,
   the gantry homes and runs its self-check.

If an axis runs backwards, flip `X_DIR` or `Y_DIR` in `firmware/src/config.h`. If the right-hand Y motor fights the
left, its four jumpers are not mirrored.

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
3. Order parts (about $20 out of pocket with pack sizes). Print the **test strip**, magnet pucks and bend comb
   (STLs ready in `cad/stl/`); pick the reed offset
4. ~~Port `sim/core` to ESP32 C++ (PlatformIO), run the same tests on desktop, build for the ESP32-C3~~ ✅
   (`firmware/`; still to do: flash it and test on hardware)
5. Print the grid and frame, wire the matrix, play a real remote game
6. Print pieces with sealed magnets

**Iteration 2**
7. Print the **gantry fit test** (STL ready); check the mesh, the speed, and the magnet's grip through the full layer stack
8. Full gantry and homing; planner already tested in the simulator
9. Integrate, with sensor checks after every move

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
- **Piece clearance is 1 mm.** If pieces brush each other in practice, raise `MARGIN` in `geometry.js`. More moves will
  then fall back to LED prompts, or you can make the pieces 1–2 mm smaller.
