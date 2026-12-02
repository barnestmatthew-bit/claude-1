// Shared by the classic layouts and Kitchen Pass:
//   termsHtml / bindTerms     the once-per-version Terms screen, with the health disclaimer and the optional offers switch
//   signInHtml / bindSignIn   "Sign in on other devices": add an email or connect Google
//   ownerLinksHtml            the owner's dashboard and sign-in setup links

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The Terms screen. It can't be dismissed without accepting. Offers start on for new members (off if they said no
 *  before, or the browser sends Global Privacy Control), and can be switched off right here or later in the account menu. */
export function termsHtml(me) {
  const updated = me.adsConsent !== null; // they've used the app before: this is a Terms update
  const gpc = typeof navigator !== 'undefined' && navigator.globalPrivacyControl === true;
  const adsOn = me.adsConsent === true || (me.adsConsent === null && !gpc);
  return `
  <div class="tm">
    <span class="a-label">${updated ? 'Updated terms' : 'Before you start'}</span>
    <h2 class="tm-title">A quick note on health</h2>
    <ul class="tm-points">
      <li><b>This isn't health advice.</b> Meal plans, calorie and macro targets are general estimates, not medical or nutrition advice.</li>
      <li><b>Check with a professional</b> (a doctor or registered dietitian) before changing how you eat, especially if you're pregnant, under 18, have a medical condition or a history of disordered eating, or take medication.</li>
      <li><b>Numbers can be wrong.</b> Nutrition, prices and recipes are estimates. Always check labels for allergens.</li>
    </ul>
    <label class="tm-check"><input type="checkbox" id="tm-agree"> <span>I agree to the <a href="/terms" target="_blank">Terms of use</a> and <a href="/privacy" target="_blank">Privacy notice</a>.</span></label>
    <label class="tm-offers"><input type="checkbox" class="a-toggle" id="tm-ads" ${adsOn ? 'checked' : ''}>
      <span>Personalized offers <small>Uses your app activity, never health info, to tailor grocery deals. You can turn this off here or any time in your account settings.</small></span></label>
    <button class="tm-go" id="tm-go" disabled>Continue</button>
  </div>`;
}

export function bindTerms(root, { api, onDone, toast }) {
  const agree = root.querySelector('#tm-agree');
  const go = root.querySelector('#tm-go');
  agree.addEventListener('change', () => { go.disabled = !agree.checked; });
  go.addEventListener('click', async () => {
    go.disabled = true;
    try {
      await api('/api/terms', { method: 'POST', body: JSON.stringify({ accept: true, ads: root.querySelector('#tm-ads').checked }) });
      onDone(root.querySelector('#tm-ads').checked);
    } catch (e) { toast(e.message); go.disabled = false; }
  });
}

/** Keeps a Terms dialog open until accepted (Esc and backdrop clicks are ignored). */
export function lockDialog(dialog) {
  const stop = (e) => e.preventDefault();
  dialog.addEventListener('cancel', stop);
  return () => dialog.removeEventListener('cancel', stop);
}

export function signInHtml(me) {
  const s = me.signIn || {};
  const ways = [me.email && `email (${esc(me.email)})`, me.google && 'Google'].filter(Boolean);
  return `
  <div class="si">
    <span class="si-title">Sign in on other devices</span>
    <p class="si-note">${ways.length ? `On any phone or computer, sign in with your ${ways.join(' or ')}.` : 'Right now this account only lives on devices you have signed in on. Add an email or Google to sign in anywhere.'}</p>
    ${s.email ? `<form class="si-row" id="si-email-form"><input type="email" name="email" placeholder="you@example.com" value="${esc(me.email || '')}" autocomplete="email" aria-label="Your email" required>
      <button class="si-btn">${me.email ? 'Change email' : 'Add email'}</button></form><p class="si-note" id="si-email-out"></p>` : ''}
    ${s.google && !me.google ? `<a class="si-btn si-google" href="/auth/google?link=1">Connect Google</a>` : ''}
    ${!s.email && !s.google ? '<p class="si-note">Email and Google sign-in aren\'t turned on yet. Use a one-time sign-in link below for now.</p>' : ''}
  </div>`;
}

export function bindSignIn(root, { api, toast }) {
  const f = root.querySelector('#si-email-form');
  if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = f.email.value.trim();
    try {
      await api('/api/me/email', { method: 'POST', body: JSON.stringify({ email }) });
      root.querySelector('#si-email-out').textContent = `Check ${email} for a link. Tap it to finish adding your email.`;
    } catch (err) { toast(err.message); }
  });
}

export const ownerLinksHtml = (me) => (me.isAdmin ? `
  <div class="si">
    <span class="si-title">Owner tools</span>
    <div class="si-row"><a class="si-btn" href="/dashboard">Dashboard</a><a class="si-btn" href="/setup">Email and Google setup</a></div>
  </div>` : '');

/** Toasts for returning from an email or Google link. Returns the message, or null. */
export function returnMessage() {
  const q = new URLSearchParams(location.search);
  if (q.get('email') === 'added') return 'Email added. You can now sign in with it on any device.';
  if (q.get('google') === 'linked') return 'Google connected. You can now sign in with it on any device.';
  if (q.get('google') === 'taken') return 'That Google account is already used by another member.';
  if (q.get('kroger') === 'linked') return 'Kroger connected. You can now send your list to your Kroger cart.';
  if (q.get('kroger') === 'failed') return 'Connecting Kroger didn\'t work. Try again from the Groceries tab.';
  return null;
}
