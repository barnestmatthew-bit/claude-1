# Board firmware (ESP32-C3 SuperMini)

| Folder | What it is | Status |
|---|---|---|
| `lib/core/` | Rules engine, move resolver, board controller and gantry planner. A line-for-line port of `../sim/core/`. No Arduino code. | **Tested on a PC:** 70 checks, including perft to depth 4 |
| `src/` | Hardware layer, gantry motion, Lichess client, Wi-Fi setup page, status page, main loop | **Builds for the ESP32-C3** (Arduino-ESP32 4.0, 15% RAM, 66% flash); **not yet run on hardware** |
| `test/` | Host tests that mirror `../sim/tests/core.test.mjs` | `make -C test` |

## Build and flash

1. Install [PlatformIO](https://platformio.org/install/cli) (or the VS Code extension).
2. Plug in the SuperMini over USB-C, then:
   ```
   cd chessboard/firmware
   pio run -t upload
   pio device monitor
   ```
   If the upload won't start, hold BOOT, tap RESET, then release BOOT.

## First run

1. The board has no settings yet, so it opens a Wi-Fi network called **ChessBoard-xxxx** (password `chessboard`) and lights
   every LED dim amber (on the automatic board, the status light stays on).
2. Join that network from your phone. A setup page opens; if it doesn't, browse to `http://192.168.4.1`.
3. Fill in:
   - your home Wi-Fi;
   - a Lichess token from <https://lichess.org/account/oauth/token/create> with the **Play games with the board API**
     (`board:play`) scope;
   - optionally, a friend whose challenges the board accepts automatically;
   - the board version (1 = LEDs, 2 = gantry), and whether the edge LEDs are fitted (the automatic board leaves them
     out);
   - the promotion piece.
4. To reopen the setup page later, power up with pieces on **a1 and h8 only**.

The token is kept in the chip's flash and is only ever sent to lichess.org, over HTTPS with certificate checks. The
root certificates are in `src/certs.h`.

## Playing

Start or accept a game on Lichess with the same account: a challenge to a friend, or a rapid, classical or
correspondence seek. The Board API doesn't allow blitz seeks. The board picks up the game, lights any squares that
don't match the position, and from then on:

- **Your move.** Move the piece on the board. After the board holds still for 0.3 s it sends the move. If you put the
  rook down first while castling is still allowed, it waits 1.2 s.
- **Their move.** Iteration 1 lights the file and rank LEDs to walk you through it: red = take off, lime = pick up,
  white = put down, amber = something is wrong. Iteration 2 drives the gantry instead and only asks for help if the
  board doesn't match afterwards.
- **Out of sync** (a move refused, Wi-Fi dropped, a move made in the app). The board reloads the game from Lichess and
  lights the squares to fix.

## Boards without edge LEDs

The automatic board has no LED strip. Instead:

- **GPIO 8 drives the SuperMini's own blue LED:** slow blink = your move, fast blink = needs your hand, double blink =
  no Wi-Fi.
- **The gantry wiggles** any piece you must move by hand.
- **`http://chessboard.local`** shows the position and what to do. Every board serves this page.

## Pins

All in `src/config.h`. These avoid the strapping pins for the matrix columns, so pieces on the board can't upset boot.

| GPIO | Use |
|---|---|
| 20, 21, 2 | 74HC595 data, clock, latch. Chip 1 drives the ranks (active low); chip 2 drives the stepper coils (Iteration 2). |
| 0, 1, 3, 4, 5, 6, 7, 10 | Matrix columns a–h (internal pull-ups) |
| 8 | WS2812B data: 8 file LEDs, then 8 rank LEDs. Without the strip: the on-board status LED |
| 9 | SG90 servo (Iteration 2) |

## Iteration 2 calibration

At power-up the gantry homes into the front-left stops: the geared motors simply slip for a moment. It then raises the
magnet under an empty square near the centre and checks that the square's reed switch closes, and prints
`self-check passed` on the serial monitor. `X_HOME` (-27) and `Y_HOME` (12) in `src/config.h` come from the CAD: the
magnet's position when the carriage touches the left shoe and the shoes touch the Y stops (`cad/tests` keeps the two in
step). If the check fails, check those against your build, or flip `X_DIR` and `Y_DIR`. If the magnet's felt doesn't
quite touch the deck when raised, trim `SERVO_UP_US` by ±20 µs (about ±0.3 mm); swap the two servo values if the lift
runs backwards.
