// Publishes the beta version as the live game: tests beta, then copies
// beta/ over public/. Run with:  npm run release
import { spawnSync } from 'node:child_process';
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const t = spawnSync(process.execPath, ['scripts/test-all.mjs', 'beta'], { stdio: 'inherit' });
if (t.status !== 0) {
  console.error('\nBeta tests failed - live game left unchanged.');
  process.exit(1);
}
rmSync('public', { recursive: true, force: true });
cpSync('beta', 'public', { recursive: true });

// Stamp every file reference with the version (./tv.js -> ./tv.js?v=v11), so a
// browser holding an old copy can never mix old and new files after an update.
const version = readFileSync('public/net.js', 'utf8').match(/export const VERSION = '([^']+)'/)[1];
const files = (dir) => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === 'vendor' ? [] : files(p)) : [p];
});
let stamped = 0;
for (const file of files('public').filter((f) => /\.(js|mjs|html)$/.test(f))) {
  const src = readFileSync(file, 'utf8');
  const out = src
    // (Not vendor/ files: they import each other by plain path, so they must all share one URL each.)
    .replace(/((?:from|import\()\s*['"])(\.{1,2}\/[^'"?]+\.m?js)(['"])/g, (m, a, path, b) => { if (path.includes('vendor/')) return m; stamped++; return `${a}${path}?v=${version}${b}`; })
    .replace(/(<script[^>]*\ssrc=")(\.\/[^"?]+\.js)(")/g, (m, a, path, b) => { stamped++; return `${a}${path}?v=${version}${b}`; })
    .replace(/(<link[^>]*\shref=")(\.\/[^"?]+\.css)(")/g, (m, a, path, b) => { stamped++; return `${a}${path}?v=${version}${b}`; });
  if (out !== src) writeFileSync(file, out);
}
console.log(`\nReleased ${version}: public/ now matches beta/ (${stamped} file references stamped with the version). Commit and push to put it live.`);
