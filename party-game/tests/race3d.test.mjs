import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

// The 3D view is only in the copies that have it (beta first, live after a release).
const DIR = process.env.GAME_DIR || 'public';
const has3d = existsSync(new URL(`../${DIR}/games/race3d.js`, import.meta.url));

test('split-screen layout gives every racer a view that covers the screen', { skip: !has3d && 'no 3D view in this copy' }, async () => {
  const { layout } = await import(`../${DIR}/games/race3d.js`);
  const W = 1920, H = 1080;
  const expect = { 1: [1, 1], 2: [1, 2], 3: [2, 2], 4: [2, 2], 5: [3, 2], 6: [3, 2], 7: [4, 2], 8: [4, 2] };
  for (let n = 1; n <= 8; n++) {
    const cells = layout(n, W, H);
    const [cols, rows] = expect[n];
    assert.equal(cells.length, cols * rows, `${n} players`);
    assert.ok(cells.length >= n);
    const area = cells.reduce((s, c) => s + c.w * c.h, 0);
    assert.equal(area, W * H, `${n} players: cells tile the screen`);
    for (const c of cells) assert.ok(c.w > 0 && c.h > 0 && c.x + c.w <= W && c.y + c.h <= H);
  }
  // Two players split top/bottom, full width.
  assert.deepEqual(layout(2, W, H).map((c) => [c.w, c.h]), [[1920, 540], [1920, 540]]);
});
