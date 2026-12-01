// Sends email through a Gmail account (smtp.gmail.com, port 465, TLS) using a Gmail "app password".
// No extra packages: a small SMTP client on Node's built-in tls module.
//
//   GMAIL_USER          the Gmail address that sends (e.g. you@gmail.com)
//   GMAIL_APP_PASSWORD  a 16-letter app password from myaccount.google.com/apppasswords
//                       (needs 2-Step Verification on). Not your normal Gmail password.
//
// Both can also be saved from the owner's setup page (/setup), which stores them in the database.

import tls from 'node:tls';
import { randomBytes } from 'node:crypto';

export const gmailOn = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

const clean = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').trim(); // no header injection
const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const wrap = (s) => s.replace(/.{1,76}/g, '$&\r\n');
const encodeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

/** The full MIME message (exported for tests). Text and HTML parts, both base64 so long lines are safe. */
export function buildMessage({ from, fromName, to, subject, html, text }) {
  const boundary = 'mp_' + randomBytes(12).toString('hex');
  const domain = clean(from).split('@')[1] || 'localhost';
  return [
    `From: ${encodeHeader(clean(fromName))} <${clean(from)}>`,
    `To: <${clean(to)}>`,
    `Subject: ${encodeHeader(clean(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(b64(text || String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(b64(html || '')),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** Talks SMTP over an open TLS socket: send a line, wait for the expected reply code. */
function smtpSession(socket) {
  let buf = '';
  const waiting = [];
  socket.setEncoding('utf8');
  socket.on('data', (d) => {
    buf += d;
    // A reply is complete when a line starts with "NNN " (a space, not a dash).
    let m;
    while ((m = buf.match(/^(?:\d{3}-[^\r\n]*\r\n)*(\d{3}) [^\r\n]*\r\n/))) {
      const reply = m[0];
      buf = buf.slice(reply.length);
      const w = waiting.shift();
      if (w) w(null, +m[1], reply);
    }
  });
  const fail = (err) => { while (waiting.length) waiting.shift()(err); };
  socket.on('error', fail);
  socket.on('close', () => fail(new Error('Mail server closed the connection')));
  return function step(line, expect) {
    return new Promise((resolve, reject) => {
      waiting.push((err, code, reply) => {
        if (err) return reject(err);
        if (!expect.includes(code)) return reject(Object.assign(new Error(`Mail server said: ${reply.trim().slice(0, 200)}`), { smtpCode: code }));
        resolve(reply);
      });
      if (line != null) socket.write(line + '\r\n');
    });
  };
}

/** Sends one email from GMAIL_USER. Throws with Gmail's reply if it refuses (wrong app password, etc.). */
export async function sendGmail({ to, subject, html, text, fromName = 'Meal Planner' }) {
  if (!gmailOn()) throw new Error('Gmail sending is not set up');
  const user = clean(process.env.GMAIL_USER);
  const pass = String(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, ''); // Google shows it in groups of four
  const rcpt = clean(to);
  if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(rcpt)) throw new Error('Invalid recipient');
  const socket = tls.connect({ host: 'smtp.gmail.com', port: 465, servername: 'smtp.gmail.com' });
  socket.setTimeout(20000, () => socket.destroy(new Error('Mail server timed out')));
  const step = smtpSession(socket);
  try {
    await step(null, [220]);
    await step('EHLO meal-planner.local', [250]);
    await step('AUTH LOGIN', [334]);
    await step(b64(user), [334]);
    await step(b64(pass), [235]);
    await step(`MAIL FROM:<${user}>`, [250]);
    await step(`RCPT TO:<${rcpt}>`, [250, 251]);
    await step('DATA', [354]);
    const body = buildMessage({ from: user, fromName, to: rcpt, subject, html, text }).replace(/^\./gm, '..'); // dot-stuffing
    await step(body + '\r\n.', [250]);
    await step('QUIT', [221]).catch(() => {});
  } catch (e) {
    if (e.smtpCode === 535) throw new Error('Gmail rejected the app password. Make a new one at myaccount.google.com/apppasswords.');
    throw e;
  } finally {
    socket.end();
  }
}
