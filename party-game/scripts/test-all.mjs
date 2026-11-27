// Runs the test suite against both copies of the game: public (live) and beta.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const files = readdirSync('tests').filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/${f}`);
let failed = false;
for (const dir of process.argv[2] ? [process.argv[2]] : ['public', 'beta']) {
  console.log(`\n=== Testing ${dir}/ ===`);
  const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', env: { ...process.env, GAME_DIR: dir } });
  if (r.status !== 0) failed = true;
}
process.exit(failed ? 1 : 0);
