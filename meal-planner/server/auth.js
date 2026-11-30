// Accounts and sign-in.
//
//   Invite links   /join/<code>         always on; a member shares the link, the friend picks a name (or uses Google/email)
//   Email links    POST /auth/email     on when RESEND_API_KEY + EMAIL_FROM are set
//   Google         /auth/google         on when GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set (needs PUBLIC_URL over https)
//   Owner password POST /login          on when APP_PASSWORD is set; signs into the owner (admin) account
//
// New accounts need an invite unless SIGNUP=open. Sessions are random tokens in an
// HttpOnly cookie, stored hashed in the database, valid 90 days.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { users, sessions, invites, loginTokens, token } from './db.js';

const COOKIE = 'mp_sess';
const PASSWORD = process.env.APP_PASSWORD || '';
const SIGNUP_OPEN = process.env.SIGNUP === 'open';
const APP_NAME = process.env.APP_NAME || 'Meal Planner';

export const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const emailOn = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
export const passwordOn = () => !!PASSWORD;

// ------------------------------------------------------------------ helpers
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const isHttps = (req) => req.headers['x-forwarded-proto'] === 'https' || (process.env.PUBLIC_URL || '').startsWith('https://') && publicOrigin(req).startsWith('https://');

/** The address people use to reach the app: PUBLIC_URL, else whatever host this request came in on. */
export function publicOrigin(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

function setCookie(res, req, name, value, maxAge) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (isHttps(req)) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
}

function redirect(res, to) { res.writeHead(303, { Location: to }); res.end(); }

function startSession(req, res, user, to = '/') {
  const s = sessions.create(user.id, req.headers['user-agent']);
  setCookie(res, req, COOKIE, s.token, s.maxAge);
  setCookie(res, req, 'mp_auth', '', 0); // drop the old single-password cookie
  users.update(user.id, { last_seen: Date.now() });
  redirect(res, to);
}

// Simple in-memory rate limit: at most `max` hits per `windowMs` per key.
const hits = new Map();
export function limited(key, max, windowMs) {
  const t = Date.now();
  const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
  list.push(t);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || t - v[v.length - 1] > windowMs) hits.delete(k);
  return list.length > max;
}
// Only trust X-Forwarded-For from a proxy on this computer (Tailscale Funnel/Serve); anyone else could fake it.
const fromLocalProxy = (req) => /^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(req.socket.remoteAddress || '');
const ip = (req) => (fromLocalProxy(req) && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress || '?';

// ------------------------------------------------------------------ who is this?
const legacyToken = () => createHmac('sha256', PASSWORD).update('meal-planner-auth-v1').digest('hex');

/** The signed-in user for this request, or null. Upgrades the old password cookie to an owner session. */
export function currentUser(req, res) {
  const c = cookies(req);
  const u = sessions.user(c[COOKIE]);
  if (u) return u;
  if (PASSWORD && c.mp_auth && /^[a-f0-9]{64}$/.test(c.mp_auth)) {
    const a = Buffer.from(c.mp_auth); const b = Buffer.from(legacyToken());
    const owner = users.admin();
    if (owner && a.length === b.length && timingSafeEqual(a, b)) {
      const s = sessions.create(owner.id, req.headers['user-agent']);
      setCookie(res, req, COOKIE, s.token, s.maxAge);
      return owner;
    }
  }
  return null;
}

/** Blocks cross-site form posts / fetches (another site can't act as you). */
export function sameOrigin(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin form posts from older browsers, curl, Shortcuts
  try { return new URL(origin).host === (req.headers['x-forwarded-host'] || req.headers.host); } catch { return false; }
}

// ------------------------------------------------------------------ pages
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)} · ${esc(APP_NAME)}</title>
<meta name="theme-color" content="#ebe3d3"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<style>:root{color-scheme:light dark;--serif:"New York",ui-serif,"Iowan Old Style",Palatino,Georgia,serif}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#ebe3d3;color:#2e2820;-webkit-font-smoothing:antialiased;
background-image:radial-gradient(900px 500px at 10% -10%,rgba(168,119,47,.16),transparent 60%),radial-gradient(800px 500px at 110% 110%,rgba(86,101,63,.16),transparent 60%)}
.box{background:#f6f0e4;border:1px solid #dbcfb8;border-radius:22px;padding:34px 30px 28px;width:min(380px,calc(100vw - 32px));display:grid;gap:14px;box-shadow:0 20px 50px -24px rgba(60,45,20,.35);text-align:center;margin:24px 0}
.mark{width:52px;height:52px;margin:0 auto 6px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 35% 30%,#75835a,#56653f);box-shadow:0 0 0 3px #f6f0e4,0 0 0 5px #a8772f;color:#f5efe2;font:italic 600 26px var(--serif)}
h1{margin:0;font:600 26px/1.2 var(--serif);letter-spacing:-.01em}h1 em{font-weight:400;color:#7b6e5c}
p{margin:0;color:#7b6e5c;font:italic 15px/1.5 var(--serif)}form{display:grid;gap:10px;margin:0}
input,button,.btn{font:inherit;padding:13px 16px;border-radius:999px;border:1px solid #c6b596;background:#f6f0e4;color:inherit;text-align:center;text-decoration:none;display:block}
input:focus{outline:none;border-color:#56653f;box-shadow:0 0 0 3px #dfe2cb}
button,.btn.primary{background:#56653f;color:#f5efe2;border:0;font-weight:600;cursor:pointer;box-shadow:0 8px 18px -8px rgba(86,101,63,.75)}
.btn.google{background:#fff;color:#2e2820;border:1px solid #c6b596;font-weight:600;box-shadow:none}
.or{display:flex;align-items:center;gap:10px;color:#9a8d78;font-size:12px;text-transform:uppercase;letter-spacing:.12em}.or::before,.or::after{content:"";flex:1;height:1px;background:#dbcfb8}
details{font-size:14px;color:#7b6e5c}summary{cursor:pointer;margin-bottom:10px}
.err{color:#983a28;font-size:14px}.ok{color:#56653f;font-size:15px}
@media (prefers-color-scheme:dark){body{background:#1a1914;color:#ece3cf}.box{background:#26241d;border-color:#37332a}input{background:#1a1914;border-color:#4b4538}
.mark,button,.btn.primary{background:#a8b886;color:#1b2112}.btn.google{background:#1a1914;color:#ece3cf;border-color:#4b4538}h1 em,p,details{color:#a99d87}.or::before,.or::after{background:#37332a}}</style></head>
<body><div class="box"><div class="mark">M</div>${body}</div></body></html>`;
}

const g = (invite) => `<a class="btn google" href="/auth/google${invite ? `?invite=${encodeURIComponent(invite)}` : ''}">Continue with Google</a>`;
const emailForm = (invite) => `<form method="post" action="/auth/email"><input type="email" name="email" placeholder="you@example.com" required autocomplete="email">
${invite ? `<input type="hidden" name="invite" value="${esc(invite)}">` : ''}<button>Email me a sign-in link</button></form>`;

export function loginPage({ error = '', notice = '' } = {}) {
  const ways = [googleOn() && g(), emailOn() && emailForm()].filter(Boolean);
  const pw = passwordOn() ? `<form method="post" action="/login"><input type="password" name="password" placeholder="Owner password" autocomplete="current-password"><button>Open</button></form>` : '';
  return page('Sign in', `<h1>${esc(APP_NAME)} <em>at your table</em></h1><p>Welcome back. What's cooking this week?</p>
${notice ? `<div class="ok">${esc(notice)}</div>` : ''}${error ? `<div class="err">${esc(error)}</div>` : ''}
${ways.join('<div class="or">or</div>')}
${pw ? (ways.length ? `<details><summary>Owner sign-in</summary>${pw}</details>` : pw) : ''}
${!ways.length && !pw ? '<p>Ask a member for an invite link to get started.</p>' : '<p style="font-size:13px">New here? Ask a member for an invite link.</p>'}
<p style="font-size:12px"><a href="/privacy" style="color:inherit">Privacy</a></p>`);
}

function joinPage(code, inv, error = '') {
  const ways = [googleOn() && g(code), emailOn() && emailForm(code)].filter(Boolean);
  const from = inv.created_by ? users.get(inv.created_by)?.name : null;
  return page('Join', `<h1>You're invited</h1><p>${from ? `${esc(from)} invited you to` : 'Join'} ${esc(APP_NAME)}: weekly meal plans, grocery lists and TikTok recipes.</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
${ways.join('<div class="or">or</div>')}${ways.length ? '<div class="or">or just</div>' : ''}
<form method="post" action="/join/${encodeURIComponent(code)}"><input name="name" placeholder="Your first name" required maxlength="40" autocomplete="given-name"><button>Join</button></form>
${ways.length ? '<p style="font-size:13px">With just a name, you stay signed in on this device. Add an email later to use other devices.</p>' : ''}`);
}

// Plain-language privacy notice. Set PRIVACY_CONTACT (an email) and review it with a lawyer before advertising.
function privacyPage() {
  const contact = process.env.PRIVACY_CONTACT ? `<a href="mailto:${esc(process.env.PRIVACY_CONTACT)}">${esc(process.env.PRIVACY_CONTACT)}</a>` : 'the person who invited you';
  return page('Privacy', `<h1>Privacy</h1><div style="text-align:left;font-size:14.5px;line-height:1.6;display:grid;gap:10px">
<p style="font-style:normal">Last updated ${new Date().toISOString().slice(0, 10)}.</p>
<div><b>What we keep.</b> Your name and, if you use them, your email or Google account; the targets, budget and meal plan you set; recipes you save or import; prices you enter or scan; and the TikTok links or videos you import (videos are deleted once the recipe is made).</div>
<div><b>Health details stay out of advertising.</b> Calorie and macro targets and anything else about your health are used only to build your plan. They are never used for ads or shared.</div>
<div><b>Personalized ads are opt-in.</b> Only if you say yes, we record what you do in the app (for example: budgets, store chains, kinds of recipes you save, recipe creators you import from) to choose ads and offers that fit. You can change your answer any time in your account menu; saying no deletes what was recorded. We do not sell your personal information.</div>
<div><b>Your choices.</b> Download everything we have about you, or delete your account and all its data, from the account menu. Questions: ${contact}.</div>
<div><b>Where it lives.</b> On the app owner's own computer, with daily backups kept for 14 days.</div></div>
<a class="btn" href="/">Back to the app</a>`);
}

// ------------------------------------------------------------------ email
async function sendEmail(to, subject, html) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!r.ok) throw new Error(`Email failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

// ------------------------------------------------------------------ routes
async function form(req, readBody) { return new URLSearchParams((await readBody(req, 8192)).toString()); }
const HTML = 'text/html; charset=utf-8';

/** Handles the sign-in routes. Returns true if it answered the request. */
export async function handleAuth(req, res, url, { send, readBody }) {
  const p = url.pathname;

  if (p === '/login' && req.method === 'GET') { send(res, 200, loginPage(), HTML); return true; }
  if (p === '/privacy' && req.method === 'GET') { send(res, 200, privacyPage(), HTML); return true; }

  if (p === '/login' && req.method === 'POST') {
    if (limited('pw:' + ip(req), 10, 15 * 60e3)) { send(res, 429, loginPage({ error: 'Too many tries. Wait 15 minutes.' }), HTML); return true; }
    const given = Buffer.from((await form(req, readBody)).get('password') || '');
    const want = Buffer.from(PASSWORD);
    const owner = users.admin();
    if (PASSWORD && owner && given.length === want.length && timingSafeEqual(given, want)) { startSession(req, res, owner); return true; }
    send(res, 401, loginPage({ error: 'Wrong password' }), HTML); return true;
  }

  if (p === '/logout' && req.method === 'POST') {
    sessions.remove(cookies(req)[COOKIE]);
    setCookie(res, req, COOKIE, '', 0);
    redirect(res, '/login'); return true;
  }

  // ---- invite links
  const join = p.match(/^\/join\/([\w-]{8,40})$/);
  if (join) {
    const code = join[1];
    const inv = invites.valid(code);
    if (!inv) { send(res, 410, page('Invite', '<h1>Invite expired</h1><p>This invite link has been used or has expired. Ask for a new one.</p><a class="btn" href="/login">Sign in</a>'), HTML); return true; }
    if (req.method === 'GET') {
      const me = currentUser(req, res);
      if (me) { redirect(res, '/'); return true; } // already a member
      send(res, 200, joinPage(code, inv), HTML); return true;
    }
    if (req.method === 'POST') {
      if (limited('join:' + ip(req), 10, 60 * 60e3)) { send(res, 429, joinPage(code, inv, 'Too many tries. Wait a bit.'), HTML); return true; }
      const name = ((await form(req, readBody)).get('name') || '').trim();
      if (!name) { send(res, 400, joinPage(code, inv, 'Enter your name'), HTML); return true; }
      const user = users.create({ name, invitedBy: inv.created_by });
      invites.use(inv.code_hash);
      startSession(req, res, user, '/?welcome=1'); return true;
    }
  }

  // ---- one-time sign-in link (email, or a direct link for one account)
  if (p === '/auth/link' && req.method === 'GET') {
    const row = loginTokens.consume(url.searchParams.get('t') || '');
    if (!row) { send(res, 410, loginPage({ error: 'That sign-in link has expired or was already used. Request a new one.' }), HTML); return true; }
    if (row.user_id) { const u = users.get(row.user_id); if (u) { startSession(req, res, u); return true; } }
    let user = users.byEmail(row.email);
    if (!user) {
      const inv = row.invite_code_hash ? invites.validByHash(row.invite_code_hash) : null;
      if (!inv && !SIGNUP_OPEN) { send(res, 403, loginPage({ error: 'No account for that email. Ask a member for an invite link.' }), HTML); return true; }
      user = users.create({ name: row.email.split('@')[0], email: row.email, invitedBy: inv?.created_by || null });
      if (inv) invites.use(inv.code_hash);
    }
    startSession(req, res, user); return true;
  }

  if (p === '/auth/email' && req.method === 'POST') {
    if (!emailOn()) { send(res, 404, loginPage({ error: 'Email sign-in is not set up.' }), HTML); return true; }
    const f = await form(req, readBody);
    const email = (f.get('email') || '').trim().toLowerCase();
    const invite = f.get('invite') || '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { send(res, 400, loginPage({ error: 'Enter a valid email' }), HTML); return true; }
    if (limited('email:' + ip(req), 5, 60 * 60e3) || limited('email:' + email, 3, 60 * 60e3)) { send(res, 429, loginPage({ error: 'Too many emails. Try again in an hour.' }), HTML); return true; }
    const inv = invites.valid(invite);
    // Only send a link if it can lead to an account; the reply is the same either way.
    if (users.byEmail(email) || inv || SIGNUP_OPEN) {
      const t = loginTokens.create(email, inv?.code_hash || null);
      const link = `${publicOrigin(req)}/auth/link?t=${t}`;
      await sendEmail(email, `Your ${APP_NAME} sign-in link`,
        `<p>Tap to sign in to ${esc(APP_NAME)}:</p><p><a href="${link}">Sign in</a></p><p style="color:#777">This link works once, for 20 minutes. If you didn't ask for it, ignore this email.</p>`);
    }
    send(res, 200, loginPage({ notice: `If ${email} can sign in, a link is on its way. Check your inbox.` }), HTML); return true;
  }

  // ---- Google
  if (p === '/auth/google' && req.method === 'GET') {
    if (!googleOn()) { send(res, 404, loginPage({ error: 'Google sign-in is not set up.' }), HTML); return true; }
    const st = token(16);
    setCookie(res, req, 'mp_oauth', JSON.stringify({ st, invite: url.searchParams.get('invite') || '' }), 600);
    const q = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${publicOrigin(req)}/auth/google/callback`,
      response_type: 'code', scope: 'openid email profile', state: st, prompt: 'select_account',
    });
    redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${q}`); return true;
  }

  if (p === '/auth/google/callback' && req.method === 'GET') {
    let saved = {};
    try { saved = JSON.parse(cookies(req).mp_oauth || '{}'); } catch { /* bad cookie */ }
    setCookie(res, req, 'mp_oauth', '', 0);
    if (!saved.st || saved.st !== url.searchParams.get('state') || !url.searchParams.get('code')) {
      send(res, 400, loginPage({ error: 'Google sign-in was cancelled or expired. Try again.' }), HTML); return true;
    }
    const tok = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: url.searchParams.get('code'), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${publicOrigin(req)}/auth/google/callback`, grant_type: 'authorization_code',
      }),
    }).then((r) => r.json());
    if (!tok.access_token) { send(res, 400, loginPage({ error: 'Google sign-in failed. Try again.' }), HTML); return true; }
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
    if (!info.sub) { send(res, 400, loginPage({ error: 'Google sign-in failed. Try again.' }), HTML); return true; }
    let user = users.byGoogle(info.sub);
    if (!user && info.email && info.email_verified) {
      user = users.byEmail(info.email);
      if (user) users.update(user.id, { google_sub: info.sub });
    }
    if (!user) {
      const inv = invites.valid(saved.invite);
      if (!inv && !SIGNUP_OPEN) { send(res, 403, loginPage({ error: 'No account for that Google login. Ask a member for an invite link.' }), HTML); return true; }
      user = users.create({ name: info.given_name || info.name || 'Friend', email: info.email_verified ? info.email : null, googleSub: info.sub, invitedBy: inv?.created_by || null });
      if (inv) invites.use(inv.code_hash);
    }
    startSession(req, res, user); return true;
  }

  return false;
}
