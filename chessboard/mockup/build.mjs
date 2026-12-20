// Bundles the mockup into one self-contained HTML file (three.js included): dist/mockup.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const res = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, loader: { '.json': 'json', '.bin': 'base64' } });
const js = res.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const css = ['../sim/ui/atlas/tokens.css', '../sim/ui/atlas/atlas-ui.css'].map((f) => readFileSync(f, 'utf8')).join('\n');
const html = readFileSync('template.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/mockup.html', html);
console.log(`dist/mockup.html ${(html.length / 1024).toFixed(0)} KB`);

// The simulator as one file too, so it can be opened without a web server.
const sim = await build({ entryPoints: ['../sim/ui/app.js'], bundle: true, minify: true, format: 'esm', write: false });
const simJs = sim.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const simCss = ['../sim/ui/atlas/tokens.css', '../sim/ui/atlas/atlas-ui.css', '../sim/ui/style.css'].map((f) => readFileSync(f, 'utf8')).join('\n');
const simHtml = readFileSync('../sim/index.html', 'utf8')
  .replace(/\s*<link rel="stylesheet"[^>]*>/g, '')
  .replace('</head>', () => `<style>${simCss}</style>\n</head>`)
  .replace('<script type="module" src="ui/app.js"></script>', () => `<script type="module">${simJs}</script>`);
mkdirSync('../sim/dist', { recursive: true });
writeFileSync('../sim/dist/simulator.html', simHtml);
console.log(`../sim/dist/simulator.html ${(simHtml.length / 1024).toFixed(0)} KB`);
