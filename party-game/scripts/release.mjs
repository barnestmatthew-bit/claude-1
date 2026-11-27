// Publishes the beta version as the live game: tests beta, then copies
// beta/ over public/. Run with:  npm run release
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';

const t = spawnSync(process.execPath, ['scripts/test-all.mjs', 'beta'], { stdio: 'inherit' });
if (t.status !== 0) {
  console.error('\nBeta tests failed - live game left unchanged.');
  process.exit(1);
}
rmSync('public', { recursive: true, force: true });
cpSync('beta', 'public', { recursive: true });
console.log('\nReleased: public/ now matches beta/. Commit and push to put it live.');
