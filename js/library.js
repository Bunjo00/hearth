// Library screen: shelves, upload, book details, notebook, settings.
import { el, $, $$, icon, iconBtn, toast, modal, confirmDialog, promptDialog, pickFile, timeAgo, fmtDuration, fmtBytes, download, safeName, escapeHtml, uid } from './util.js';
import { state, THEMES, setSetting, listBooks, addFiles, getBook, saveBook, deleteBook, getBookFile, annotations, allAnnotations, readingStats, profiles, createProfile, useProfile, currentTheme } from './state.js';
import { db } from './db.js';
import { ACCEPT } from './formats.js';
import { generateCover, normalizeCover } from './covers.js';
import { exportNotesMarkdown, backupLibrary, restoreLibrary } from './exporter.js';
import { voicePlayer } from './voice.js';
import { starsView, reviewEditor, reviewModal, shareReview } from './rating.js';
import { cloud } from './cloud.js';
import { authModal, accountModal } from './account.js';
import { renderSpaces } from './spaces.js';
import { openHelp } from './help.js';
import { touchMeta } from './state.js';

const coverUrls = new Map();
function coverUrl(b) {
  const k = b.id + ':' + (b.cover?.size || 0);
  if (!coverUrls.has(k) && b.cover) coverUrls.set(k, URL.createObjectURL(b.cover));
  return coverUrls.get(k) || '';
}

export class Library {
  constructor(app) {
    this.app = app; this.tab = 'books'; this.filter = 'all'; this.query = '';
    this.root = el('div.library');
    document.body.append(this.root);
    this._dnd();
    // refresh when the cloud brings in changes (keep the scroll position)
    let t;
    cloud.addEventListener('synced', () => { clearTimeout(t); t = setTimeout(() => { if (!this.root.hidden && !document.querySelector('.modal-wrap') && this.tab !== 'spaces') { const y = scrollY; this.render().then(() => scrollTo(0, y)); } }, 400); });
    cloud.addEventListener('status', () => this._paintCloud());
    cloud.addEventListener('auth', () => { if (!this.root.hidden) this.render(); });
  }
  _cloudBtn() {
    if (!cloud.ready) return null;
    if (!cloud.linked) { this.cloudIco = null; return el('button.btn.small.ghost.cloud-btn', { title: 'Sync across devices and share spaces', onclick: () => authModal({ mode: 'in', onDone: () => this.render() }), html: icon('cloud', 17) + '<span>Sign in</span>' }); }
    this.cloudIco = el('button.icon-btn.cloud-ico', { onclick: () => accountModal({ onChange: () => this.render() }) });
    this._paintCloud();
    return this.cloudIco;
  }
  _paintCloud() {
    if (!this.cloudIco) return;
    const st = cloud.status;
    this.cloudIco.innerHTML = icon(st === 'syncing' ? 'cloudSync' : st === 'error' ? 'cloudOff' : 'cloudCheck');
    this.cloudIco.classList.toggle('spin', st === 'syncing');
    this.cloudIco.title = st === 'syncing' ? 'Syncing…' : st === 'error' ? 'Sync paused — tap for details' : `Synced · ${cloud.user?.email}`;
  }
  get sort() { return state.settings.sort || 'recent'; }

  async render() {
    this.allBooks = await listBooks(); this.books = this.allBooks.filter((b) => !b.kindleOnly);
    const stats = await readingStats();
    const p = state.profile;
    const hour = new Date().getHours();
    const greet = hour < 5 ? 'Late night reading' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const goal = state.settings.goal || 20;
    const ring = Math.min(1, stats.today / 60 / goal);
    const search = el('input.input.search', { placeholder: 'Search your books and notes…', value: this.query, oninput: (e) => { this.query = e.target.value; this._renderBody(); } });
    const dark = currentTheme().dark;
    const header = el('header.lib-top',
      el('div.brand', el('span.logo', { html: LOGO }), el('span', 'Hearth')),
      el('div.search-wrap', el('span', { html: icon('search', 18) }), search),
      el('div.lib-actions',
        el('button.btn.primary', { onclick: () => this.upload(), html: icon('upload', 18) + '<span>Add books</span>' }),
        el('button.btn', { title: 'Track a book you’re reading elsewhere (paper, Kindle…) — no file needed', onclick: () => setTimeout(() => this.logBook()), html: icon('edit', 18) + '<span>Log a book</span>' }),
        iconBtn(dark ? 'sun' : 'moon', dark ? 'Light theme' : 'Dark theme', () => { setSetting('theme', dark ? 'paper' : 'dusk'); this.render(); }),
        this._cloudBtn(),
        iconBtn('help', 'How to use Hearth', () => openHelp()),
        iconBtn('settings', 'Settings & backup', () => this.settingsModal()),
        el('button.avatar', { title: `Reader: ${p.name} (switch)`, style: { background: p.color }, onclick: () => this.profileModal() }, p.name.slice(0, 1).toUpperCase())));
    const hero = el('section.hello',
      el('div', el('h1', `${greet}, `, el('button.name-edit', { title: 'Change your name', onclick: () => this.editMe() }, p.name, el('span', { html: icon('edit', 18) })), '.'), el('p.muted', this.books.length ? `${this.books.length} book${this.books.length > 1 ? 's' : ''} on your shelf · ${this.books.filter((b) => b.finished).length} finished` : 'Your shelf is waiting for its first book.')),
      el('div.stats',
        el('div.stat', el('div.ring', { style: { '--p': ring * 100 + '%' } }, el('span', Math.round(stats.today / 60))), el('div', el('strong', 'min today'), el('small.muted', `goal ${goal} min`))),
        el('div.stat', el('div.stat-ico', { html: icon('flame', 22) }), el('div', el('strong', `${stats.streak} day${stats.streak === 1 ? '' : 's'}`), el('small.muted', 'reading streak'))),
        el('div.stat.week', stats.week.map((d) => el('div.wk', { title: fmtDuration(d.secs) }, el('div.wk-track', el('div.wk-bar', { style: { height: Math.min(100, d.secs / 60 / goal * 100) + '%' } })), el('small', d.day))))));
    const tabs = el('div.lib-tabs',
      el('button.tab' + (this.tab === 'books' ? '.on' : ''), { onclick: () => { this.tab = 'books'; this.render(); } }, 'Shelf'),
      el('button.tab' + (this.tab === 'notes' ? '.on' : ''), { onclick: () => { this.tab = 'notes'; this.render(); } }, 'Notebook'),
      el('button.tab' + (this.tab === 'reviews' ? '.on' : ''), { onclick: () => { this.tab = 'reviews'; this.render(); } }, 'Reviews'),
      el('button.tab' + (this.tab === 'spaces' ? '.on' : ''), { onclick: () => { this.tab = 'spaces'; this.render(); } }, 'Spaces'));
    this.body = el('div.lib-body');
    this.root.replaceChildren(header, el('div.lib-main', hero, tabs, this.body));
    this._renderBody();
  }

  _renderBody() { this.tab === 'books' ? this._renderShelf() : this.tab === 'reviews' ? this._renderReviews() : this.tab === 'spaces' ? renderSpaces(this) : this._renderNotebook(); }

  _renderShelf() {
    const q = this.query.toLowerCase();
    let list = this.books.filter((b) => !b.kindleOnly).filter((b) => !q || (b.title + ' ' + b.author + ' ' + (b.review || '')).toLowerCase().includes(q));
    const f = this.filter;
    list = list.filter((b) => f === 'all' || (f === 'reading' && b.progress > 0 && !b.finished) || (f === 'unread' && !b.progress && !b.finished) || (f === 'finished' && b.finished) || (f === 'favorites' && b.favorite) || (f === 'rated' && b.rating > 0));
    const sorts = { recent: (a, b) => Math.max(b.lastRead, b.added) - Math.max(a.lastRead, a.added), title: (a, b) => a.title.localeCompare(b.title), author: (a, b) => (a.author || '~').localeCompare(b.author || '~'), progress: (a, b) => b.progress - a.progress, rating: (a, b) => (b.rating || 0) - (a.rating || 0) || a.title.localeCompare(b.title), added: (a, b) => b.added - a.added };
    list.sort(sorts[this.sort] || sorts.recent);
    const cur = this.books.filter((b) => b.lastRead && !b.finished && !b.kindleOnly && !b.logOnly).sort((a, b) => b.lastRead - a.lastRead)[0];
    const nodes = [];
    if (cur && !q && f === 'all') {
      nodes.push(el('section.continue', { onclick: () => this.app.read(cur.id) },
        el('img.c-cover', { src: coverUrl(cur), alt: '' }),
        el('div.c-info', el('small.muted', 'Continue reading'), el('h2', cur.title), el('div.muted', cur.author || ''),
          el('div.c-where', cur.chapterTitle || ''),
          el('div.pbar', el('div', { style: { width: (cur.progress * 100).toFixed(1) + '%' } })),
          el('div.muted.small', `${Math.round(cur.progress * 100)}% · last read ${timeAgo(cur.lastRead)} · ${fmtDuration(cur.timeRead)} so far`)),
        el('button.btn.primary.c-go', { html: icon('book', 18) + '<span>Continue</span>' })));
    }
    nodes.push(el('div.shelf-bar',
      el('div.chips', [['all', 'All'], ['reading', 'Reading'], ['unread', 'Not started'], ['finished', 'Finished'], ['favorites', '♥ Favourites'], ['rated', '★ Rated']].map(([id, l]) => el('button.chip' + (f === id ? '.on' : ''), { onclick: () => { this.filter = id; this._renderBody(); } }, l))),
      el('select.input.small', { onchange: (e) => { setSetting('sort', e.target.value); this._renderBody(); } },
        [['recent', 'Recently read'], ['added', 'Recently added'], ['title', 'Title'], ['author', 'Author'], ['progress', 'Progress'], ['rating', 'My rating']].map(([v, l]) => el('option', { value: v, selected: this.sort === v }, l)))));
    if (!this.books.length) {
      nodes.push(el('div.empty', el('div.empty-art', { html: EMPTY_ART }), el('h2', 'Bring your books home'), el('p.muted', 'Drop EPUB, PDF, TXT or Markdown files anywhere on this page, or pick them from your device. Everything stays private on this device.'),
        el('button.btn.primary', { onclick: () => this.upload(), html: icon('upload', 18) + '<span>Add your first book</span>' })));
    } else if (!list.length) nodes.push(el('p.muted.center.pad', 'Nothing here.'));
    else {
      const grid = el('div.grid');
      for (const b of list) grid.append(this._card(b));
      grid.append(el('button.book-card.add', { onclick: () => this.upload() }, el('div.cover-wrap.add-cover', el('span', { html: icon('plus', 34) }), el('span', 'Add books'))));
      nodes.push(grid);
    }
    this.body.replaceChildren(...nodes);
  }

  _card(b) {
    const fav = b.favorite ? el('span.badge.fav', { title: 'Favourite', html: '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12 20s-7.5-4.6-9.2-9.4C1.7 7.3 4 4 7.3 4c2 0 3.6 1.1 4.7 2.8C13.1 5.1 14.7 4 16.7 4 20 4 22.3 7.3 21.2 10.6 19.5 15.4 12 20 12 20z"/></svg>' }) : null;
    const badge = b.finished ? el('span.badge.done', { html: icon('check', 14) }) : !b.progress ? el('span.badge.new', 'new') : null;
    const card = el('div.book-card', { tabindex: 0, title: b.title },
      el('div.cover-wrap', b.cover ? el('img', { src: coverUrl(b), alt: '', loading: 'lazy' }) : el('div.cover-ph', { html: icon('book', 30) }), badge, fav,
        b.shared ? el('span.badge.shared', { title: 'Shared with you in a space', html: icon('layers', 13) }) : null, b.progress > 0 && !b.finished ? el('div.cover-prog', el('div', { style: { width: b.progress * 100 + '%' } })) : null,
        el('button.card-more', { title: 'Details', html: icon('more', 18), onclick: (e) => { e.stopPropagation(); this.details(b.id); } })),
      el('div.card-title', b.title), el('div.card-author', b.author || '\u00a0'),
      b.rating ? starsView(b.rating) : null,
      el('div.card-meta', `${(b.format || '').toUpperCase()} · ${b.finished ? 'Finished' : b.progress ? Math.round(b.progress * 100) + '%' : b.logOnly ? (b.totalPages ? b.totalPages + ' pages' : 'logged') : b.needsFile ? 'in the cloud' : fmtBytes(b.size || 0)}`));
    const open = () => (b.logOnly ? this.details(b.id) : this.app.read(b.id));
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); this.details(b.id); });
    return card;
  }

  async _renderNotebook() {
    const all = (await allAnnotations()).filter((a) => a.type !== 'bookmark');
    const books = Object.fromEntries((this.allBooks || this.books).map((b) => [b.id, b]));
    const q = this.query.toLowerCase();
    const list = all.filter((a) => books[a.bookId] && (!q || ((a.text || '') + ' ' + (a.note || '') + ' ' + books[a.bookId].title).toLowerCase().includes(q))).sort((a, b) => (b.updated || b.created) - (a.updated || a.created));
    if (!list.length) { this.body.replaceChildren(el('div.empty', el('div.empty-art', { html: icon('note', 48) }), el('h2', 'Your notebook is empty'), el('p.muted', 'Highlights, notes, voice memos and snippets from every book will gather here.'))); return; }
    const groups = new Map();
    for (const a of list) { if (!groups.has(a.bookId)) groups.set(a.bookId, []); groups.get(a.bookId).push(a); }
    const nodes = [];
    for (const [id, items] of groups) {
      const b = books[id];
      nodes.push(el('section.nb-group',
        el('div.nb-head', el('img', { src: coverUrl(b), alt: '' }), el('div.grow', el('strong', b.title), el('div.muted.small', `${items.length} note${items.length > 1 ? 's' : ''}`)),
          el('button.btn.small.ghost', { onclick: async () => exportNotesMarkdown(b, await annotations(b.id)), html: icon('download', 16) + ' Export' })),
        el('div.nb-items', items.map((a) => el('div.annot' + (a.color ? '.c-' + a.color : ''), { onclick: (e) => { if (e.target.closest('button,.voice')) return; if (b.kindleOnly) { toast('These are Kindle highlights. Add this book to Hearth to read it here — they’ll move onto it automatically.', { ms: 4500 }); return; } this.app.read(b.id, a.loc); } },
          el('div.annot-meta', el('span', a.where || ''), el('span', timeAgo(a.updated || a.created))),
          a.text ? el('blockquote.annot-quote', a.text) : a.context ? el('div.annot-context.muted', `at: “${a.context}…”`) : null,
          a.note ? el('div.annot-note', a.note) : null,
          a.audioId ? voicePlayer(a.audioId, a.duration, a) : null)))));
    }
    this.body.replaceChildren(el('div.notebook', nodes));
  }

  _renderReviews() {
    const q = this.query.toLowerCase();
    const rated = this.books.filter((b) => (b.rating || b.review) && (!q || (b.title + ' ' + b.author + ' ' + (b.review || '')).toLowerCase().includes(q)))
      .sort((a, b) => (b.reviewedAt || 0) - (a.reviewedAt || 0));
    const toRate = this.books.filter((b) => b.finished && !b.rating);
    const nodes = [];
    const all = this.books.filter((b) => b.rating);
    if (all.length) {
      const avg = all.reduce((s, b) => s + b.rating, 0) / all.length;
      const dist = [5, 4, 3, 2, 1].map((n) => ({ n, c: all.filter((b) => Math.max(1, Math.floor(b.rating)) === n).length }));
      const max = Math.max(...dist.map((d) => d.c), 1);
      nodes.push(el('section.rv-summary',
        el('div.rv-avg', el('strong', avg.toFixed(1)), starsView(Math.round(avg * 2) / 2, 18), el('div.muted.small', `${all.length} book${all.length > 1 ? 's' : ''} rated · ${(() => { const f = this.books.filter((b) => b.favorite).length; return f === 1 ? '1 favourite' : f + ' favourites'; })()}`)),
        el('div.rv-dist', dist.map((d) => el('div.rv-row', el('span', d.n + '★'), el('div.rv-bar', el('div', { style: { width: (d.c / max) * 100 + '%' } })), el('span.muted', d.c))))));
    }
    if (toRate.length) {
      nodes.push(el('section.rv-todo', el('h3', 'Finished — how were they?'), el('div.rv-todo-list', toRate.map((b) =>
        el('button.rv-todo-item', { onclick: () => reviewModal(b, { onClose: () => this.render() }) }, el('img', { src: coverUrl(b), alt: '' }), el('span', b.title), el('span.muted.small', 'Rate'))))));
    }
    if (!rated.length) {
      nodes.push(el('div.empty', el('div.empty-art', { html: '<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"><path d="M12 2.8l2.83 5.73 6.32.92-4.57 4.46 1.08 6.3L12 17.24l-5.66 2.97 1.08-6.3L2.85 9.45l6.32-.92z"/></svg>' }),
        el('h2', 'No reviews yet'), el('p.muted', 'Open any book\'s details (the ··· on its cover) to give it stars and write a few words. When you finish a book, Hearth will ask how it was.')));
    } else {
      nodes.push(el('div.rv-list', rated.map((b) => el('article.rv-card',
        el('img.rv-cover', { src: coverUrl(b), alt: '', onclick: () => (b.logOnly ? this.details(b.id) : this.app.read(b.id)) }),
        el('div.grow',
          el('div.rv-head', el('div', el('h3', b.title), el('div.muted.small', b.author || '')), b.favorite ? el('span.rv-fav', { title: 'Favourite', html: '♥' }) : null),
          b.rating ? starsView(b.rating, 18) : el('span.muted.small', 'No stars yet'),
          b.review ? el('p.rv-text', b.review) : el('p.muted.small', 'No written review.'),
          el('div.rv-foot', el('span.muted.small', b.reviewedAt ? new Date(b.reviewedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''),
            el('span.grow'),
            el('button.btn.small.ghost', { onclick: () => reviewModal(b, { onClose: () => this.render() }), html: icon('edit', 15) + ' Edit' }),
            el('button.btn.small.ghost', { onclick: () => shareReview(b), html: icon('image', 15) + ' Share' })))))));
    }
    this.body.replaceChildren(...nodes);
  }

  // ---------- uploading ----------
  async upload(files) {
    files ||= await pickFile(ACCEPT, true);
    if (!files?.length) return;
    // a Kindle "My Clippings.txt" is imported as highlights, not as a book
    const { looksLikeClippings, importClippings } = await import('./kindle.js');
    const rest = [];
    for (const f of files) {
      if (await looksLikeClippings(f)) {
        try { const r = await importClippings(f); toast(`Imported ${r.notes} Kindle highlight${r.notes === 1 ? '' : 's'} and notes from ${r.books} book${r.books === 1 ? '' : 's'} — see your Notebook`, { ms: 5000 }); this.tab = 'notes'; }
        catch (e) { toast('Couldn’t read that clippings file: ' + e.message); }
      } else rest.push(f);
    }
    files = rest;
    if (!files.length) { this.render(); return; }
    const prog = el('div.import-progress', el('div.spinner'), el('span', `Adding ${files.length} book${files.length > 1 ? 's' : ''}…`));
    document.body.append(prog);
    let n = 0;
    const added = await addFiles(files, () => { n++; prog.lastChild.textContent = `Added ${n} of ${files.length}…`; });
    prog.remove();
    if (added.length) toast(added.length === 1 ? `Added “${added[0].title}”` : `Added ${added.length} books`);
    this.render();
  }
  _dnd() {
    const over = el('div.drop-overlay', el('div', el('span', { html: icon('upload', 40) }), el('h2', 'Drop to add to your shelf'), el('p', 'EPUB · PDF · TXT · Markdown · Hearth backups (.zip)')));
    let depth = 0;
    const isFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    addEventListener('dragenter', (e) => { if (!isFiles(e) || !this.root.isConnected || this.root.hidden) return; depth++; document.body.append(over); });
    addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; over.remove(); } });
    addEventListener('dragover', (e) => { if (isFiles(e)) e.preventDefault(); });
    addEventListener('drop', async (e) => {
      if (!isFiles(e)) return; e.preventDefault(); depth = 0; over.remove();
      if (this.root.hidden) return;
      const files = [...e.dataTransfer.files];
      const zips = files.filter((f) => f.name.toLowerCase().endsWith('.zip'));
      for (const z of zips) { try { await restoreLibrary(z); } catch (err) { toast(err.message); } }
      const rest = files.filter((f) => !zips.includes(f));
      if (rest.length) await this.upload(rest); else this.render();
    });
  }

  // ---------- logged books (no file) ----------
  async logBook() {
    let cover = null;
    const img = el('img.d-cover', { alt: '' });
    const title = el('input.input', { placeholder: 'Title' }), author = el('input.input', { placeholder: 'Author (optional)' });
    const total = el('input.input', { type: 'number', min: 1, placeholder: 'e.g. 320' }), read = el('input.input', { type: 'number', min: 0, placeholder: '0' });
    const refresh = async () => { if (!cover?.mine) { cover = await generateCover(title.value || 'Untitled', author.value); img.src = URL.createObjectURL(cover); } };
    title.addEventListener('change', refresh); author.addEventListener('change', refresh); refresh();
    const m = modal({
      title: 'Log a book', wide: true,
      body: el('div.details',
        el('div.d-left', img, el('button.btn.small', { onclick: async () => { const [f] = await pickFile('image/*'); if (f) { cover = await normalizeCover(f); cover.mine = true; img.src = URL.createObjectURL(cover); } }, html: icon('image', 16) + ' Use my own cover' })),
        el('div.d-right',
          el('p.muted.small', 'For a book you’re reading somewhere else — paper, Kindle, audiobook. Track your progress, rate it and review it here.'),
          el('label.lbl', 'Title'), title, el('label.lbl', 'Author'), author,
          el('div.log-pages', el('div', el('label.lbl', 'Pages read'), read), el('div', el('label.lbl', 'Total pages'), total)),
          el('div.d-actions', el('button.btn.primary', { onclick: async () => {
            if (!title.value.trim()) { title.focus(); return toast('Give it a title'); }
            const t = +total.value || 0, r = Math.min(+read.value || 0, t || Infinity);
            const b = { id: uid(), profileId: state.profile.id, title: title.value.trim(), author: author.value.trim(), format: 'log', logOnly: true, size: 0, cover, coverChanged: !!cover?.mine,
              totalPages: t, pagesRead: r, progress: t ? r / t : 0, furthest: t ? r / t : 0, finished: !!t && r >= t, finishedAt: t && r >= t ? Date.now() : null,
              added: Date.now(), lastRead: 0, timeRead: 0, prefs: {}, metaUpdatedAt: Date.now() };
            await saveBook(b); m.close(); await this.render(); this.details(b.id);
          } }, 'Add to shelf')))),
    });
    setTimeout(() => title.focus(), 50);
  }

  _pagesEditor(b) {
    const read = el('input.input', { type: 'number', min: 0, value: b.pagesRead || 0 }), total = el('input.input', { type: 'number', min: 1, value: b.totalPages || '', placeholder: '?' });
    const bar = el('div', { style: { width: (b.progress * 100).toFixed(1) + '%' } }), pct = el('span.muted.small');
    const show = () => { pct.textContent = b.totalPages ? `${Math.round(b.progress * 100)}% · ${Math.max(0, b.totalPages - (b.pagesRead || 0))} pages to go` : 'Add the total to see your %'; bar.style.width = (b.progress * 100).toFixed(1) + '%'; };
    const save = async () => {
      b.totalPages = Math.max(0, +total.value || 0); b.pagesRead = Math.max(0, Math.min(+read.value || 0, b.totalPages || Infinity)); read.value = b.pagesRead;
      b.progress = b.totalPages ? b.pagesRead / b.totalPages : 0; b.furthest = Math.max(b.furthest || 0, b.progress);
      const done = !!b.totalPages && b.pagesRead >= b.totalPages; if (done && !b.finished) { b.finished = true; b.finishedAt = Date.now(); toast('Finished! 🎉 Rate it below'); } else if (!done && b.finished && b.pagesRead) b.finished = false;
      if (!b.shared) touchMeta(b); await saveBook(b); show();
    };
    if (b.shared) total.disabled = true;
    read.addEventListener('change', save); total.addEventListener('change', save); show();
    const step = (n) => el('button.btn.small.ghost', { onclick: () => { read.value = Math.max(0, (+read.value || 0) + n); save(); } }, (n > 0 ? '+' : '') + n);
    return el('div.log-progress', el('label.lbl', 'Your progress'), el('div.log-pages', el('div', el('label.lbl', 'Pages read'), read), el('div', el('label.lbl', 'of'), total)),
      el('div.log-steps', step(-10), step(10), step(25), step(50)), el('div.pbar', bar), pct);
  }

  // ---------- details ----------
  async details(id) {
    const b = await getBook(id); const notes = await annotations(id);
    const img = el('img.d-cover', { src: coverUrl(b), alt: '' });
    const title = el('input.input', { value: b.title }); const author = el('input.input', { value: b.author || '', placeholder: 'Author' });
    const setCover = async (blob) => { b.cover = blob; b.coverChanged = true; touchMeta(b); img.src = URL.createObjectURL(blob); await saveBook(b); };
    const counts = { h: notes.filter((a) => a.type === 'highlight').length, n: notes.filter((a) => a.note || a.type === 'note').length, v: notes.filter((a) => a.audioId).length, bm: notes.filter((a) => a.type === 'bookmark').length };
    const m = modal({
      title: 'Book details', wide: true,
      body: el('div.details',
        el('div.d-left', img,
          b.shared ? null : el('button.btn.small', { onclick: async () => { const [f] = await pickFile('image/*'); if (f) setCover(await normalizeCover(f)); }, html: icon('image', 16) + ' Change cover' }),
          b.shared ? null : el('button.btn.small.ghost', { onclick: async () => setCover(await generateCover(title.value, author.value)), html: icon('sparkle', 16) + ' Generate cover' })),
        el('div.d-right',
          el('label.lbl', 'Title'), title, el('label.lbl', 'Author'), author,
          b.logOnly ? this._pagesEditor(b) : null,
          el('label.lbl', 'Your rating & review'), reviewEditor(b),
          el('div.d-stats',
            el('div', el('strong', Math.round(b.progress * 100) + '%'), el('small', 'read')),
            el('div', el('strong', fmtDuration(b.timeRead)), el('small', 'reading time')),
            el('div', el('strong', counts.h), el('small', 'highlights')),
            el('div', el('strong', counts.n + counts.v), el('small', 'notes & voice')),
            el('div', el('strong', counts.bm), el('small', 'bookmarks'))),
          b.logOnly ? el('p.muted.small', `Logged book (no file) · added ${new Date(b.added).toLocaleDateString()}${b.finishedAt ? ` · finished ${new Date(b.finishedAt).toLocaleDateString()}` : ''}`) : el('p.muted.small', `${b.format.toUpperCase()} · ${fmtBytes(b.size)}${b.pages ? ` · ${b.pages} pages` : ''} · added ${new Date(b.added).toLocaleDateString()}${b.lastRead ? ` · last read ${timeAgo(b.lastRead)}` : ''}`),
          el('div.d-actions',
            b.logOnly ? el('button.btn.small', { onclick: async () => { const [f] = await pickFile(ACCEPT); if (!f) return; m.close(); const [nb] = await addFiles([f]); if (nb) { Object.assign(nb, { rating: b.rating, review: b.review, favorite: b.favorite, reviewedAt: b.reviewedAt, finished: b.finished, finishedAt: b.finishedAt }); if (b.coverChanged) { nb.cover = b.cover; nb.coverChanged = true; } await saveBook(nb); await deleteBook(b.id); toast('File added — your review came with it'); } this.render(); }, html: icon('upload', 16) + ' Add the file' })
              : el('button.btn.small', { onclick: () => { m.close(); this.app.read(b.id); }, html: icon('book', 16) + ' Read' }),
            el('button.btn.small', { onclick: () => exportNotesMarkdown(b, notes), html: icon('note', 16) + ' Export notes' }),
            el('button.btn.small', { onclick: () => (b.rating || b.review ? shareReview(b) : toast('Rate it or write a few words first')), html: icon('image', 16) + ' Share review' }),
            el('button.btn.small', { onclick: () => backupLibrary([b.id]), html: icon('layers', 16) + ' Share with notes (.zip)' }),
            b.logOnly ? null : el('button.btn.small', { onclick: async () => download(await getBookFile(b.id), b.fileName || safeName(b.title) + '.' + b.format), html: icon('download', 16) + ' Original file' }),
            el('button.btn.small', { onclick: async () => { b.finished = !b.finished; if (b.finished) b.progress = Math.max(b.progress, 1); await saveBook(b); m.close(); this.render(); }, html: icon('check', 16) + (b.finished ? ' Mark unfinished' : ' Mark finished') }),
            el('button.btn.small', { onclick: async () => { if (await confirmDialog('Start over?', 'Your place, progress and furthest point will be reset. Notes stay.', 'Reset')) { Object.assign(b, { progress: 0, furthest: 0, furthestPos: null, pos: null, finished: false }); await saveBook(b); m.close(); this.render(); } }, html: icon('back', 16) + ' Start over' }),
            b.shared ? null : el('button.btn.small.danger', { onclick: async () => { if (await confirmDialog('Delete this book?', `“${b.title}” and its ${notes.length} notes, highlights and recordings will be removed${cloud.linked ? ' from all your devices and any spaces it’s shared in' : ' from this device'}. This can't be undone.`, 'Delete', true)) { await deleteBook(b.id); m.close(); toast('Book deleted'); this.render(); } }, html: icon('trash', 16) + ' Delete' })),
          b.shared ? el('p.muted.small', 'This book is shared with you in a space, so its title and cover belong to the person who added it. Your progress, notes and review are your own.') : null)),
      onClose: async () => { if (!b.shared && (title.value.trim() !== b.title || author.value.trim() !== (b.author || ''))) { b.title = title.value.trim() || b.title; b.author = author.value.trim(); touchMeta(b); await saveBook(b); } this.render(); },
    });
  }

  // ---------- profiles ----------
  /** Change your name and colour (also updates your account and how you appear in spaces). */
  editMe(onDone) {
    const COLORS = ['#8b6a45', '#5b7d58', '#a86a6a', '#5a7a9a', '#8a6aa0', '#b08a3e', '#3f7f7a', '#c0703f'];
    const p = state.profile;
    let color = p.color;
    const name = el('input.input', { value: p.name, maxlength: 60, placeholder: 'Your name' });
    const prev = el('span.avatar.big', { style: { background: color } }, p.name.slice(0, 1).toUpperCase());
    name.addEventListener('input', () => (prev.textContent = (name.value.trim() || '?').slice(0, 1).toUpperCase()));
    const sw = el('div.color-row', COLORS.map((c) => el('button.color-sw' + (c === color ? '.on' : ''), { style: { background: c }, title: 'Colour', onclick: (e) => { color = c; prev.style.background = c; sw.querySelectorAll('.color-sw').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); } })));
    const save = async () => {
      const n = name.value.trim(); if (!n) { toast('Please type a name'); return false; }
      p.name = n.slice(0, 60); p.color = color; await db.put('profiles', p);
      cloud.saveProfile(); toast('Saved'); this.render(); onDone?.();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); m.root.querySelector('.btn.primary').click(); } });
    const m = modal({
      title: 'Your name',
      body: el('div.edit-me', el('div.row.gap', prev, el('div.grow', name)), el('label.lbl', 'Colour'), sw,
        el('p.muted.small', cloud.linked ? 'This is how you appear in your spaces too.' : 'This is the name on this device.')),
      actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, run: save }],
    });
    setTimeout(() => { name.focus(); name.select(); }, 60);
  }

  async profileModal() {
    const all = await profiles();
    const m = modal({
      title: "Who's reading?",
      body: el('div.profiles-wrap', el('div.profiles',
        all.map((p) => el('button.profile' + (p.id === state.profile.id ? '.on' : ''), { onclick: async () => { await useProfile(p.id); m.close(); this.render(); toast(`Hello, ${p.name}`); } },
          el('span.avatar.big', { style: { background: p.color } }, p.name.slice(0, 1).toUpperCase()), el('span', p.name))),
        el('button.profile.add', { onclick: async () => { const n = await promptDialog('New reader', { label: 'Each reader gets their own shelf, notes and progress on this device.', placeholder: 'Name' }); if (n?.trim()) { const p = await createProfile(n.trim()); await useProfile(p.id); m.close(); this.render(); } } },
          el('span.avatar.big.ghost', { html: icon('plus', 22) }), el('span', 'Add reader'))),
        el('div.center', el('button.btn.small', { html: icon('edit', 15) + ` Change ${state.profile.name}’s name or colour`, onclick: () => { m.close(); this.editMe(); } })),
        cloud.linked ? null : el('p.muted.small.center', 'Each reader here is only on this device. Sign in to use the same name everywhere.')),
    });
  }

  // ---------- settings ----------
  async settingsModal() {
    const est = await db.estimate();
    const all = await profiles();
    const S = state.settings;
    const themeRow = el('div.themes',
      el('button.theme-sw.auto' + (S.theme === 'auto' ? '.on' : ''), { onclick: (e) => { setSetting('theme', 'auto'); mark(e); } }, 'Auto'),
      THEMES.map((t) => el('button.theme-sw' + (S.theme === t.id ? '.on' : ''), { title: t.label, style: { background: t.page, color: t.ink, borderColor: t.accent }, onclick: (e) => { setSetting('theme', t.id); mark(e); } }, 'Aa')));
    const mark = (e) => [...themeRow.children].forEach((b) => b.classList.toggle('on', b === e.currentTarget));
    const num = (key, min, max, label) => el('label.inline', label, el('input.input.small', { type: 'number', min, max, value: S[key], onchange: (e) => setSetting(key, Math.max(min, Math.min(max, +e.target.value || S[key]))) }));
    modal({
      title: 'Settings', wide: true, onClose: () => this.render(),
      body: el('div.settings',
        el('section', el('h3', 'Appearance'), themeRow),
        el('section', el('h3', 'Reading'), el('div.row.gap.wrap', num('goal', 5, 600, 'Daily goal (minutes)'), num('wpm', 80, 800, 'Reading speed (words/min)'))),
        el('section', el('h3', 'Reader: ' + state.profile.name),
          el('div.row.gap.wrap',
            el('button.btn.small', { onclick: () => this.editMe() }, 'Change name or colour'),
            el('button.btn.small', { onclick: () => this.profileModal() }, 'Switch or add reader'),
            all.length > 1 ? el('button.btn.small.danger', { onclick: async () => {
              const mine = await listBooks();
              if (!(await confirmDialog(`Remove ${state.profile.name}?`, `This deletes their ${mine.length} books, notes and recordings from this device.`, 'Remove reader', true))) return;
              for (const b of mine) await deleteBook(b.id);
              await db.del('profiles', state.profile.id);
              await useProfile((await profiles())[0].id); location.reload();
            } }, 'Remove this reader') : null)),
        el('section', el('h3', 'Your library data'),
          el('p.muted.small', `Books are stored privately in this browser on this device${est ? ` — using ${fmtBytes(est.usage || 0)}` : ''}. Back up to move them to another device or browser, or to share a book with its notes.`),
          el('div.row.gap.wrap',
            el('button.btn.small', { onclick: () => backupLibrary(), html: icon('download', 16) + ' Back up everything (.zip)' }),
            el('button.btn.small', { onclick: async () => { const [f] = await pickFile('.zip'); if (f) { try { await restoreLibrary(f); this.render(); } catch (e) { toast(e.message); } } }, html: icon('upload', 16) + ' Restore from backup' }))),
        el('section', el('h3', 'About'), el('p.muted.small', { html: `Hearth — a calm home for your books. Works offline, no accounts, no tracking. Shortcuts in the reader: <kbd>←</kbd> <kbd>→</kbd> turn pages · <kbd>B</kbd> bookmark · <kbd>F</kbd> full screen · <kbd>+</kbd>/<kbd>−</kbd> size · <kbd>Esc</kbd> back.` }))),
    });
  }
}

const LOGO = `<svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9c4-2 8-2 12 1 4-3 8-3 12-1v16c-4-2-8-2-12 1-4-3-8-3-12-1z"/><path d="M16 10v16"/><path d="M16 4c-1.5 1.5-1.5 3 0 4.5 1.5-1.5 1.5-3 0-4.5z" fill="currentColor" stroke="none" opacity=".8"/></svg>`;
const EMPTY_ART = `<svg viewBox="0 0 220 140" width="220" height="140" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M20 120h180" opacity=".5"/><rect x="40" y="40" width="22" height="80" rx="3" opacity=".7"/><rect x="66" y="28" width="26" height="92" rx="3"/><path d="M98 52l18-6 22 70-18 6z" opacity=".7"/><rect x="146" y="60" width="20" height="60" rx="3" opacity=".5"/><path d="M174 92c6-10 18-10 24 0" opacity=".4"/><circle cx="186" cy="40" r="8" opacity=".35"/></svg>`;
