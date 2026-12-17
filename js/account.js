// Sign in / create account, and the account menu.
import { el, icon, modal, toast, confirmDialog, timeAgo } from './util.js';
import { cloud } from './cloud.js';
import { state } from './state.js';

/** A password box with a show/hide eye, like most sites. */
export function passwordField(input) {
  const btn = el('button.pw-eye', { type: 'button', title: 'Show password', 'aria-label': 'Show password', html: icon('eye', 18) });
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = icon(show ? 'eyeOff' : 'eye', 18);
    btn.title = show ? 'Hide password' : 'Show password'; btn.setAttribute('aria-label', btn.title);
    input.focus();
  });
  return el('div.pw-wrap', input, btn);
}

export function authModal({ mode = 'in', onDone } = {}) {
  let m;
  const name = el('input.input', { placeholder: 'Your name', autocomplete: 'name', value: state.profile?.name || '' });
  const email = el('input.input', { type: 'email', placeholder: 'Email', autocomplete: 'email' });
  const pass = el('input.input', { type: 'password', placeholder: 'Password (8+ characters)', autocomplete: mode === 'up' ? 'new-password' : 'current-password' });
  const msg = el('p.muted.small.auth-msg');
  const busy = (b) => m.root.querySelectorAll('button').forEach((x) => (x.disabled = b));
  const go = async () => {
    msg.textContent = '';
    if (!email.value.includes('@')) { msg.textContent = 'Please enter your email.'; return false; }
    if (pass.value.length < 8) { msg.textContent = 'Your password needs at least 8 characters.'; return false; }
    busy(true); msg.textContent = mode === 'up' ? 'Creating your account…' : 'Signing in…';
    try {
      const r = mode === 'up' ? await cloud.signUp(name.value.trim() || 'Reader', email.value.trim(), pass.value) : await cloud.signIn(email.value.trim(), pass.value);
      if (r === 'confirm') {
        m.close();
        modal({ title: 'Check your email', body: [el('p', `We sent a confirmation link to ${email.value.trim()}.`), el('p.muted', 'Open it, then come back here and sign in. (If it doesn’t arrive in a few minutes, check spam.)')], actions: [{ label: 'OK', primary: true }] });
        return false;
      }
      m.close(); toast(`Signed in as ${state.profile.name}. Your library is syncing.`); onDone?.();
    } catch (e) {
      busy(false);
      const t = String(e.message || e);
      msg.textContent = /invalid login/i.test(t) ? 'That email and password don’t match.' : /not confirmed/i.test(t) ? 'Please confirm your email first — check your inbox for the link.' : /already registered/i.test(t) ? 'There is already an account with this email. Try signing in.' : t;
    }
    return false;
  };
  const body = el('div.auth',
    el('div.auth-art', { html: icon('book', 30) }),
    el('p.muted', mode === 'up' ? 'Create an account to keep your library on all your devices and share spaces with the people you choose.' : 'Sign in to sync your library across devices and see your shared spaces.'),
    mode === 'up' ? name : null, email, passwordField(pass), msg,
    el('div.auth-switch',
      mode === 'in' ? el('button.link', { onclick: async () => { if (!email.value.includes('@')) { msg.textContent = 'Type your email above first, then tap “Forgot password”.'; return; } try { await cloud.resetPassword(email.value.trim()); msg.textContent = 'We emailed you a link to choose a new password.'; } catch (e) { msg.textContent = e.message; } } }, 'Forgot password?') : null,
      el('button.link', { onclick: () => { m.close(); authModal({ mode: mode === 'up' ? 'in' : 'up', onDone }); } }, mode === 'up' ? 'I already have an account' : 'Create an account')),
    el('p.muted.small', 'Your books stay private: only you can see them, plus the people in spaces you choose to share a book with.'));
  [name, email, pass].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }));
  m = modal({ title: mode === 'up' ? 'Create your account' : 'Sign in', body, actions: [{ label: 'Cancel' }, { label: mode === 'up' ? 'Create account' : 'Sign in', primary: true, run: go }] });
  setTimeout(() => (mode === 'up' ? name : email).focus(), 60);
}

export function newPasswordModal() {
  const pass = el('input.input', { type: 'password', placeholder: 'New password (8+ characters)', autocomplete: 'new-password' });
  modal({ title: 'Choose a new password', body: passwordField(pass), actions: [{ label: 'Save', primary: true, run: async () => {
    if (pass.value.length < 8) { toast('At least 8 characters, please'); return false; }
    try { await cloud.updatePassword(pass.value); toast('Password updated'); } catch (e) { toast(e.message); return false; }
  } }] });
}

export function accountModal({ onChange } = {}) {
  const u = cloud.user;
  const status = el('p.muted.small');
  const paint = () => { status.textContent = cloud.status === 'syncing' ? 'Syncing…' : cloud.status === 'error' ? 'Sync paused — will retry automatically.' : cloud.lastSync ? `Last synced ${timeAgo(cloud.lastSync)}` : 'Not synced yet'; };
  paint(); const off = () => cloud.removeEventListener('status', paint); cloud.addEventListener('status', paint);
  modal({
    title: 'Your account', onClose: off,
    body: el('div.account',
      el('div.row.gap', el('span.avatar.big', { style: { background: state.profile.color } }, state.profile.name.slice(0, 1).toUpperCase()), el('div', el('strong', state.profile.name), el('div.muted.small', u.email))),
      status,
      el('ul.account-list',
        el('li', 'Your books, covers, reading places, highlights, notes, voice notes and reviews sync to every device you sign in on.'),
        el('li', 'Books over 50 MB stay on the device you added them on; their notes and progress still sync.'),
        el('li', 'Everything also stays on this device, so reading works offline.'))),
    actions: [
      { label: 'Sign out', run: async () => { if (await confirmDialog('Sign out?', 'Your library stays on this device. It just stops syncing until you sign in again.', 'Sign out')) { await cloud.signOut(); toast('Signed out'); onChange?.(); } } },
      { label: 'Sync now', primary: true, run: async () => { await cloud.sync(); paint(); return false; } },
    ],
  });
}
