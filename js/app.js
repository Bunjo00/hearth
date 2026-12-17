// Boot + routing between the library and the reader.
import { state, initProfile, listBooks, addFiles, saveBook } from './state.js';
import { db } from './db.js';
import { Library } from './library.js';
import { Reader } from './reader.js';
import { toast } from './util.js';
import { WELCOME_MD } from './welcome.js';
import { cloud } from './cloud.js';
import { newPasswordModal } from './account.js';

const app = {
  reader: null,
  async read(id, pos) {
    if (this.reader) return;
    if ((await (await import('./state.js')).getBook(id))?.logOnly) return this.library.details(id);
    this._pendingPos = pos || null;
    location.hash = '#/read/' + id;
  },
  async route() {
    const m = location.hash.match(/^#\/read\/(.+)$/);
    if (m) {
      if (this.reader) return;
      this.library.root.hidden = true;
      const r = new Reader(() => { this.reader = null; if (location.hash.startsWith('#/read/')) history.back(); });
      this.reader = r;
      try { await r.open(m[1], this._pendingPos); }
      catch (e) { console.error(e); toast('Could not open this book: ' + (e.message || e), { ms: 5000 }); this.reader = null; r.root?.remove(); location.hash = ''; }
      this._pendingPos = null;
    } else {
      if (this.reader) { const r = this.reader; this.reader = null; r.onClose = null; await r.close(); }
      this.library.root.hidden = false;
      this.library.render();
    }
  },
};

async function boot() {
  await initProfile();
  try { await cloud.init(); } catch (e) { console.warn('cloud unavailable', e); }
  cloud.addEventListener('auth', (e) => { if (e.detail.event === 'PASSWORD_RECOVERY') newPasswordModal(); });
  app.library = new Library(app);
  window.hearth = app;
  // first visit: put a short guide on the shelf
  const key = 'welcomed:' + state.profile.id;
  if (!(await db.kvGet(key)) && !(await listBooks()).length) {
    await db.kvSet(key, true);
    const [w] = await addFiles([new File([WELCOME_MD], 'Welcome to Hearth.md', { type: 'text/markdown' })]);
    if (w) { w.welcome = true; await saveBook(w); } // the guide stays on each device; it is never synced
  }
  addEventListener('hashchange', () => app.route());
  await app.route();
  document.documentElement.classList.add('ready');
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    reg.update().catch(() => {});
    // when a new version takes over, reload once so you see it straight away
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded && !app.reader) { reloaded = true; location.reload(); } });
  }).catch(() => {});
}
boot().catch((e) => { console.error(e); document.body.innerHTML = `<div style="padding:40px;font-family:system-ui">Hearth could not start: ${e.message}</div>`; });
