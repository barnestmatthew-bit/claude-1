// Render studio shots of the form studies.
//   node shoot.cjs <servedir> <outdir> concept:view[,concept:view...]
// servedir must contain render.html, out/ and three/ (see README).
const { chromium } = require('playwright');
const path = require('path');
const http = require('http');
const fs = require('fs');

const [serve, outdir, list] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.stl': 'model/stl' };
const srv = http.createServer((req, res) => {
  const p = path.join(serve, decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (e, d) => {
    if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
    res.end(d);
  });
}).listen(0);

(async () => {
  const port = srv.address().port;
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  page.on('pageerror', e => console.error('page error', e.message));
  for (const job of list.split(' ')) {
    const [c, view] = job.split(':');
    await page.goto(`http://localhost:${port}/render.html?c=${c}&view=${view}`);
    await page.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
    const file = path.join(outdir, `${c.replace(/,/g, '+')}_${view}.png`);
    await page.locator('canvas').screenshot({ path: file });
    console.log(file);
  }
  await browser.close();
  srv.close();
})();
