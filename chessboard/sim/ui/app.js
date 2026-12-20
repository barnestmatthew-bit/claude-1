import { BoardView } from './boardview.js';
import { localPair, botTransport, lichessTransport } from '../transport/transports.js';

const $ = (s) => document.querySelector(s);
const boardsEl = $('[data-boards]');
const logEl = $('[data-log]');
let mode = 'local', speed = 4, botColor = 'w';
let views = [], session = null;

function log(who, msg) {
  const li = document.createElement('li');
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  li.innerHTML = `<span class="a-label">${time} · ${who}</span><span></span>`;
  li.lastChild.textContent = msg;
  logEl.prepend(li);
  while (logEl.children.length > 60) logEl.lastChild.remove();
}

function makeView(name) {
  const card = document.createElement('article');
  card.className = 'a-card bv';
  boardsEl.append(card);
  const v = new BoardView(card, { name, onLog: log, speed: () => speed });
  views.push(v);
  return v;
}

function setup() {
  session?.close?.();
  session = null;
  views = [];
  boardsEl.innerHTML = '';
  document.querySelectorAll('[data-only]').forEach((el) => { el.hidden = el.dataset.only !== mode; });
  document.querySelectorAll('[data-not]').forEach((el) => { el.hidden = el.dataset.not === mode; });
  boardsEl.classList.toggle('is-single', mode !== 'local');

  if (mode === 'local') {
    const a = makeView('Your board'), b = makeView("Friend's board");
    const pair = localPair();
    a.attach(pair.a); b.attach(pair.b);
    b.setIteration(2);
    session = { start: pair.start };
  } else if (mode === 'bot') {
    const v = makeView('Your board');
    const bot = botTransport();
    v.attach(bot);
    session = { start: () => bot.start(botColor) };
  } else {
    makeView('Your board');
    session = { start: () => log('Lichess', 'Paste a token and press Connect. New games join automatically.') };
  }
  session.start();
}

$('[data-modes]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  mode = b.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  setup();
});
$('[data-new]').addEventListener('click', () => session?.start());
$('[data-speed]').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  speed = +b.dataset.k;
  $('[data-speed]').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
});
$('[data-color]').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  botColor = b.dataset.c;
  $('[data-color]').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  if (mode === 'bot') session.start();
});

$('[data-lichess]').addEventListener('submit', async (e) => {
  e.preventDefault();
  const token = new FormData(e.target).get('token').trim();
  session?.close?.();
  const t = lichessTransport(token);
  views[0].attach(t);
  session = { start: () => log('Lichess', 'Start or accept a game in the Lichess app; the board joins it.'), close: t.close, transport: t };
  try { await t.connect(); } catch (err) { log('Lichess', err.message); }
});
$('[data-challenge]').addEventListener('click', () => {
  const user = $('[data-lichess] [name=user]').value.trim();
  if (!session?.transport) return log('Lichess', 'Connect first.');
  if (user) session.transport.challenge(user);
});

const hero = $('[data-hero]');
function loop(now) {
  for (const v of views) v.frame(now);
  const full = String(views[0]?.controller.pos?.full ?? 1);
  if (hero.textContent !== full) hero.textContent = full;
  requestAnimationFrame(loop);
}

setup();
requestAnimationFrame(loop);
window.__views = () => views; // handy for poking at the boards from the console
