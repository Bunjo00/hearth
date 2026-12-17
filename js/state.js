// App-wide state: profiles, settings, themes, books and annotations.
import { db } from './db.js';
import { uid, todayKey, debounce, toast } from './util.js';
import { importFile } from './formats.js';

export const THEMES = [
  { id: 'paper', label: 'Paper', dark: false, bg: '#f4f1ea', page: '#fcfaf5', ink: '#2c2a26', accent: '#8b6a45' },
  { id: 'sepia', label: 'Sepia', dark: false, bg: '#eadcc2', page: '#f5e9d2', ink: '#4a3826', accent: '#9a6a36' },
  { id: 'sage', label: 'Sage', dark: false, bg: '#e3e9df', page: '#f2f5ee', ink: '#2b372d', accent: '#5b7d58' },
  { id: 'rose', label: 'Rose', dark: false, bg: '#f1e4e1', page: '#fbf4f2', ink: '#3d2b2c', accent: '#a86a6a' },
  { id: 'dusk', label: 'Dusk', dark: true, bg: '#1c1d20', page: '#25272b', ink: '#d9d4ca', accent: '#c9a978' },
  { id: 'forest', label: 'Forest', dark: true, bg: '#141d18', page: '#1b2620', ink: '#cbdacb', accent: '#8fbf8a' },
  { id: 'ocean', label: 'Ocean', dark: true, bg: '#111923', page: '#17212c', ink: '#cad6e3', accent: '#7fb0d8' },
  { id: 'midnight', label: 'Midnight', dark: true, bg: '#000000', page: '#070707', ink: '#b9b4aa', accent: '#a98b5c' },
];

export const FONTS = [
  { id: 'book', label: 'Book', css: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif" },
  { id: 'classic', label: 'Classic', css: "Georgia, 'Times New Roman', serif" },
  { id: 'modern', label: 'Modern', css: "Charter, 'Bitstream Charter', 'Sitka Text', Cambria, serif" },
  { id: 'sans', label: 'Sans', css: "-apple-system, 'Segoe UI', system-ui, Roboto, 'Helvetica Neue', Arial, sans-serif" },
  { id: 'readable', label: 'Readable', css: "Verdana, 'Atkinson Hyperlegible', Tahoma, sans-serif" },
  { id: 'mono', label: 'Mono', css: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
];

export const DEFAULTS = {
  theme: 'auto', font: 'book', size: 19, line: 1.65, margin: 'normal', justify: true, hyphens: true,
  mode: 'paged', spread: 'auto', flip: 'book', pageSound: false, pdfDark: 'auto',
  scene: 'none', sound: 'off', volume: 0.5, warmth: 0, dim: 0, goal: 20, wpm: 230, ttsRate: 1, ttsVoice: '',
};

export const state = { profile: null, settings: { ...DEFAULTS } };

// Change notifications, so the cloud sync can follow local edits without the rest of the app knowing about it.
export const changes = new EventTarget();
const emit = (type, detail) => changes.dispatchEvent(new CustomEvent(type, { detail }));

// ---------- profiles ----------
const AVATAR_COLORS = ['#8b6a45', '#5b7d58', '#a86a6a', '#5a7a9a', '#8a6aa0', '#b08a3e'];
export async function profiles() { return (await db.all('profiles')).sort((a, b) => a.created - b.created); }
export async function createProfile(name) {
  const all = await profiles();
  const p = { id: uid(), name: name || 'Reader', color: AVATAR_COLORS[all.length % AVATAR_COLORS.length], created: Date.now() };
  await db.put('profiles', p); return p;
}
export async function useProfile(id) {
  const p = await db.get('profiles', id); if (!p) return;
  state.profile = p; await db.kvSet('lastProfile', id);
  state.settings = { ...DEFAULTS, ...(await db.kvGet('settings:' + id, {})) };
  applyTheme();
}
export async function initProfile() {
  let all = await profiles();
  if (!all.length) all = [await createProfile('Me')];
  const last = await db.kvGet('lastProfile');
  await useProfile(all.find((p) => p.id === last)?.id || all[0].id);
  return all.length;
}

// ---------- settings & theme ----------
const persist = debounce(() => db.kvSet('settings:' + state.profile.id, state.settings), 300);
const listeners = new Set();
export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function setSetting(k, v) {
  state.settings[k] = v; persist();
  if (k === 'theme') applyTheme();
  listeners.forEach((f) => f(k, v));
}
export function currentTheme() {
  let id = state.settings.theme;
  if (id === 'auto') id = matchMedia('(prefers-color-scheme: dark)').matches ? 'dusk' : 'paper';
  return THEMES.find((t) => t.id === id) || THEMES[0];
}
export function applyTheme() {
  const t = currentTheme(); const r = document.documentElement;
  r.dataset.theme = t.id; r.classList.toggle('dark', t.dark);
  r.style.setProperty('--bg', t.bg); r.style.setProperty('--page', t.page); r.style.setProperty('--ink', t.ink); r.style.setProperty('--accent', t.accent);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.bg);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.settings.theme === 'auto') { applyTheme(); listeners.forEach((f) => f('theme', 'auto')); } });

// ---------- books ----------
export async function listBooks() { return db.byIndex('books', 'profile', state.profile.id); }
export const getBook = (id) => db.get('books', id);
export function saveBook(b, { fromCloud = false } = {}) {
  if (!fromCloud) { b.stateUpdatedAt = Date.now(); emit('book', b); }
  return db.put('books', b);
}
/** Call after the user edits title, author or cover, so other devices pick it up. */
export function touchMeta(b) { b.metaUpdatedAt = Date.now(); }
export async function getBookFile(id) { return (await db.get('files', id))?.blob; }

export async function addFiles(files, onEach) {
  const added = [];
  for (const f of files) {
    try {
      const { meta, cover } = await importFile(f);
      const id = uid();
      await db.put('files', { id, blob: f });
      const book = { id, profileId: state.profile.id, ...meta, cover, added: Date.now(), lastRead: 0, progress: 0, furthest: 0, pos: null, timeRead: 0, finished: false, prefs: {}, metaUpdatedAt: Date.now() };
      await saveBook(book); added.push(book); onEach?.(book);
      try { const { adoptKindleNotes } = await import('./kindle.js'); const moved = await adoptKindleNotes(book); if (moved) toast(`Moved ${moved} Kindle highlight${moved > 1 ? 's' : ''} onto “${book.title}”`); } catch {}
    } catch (e) { console.error(e); toast(`Couldn't add “${f.name}”: ${e.message || e}`, { ms: 5000 }); }
  }
  return added;
}

export async function deleteBook(id, { fromCloud = false } = {}) {
  if (!fromCloud) { const b = await getBook(id); if (b) emit('book-deleted', b); }
  for (const a of await db.byIndex('annots', 'book', id)) { if (a.audioId) await db.del('audio', a.audioId); await db.del('annots', a.id); }
  await db.del('files', id); await db.del('books', id);
}

// ---------- annotations ----------
export async function annotations(bookId) { return (await db.byIndex('annots', 'book', bookId)).sort((a, b) => a.created - b.created); }
export async function allAnnotations() { return db.byIndex('annots', 'profile', state.profile.id); }
export async function saveAnnot(a, { fromCloud = false } = {}) {
  if (!fromCloud) a.updated = Date.now();
  a.created ||= Date.now(); a.id ||= uid(); a.profileId ||= state.profile.id;
  await db.put('annots', a);
  if (!fromCloud) emit('annot', a);
  return a;
}
export async function deleteAnnot(a, { fromCloud = false } = {}) {
  if (a.audioId) await db.del('audio', a.audioId);
  await db.del('annots', a.id);
  if (!fromCloud && a.id !== '__none') emit('annot-deleted', a);
}
export async function saveAudio(blob) { const id = uid(); await db.put('audio', { id, blob }); return id; }
export async function getAudio(id, annot) {
  const local = (await db.get('audio', id))?.blob;
  if (local || !annot) return local;
  const { cloud } = await import('./cloud.js'); // voice note recorded on another device, or by a co-reader
  return cloud.fetchAudio(annot);
}

// ---------- reading stats ----------
export async function addReadingTime(book, secs) {
  const key = `stats:${state.profile.id}`;
  const s = await db.kvGet(key, {});
  const d = todayKey(); s[d] = (s[d] || 0) + secs;
  await db.kvSet(key, s);
  book.timeRead = (book.timeRead || 0) + secs;
}
export async function readingStats() {
  const s = await db.kvGet(`stats:${state.profile.id}`, {});
  const today = s[todayKey()] || 0;
  let streak = 0; const d = new Date();
  if (!s[todayKey(d)]) d.setDate(d.getDate() - 1);
  while (s[todayKey(d)] >= 60) { streak++; d.setDate(d.getDate() - 1); }
  const week = []; const w = new Date();
  for (let i = 6; i >= 0; i--) { const x = new Date(w); x.setDate(w.getDate() - i); week.push({ day: x.toLocaleDateString(undefined, { weekday: 'narrow' }), secs: s[todayKey(x)] || 0 }); }
  const total = Object.values(s).reduce((a, b) => a + b, 0);
  return { today, streak, week, total };
}
