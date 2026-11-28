// Physical game controllers: any Bluetooth (or USB) controller paired with the
// phone — Xbox, PlayStation, Switch Pro, or a clip-on phone controller — is
// read through the browser's Gamepad API (Safari on iPhone/iPad, Chrome on
// Android). Standard layout ("Xbox" names):
//   left stick  steer / move          right stick  look (shooters)
//   RT          gas / fire            LT           brake
//   A           drift (handbrake) / the action button
//   B           action button (item, dash, reset)
//   RB / LB     shift up / down (manual gears)      Y  change camera
//   Menu/Start  reset the car                       View/Back  My view on/off
// poll() returns the current state, plus which buttons were just pressed.

const DEAD = 0.12;
const dz = (v) => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD));

export function createGamepads() {
  let prev = [], lastActive = 0, name = '';
  return {
    get name() { return name; },
    // Active = touched in the last few seconds (so touch controls take over again when you put it down).
    get active() { return performance.now() - lastActive < 4000; },
    poll() {
      const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
      const g = pads[0];
      if (!g) { prev = []; return null; }
      name = g.id || 'Controller';
      const b = (i) => (g.buttons[i] ? g.buttons[i].value || (g.buttons[i].pressed ? 1 : 0) : 0);
      const down = (i) => b(i) > 0.5;
      const pressed = (i) => down(i) && !prev[i];
      const s = {
        lx: dz(g.axes[0] || 0), ly: dz(g.axes[1] || 0), rx: dz(g.axes[2] || 0), ry: dz(g.axes[3] || 0),
        rt: b(7), lt: b(6),
        a: down(0), b: down(1), x: down(2), y: down(3),
        dpadX: (down(15) ? 1 : 0) - (down(14) ? 1 : 0), dpadY: (down(13) ? 1 : 0) - (down(12) ? 1 : 0),
        just: { a: pressed(0), b: pressed(1), x: pressed(2), y: pressed(3), lb: pressed(4), rb: pressed(5), back: pressed(8), start: pressed(9) },
      };
      if (s.dpadX) s.lx = s.dpadX;
      if (s.dpadY) s.ly = s.dpadY;
      const busy = Math.abs(s.lx) + Math.abs(s.ly) + Math.abs(s.rx) + Math.abs(s.ry) + s.rt + s.lt > 0.05 || g.buttons.some((x) => x.pressed);
      if (busy) lastActive = performance.now();
      prev = g.buttons.map((x) => x.pressed || x.value > 0.5);
      return s;
    },
  };
}
