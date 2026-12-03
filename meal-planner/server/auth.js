// Accounts and sign-in.
//
//   Invite links   /join/<code>         always on; a member shares the link, the friend picks a name (or uses Google/email)
//   Email links    POST /auth/email     on when Gmail (GMAIL_USER + GMAIL_APP_PASSWORD) or Resend (RESEND_API_KEY + EMAIL_FROM) is set
//   Google         /auth/google         on when GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET are set (needs PUBLIC_URL over https)
//                  + One Tap: on the sign-in and invite pages Google offers "Continue as …" by itself, and signs
//                    returning members straight in (POST /auth/google/onetap with Google's signed ID token)
//   Owner password POST /login          on when APP_PASSWORD is set; signs into the owner (admin) account
//
// New accounts need an invite unless SIGNUP=open. Sessions are random tokens in an
// HttpOnly cookie, stored hashed in the database, valid 90 days.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { users, sessions, invites, loginTokens, token, activity, settings, SETTING_KEYS } from './db.js';
import { gmailOn, sendGmail } from './mail.js';
import { joinFromInvite } from './tables.js';

// The staging copy sets COOKIE_NAME so signing in there doesn't sign you out of the live app (cookies ignore the port).
const cookieName = () => process.env.COOKIE_NAME || 'mp_sess';
const PASSWORD = process.env.APP_PASSWORD || '';
const SIGNUP_OPEN = process.env.SIGNUP === 'open';
const APP_NAME = process.env.APP_NAME || 'Meal Planner';

export const googleOn = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const emailOn = () => gmailOn() || !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
/** Bump this when the Terms change; everyone is asked to accept the new version once. */
export const TERMS_VERSION = '2026-12-01.2'; // .2: personalized offers on by default
export const ORDER_TERMS_VERSION = '2026-12-02.1'; // ordering, delivery and the cart filler: accepted separately, before first use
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

function createSession(req, res, user) {
  const s = sessions.create(user.id, req.headers['user-agent']);
  activity.add(user.id, 'sign_in');
  setCookie(res, req, cookieName(), s.token, s.maxAge);
  setCookie(res, req, 'mp_auth', '', 0); // drop the old single-password cookie
  users.update(user.id, { last_seen: Date.now() });
}
function startSession(req, res, user, to = '/') {
  createSession(req, res, user);
  // A TikTok was shared to the planner while signed out (rememberShare): carry on with it now.
  const shared = cookies(req).mp_share;
  if (shared && to === '/') { setCookie(res, req, 'mp_share', '', 0); to = '/share' + (shared.startsWith('?') ? shared : ''); }
  redirect(res, to);
}
/** Keep a /share query (the TikTok link) for 30 minutes while the member signs in. */
export function rememberShare(req, res, search) {
  if (search && search.length < 2000) setCookie(res, req, 'mp_share', search, 1800);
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
  const u = sessions.user(c[cookieName()]);
  if (u) return u;
  if (PASSWORD && c.mp_auth && /^[a-f0-9]{64}$/.test(c.mp_auth)) {
    const a = Buffer.from(c.mp_auth); const b = Buffer.from(legacyToken());
    const owner = users.admin();
    if (owner && a.length === b.length && timingSafeEqual(a, b)) {
      const s = sessions.create(owner.id, req.headers['user-agent']);
      setCookie(res, req, cookieName(), s.token, s.maxAge);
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
  // Atlas design system, onboarding recipe: grainy sky with one glowing orb, then a flat panel with one primary pill.
  return `<!doctype html><html lang="en" data-palette="almanac"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>${esc(title)} · ${esc(APP_NAME)}</title>
<script>(function(){var m=matchMedia('(prefers-color-scheme: dark)');function s(){document.documentElement.dataset.palette=m.matches?'almanac-night':'almanac'}s();m.addEventListener('change',s)})()</script>
<meta name="theme-color" content="#FDF4DA"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/atlas/tokens.css"><link rel="stylesheet" href="/atlas/atlas-ui.css">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px}
.box{width:min(400px,100%);overflow:hidden;border-radius:var(--r-xl);background:var(--c-surface);box-shadow:var(--shadow-2);border:1px solid var(--c-border)}
.sky{height:190px;position:relative;overflow:hidden}.sky .a-orb{position:absolute;width:190px;left:50%;top:34px;margin-left:-95px}
.panel{padding:28px 24px 26px;display:grid;gap:14px;text-align:center}
h1{margin:0;font:600 var(--fs-title1)/1.1 var(--font-sans);letter-spacing:var(--ls-title1)}h1 em{font-style:normal;font-weight:300;color:var(--c-muted)}
p{margin:0;color:var(--c-muted);font-size:var(--fs-bodySm);line-height:1.5}form{display:grid;gap:10px;margin:0}
input{font:inherit;font-size:16px;min-height:52px;padding:0 18px;border-radius:999px;border:1px solid transparent;background:var(--c-surface-2);color:var(--c-text);text-align:center}
input:focus{outline:none;border-color:var(--c-accent);background:var(--c-surface)}
button,.btn{font:600 16px/1 var(--font-sans);gap:10px;min-height:52px;padding:0 24px;border-radius:999px;border:0;cursor:pointer;text-decoration:none;display:flex;align-items:center;justify-content:center;background:var(--c-inverse);color:var(--c-on-inverse)}
button:active,.btn:active{transform:scale(.97)}
.btn.google{background:transparent;color:var(--c-text);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c-text) 25%,transparent)}
.or{display:flex;align-items:center;gap:10px}.or::before,.or::after{content:"";flex:1;height:1px;background:var(--c-border)}
details{font-size:14px;color:var(--c-muted)}summary{cursor:pointer;margin-bottom:10px}
.just-name{font-size:13px;display:grid;gap:10px}.just-name summary{list-style:none;margin:2px 0 0;text-decoration:underline;text-underline-offset:3px}.just-name summary::-webkit-details-marker{display:none}.just-name[open] summary{margin-bottom:0}.just-name p{font-size:12.5px}
.err{color:var(--c-danger);font-size:14px}.ok{color:var(--c-success);font-size:15px}a{color:inherit}</style></head>
<body class="a-app"><div class="box"><div class="sky a-sky a-grain" aria-hidden="true"><div class="a-orb a-orb--blob"></div></div><div class="panel"><span class="a-label">Meal planner</span>${body}</div></div></body></html>`;
}

const G_MARK = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
const g = (invite) => `<a class="btn google" href="/auth/google${invite ? `?invite=${encodeURIComponent(invite)}` : ''}">${G_MARK}<span>Continue with Google</span></a>`;
/** Google One Tap: Google shows "Continue as …" by itself; returning members are signed in without a tap
 *  (auto_select), except right after signing out. The token goes to our server from this page, same-origin. */
function oneTap({ invite = '', auto = true } = {}) {
  if (!googleOn()) return '';
  return `<div id="g_id_onload" data-client_id="${esc(process.env.GOOGLE_CLIENT_ID)}" data-callback="mpGoogleOneTap" data-auto_select="${auto}"
  data-cancel_on_tap_outside="false" data-context="${invite ? 'signup' : 'signin'}" data-itp_support="true" data-use_fedcm_for_prompt="true"></div>
<script>
${auto ? '' : 'window.onGoogleLibraryLoad = function () { google.accounts.id.disableAutoSelect(); };'}
function mpGoogleOneTap(r) {
  fetch('/auth/google/onetap', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ credential: r.credential, invite: ${JSON.stringify(invite)} }) })
    .then(function (x) { return x.json(); })
    .then(function (d) { if (d.to) location.href = d.to; else { var e = document.querySelector('.err') || document.createElement('div'); e.className = 'err'; e.textContent = d.error || 'Google sign-in failed.'; document.querySelector('.panel h1').after(e); } });
}
</script><script src="https://accounts.google.com/gsi/client" async></script>`;
}
const agree = '<p style="font-size:12px">By continuing you agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy notice</a>. This app is not health advice.</p>';
const emailForm = (invite) => `<form method="post" action="/auth/email"><input type="email" name="email" placeholder="you@example.com" required autocomplete="email">
${invite ? `<input type="hidden" name="invite" value="${esc(invite)}">` : ''}<button>Email me a sign-in link</button></form>`;

export function loginPage({ error = '', notice = '', signedOut = false } = {}) {
  const ways = [googleOn() && g(), emailOn() && emailForm()].filter(Boolean);
  const pw = passwordOn() ? `<form method="post" action="/login"><input type="password" name="password" placeholder="Owner password" autocomplete="current-password"><button>Open</button></form>` : '';
  return page('Sign in', `<h1>${esc(APP_NAME)} <em>at your table</em></h1><p>Welcome back. What's cooking this week?</p>
${notice ? `<div class="ok">${esc(notice)}</div>` : ''}${error ? `<div class="err">${esc(error)}</div>` : ''}
${ways.join('<div class="or a-label">or</div>')}
${pw ? (ways.length ? `<details><summary>Owner sign-in</summary>${pw}</details>` : pw) : ''}
${!ways.length && !pw ? '<p>Ask a member for an invite link to get started.</p>' : '<p style="font-size:13px">New here? Ask a member for an invite link.</p>'}
${agree}${oneTap({ auto: !signedOut })}`);
}

const nameForm = (code) => `<form method="post" action="/join/${encodeURIComponent(code)}"><input name="name" placeholder="Your first name" required maxlength="40" autocomplete="given-name"><button>Join</button></form>`;
function joinPage(code, inv, error = '') {
  const ways = [googleOn() && g(code), emailOn() && emailForm(code)].filter(Boolean);
  const from = inv.created_by ? users.get(inv.created_by)?.name : null;
  const intro = inv.table_id
    ? `${esc(from || 'Someone')} invited you to their Table on ${esc(APP_NAME)}: you'll share their weekly plan and recipe book${inv.table_role === 'kid' ? ' (view only: see the week and log what you eat)' : ''}.`
    : `${from ? `${esc(from)} invited you to` : 'Join'} ${esc(APP_NAME)}: weekly meal plans, grocery lists and TikTok recipes.`;
  return page('Join', `<h1>You're invited</h1><p>${intro}</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
${ways.join('<div class="or a-label">or</div>')}
${ways.length ? `<details class="just-name"${error ? ' open' : ''}><summary>Continue with just a name</summary>${nameForm(code)}
<p>You'll stay signed in on this device only. Add an email or Google from your account later to use other devices.</p></details>` : nameForm(code)}
${agree}${oneTap({ invite: code })}`);
}

/** For someone already signed in who opens a Table invite. */
function joinTablePage(code, inv, me, error = '') {
  const head = users.get(inv.table_id)?.name || 'their';
  const kid = inv.table_role === 'kid';
  return page('Join a Table', `<h1>Join ${esc(head)}'s Table</h1>
<p>You'll share ${esc(head)}'s weekly plan and recipe book${kid ? ' as a view-only member: you can see the week and log what you eat' : ' as a partner: you can both change the week, add recipes and order groceries'}. ${esc(head)} can change what you can do.</p>
<p style="font-size:13px">Signed in as ${esc(me.name)}. Your own plan and recipes stay saved, out of sight, and come back if you leave the Table.</p>
${error ? `<div class="err">${esc(error)}</div>` : ''}
<form method="post" action="/join/${encodeURIComponent(code)}"><button>Join the Table</button></form>
<a class="btn" href="/" style="background:transparent;color:inherit">Not now</a>`);
}

// Plain-language privacy notice. Set PRIVACY_CONTACT (an email) and review it with a lawyer before advertising.
function privacyPage() {
  const contact = process.env.PRIVACY_CONTACT ? `<a href="mailto:${esc(process.env.PRIVACY_CONTACT)}">${esc(process.env.PRIVACY_CONTACT)}</a>` : 'the person who invited you';
  return page('Privacy', `<h1>Privacy</h1><div style="text-align:left;font-size:14.5px;line-height:1.6;display:grid;gap:10px">
<p style="font-style:normal">Last updated ${new Date().toISOString().slice(0, 10)}.</p>
<div><b>What we keep.</b> Your name and, if you use them, your email or Google account; the targets, budget and meal plan you set; recipes you save or import; prices you enter or scan; and the TikTok links or videos you import (videos are deleted once the recipe is made).</div>
<div><b>Camera.</b> Barcodes you scan are looked up on Open Food Facts; only the barcode number is sent. Photos of meals and menus are read by the AI running on this app's own computer, are never sent to another company, and are not kept after the answer comes back. What you choose to log or save is kept like anything else you enter.</div>
<div><b>If you track your progress.</b> Meals you mark as eaten, your weight, and what you spent on groceries are kept only so you can see your own progress. The app owner's dashboard shows counts (for example, how many members log meals), never your meals, weight or spending on their own.</div>
<div><b>How the app is used.</b> To keep it working well, we note which features each account uses and when (for example "built a plan" or "imported a recipe"). This never includes health details or what you eat, and it is not used for ads if you turn personalized offers off.</div>
<div><b>Health details stay out of advertising.</b> Calorie and macro targets, meals you log, your weight and anything else about your health are used only for your plan and progress. They are never used for ads or shared.</div>
<div><b>Personalized offers are on unless you turn them off.</b> While they are on, we record what you do in the app (for example: budgets, store chains, kinds of recipes you save, recipe creators you import from) to choose ads and offers that fit. You can turn them off any time in your account menu, and turning them off deletes what was recorded. If your browser sends a Global Privacy Control signal, they start off. We do not sell your personal information.</div>
<div><b>Your choices.</b> Download everything we have about you, or delete your account and all its data, from the account menu. Questions: ${contact}.</div>
<div><b>Where it lives.</b> On the app owner's own computer, with daily backups kept for 14 days.</div></div>
<a class="btn" href="/">Back to the app</a>`);
}

// Plain-language Terms of use with the health disclaimer. Review with a lawyer before advertising or charging.
function termsPage() {
  const contact = process.env.PRIVACY_CONTACT ? `<a href="mailto:${esc(process.env.PRIVACY_CONTACT)}">${esc(process.env.PRIVACY_CONTACT)}</a>` : 'the person who invited you';
  return page('Terms', `<h1>Terms of use</h1><div style="text-align:left;font-size:14.5px;line-height:1.6;display:grid;gap:10px">
<p style="font-style:normal">Version ${TERMS_VERSION}.</p>
<div><b>Not health advice.</b> ${esc(APP_NAME)} is a planning tool, not medical, nutrition or dietary advice, and it does not replace a doctor or registered dietitian. Calorie and macro targets, portions and meal plans are general estimates, not a prescription. Talk to a qualified professional before changing how you eat, especially if you are pregnant or breastfeeding, under 18, have a medical condition or a history of disordered eating, or take medication.</div>
<div><b>Numbers can be wrong.</b> Nutrition, portion sizes, prices and store availability are estimates from public data, stores' websites, receipts and AI, and can be inaccurate or out of date. Recipes imported from videos or written by the AI chef are summaries that may miss steps or ingredients.</div>
<div><b>Food safety and allergies.</b> Always check ingredient labels for allergens, cook food to safe temperatures, and use your own judgement. The app cannot know about every allergy or intolerance.</div>
<div><b>Your account.</b> Keep your sign-in links to yourself. You are responsible for what you add, such as recipes and links, and for having the right to share them. Don't misuse the app, try to break it, or use it to harm others.</div>
<div><b>Offers.</b> Personalized offers are on by default and you can turn them off any time in your account menu. See the <a href="/privacy">Privacy notice</a> for what that uses.</div>
<div><b>No warranty.</b> The app is provided free and as is, without guarantees. It may change, have downtime or be shut down. To the extent the law allows, the app's owner isn't liable for losses from using it.</div>
<div><b>Changes.</b> If these terms change, you'll be asked to accept the new version. Questions: ${contact}.</div></div>
<a class="btn" href="/">Back to the app</a>`);
}

// Extra terms for ordering and delivery, and above all the "Fill my cart" bookmark, which runs on other companies'
// websites. Accepted separately, before any of it is used. Plain language; have a lawyer review before charging.
export function orderTermsBody() {
  return `<p style="font-style:normal">Version ${ORDER_TERMS_VERSION}. These add to the main <a href="/terms">Terms of use</a>.</p>
<div><b>Stores are separate companies.</b> Ordering, pickup and delivery happen on stores' and delivery services' own websites and apps (for example Walmart, Kroger, Harris Teeter, Food Lion, Aldi, Costco, Instacart, DoorDash and Uber Eats). ${esc(APP_NAME)} is not affiliated with or endorsed by any of them, is not a party to your order, and does not handle payment, delivery, refunds, substitutions or fees. Their own terms, prices and policies apply.</div>
<div><b>Check before you pay.</b> Matches, quantities, prices and availability can be wrong. You are responsible for reviewing your cart and everything you buy before checking out.</div>
<div><b>The "Fill my cart" bookmark is your own tool, used at your own risk.</b> It is a small script that you choose to install and run in your own web browser, on a store's website, while you are signed in to your own account there. It uses that website's own internal, unofficial requests to search and add items, as if you were tapping the buttons yourself. The stores have not approved it, and using automated tools may be against a store's terms of use. You decide whether to use it, and you alone are responsible for following each store's terms and for anything that happens to your store accounts, orders or payments, including an account being limited or closed.</div>
<div><b>It can stop working at any time.</b> Stores change their websites without notice. The bookmark may add the wrong item or amount, miss items, or fail. It never checks out, never sees your store password or payment details, and sends nothing from the store back to ${esc(APP_NAME)}.</div>
<div><b>No warranty, limited liability.</b> Ordering features and the bookmark are provided free and as is. To the fullest extent the law allows, the app's owner is not liable for any loss, charge, account action or other harm from using them, and you agree to hold the owner harmless from claims arising from your use of them.</div>
<div><b>Stopping.</b> You can stop using these features at any time by deleting the bookmark. The owner may change or remove them at any time. If these terms change, you'll be asked to accept the new version.</div>`;
}
function orderTermsPage() {
  return page('Ordering terms', `<h1>Ordering &amp; cart filler terms</h1><div style="text-align:left;font-size:14.5px;line-height:1.6;display:grid;gap:10px">${orderTermsBody()}</div><a class="btn" href="/">Back to the app</a>`);
}

// Owner-only page to turn on Gmail email links and Google sign-in by pasting keys (saved in the database).
function setupPage(req, { notice = '', error = '' } = {}) {
  const on = (k) => !!process.env[k];
  const fromEnvFile = (k) => on(k) && !settings.get(k);
  const status = (ok) => `<span style="font:600 11px var(--font-mono);letter-spacing:.1em;padding:4px 8px;border-radius:99px;border:1px solid currentColor;color:${ok ? 'var(--c-success)' : 'var(--c-muted)'}">${ok ? 'ON' : 'OFF'}</span>`;
  const redirectUri = `${publicOrigin(req)}/auth/google/callback`;
  const field = (k, label, type = 'text', placeholder = '') => `<label style="display:grid;gap:6px;text-align:left"><span class="a-label">${label}${on(k) ? ' · saved' : ''}</span>
    <input name="${k}" type="${type}" autocomplete="off" placeholder="${on(k) ? (type === 'password' ? '•••••••• (leave blank to keep)' : esc(process.env[k])) : esc(placeholder)}" ${fromEnvFile(k) ? 'disabled title="Set in .env"' : ''}></label>`;
  return page('Sign-in setup', `<h1>Sign-in setup</h1><p>Only you, the owner, can see this page.</p>
${notice ? `<div class="ok">${esc(notice)}</div>` : ''}${error ? `<div class="err">${esc(error)}</div>` : ''}
<form method="post" action="/setup" style="text-align:left;gap:14px">
  <div style="display:flex;justify-content:space-between;align-items:center"><b>Email sign-in links (Gmail)</b>${status(gmailOn())}</div>
  <p style="font-size:13px;text-align:left">Turn on 2-Step Verification for your Google account, then make an app password at <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener">myaccount.google.com/apppasswords</a> (name it "Meal Planner") and paste the 16 letters here.</p>
  ${field('GMAIL_USER', 'Gmail address', 'email', 'you@gmail.com')}
  ${field('GMAIL_APP_PASSWORD', 'App password', 'password', 'abcd efgh ijkl mnop')}
  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><b>Continue with Google</b>${status(googleOn())}</div>
  <p style="font-size:13px;text-align:left">In <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Google Cloud → Clients</a>, create an OAuth client (Web application). Add this <b>authorized JavaScript origin</b> (for One Tap):</p>
  <input readonly value="${esc(publicOrigin(req))}" onclick="this.select()" aria-label="JavaScript origin to paste into Google Cloud" style="font:12px var(--font-mono)">
  <p style="font-size:13px;text-align:left">and this <b>authorized redirect URI</b> (for the button), then paste the client's ID and secret here:</p>
  <input readonly value="${esc(redirectUri)}" onclick="this.select()" aria-label="Redirect URI to paste into Google Cloud" style="font:12px var(--font-mono)">
  ${field('GOOGLE_CLIENT_ID', 'Client ID', 'text', '1234-abc.apps.googleusercontent.com')}
  ${field('GOOGLE_CLIENT_SECRET', 'Client secret', 'password', 'GOCSPX-…')}
  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><b>Order on Instacart</b>${status(!!process.env.INSTACART_API_KEY)}</div>
  <p style="font-size:13px;text-align:left">Members can send their grocery list to Instacart and check out for delivery or pickup. Make a key at <a href="https://dashboard.instacart.com" target="_blank" rel="noopener">dashboard.instacart.com</a> → API Keys. A <b>development</b> key works on Instacart's test server; a <b>production</b> key is for real orders.</p>
  ${field('INSTACART_API_KEY', 'Instacart API key', 'password', 'keys.…')}
  <label style="display:grid;gap:6px;text-align:left"><span class="a-label">Key type</span><select name="INSTACART_ENV" style="min-height:52px;border-radius:999px;padding:0 18px;border:0;background:var(--c-surface-2);color:var(--c-text);font:inherit">
    <option value="production" ${process.env.INSTACART_ENV !== 'development' ? 'selected' : ''}>Production (real orders)</option><option value="development" ${process.env.INSTACART_ENV === 'development' ? 'selected' : ''}>Development (testing)</option></select></label>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><b>Kroger prices and pickup carts</b>${status(!!(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET))}</div>
  <p style="font-size:13px;text-align:left">Free keys from <a href="https://developer.kroger.com" target="_blank" rel="noopener">developer.kroger.com</a>: create a Production app with the <b>Cart</b>, <b>Locations</b>, <b>Products</b> and <b>Profile</b> API products (scopes product.compact, cart.basic:write and profile.compact) and this redirect URI. It turns on Kroger-family prices and lets members fill their own Kroger cart for pickup or delivery.</p>
  <input readonly value="${esc(publicOrigin(req))}/auth/kroger/callback" onclick="this.select()" aria-label="Kroger redirect URI" style="font:12px var(--font-mono)">
  ${field('KROGER_CLIENT_ID', 'Kroger client ID', 'text', 'meal-planner-…')}
  ${field('KROGER_CLIENT_SECRET', 'Kroger client secret', 'password', '')}
  <button>Save</button>
</form>
${gmailOn() ? `<form method="post" action="/setup/test-email"><button class="btn google">Send me a test email</button></form>` : ''}
<form method="post" action="/setup" onsubmit="return confirm('Turn off email links and Google sign-in and forget the saved keys?')"><input type="hidden" name="clear" value="1"><button class="btn google">Forget saved keys</button></form>
<a class="btn" href="/">Back to the app</a>`);
}

// ------------------------------------------------------------------ email
async function sendEmail(to, subject, html) {
  if (gmailOn()) return sendGmail({ to, subject, html, fromName: APP_NAME });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html }),
  });
  if (!r.ok) throw new Error(`Email failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
}

/** Emails a link that adds this address to the signed-in account (proving they own it). */
export async function sendAddEmailLink(req, user, email) {
  const link = `${publicOrigin(req)}/auth/link?t=${loginTokens.forUserEmail(user.id, email, 60)}`;
  await sendEmail(email, `Add this email to ${APP_NAME}`,
    `<p>Hi ${esc(user.name)}, tap to add this email to your ${esc(APP_NAME)} account. After that you can sign in on any phone or computer by asking for a link at the sign-in page.</p><p><a href="${link}">Add my email</a></p><p style="color:#777">This link works once, for an hour. If you didn't ask for it, ignore this email.</p>`);
}

/** Checks a One Tap ID token with Google (signature, audience, expiry). Returns its claims, or null. */
async function verifyGoogleIdToken(credential) {
  if (typeof credential !== 'string' || credential.length > 4096 || credential.split('.').length !== 3) return null;
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const t = await r.json();
    const fresh = +t.exp * 1000 > Date.now();
    const fromGoogle = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
    if (t.aud !== process.env.GOOGLE_CLIENT_ID || !fromGoogle || !fresh || !t.sub) return null;
    return { sub: t.sub, email: t.email, email_verified: t.email_verified === true || t.email_verified === 'true', given_name: t.given_name, name: t.name };
  } catch { return null; }
}

/** The account for a Google identity: by Google ID, then by verified email, else a new one if there's an invite. */
function googleAccount(info, invite) {
  let user = users.byGoogle(info.sub);
  if (!user && info.email && info.email_verified) {
    user = users.byEmail(info.email);
    if (user) users.update(user.id, { google_sub: info.sub });
  }
  if (user) return { user };
  const inv = invites.valid(invite);
  if (!inv && !SIGNUP_OPEN) return { error: 'No account for that Google login yet. Ask a member for an invite link.' };
  user = users.create({ name: info.given_name || info.name || 'Friend', email: info.email_verified ? info.email : null, googleSub: info.sub, invitedBy: inv?.created_by || null });
  activity.add(user.id, 'signup');
  if (inv) { invites.use(inv.code_hash); if (inv.table_id && !joinFromInvite(user, inv)) activity.add(user.id, 'table_joined'); }
  return { user, isNew: true };
}

// ------------------------------------------------------------------ routes
async function form(req, readBody) { return new URLSearchParams((await readBody(req, 8192)).toString()); }
const HTML = 'text/html; charset=utf-8';

/** Handles the sign-in routes. Returns true if it answered the request. */
export async function handleAuth(req, res, url, { send, readBody }) {
  const p = url.pathname;

  if (p === '/login' && req.method === 'GET') { send(res, 200, loginPage({ signedOut: url.searchParams.has('out') }), HTML); return true; }
  if (p === '/privacy' && req.method === 'GET') { send(res, 200, privacyPage(), HTML); return true; }
  if (p === '/terms' && req.method === 'GET') { send(res, 200, termsPage(), HTML); return true; }
  if (p === '/terms/ordering' && req.method === 'GET') { send(res, 200, orderTermsPage(), HTML); return true; }

  if (p === '/setup' || p === '/setup/test-email') {
    const me = currentUser(req, res);
    if (!me) { redirect(res, '/login'); return true; }
    if (!me.is_admin) { send(res, 403, page('Setup', '<h1>Owner only</h1><p>Only the app owner can change sign-in settings.</p><a class="btn" href="/">Back to the app</a>'), HTML); return true; }
    if (req.method === 'GET') { send(res, 200, setupPage(req), HTML); return true; }
    if (p === '/setup/test-email' && req.method === 'POST') {
      try {
        await sendEmail(process.env.GMAIL_USER, `${APP_NAME}: test email`, `<p>Email sign-in links are working. Friends can now add their email and sign in on any device.</p>`);
        send(res, 200, setupPage(req, { notice: `Sent a test email to ${process.env.GMAIL_USER}. Check your inbox.` }), HTML);
      } catch (e) { send(res, 200, setupPage(req, { error: e.message }), HTML); }
      return true;
    }
    if (p === '/setup' && req.method === 'POST') {
      const f = await form(req, readBody);
      if (f.get('clear') === '1') { for (const k of SETTING_KEYS) if (settings.get(k)) settings.set(k, ''); send(res, 200, setupPage(req, { notice: 'Saved keys removed.' }), HTML); return true; }
      for (const k of SETTING_KEYS) {
        const v = (f.get(k) || '').trim();
        if (v && !(process.env[k] && !settings.get(k)) && !(k === 'INSTACART_ENV' && !['production', 'development'].includes(v))) settings.set(k, v); // blank = keep; values from .env stay put
      }
      if (process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_CLIENT_SECRET === process.env.GOOGLE_CLIENT_ID) {
        settings.set('GOOGLE_CLIENT_SECRET', '');
        send(res, 200, setupPage(req, { error: 'That is the Client ID, not the secret. The Client secret starts with GOCSPX-. In Google Cloud → Clients → Meal Planner web, add a secret and paste it here.' }), HTML); return true;
      }
      if (process.env.GMAIL_USER && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(process.env.GMAIL_USER)) { settings.set('GMAIL_USER', ''); send(res, 200, setupPage(req, { error: 'That Gmail address does not look right.' }), HTML); return true; }
      activity.add(me.id, 'setup_saved');
      send(res, 200, setupPage(req, { notice: `Saved. Email links are ${gmailOn() ? 'on' : 'off'}, Google sign-in is ${googleOn() ? 'on' : 'off'}.` }), HTML); return true;
    }
  }

  if (p === '/login' && req.method === 'POST') {
    if (limited('pw:' + ip(req), 10, 15 * 60e3)) { send(res, 429, loginPage({ error: 'Too many tries. Wait 15 minutes.' }), HTML); return true; }
    const given = Buffer.from((await form(req, readBody)).get('password') || '');
    const want = Buffer.from(PASSWORD);
    const owner = users.admin();
    if (PASSWORD && owner && given.length === want.length && timingSafeEqual(given, want)) { startSession(req, res, owner); return true; }
    send(res, 401, loginPage({ error: 'Wrong password' }), HTML); return true;
  }

  if (p === '/logout' && req.method === 'POST') {
    sessions.remove(cookies(req)[cookieName()]);
    setCookie(res, req, cookieName(), '', 0);
    redirect(res, '/login?out=1'); return true; // ?out: One Tap must not sign straight back in
  }

  // ---- invite links
  const join = p.match(/^\/join\/([\w-]{8,40})$/);
  if (join) {
    const code = join[1];
    const inv = invites.valid(code);
    if (!inv) { send(res, 410, page('Invite', '<h1>Invite expired</h1><p>This invite link has been used or has expired. Ask for a new one.</p><a class="btn" href="/login">Sign in</a>'), HTML); return true; }
    const me = currentUser(req, res);
    if (req.method === 'GET') {
      if (me && inv.table_id) { send(res, 200, joinTablePage(code, inv, me), HTML); return true; } // a member joining someone's Table
      if (me) { redirect(res, '/'); return true; } // already a member
      send(res, 200, joinPage(code, inv), HTML); return true;
    }
    if (req.method === 'POST' && me) {
      if (!inv.table_id) { redirect(res, '/'); return true; }
      const err = joinFromInvite(me, inv);
      if (err) { send(res, 409, joinTablePage(code, inv, me, err), HTML); return true; }
      invites.use(inv.code_hash);
      activity.add(me.id, 'table_joined');
      redirect(res, '/?table=joined'); return true;
    }
    if (req.method === 'POST') {
      if (limited('join:' + ip(req), 10, 60 * 60e3)) { send(res, 429, joinPage(code, inv, 'Too many tries. Wait a bit.'), HTML); return true; }
      const name = ((await form(req, readBody)).get('name') || '').trim();
      if (!name) { send(res, 400, joinPage(code, inv, 'Enter your name'), HTML); return true; }
      const user = users.create({ name, invitedBy: inv.created_by });
      activity.add(user.id, 'signup');
      invites.use(inv.code_hash);
      if (inv.table_id && !joinFromInvite(user, inv)) activity.add(user.id, 'table_joined');
      startSession(req, res, user, '/?welcome=1'); return true;
    }
  }

  // ---- one-time sign-in link (email, or a direct link for one account)
  if (p === '/auth/link' && req.method === 'GET') {
    const row = loginTokens.consume(url.searchParams.get('t') || '');
    if (!row) { send(res, 410, loginPage({ error: 'That sign-in link has expired or was already used. Request a new one.' }), HTML); return true; }
    if (row.user_id && row.email) { // "add my email" link: proves the address, then attaches it to that account
      const u = users.get(row.user_id);
      const taken = users.byEmail(row.email);
      if (u && (!taken || taken.id === u.id)) { users.update(u.id, { email: row.email }); activity.add(u.id, 'email_added'); startSession(req, res, u, '/?email=added'); return true; }
      send(res, 409, loginPage({ error: 'That email is already used by another account.' }), HTML); return true;
    }
    if (row.user_id) { const u = users.get(row.user_id); if (u) { startSession(req, res, u); return true; } }
    let user = users.byEmail(row.email);
    if (!user) {
      const inv = row.invite_code_hash ? invites.validByHash(row.invite_code_hash) : null;
      if (!inv && !SIGNUP_OPEN) { send(res, 403, loginPage({ error: 'No account for that email. Ask a member for an invite link.' }), HTML); return true; }
      user = users.create({ name: row.email.split('@')[0], email: row.email, invitedBy: inv?.created_by || null });
      activity.add(user.id, 'signup');
      if (inv) { invites.use(inv.code_hash); if (inv.table_id && !joinFromInvite(user, inv)) activity.add(user.id, 'table_joined'); }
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
    const linking = url.searchParams.get('link') === '1' ? currentUser(req, res)?.id || '' : '';
    setCookie(res, req, 'mp_oauth', JSON.stringify({ st, invite: url.searchParams.get('invite') || '', link: linking }), 600);
    const q = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: `${publicOrigin(req)}/auth/google/callback`,
      response_type: 'code', scope: 'openid email profile', state: st,
    });
    redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${q}`); return true;
  }

  if (p === '/auth/google/callback' && req.method === 'GET') {
    let saved = {};
    try { saved = JSON.parse(cookies(req).mp_oauth || '{}'); } catch { /* bad cookie */ }
    setCookie(res, req, 'mp_oauth', '', 0);
    if (url.searchParams.get('error')) console.warn('[google] sign-in returned error:', url.searchParams.get('error'));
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
    if (!tok.access_token) { console.warn('[google] token exchange failed:', tok.error || '?', tok.error_description || ''); send(res, 400, loginPage({ error: 'Google sign-in failed. Try again.' }), HTML); return true; }
    const info = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
    if (!info.sub) { send(res, 400, loginPage({ error: 'Google sign-in failed. Try again.' }), HTML); return true; }
    if (saved.link) { // "Connect Google" from the account menu: attach it to the account that asked
      const me = currentUser(req, res);
      const other = users.byGoogle(info.sub);
      if (!me || me.id !== saved.link) { send(res, 400, loginPage({ error: 'Sign in first, then connect Google from your account.' }), HTML); return true; }
      if (other && other.id !== me.id) { redirect(res, '/?google=taken'); return true; }
      users.update(me.id, { google_sub: info.sub });
      if (!me.email && info.email_verified && !users.byEmail(info.email)) users.update(me.id, { email: info.email });
      activity.add(me.id, 'google_linked');
      redirect(res, '/?google=linked'); return true;
    }
    const found = googleAccount(info, saved.invite);
    if (found.error) { send(res, 403, loginPage({ error: found.error }), HTML); return true; }
    startSession(req, res, found.user, found.isNew ? '/?welcome=1' : '/'); return true;
  }

  if (p === '/auth/google/onetap' && req.method === 'POST') {
    if (!googleOn()) { send(res, 404, { error: 'Google sign-in is not set up.' }); return true; }
    if (limited('onetap:' + ip(req), 30, 15 * 60e3)) { send(res, 429, { error: 'Too many tries. Wait a few minutes.' }); return true; }
    let body = {};
    try { body = JSON.parse((await readBody(req, 16384)).toString() || '{}'); } catch { /* bad JSON */ }
    const info = await verifyGoogleIdToken(body.credential);
    if (!info) { send(res, 400, { error: 'Google sign-in failed. Try the button instead.' }); return true; }
    const found = googleAccount(info, body.invite);
    if (found.error) { send(res, 403, { error: found.error }); return true; }
    createSession(req, res, found.user);
    send(res, 200, { to: found.isNew ? '/?welcome=1' : '/' }); return true;
  }

  return false;
}
