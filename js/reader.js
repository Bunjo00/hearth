// The reading screen.
import { el, $, $$, icon, iconBtn, toast, modal, promptDialog, confirmDialog, clamp, debounce, fmtDuration, timeAgo, download, safeName, escapeHtml } from './util.js';
import { state, setSetting, onSettings, THEMES, FONTS, currentTheme, getBook, saveBook, getBookFile, annotations, saveAnnot, deleteAnnot, saveAudio, getAudio, addReadingTime } from './state.js';
import { openBook } from './formats.js';
import { FlowView } from './flow.js';
import { PdfView } from './pdfview.js';
import { turnPage, prepareFlip, pageSound } from './turn.js';
import { sound, Scene, SOUNDS, SCENES } from './ambient.js';
import { detectMood } from './mood.js';
import { cloud } from './cloud.js';
import { recordVoice, voicePlayer } from './voice.js';
import { snippetCard } from './snippet.js';
import { exportNotesMarkdown } from './exporter.js';
import { starsView, reviewModal } from './rating.js';

const COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];
const MARGINS = { narrow: 22, normal: 48, wide: 84 };

export class Reader {
  constructor(onClose) { this.onClose = onClose; this.disposers = []; this.annots = []; }

  on(target, ev, fn, opts) { target.addEventListener(ev, fn, opts); this.disposers.push(() => target.removeEventListener(ev, fn, opts)); }

  async open(id, startPos) {
    this.book = await getBook(id);
    if (!this.book) throw new Error('Book not found');
    let blob = await getBookFile(id);
    if (!blob) {
      const w = el('div.import-progress', el('div.spinner'), el('span', 'Downloading the book from your library…')); document.body.append(w);
      try { blob = await cloud.fetchBookFile(this.book); } finally { w.remove(); }
      if (!blob) throw new Error(this.book.hasRemoteFile === false ? 'this book is over 50 MB, so it only lives on the device it was added on' : 'it isn’t downloaded yet — connect to the internet and sign in');
    }
    cloud.openBookId = id;
    this.annots = await annotations(id);
    this.opened = await openBook(this.book, blob);
    this.isPdf = this.opened.kind === 'pdf';
    this.book.prefs ||= {};
    this._build();
    const S = state.settings;
    this.co = { annots: [], states: [], people: {} };
    const getHl = () => [...this.annots.filter((a) => a.type === 'highlight'),
      ...this.co.annots.filter((a) => a.type === 'highlight').map((a) => ({ ...a, color: 'other', ocolor: this.co.people[a.userId]?.color || '#888', who: this.co.people[a.userId]?.display_name || 'Someone' }))];
    if (this.isPdf) {
      this.engine = new PdfView(this.view, this.opened, this.book, { onLocation: (l) => this._onLoc(l), getHighlights: getHl });
      this.engine.setLayout({ mode: S.mode, spread: S.spread, fit: this.book.prefs.fit || 'page', zoom: this.book.prefs.zoom || 1 });
    } else {
      this.engine = new FlowView(this.view, this.opened, this.book, { onLocation: (l) => this._onLoc(l), getHighlights: getHl, onLink: (r) => this.goto(r) });
      this._applyTypography();
      this.engine.setLayout({ mode: S.mode, spread: this._spreadFor() });
    }
    this._applyLook();
    await new Promise((r) => requestAnimationFrame(r));
    const pos = startPos || this.book.pos;
    await this.engine.goto(this.isPdf ? { page: pos?.page || 0 } : { chapter: pos?.chapter || 0, offset: pos?.offset ?? null });
    this.book.lastRead = Date.now(); saveBook(this.book);
    this._bind();
    if (S.autoAmbience) this._autoMood(true); else { this.scene.set(S.scene); if (S.sound !== 'off') sound.play(S.sound); }
    this._timer = setInterval(() => this._tickTime(), 15000);
    this._loadCoReaders();
    this.lastActive = Date.now();
    if (this.book.furthest > (this.book.progress || 0) + 0.02) this._updateFurthest();
  }

  // ---------------- DOM ----------------
  _build() {
    const b = this.book;
    this.root = el('div.reader' + (this.isPdf ? '.is-pdf' : '.is-flow'));
    this.chapLabel = el('div.t2');
    this.bmBtn = iconBtn('bookmark', 'Bookmark this page (B)', () => this.toggleBookmark());
    this.root.addEventListener('mousemove', (e) => { const r = this.root.classList; r.toggle('peek-top', e.clientY < 70); r.toggle('peek-bottom', e.clientY > innerHeight - 80); });
    this.root.addEventListener('mouseleave', () => this.root.classList.remove('peek-top', 'peek-bottom'));
    this.top = el('header.r-top',
      iconBtn('back', 'Back to library (Esc)', () => this.close()),
      el('div.r-title', el('div.t1', b.title), this.chapLabel),
      el('div.r-actions',
        iconBtn('list', 'Contents & notes', () => this.togglePanel('contents')),
        iconBtn('search', 'Search in book', () => this.togglePanel('search')),
        this.bmBtn,
        iconBtn('speaker', 'Read aloud', () => (this.tts ? this.stopTTS() : this.startTTS())),
        iconBtn('leaf', 'Ambience: sounds & scenes', (e) => this.ambientPop(e.currentTarget)),
        this.spreadBtn = iconBtn('pageTwo', 'One page / two pages', () => this.toggleSpread()),
        iconBtn('type', 'Display settings', (e) => this.settingsPop(e.currentTarget)),
        iconBtn('expand', 'Full screen (F)', () => this.fullscreen())));
    this.sceneCanvas = el('canvas.scene');
    this.view = el('div.r-view');
    this.prevBtn = el('button.r-nav.prev', { title: 'Previous page', html: icon('back', 26), onclick: () => this.turn(-1) });
    this.nextBtn = el('button.r-nav.next', { title: 'Next page', html: icon('next', 26), onclick: () => this.turn(1) });
    this.stage = el('main.r-stage', this.sceneCanvas, this.view, this.prevBtn, this.nextBtn);
    this.leftMeta = el('span'); this.rightMeta = el('span');
    this.slider = el('input.r-slider', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Position in book' });
    this.sliderTip = el('div.slider-tip');
    this.furthestBtn = el('button.chip.furthest', { onclick: () => this.gotoFurthest(), hidden: true });
    this.moodChip = el('button.chip.mood-chip', { hidden: true, title: 'Auto ambience — tap to change', onclick: (e) => this.ambientPop(e.currentTarget) });
    this.bottom = el('footer.r-bottom', el('div.r-meta', this.leftMeta, el('span.meta-mid', this.furthestBtn, this.moodChip), this.rightMeta), el('div.slider-wrap', this.slider, this.sliderTip));
    this.panel = el('aside.r-panel');
    this.warm = el('div.overlay-warm'); this.dimmer = el('div.overlay-dim');
    this.ttsBar = el('div.tts-bar', { hidden: true });
    this.root.append(this.top, this.stage, this.bottom, this.panel, this.ttsBar, this.warm, this.dimmer);
    document.body.append(this.root);
    this.scene = new Scene(this.sceneCanvas);
  }

  _spreadFor() {
    const S = state.settings;
    if (S.mode === 'scroll') return 'single';
    if (S.spread === 'double') return 'double';
    if (S.spread === 'single') return 'single';
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    return w > 1050 && w > h * 1.15 ? 'double' : 'single';
  }

  _applyTypography() {
    const S = state.settings, r = this.root.style;
    r.setProperty('--rfont', (FONTS.find((f) => f.id === S.font) || FONTS[0]).css);
    r.setProperty('--rsize', S.size + 'px');
    r.setProperty('--rline', S.line);
    r.setProperty('--rmargin', MARGINS[S.margin] + 'px');
    r.setProperty('--ralign', S.justify ? 'justify' : 'left');
    r.setProperty('--rhyph', S.hyphens ? 'auto' : 'manual');
    if (this.book.lang) this.view.lang = this.book.lang;
    const sp = this._spreadFor();
    this.view.classList.toggle('two', sp === 'double');
    this.view.classList.toggle('scrolling', S.mode === 'scroll');
  }

  _darkMode() {
    const pref = this.book.prefs.dark || 'auto';
    if (pref !== 'auto') return pref;
    const t = currentTheme();
    return t.dark ? (this.isPdf ? 'invert' : 'dim') : t.id === 'sepia' ? 'sepia' : 'off';
  }
  _applyLook() {
    const S = state.settings;
    this.root.dataset.dark = this._darkMode();
    this.warm.style.opacity = S.warmth / 100 * 0.45;
    this.dimmer.style.opacity = S.dim / 100 * 0.6;
    this.root.dataset.flip = S.flip;
    this.root.dataset.scenePos = S.sceneBehind ? 'behind' : 'over';
  }

  toggleSpread() {
    const two = this._spreadNow();
    if (state.settings.mode === 'scroll') setSetting('mode', 'paged');
    setSetting('spread', two ? 'single' : 'double');
    toast(two ? 'One page' : 'Two pages, like an open book', { ms: 1200 });
  }
  _updateSpreadBtn() {
    if (!this.spreadBtn) return;
    const two = this._spreadNow();
    this.spreadBtn.innerHTML = icon(two ? 'pageTwo' : 'pageOne');
    this.spreadBtn.title = two ? 'Showing two pages — switch to one' : 'Showing one page — switch to two';
  }
  _paperEdges(percent) {
    // little stacked page edges either side, thicker where more pages remain
    if (this.isPdf || state.settings.mode === 'scroll') { this.view.style.removeProperty('--edges'); return; }
    const two = this._spreadNow();
    const R = Math.round((1 - percent) * 5) + 1, L = two ? Math.round(percent * 5) + 1 : 0;
    const sh = [];
    for (let k = 1; k <= Math.max(L, R); k++) {
      if (k <= R) sh.push(`${k * 2 - 1}px ${k * 0.6}px 0 -0.5px var(--page)`, `${k * 2}px ${k * 0.6}px 0 -0.5px var(--edge-line)`);
      if (k <= L) sh.push(`${-(k * 2 - 1)}px ${k * 0.6}px 0 -0.5px var(--page)`, `${-k * 2}px ${k * 0.6}px 0 -0.5px var(--edge-line)`);
    }
    this.view.style.setProperty('--edges', sh.join(', '));
  }

  // ---------------- co-readers (shared spaces) ----------------
  /** If another of your devices is further along, or read more recently, offer to jump there. */
  async _checkOtherDevice() {
    try {
      const r = await cloud.myState(this.book.id);
      if (!r?.pos || r.at <= (this.book.stateUpdatedAt || 0) + 2000) return;
      const here = this.book.pos || {}, there = r.pos;
      if (JSON.stringify(here) === JSON.stringify(there)) return;
      const pct = Math.round((r.progress || 0) * 100);
      toast(`You read to ${pct}%${r.chapterTitle ? ' · ' + r.chapterTitle : ''} on another device`, { ms: 9000, action: { label: 'Jump there', run: () => this.goto(there) } });
    } catch {}
  }
  async _loadCoReaders() {
    this._checkOtherDevice();
    this._vis = () => { if (!document.hidden) { this._checkOtherDevice(); this._refreshCo(); } };
    document.addEventListener('visibilitychange', this._vis);
    if (!cloud.linked || !navigator.onLine) return;
    // notes are shared with your spaces unless you turn it off for this book
    if (this.book.prefs.shareNotes === undefined) { this.book.prefs.shareNotes = true; await saveBook(this.book); cloud.setNotesShared(this.book.id, true).catch(() => {}); }
    clearInterval(this._coTimer); document.removeEventListener('visibilitychange', this._vis); this._coTimer = setInterval(() => { if (!document.hidden) this._refreshCo(); }, 45000);
    await this._refreshCo();
  }
  async _refreshCo() {
    try {
      const before = JSON.stringify(this.co.annots.map((a) => [a.id, a.updated]));
      this.co = await cloud.coReaders(this.book.id);
      if (JSON.stringify(this.co.annots.map((a) => [a.id, a.updated])) !== before) this.engine.refreshHighlights();
      if (this.panel.classList.contains('open')) this._renderPanel();
    } catch (e) { console.warn(e); }
  }
  _coLine() {
    const rows = this.co.states.filter((s) => s.state && (s.state.progress || s.state.rating || s.state.review));
    if (!rows.length) return null;
    return el('div.co-readers', rows.map((s) => { const p = this.co.people[s.user_id];
      return el('div.co-reader', el('span.avatar.tiny', { style: { background: p?.color } }, (p?.display_name || '?')[0].toUpperCase()),
        el('div.grow', el('div', el('strong', p?.display_name || 'Someone'), el('span.muted', ` · ${s.state.finished ? 'finished' : Math.round((s.state.progress || 0) * 100) + '%'}${s.state.chapterTitle ? ' · ' + s.state.chapterTitle : ''}`)),
          s.state.rating ? starsView(s.state.rating, 12) : null, s.state.review ? el('div.muted.small.co-review', `“${s.state.review.slice(0, 160)}${s.state.review.length > 160 ? '…' : ''}”`) : null)); }));
  }

  // ---------------- auto ambience ----------------
  async _pageText() {
    if (this.isPdf) { const g = this.engine._group(this.engine.page); return (await Promise.all(g.map((p) => this.engine.pageText(p)))).join(' '); }
    return this.engine.textFrom(this.engine.currentOffset(), 1900 * (this.engine.columns || 1));
  }
  async _autoMood(first = false) {
    if (!state.settings.autoAmbience || !this.engine) return;
    let text = ''; try { text = await this._pageText(); } catch {}
    const m = detectMood(text);
    if (m) {
      this._moodMiss = 0;
      if (m.id !== this._mood?.id) { this._mood = m; this.scene.set(m.scene, !first); sound.play(m.sound); }
    } else if (++this._moodMiss >= 4 && this._mood) {
      // nothing atmospheric for a few pages: drift back to calm
      this._mood = null; this.scene.set('none', true); sound.play('off');
    } else if (first) { this.scene.set('none'); }
    this.moodChip.hidden = false;
    this.moodChip.innerHTML = `${icon('sparkle', 13)} ${this._mood ? this._mood.label : 'Auto'}`;
  }
  _stopAutoMood() {
    this._mood = null; this._moodMiss = 0; this.moodChip.hidden = true;
    const S = state.settings; this.scene.set(S.scene, true); sound.play(S.sound);
  }

  // ---------------- location ----------------
  _onLoc(loc) {
    this.loc = loc;
    const b = this.book;
    this.chapLabel.textContent = this.isPdf ? '' : loc.chapterTitle || '';
    const S = state.settings;
    let left, right;
    if (this.isPdf) {
      const mins = loc.pagesLeft * 1.4;
      left = `Page ${loc.page + 1} of ${loc.pages}`;
      right = `${Math.round(loc.percent * 100)}%${loc.pagesLeft ? ` · ~${fmtDuration(mins * 60)} left` : ''}`;
    } else {
      const cpm = S.wpm * 5.6;
      const lens = b.chapterLens || [];
      const after = lens.slice(loc.chapter + 1).reduce((x, y) => x + y, 0);
      const chMin = loc.remainingChars / cpm, bookMin = (after + loc.remainingChars) / cpm;
      left = loc.pagesLeft > 0 ? `${loc.pagesLeft} page${loc.pagesLeft > 1 ? 's' : ''} left in chapter · ~${fmtDuration(Math.max(60, chMin * 60))}` : (loc.chapter < this.opened.chapters.length - 1 ? 'Last page of chapter' : 'End of book');
      right = `${Math.round(loc.percent * 100)}%${bookMin > 1 ? ` · ~${fmtDuration(bookMin * 60)} in book` : ''}`;
    }
    this.leftMeta.textContent = left; this.rightMeta.textContent = right;
    if (!this.scrubbing) this.slider.value = Math.round(loc.percent * 1000);
    this.slider.style.setProperty('--p', loc.percent * 100 + '%');
    this.prevBtn.disabled = !this.engine.canStep(-1);
    this.nextBtn.disabled = !this.engine.canStep(1);
    // save
    b.pos = this.isPdf ? { page: loc.page } : { chapter: loc.chapter, offset: loc.offset };
    b.progress = loc.percent; b.chapterTitle = this.isPdf ? `Page ${loc.page + 1}` : loc.chapterTitle;
    if (loc.percent > (b.furthest || 0)) { b.furthest = loc.percent; b.furthestPos = b.pos; }
    if (loc.percent >= 0.999 && !b.finished) { b.finished = true; b.finishedAt = Date.now(); toast('You finished the book. Lovely.'); if (!b.rating) setTimeout(() => reviewModal(b, { title: 'How was it?', intro: 'You reached the end. Leave a rating and a few words while it is fresh.', onClose: () => this._save() }), 1200); }
    b.lastRead = Date.now();
    this._save();
    this._updateBookmarkBtn();
    this._updateFurthest();
    this._updateSpreadBtn();
    this._paperEdges(loc.percent);
    if (state.settings.autoAmbience) { clearTimeout(this._moodT); this._moodT = setTimeout(() => this._autoMood(), 600); }
    if (this.panelTab === 'contents') this._markCurrentToc();
  }
  _save = debounce(() => saveBook(this.book), 600);

  _updateFurthest() {
    const b = this.book, cur = this.loc?.percent ?? b.progress;
    const show = b.furthestPos && b.furthest - cur > 0.015;
    this.furthestBtn.hidden = !show;
    if (show) this.furthestBtn.innerHTML = `${icon('next', 14)} Jump to furthest · ${Math.round(b.furthest * 100)}%`;
  }
  async gotoFurthest() { const p = this.book.furthestPos; if (p) await this.goto(p); }

  async goto(pos) {
    this._hidePop();
    if (this.isPdf) await this.engine.goto({ page: pos.page ?? 0 });
    else await this.engine.goto({ chapter: pos.chapter ?? 0, offset: pos.offset ?? null, anchor: pos.anchor || null });
  }

  percentToPos(p) {
    if (this.isPdf) return { page: Math.round(p * (this.engine.pages - 1)) };
    const lens = this.book.chapterLens || []; const total = lens.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let i = 0; i < lens.length; i++) {
      if (acc + lens[i] >= p * total || i === lens.length - 1) return { chapter: i, offset: Math.max(0, Math.round(p * total - acc)) };
      acc += lens[i];
    }
    return { chapter: 0, offset: 0 };
  }

  // ---------------- turning ----------------
  _spreadNow() { return this.isPdf ? this.engine.spread : this.engine.columns === 2; }
  async turn(dir) {
    if (this.turning) { this._queued = dir; return; }
    if (!this.engine.canStep(dir)) { this.stage.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-dir * 8}px)` }, { transform: 'translateX(0)' }], { duration: 260 }); return; }
    this.turning = true; this._hidePop(); getSelection().removeAllRanges();
    const S = state.settings;
    const style = S.mode === 'scroll' ? 'none' : S.flip;
    if (S.pageSound && style !== 'none') pageSound(0.6);
    try { await turnPage({ host: this.view, getView: () => this.engine.viewport, dir, style, doStep: (d) => this.engine.step(d), spread: this._spreadNow(), isPdf: this.isPdf }); }
    catch (e) { console.error(e); this.view.querySelectorAll('.flip-layer').forEach((n) => n.remove()); }
    this.turning = false;
    if (this._queued) { const q = this._queued; this._queued = 0; this.turn(q); }
  }

  /** Grab-and-drag page turning (book style). */
  _dragStart(e, down) {
    const S = state.settings;
    if (S.mode !== 'paged' || S.flip !== 'book' || this.turning || this._drag) return false;
    if (e.target.closest('a, mark, img, svg, button, .popover, .r-nav')) return false;
    if (e.pointerType === 'mouse') {
      // with a mouse, drag from the page edges (dragging over text selects it instead)
      const r = this.view.getBoundingClientRect();
      const edge = Math.min(90, r.width * 0.12);
      if (!(down.x < r.left + edge || down.x > r.right - edge)) return false;
    }
    return true;
  }
  _dragMove(e, down) {
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!this._drag) {
      if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
      const dir = dx < 0 ? 1 : -1;
      if (!this.engine.canStep(dir)) return;
      getSelection().removeAllRanges(); this._hidePop();
      try { this.stage.setPointerCapture(e.pointerId); } catch {}
      const r = this.view.getBoundingClientRect();
      const d = this._drag = { dir, width: this._spreadNow() ? r.width / 2 : r.width, p: 0, samples: [] };
      this.turning = true;
      if (state.settings.pageSound) pageSound(0.6);
      d.ready = prepareFlip({ host: this.view, getView: () => this.engine.viewport, dir, doStep: (x) => this.engine.step(x), spread: this._spreadNow(), isPdf: this.isPdf })
        .then((f) => { d.f = f; if (f) f.set(d.p); return f; }).catch((err) => { console.error(err); return null; });
    }
    const d = this._drag;
    d.p = clamp((d.dir > 0 ? -dx : dx) / (d.width * 1.05), 0, 1);
    d.samples.push([performance.now(), e.clientX]); if (d.samples.length > 6) d.samples.shift();
    d.f?.set(d.p);
    e.preventDefault();
  }
  async _dragEnd(cancelled) {
    const d = this._drag; if (!d) return false;
    this._drag = null;
    const f = await d.ready;
    if (!f) { this.turning = false; return true; }
    let v = 0;
    if (d.samples.length > 1) { const [t0, x0] = d.samples[0], [t1, x1] = d.samples[d.samples.length - 1]; v = ((x1 - x0) / Math.max(1, t1 - t0)) * (d.dir > 0 ? -1 : 1); }
    const commit = !cancelled && (d.p > 0.33 || v > 0.35) && v > -0.3;
    await f.animate(commit ? 1 : 0, { duration: (commit ? 1 - d.p : d.p) * 700 + 120 });
    if (!commit) await this.engine.step(-d.dir);
    f.destroy();
    this.turning = false;
    return true;
  }

  // ---------------- events ----------------
  _bind() {
    const S = () => state.settings;
    this.on(window, 'keydown', (e) => {
      if (e.target.closest?.('input:not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable]') || $('.modal-wrap')) return;
      this.lastActive = Date.now();
      const k = e.key;
      if ((e.ctrlKey || e.metaKey) && (k === 'f' || k === 'F')) { e.preventDefault(); this.togglePanel('search'); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey && S().mode !== 'scroll')) { e.preventDefault(); this.turn(1); }
      else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey && S().mode !== 'scroll')) { e.preventDefault(); this.turn(-1); }
      else if (k === 'Escape') { if (this._pop) this._hidePop(); else if (this.panel.classList.contains('open')) this.togglePanel(); else this.close(); }
      else if (k === 'b' || k === 'B') this.toggleBookmark();
      else if (k === 'f' || k === 'F') this.fullscreen();
      else if (k === '+' || k === '=') this.zoom(1);
      else if (k === '-' || k === '_') this.zoom(-1);
    });
    // taps & swipes
    let down = null;
    this.on(this.stage, 'pointerdown', (e) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY, t: Date.now(), type: e.pointerType };
      down.canDrag = this._dragStart(e, down);
      this.lastActive = Date.now();
    });
    this.on(this.stage, 'pointermove', (e) => { if (down?.canDrag) this._dragMove(e, down); });
    this.on(this.stage, 'pointercancel', () => { down = null; this._dragEnd(true); });
    this.on(this.stage, 'pointerup', (e) => {
      if (this._drag) { down = null; this._dragEnd(false); return; }
      if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y, dt = Date.now() - down.t; const d0 = down; down = null;
      if (e.target.closest('.r-nav, .popover, button, a, input')) return;
      const sel = getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) { setTimeout(() => this._maybeSelectionPop(), 10); return; }
      if (d0.type !== 'mouse' && state.settings.flip !== 'book' && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 700 && S().mode !== 'scroll') { this.turn(dx < 0 ? 1 : -1); return; }
      if (Math.hypot(dx, dy) > 8 || dt > 500) return;
      // highlight hit?
      const hit = this._highlightAt(e);
      if (hit) { this._highlightPop(hit, e); return; }
      if (this._pop) { this._hidePop(); return; }
      const img = e.target.closest('.fv-flow img, .fv-flow svg');
      if (img) { this._lightbox(img); return; }
      const r = this.stage.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width;
      if (S().mode === 'scroll') { if (x > 0.3 && x < 0.7) this.root.classList.toggle('immersive'); return; }
      if (x < 0.28) this.turn(-1); else if (x > 0.72) this.turn(1); else this.root.classList.toggle('immersive');
    });
    // wheel: turn pages in paged mode; ctrl/pinch = zoom
    let acc = 0, lastWheel = 0;
    this.on(this.stage, 'wheel', (e) => {
      this.lastActive = Date.now();
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); acc += e.deltaY; if (Math.abs(acc) > 40) { this.zoom(acc < 0 ? 1 : -1, 0.1); acc = 0; } return; }
      if (S().mode === 'scroll' || e.target.closest('.r-panel, .popover')) return;
      if (this.isPdf) { const sc = this.engine.scroller; if (sc.scrollHeight > sc.clientHeight + 2) { const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2, atTop = sc.scrollTop <= 0; if ((e.deltaY > 0 && !atBottom) || (e.deltaY < 0 && !atTop)) return; } }
      e.preventDefault();
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      acc += d;
      if (Math.abs(acc) > 60 && Date.now() - lastWheel > 450) { lastWheel = Date.now(); this.turn(acc > 0 ? 1 : -1); acc = 0; }
      clearTimeout(this._wt); this._wt = setTimeout(() => (acc = 0), 200);
    }, { passive: false });
    this.on(document, 'selectionchange', debounce(() => { if (!down) this._maybeSelectionPop(); }, 350));
    this.on(document, 'pointermove', () => (this.lastActive = Date.now()), { passive: true });
    // slider
    this.on(this.slider, 'input', () => {
      this.scrubbing = true;
      const p = this.slider.value / 1000; this.slider.style.setProperty('--p', p * 100 + '%');
      const pos = this.percentToPos(p);
      this.sliderTip.textContent = this.isPdf ? `Page ${pos.page + 1}` : `${Math.round(p * 100)}% · ${this.opened.chapters[pos.chapter]?.title || ''}`;
      this.sliderTip.style.left = p * 100 + '%'; this.sliderTip.classList.add('show');
    });
    this.on(this.slider, 'change', async () => { this.sliderTip.classList.remove('show'); await this.goto(this.percentToPos(this.slider.value / 1000)); this.scrubbing = false; });
    // resize → re-decide two-page spread
    const ro = new ResizeObserver(debounce(() => {
      if (this.isPdf) return;
      const sp = this._spreadFor();
      if ((sp === 'double') !== this.view.classList.contains('two')) { this.view.classList.toggle('two', sp === 'double'); this.engine.setLayout({ mode: state.settings.mode, spread: sp }); }
    }, 150));
    ro.observe(this.stage); this.disposers.push(() => ro.disconnect());
    this.disposers.push(onSettings((k) => this._settingChanged(k)));
    this.on(document, 'visibilitychange', () => { if (document.hidden) saveBook(this.book); });
  }

  _settingChanged(k) {
    const S = state.settings;
    if (['font', 'size', 'line', 'margin', 'justify', 'hyphens'].includes(k) && !this.isPdf) { this._applyTypography(); requestAnimationFrame(() => this.engine.relayout()); }
    if (k === 'mode' || k === 'spread') {
      if (this.isPdf) { this.engine.setLayout({ mode: S.mode, spread: S.spread }); this.engine.relayout(); }
      else { this._applyTypography(); this.engine.setLayout({ mode: S.mode, spread: this._spreadFor() }); requestAnimationFrame(() => this.engine.relayout()); }
    }
    if (['theme', 'warmth', 'dim', 'flip'].includes(k)) this._applyLook();
    if (k === 'scene' && !S.autoAmbience) this.scene.set(S.scene, true);
    if (k === 'sound' && !S.autoAmbience) sound.play(S.sound);
    if (k === 'autoAmbience') { if (S.autoAmbience) { this._mood = null; this._autoMood(); } else this._stopAutoMood(); }
    if (k === 'volume') sound.setVolume(S.volume);
  }

  zoom(dir, step) {
    if (this.isPdf) {
      const z = clamp((this.book.prefs.zoom || 1) * (dir > 0 ? 1 + (step || 0.15) : 1 / (1 + (step || 0.15))), 0.4, 5);
      this.book.prefs.zoom = Math.round(z * 100) / 100; this._save();
      this.engine.setLayout({ zoom: this.book.prefs.zoom });
      clearTimeout(this._zt); this._zt = setTimeout(() => this.engine.relayout(), 120);
      toast(`Zoom ${Math.round(this.book.prefs.zoom * 100)}%`, { ms: 900 });
    } else {
      setSetting('size', clamp(state.settings.size + dir, 12, 40));
      toast(`Text size ${state.settings.size}`, { ms: 900 });
    }
  }
  fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }

  // ---------------- selection & highlights ----------------
  _selRange() {
    const sel = getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!this.view.contains(r.commonAncestorContainer)) return null;
    if (!r.toString().trim()) return null;
    return r;
  }
  _overlapping(start, end) {
    return this.annots.filter((x) => x.type === 'highlight' && x.chapter === this.engine.chapter && x.start < end && x.end > start);
  }
  _maybeSelectionPop() {
    const r = this._selRange(); if (!r) return;
    const rect = r.getBoundingClientRect();
    let hit = [];
    if (!this.isPdf) { try { const o = this.engine.selectionOffsets(r); hit = this._overlapping(o.start, o.end); } catch {} }
    const colors = el('div.pop-colors', COLORS.map((c) => el('button.dot.hl-' + c, { title: `Highlight ${c}`, onclick: () => this._createHighlight(r, { color: c }) })));
    this._showPop(rect, [colors, el('div.pop-actions',
      this._popBtn('note', 'Note', () => this._createHighlight(r, { withNote: true })),
      this._popBtn('mic', 'Voice', () => this._createHighlight(r, { withVoice: true })),
      this._popBtn('quote', 'Snippet', () => this._createHighlight(r, { snippet: true })),
      this._popBtn('copy', 'Copy', () => { navigator.clipboard?.writeText(r.toString()); toast('Copied'); this._hidePop(); }),
      !this.isPdf ? this._popBtn('speaker', 'Read', () => { const o = this.engine.selectionOffsets(r); this._hidePop(); getSelection().removeAllRanges(); this.startTTS(o.start); }) : null,
      this._popBtn('search', 'Find', () => { const t = r.toString().trim().slice(0, 80); this._hidePop(); this.togglePanel('search', t); }),
      hit.length ? this._popBtn('trash', hit.length > 1 ? `Remove ${hit.length}` : 'Unhighlight', async () => { getSelection().removeAllRanges(); this._hidePop(); await this._removeMany(hit); }) : null,
    )]);
  }
  _popBtn(ic, label, fn) { return el('button.pop-btn', { onclick: fn, title: label }, el('span', { html: icon(ic, 18) }), el('small', label)); }

  _showPop(rect, content) {
    this._hidePop();
    const p = el('div.popover.sel-pop', content);
    document.body.append(p);
    const pw = p.offsetWidth, ph = p.offsetHeight;
    let x = rect.left + rect.width / 2 - pw / 2, y = rect.top - ph - 12;
    const touch = matchMedia('(pointer: coarse)').matches;
    if (y < 60 || touch) y = rect.bottom + 14;
    if (y + ph > innerHeight - 10) y = Math.max(10, rect.top - ph - 12);
    p.style.left = clamp(x, 8, innerWidth - pw - 8) + 'px'; p.style.top = y + 'px';
    requestAnimationFrame(() => p.classList.add('in'));
    this._pop = p;
  }
  _hidePop() { this._pop?.remove(); this._pop = null; }

  async _createHighlight(range, { color = 'yellow', withNote, withVoice, snippet } = {}) {
    let a;
    if (this.isPdf) {
      const h = this.engine.selectionToHighlight(range); if (!h) return;
      a = { type: 'highlight', bookId: this.book.id, page: h.page, rects: h.rects, text: h.text, color, loc: { page: h.page }, where: `Page ${h.page + 1}` };
    } else {
      const { start, end } = this.engine.selectionOffsets(range);
      a = { type: 'highlight', bookId: this.book.id, chapter: this.engine.chapter, start, end, text: range.toString().replace(/\s+/g, ' ').trim(), color, loc: { chapter: this.engine.chapter, offset: start }, where: this.loc?.chapterTitle || '' };
      // one layer only: fold any of my highlights this touches into a single highlight
      const over = this._overlapping(start, end);
      if (over.length) {
        const keep = over[0];
        a.start = Math.min(start, ...over.map((o) => o.start)); a.end = Math.max(end, ...over.map((o) => o.end));
        const r2 = this.engine.rangeFor(a.start, a.end); if (r2) a.text = r2.toString().replace(/\s+/g, ' ').trim();
        a.note = over.map((o) => o.note).filter(Boolean).join('\n\n') || undefined;
        Object.assign(keep, { start: a.start, end: a.end, text: a.text, color, note: a.note, loc: { chapter: keep.chapter, offset: a.start } });
        for (const o of over.slice(1)) { if (o.audioId && !keep.audioId) { keep.audioId = o.audioId; keep.duration = o.duration; } await deleteAnnot({ ...o, audioId: o.audioId === keep.audioId ? undefined : o.audioId }); }
        this.annots = this.annots.filter((x) => !over.slice(1).includes(x));
        a = keep;
      }
    }
    a.snippet = !!snippet;
    getSelection().removeAllRanges(); this._hidePop();
    await saveAnnot(a); if (!this.annots.includes(a)) this.annots.push(a); this.engine.refreshHighlights();
    if (withNote) await this._editNote(a);
    if (withVoice) await this._recordFor(a);
    if (snippet) snippetCard(a, this.book);
    this._refreshPanel();
  }

  _highlightAt(e) {
    const m = e.target.closest?.('mark.hl');
    const find = (id) => this.annots.find((a) => a.id === id) || this.co.annots.find((a) => a.id === id);
    if (m) { this._hlStack = (m.dataset.ids || m.dataset.id).split(' ').map(find).filter(Boolean); return find(m.dataset.id); }
    this._hlStack = null;
    if (this.isPdf) {
      for (const d of this.view.querySelectorAll('.pdf-hl')) {
        const r = d.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return this.annots.find((a) => a.id === d.dataset.id) || this.co.annots.find((a) => a.id === d.dataset.id);
      }
    }
    return null;
  }

  _whoBlock(a) {
    const p = a.other ? this.co.people[a.userId] : { display_name: 'You', color: state.profile?.color || 'var(--accent)' };
    const what = a.audioId && a.note ? 'highlighted, noted & recorded' : a.audioId ? 'highlighted & recorded' : a.note ? 'highlighted & noted' : 'highlighted';
    return el('div.pop-person', { style: { '--oc': p?.color || '#888' } },
      el('div.pop-who', el('span.avatar.tiny', { style: { background: p?.color } }, (p?.display_name || '?')[0].toUpperCase()), el('strong', p?.display_name || 'Someone'), el('span.muted.small', ' ' + what), el('span.muted.small.grow.right', timeAgo(a.updated || a.created))),
      a.note ? el('div.pop-note', a.note) : null, a.audioId ? el('div.pop-voice', voicePlayer(a.audioId, a.duration, a)) : null);
  }
  _highlightPop(a, e) {
    const stack = this._hlStack?.length ? this._hlStack : [a];
    const others = stack.filter((x) => x.other);
    const rect = { left: e.clientX, right: e.clientX, top: e.clientY - 10, bottom: e.clientY + 10, width: 0 };
    if (a.other) {
      this._showPop(rect, [...others.map((x) => this._whoBlock(x)),
        el('div.pop-actions', this._popBtn('copy', 'Copy', () => { navigator.clipboard?.writeText(a.text); toast('Copied'); this._hidePop(); }))]);
      return;
    }
    const colors = el('div.pop-colors', COLORS.map((c) => el('button.dot.hl-' + c + (a.color === c ? '.on' : ''), { title: c, onclick: async () => { a.color = c; await saveAnnot(a); this.engine.refreshHighlights(); this._hidePop(); this._refreshPanel(); } })));
    const noteView = a.note ? el('div.pop-note', a.note) : null;
    this._showPop(rect, [colors, others.length ? this._whoBlock(a) : noteView,
      !others.length && a.audioId ? el('div.pop-voice', voicePlayer(a.audioId, a.duration, a)) : null,
      ...others.map((x) => this._whoBlock(x)),
      el('div.pop-actions',
        this._popBtn('note', a.note ? 'Edit note' : 'Note', async () => { this._hidePop(); await this._editNote(a); }),
        this._popBtn('mic', a.audioId ? 'Re-record' : 'Voice', async () => { this._hidePop(); await this._recordFor(a); }),
        this._popBtn('quote', 'Snippet', async () => { this._hidePop(); a.snippet = true; await saveAnnot(a); snippetCard(a, this.book); this._refreshPanel(); }),
        this._popBtn('copy', 'Copy', () => { navigator.clipboard?.writeText(a.text); toast('Copied'); this._hidePop(); }),
        this._popBtn('trash', 'Remove', async () => { this._hidePop(); await this._removeAnnot(a); }))]);
  }

  async _removeMany(list) {
    for (const a of list) await deleteAnnot(a);
    this.annots = this.annots.filter((x) => !list.includes(x)); this.engine.refreshHighlights(); this._refreshPanel();
    toast(list.length > 1 ? `Removed ${list.length} highlights` : 'Highlight removed', { action: { label: 'Undo', run: async () => { for (const a of list) { delete a.audioId; await saveAnnot(a); this.annots.push(a); } this.engine.refreshHighlights(); this._refreshPanel(); } } });
  }
  async _removeAnnot(a) {
    await deleteAnnot(a); this.annots = this.annots.filter((x) => x.id !== a.id);
    this.engine.refreshHighlights(); this._refreshPanel(); this._updateBookmarkBtn();
    toast('Removed', { action: { label: 'Undo', run: async () => { delete a.audioId; await saveAnnot(a); this.annots.push(a); this.engine.refreshHighlights(); this._refreshPanel(); this._updateBookmarkBtn(); } } });
  }

  async _editNote(a) {
    const v = await promptDialog(a.note ? 'Edit note' : 'Add a note', { value: a.note || '', multiline: true, label: a.text ? `“${a.text.slice(0, 160)}${a.text.length > 160 ? '…' : ''}”` : '', placeholder: 'Your thoughts…' });
    if (v == null) return;
    a.note = v.trim(); await saveAnnot(a);
    if (!this.annots.includes(a)) this.annots.push(a);
    this.engine.refreshHighlights(); this._refreshPanel();
  }
  async _recordFor(a) {
    const rec = await recordVoice(a.text ? `“${a.text.slice(0, 120)}${a.text.length > 120 ? '…' : ''}”` : 'Voice note');
    if (!rec) return;
    if (a.audioId) await deleteAnnot({ id: '__none', audioId: a.audioId }).catch(() => {});
    a.audioId = await saveAudio(rec.blob); a.duration = rec.duration; a.audioUploaded = false;
    await saveAnnot(a); if (!this.annots.includes(a)) this.annots.push(a);
    this.engine.refreshHighlights(); this._refreshPanel();
    toast('Voice note saved');
  }
  _hereContext() {
    if (this.isPdf) return { loc: { page: this.loc.page }, where: `Page ${this.loc.page + 1}`, context: '' };
    const off = this.engine.currentOffset();
    return { loc: { chapter: this.engine.chapter, offset: off }, where: this.loc?.chapterTitle || '', context: this.engine.textFrom(off, 200).replace(/\s+/g, ' ').trim().slice(0, 140) };
  }
  async addNoteHere() { const a = { type: 'note', bookId: this.book.id, ...this._hereContext() }; await this._editNote(a); }
  async addVoiceHere() { const a = { type: 'voice', bookId: this.book.id, ...this._hereContext() }; await this._recordFor(a); }

  // ---------------- bookmarks ----------------
  _bookmarkHere() {
    const bms = this.annots.filter((a) => a.type === 'bookmark');
    if (this.isPdf) { const g = this.engine._group(this.engine.page); return bms.find((b) => g.includes(b.loc.page)); }
    if (!this.loc) return null;
    return bms.find((b) => b.loc.chapter === this.engine.chapter && (state.settings.mode === 'scroll' ? Math.abs(this.engine.offsetToPage(b.loc.offset) - this.engine.clip.scrollTop) < this.engine.H : this.engine.offsetToPage(b.loc.offset) === this.engine.page));
  }
  _updateBookmarkBtn() { const on = !!this._bookmarkHere(); this.bmBtn.innerHTML = icon(on ? 'bookmarkFill' : 'bookmark'); this.bmBtn.classList.toggle('active', on); }
  async toggleBookmark() {
    const ex = this._bookmarkHere();
    if (ex) { await deleteAnnot(ex); this.annots = this.annots.filter((a) => a !== ex); toast('Bookmark removed'); }
    else { const a = { type: 'bookmark', bookId: this.book.id, ...this._hereContext(), percent: this.loc.percent }; await saveAnnot(a); this.annots.push(a); toast('Bookmarked'); }
    this._updateBookmarkBtn(); this._refreshPanel();
  }

  // ---------------- side panel ----------------
  togglePanel(tab, query) {
    const open = this.panel.classList.contains('open');
    if (open && (!tab || tab === this.panelTab) && query == null) { this.panel.classList.remove('open'); this.panelTab = null; return; }
    this.panelTab = tab || 'contents';
    this._renderPanel(query);
    this.panel.classList.add('open');
  }
  _refreshPanel() { if (this.panel.classList.contains('open') && this.panelTab !== 'search') this._renderPanel(); }

  _renderPanel(query) {
    const tabs = [['contents', 'Contents'], ['notes', 'Notes'], ['bookmarks', 'Bookmarks'], ['search', 'Search']];
    const head = el('div.panel-head', el('div.tabs', tabs.map(([id, label]) => el('button.tab' + (this.panelTab === id ? '.on' : ''), { onclick: () => { this.panelTab = id; this._renderPanel(); } }, label,
      id === 'notes' ? el('span.count', this.annots.filter((a) => a.type !== 'bookmark').length || '') : null))),
    iconBtn('x', 'Close panel', () => this.togglePanel()));
    const body = el('div.panel-body');
    this.panel.replaceChildren(head, body);
    ({ contents: () => this._panelContents(body), notes: () => this._panelNotes(body), bookmarks: () => this._panelBookmarks(body), search: () => this._panelSearch(body, query) })[this.panelTab]();
  }

  _panelContents(body) {
    const items = this.opened.toc.length ? this.opened.toc : (this.isPdf ? [] : this.opened.chapters.map((c, i) => ({ label: c.title, chapter: i, depth: 0 })));
    const b = this.book;
    body.append(el('div.book-mini', el('img', { src: URL.createObjectURL(b.cover), alt: '' }), el('div', el('strong', b.title), el('div.muted', b.author || ''), el('div.muted.small', `${Math.round((this.loc?.percent || 0) * 100)}% read · ${fmtDuration(b.timeRead)} spent`),
      el('button.rate-link', { onclick: () => reviewModal(b, { onClose: () => this._renderPanel() }) }, b.rating ? starsView(b.rating, 15) : null, el('span', b.rating || b.review ? 'Edit review' : '★ Rate & review')))));
    const co = this._coLine(); if (co) body.append(co);
    if (this.isPdf) {
      const inp = el('input.input', { type: 'number', min: 1, max: this.engine.pages, placeholder: `Go to page (1–${this.engine.pages})` });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.goto({ page: clamp(+inp.value - 1, 0, this.engine.pages - 1) }); });
      body.append(el('div.row.gap', inp));
    }
    if (!items.length) { body.append(el('p.muted.center', 'This book has no table of contents.')); return; }
    const list = el('div.toc');
    items.forEach((t, i) => list.append(el('button.toc-item', { dataset: { i }, style: { paddingLeft: 14 + t.depth * 16 + 'px' }, onclick: () => { this.goto(this.isPdf ? { page: t.page ?? 0 } : { chapter: t.chapter, anchor: t.anchor }); if (innerWidth < 800) this.togglePanel(); } },
      el('span', t.label), this.isPdf && t.page != null ? el('span.muted', t.page + 1) : null)));
    body.append(list);
    this._tocItems = items; this._markCurrentToc(true);
  }
  _markCurrentToc(scroll) {
    if (!this._tocItems || !this.loc) return;
    let cur = -1;
    this._tocItems.forEach((t, i) => { if (this.isPdf ? t.page != null && t.page <= this.loc.page : t.chapter <= this.loc.chapter) cur = i; });
    $$('.toc-item', this.panel).forEach((b) => b.classList.toggle('current', +b.dataset.i === cur));
    if (scroll) $('.toc-item.current', this.panel)?.scrollIntoView({ block: 'center' });
  }

  _posKey(a) { return this.isPdf ? (a.loc?.page ?? a.page) * 1e4 + (a.rects?.[0]?.y || 0) * 1e3 : (a.loc?.chapter ?? 0) * 1e9 + (a.start ?? a.loc?.offset ?? 0); }

  _panelNotes(body) {
    this._noteFilter ||= 'all';
    const filters = [['all', 'All'], ['highlight', 'Highlights'], ['note', 'Notes'], ['voice', 'Voice'], ['snippet', 'Snippets']];
    if (this.co.annots.length) filters.push(['others', `Co-readers (${this.co.annots.length})`]);
    if (cloud.linked) body.append(el('label.check.share-toggle', el('input', { type: 'checkbox', checked: this.book.prefs.shareNotes !== false, onchange: async (e) => {
      this.book.prefs.shareNotes = e.target.checked; await saveBook(this.book); cloud.setNotesShared(this.book.id, e.target.checked);
      toast(e.target.checked ? 'Your notes on this book are now visible to people you share it with in a space' : 'Your notes on this book are private again', { ms: 2500 });
    } }), ' Share my notes on this book with my spaces'));
    body.append(el('div.row.gap.wrap',
      el('button.btn.small', { onclick: () => this.addNoteHere(), html: icon('note', 16) + ' Note here' }),
      el('button.btn.small', { onclick: () => this.addVoiceHere(), html: icon('mic', 16) + ' Record' }),
      el('button.btn.small.ghost', { onclick: () => exportNotesMarkdown(this.book, this.annots), html: icon('download', 16) + ' Export' })));
    body.append(el('div.chips', filters.map(([id, l]) => el('button.chip' + (this._noteFilter === id ? '.on' : ''), { onclick: () => { this._noteFilter = id; this._renderPanel(); } }, l))));
    const f = this._noteFilter;
    const otherCard = (a) => {
      const p = this.co.people[a.userId];
      return el('div.annot.other', { style: { '--oc': p?.color || '#888' }, onclick: (e) => { if (!e.target.closest('button,.voice')) this._gotoAnnot(a); } },
        el('div.annot-meta', el('span.who', el('span.avatar.tiny', { style: { background: p?.color } }, (p?.display_name || '?')[0].toUpperCase()), el('strong', p?.display_name || 'Someone'), ' · ', a.where || ''), el('span', timeAgo(a.updated))),
        a.text ? el('blockquote.annot-quote', a.text) : a.context ? el('div.annot-context.muted', `at: “${a.context}…”`) : null,
        a.note ? el('div.annot-note', a.note) : null, a.audioId ? voicePlayer(a.audioId, a.duration, a) : null);
    };
    const theirs = this.co.annots.filter((x) => x.type !== 'bookmark');
    if (f === 'others') { for (const a of theirs.sort((x, y) => this._posKey(x) - this._posKey(y))) body.append(otherCard(a)); return; }
    if (f === 'all' && theirs.length) {
      const all = [...this.annots.filter((a) => a.type !== 'bookmark'), ...theirs].sort((x, y) => this._posKey(x) - this._posKey(y));
      for (const a of all) body.append(a.other ? otherCard(a) : this._annotCard(a, true));
      return;
    }
    const list = this.annots.filter((a) => a.type !== 'bookmark').filter((a) =>
      f === 'all' || (f === 'highlight' && a.type === 'highlight') || (f === 'note' && (a.type === 'note' || a.note)) || (f === 'voice' && a.audioId) || (f === 'snippet' && a.snippet))
      .sort((a, b) => this._posKey(a) - this._posKey(b));
    if (!list.length) { body.append(el('div.empty-note', el('div', { html: icon('highlight', 34) }), el('p', 'Select any text to highlight it, add a note, record your voice or save a snippet.'))); return; }
    for (const a of list) body.append(this._annotCard(a));
  }

  _annotCard(a, named) {
    const card = el('div.annot' + (a.color ? '.c-' + a.color : ''),
      el('div.annot-meta', named ? el('span.who', el('span.avatar.tiny', { style: { background: state.profile?.color } }, 'Y'), el('strong', 'You'), ' · ', a.where || '') : el('span', a.where || ''), el('span', timeAgo(a.updated || a.created))),
      a.text ? el('blockquote.annot-quote', a.text) : a.context ? el('div.annot-context.muted', `at: “${a.context}…”`) : null,
      a.note ? el('div.annot-note', a.note) : null,
      a.audioId ? voicePlayer(a.audioId, a.duration, a) : null,
      el('div.annot-actions',
        a.snippet ? el('span.tag', 'snippet') : null,
        el('span.grow'),
        iconBtn('next', 'Go to', () => this._gotoAnnot(a)),
        iconBtn('note', 'Edit note', () => this._editNote(a)),
        iconBtn('mic', 'Record voice', () => this._recordFor(a)),
        a.text ? iconBtn('image', 'Snippet card', () => snippetCard(a, this.book)) : null,
        iconBtn('trash', 'Delete', () => this._removeAnnot(a))));
    card.addEventListener('click', (e) => { if (!e.target.closest('button, audio, .voice')) this._gotoAnnot(a); });
    return card;
  }
  async _gotoAnnot(a) {
    await this.goto(a.loc || (this.isPdf ? { page: a.page } : { chapter: a.chapter, offset: a.start }));
    if (!this.isPdf && a.type === 'highlight') this.engine.flash(a.start, a.end);
    if (innerWidth < 800) this.togglePanel();
  }

  _panelBookmarks(body) {
    body.append(el('button.btn.small', { onclick: () => this.toggleBookmark(), html: icon('bookmark', 16) + (this._bookmarkHere() ? ' Remove bookmark here' : ' Bookmark this page') }));
    const bms = this.annots.filter((a) => a.type === 'bookmark').sort((a, b) => this._posKey(a) - this._posKey(b));
    if (!bms.length) { body.append(el('p.muted.center', 'No bookmarks yet. Press B or tap the bookmark icon to save a page.')); return; }
    for (const b of bms) body.append(el('div.bm', { onclick: () => this.goto(b.loc) },
      el('div.bm-ico', { html: icon('bookmarkFill', 18) }),
      el('div.grow', el('div', b.where || ''), b.context ? el('div.muted.small', b.context + '…') : null),
      el('span.muted.small', Math.round((b.percent || 0) * 100) + '%'),
      iconBtn('trash', 'Delete', async (e) => { e.stopPropagation(); await deleteAnnot(b); this.annots = this.annots.filter((x) => x !== b); this._updateBookmarkBtn(); this._renderPanel(); })));
  }

  _panelSearch(body, query) {
    const input = el('input.input', { placeholder: 'Search this book…', value: query || '' });
    const results = el('div.results'); const status = el('div.muted.small');
    body.append(input, status, results);
    let token = 0;
    const run = async () => {
      const q = input.value.trim(); results.replaceChildren(); const my = ++token;
      if (q.length < 2) { status.textContent = ''; return; }
      status.textContent = 'Searching…';
      const n = await this.engine.search(q, (r) => {
        if (my !== token) return;
        const ex = r.excerpt; const i = ex.toLowerCase().indexOf(q.toLowerCase());
        const label = this.isPdf ? `Page ${r.page + 1}` : this.opened.chapters[r.chapter]?.title;
        results.append(el('button.result', { onclick: async () => {
          if (this.isPdf) await this.goto({ page: r.page });
          else { await this.engine.goto({ chapter: r.chapter, offset: r.offset }); this.engine.flash(r.offset, r.offset + r.length); }
          if (innerWidth < 800) this.togglePanel();
        } }, el('div.muted.small', label), el('div', { html: i >= 0 ? escapeHtml(ex.slice(0, i)) + '<mark>' + escapeHtml(ex.slice(i, i + q.length)) + '</mark>' + escapeHtml(ex.slice(i + q.length)) : escapeHtml(ex) })));
      });
      if (my === token) status.textContent = n ? `${n}${n >= 300 ? '+' : ''} result${n > 1 ? 's' : ''}` : 'No results';
    };
    input.addEventListener('input', debounce(run, 350));
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); input.blur(); this.togglePanel(); } });
    setTimeout(() => input.focus(), 50);
    if (query) run();
  }

  // ---------------- popovers: display + ambience ----------------
  _floating(anchor, content, cls = '') {
    if (this._floatEl) { const same = this._floatEl.dataset.for === cls; this._floatEl.remove(); this._floatEl = null; if (same) return; }
    const p = el('div.popover.float-pop' + (cls ? '.' + cls : ''), { dataset: { for: cls } }, content);
    document.body.append(p);
    const r = anchor.getBoundingClientRect();
    p.style.top = r.bottom + 8 + 'px';
    p.style.left = clamp(r.right - p.offsetWidth, 8, innerWidth - p.offsetWidth - 8) + 'px';
    requestAnimationFrame(() => p.classList.add('in'));
    const off = (e) => { if (!p.contains(e.target) && !anchor.contains(e.target)) { p.remove(); this._floatEl = null; document.removeEventListener('pointerdown', off, true); } };
    setTimeout(() => document.addEventListener('pointerdown', off, true));
    this._floatEl = p;
    return p;
  }

  settingsPop(anchor) {
    const S = state.settings;
    const seg = (key, opts, onPick) => el('div.seg', opts.map(([v, l]) => el('button' + (S[key] === v ? '.on' : ''), { onclick: (e) => { setSetting(key, v); onPick?.(v); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, l)));
    const range = (key, min, max, step, fmt) => { const out = el('span.val', fmt(S[key])); const i = el('input', { type: 'range', min, max, step, value: S[key] }); i.oninput = () => { setSetting(key, +i.value); out.textContent = fmt(+i.value); }; return el('div.range-row', i, out); };
    const themeRow = el('div.themes',
      el('button.theme-sw.auto' + (S.theme === 'auto' ? '.on' : ''), { title: 'Auto (follow system)', onclick: () => pick('auto') }, 'Auto'),
      THEMES.map((t) => el('button.theme-sw' + (S.theme === t.id ? '.on' : ''), { title: t.label, style: { background: t.page, color: t.ink, borderColor: t.accent }, onclick: () => pick(t.id) }, 'Aa')));
    const pick = (id) => { setSetting('theme', id); [...themeRow.children].forEach((b, i) => b.classList.toggle('on', (i === 0 ? 'auto' : THEMES[i - 1].id) === id)); };
    const darkSeg = el('div.seg', [['auto', 'Auto'], ['invert', 'Dark'], ['dim', 'Dim'], ['sepia', 'Warm'], ['off', 'Off']].map(([v, l]) => el('button' + ((this.book.prefs.dark || 'auto') === v ? '.on' : ''), { onclick: (e) => { this.book.prefs.dark = v; this._save(); this._applyLook(); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, l)));
    const content = [
      el('div.pop-sec', el('label', 'Theme'), themeRow),
      el('div.pop-sec', el('label', this.isPdf ? 'Dark pages (this book)' : 'Images in dark themes (this book)'), darkSeg,
        el('div.hint', this.isPdf ? 'Turns white PDF pages dark with light text. Auto follows your theme.' : 'Text always follows the theme. “Dark” also flips white-background images and diagrams.')),
    ];
    if (!this.isPdf) {
      content.push(
        el('div.pop-sec', el('label', 'Font'), el('div.fonts', FONTS.map((f) => el('button' + (S.font === f.id ? '.on' : ''), { style: { fontFamily: f.css }, onclick: (e) => { setSetting('font', f.id); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, f.label)))),
        el('div.pop-sec', el('label', 'Text size'), range('size', 12, 40, 1, (v) => v + 'px')),
        el('div.pop-sec', el('label', 'Line spacing'), range('line', 1.2, 2.2, 0.05, (v) => (+v).toFixed(2))),
        el('div.pop-sec', el('label', 'Margins'), seg('margin', [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']])),
        el('div.pop-sec.two-col', el('div', el('label', 'Alignment'), seg('justify', [[false, 'Left'], [true, 'Justify']])), el('div', el('label', 'Hyphenation'), seg('hyphens', [[false, 'Off'], [true, 'On']]))));
    } else {
      content.push(el('div.pop-sec', el('label', 'Zoom'), el('div.row.gap',
        el('div.seg', [['page', 'Fit page'], ['width', 'Fit width']].map(([v, l]) => el('button' + ((this.book.prefs.fit || 'page') === v ? '.on' : ''), { onclick: (e) => { this.book.prefs.fit = v; this.book.prefs.zoom = 1; this._save(); this.engine.setLayout({ fit: v, zoom: 1 }); this.engine.relayout(); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, l))),
        iconBtn('zoomOut', 'Zoom out (−)', () => this.zoom(-1)), iconBtn('zoomIn', 'Zoom in (+)', () => this.zoom(1)))));
    }
    content.push(
      el('div.pop-sec', el('label', 'Layout'), seg('mode', [['paged', 'Pages'], ['scroll', 'Scroll']])),
      el('div.pop-sec', el('label', 'Pages on screen'), seg('spread', [['auto', 'Auto'], ['single', 'One'], ['double', 'Two']])),
      el('div.pop-sec', el('label', 'Page turn'), seg('flip', [['book', 'Book'], ['slide', 'Slide'], ['none', 'Instant']])),
      el('div.pop-sec', el('label.check', el('input', { type: 'checkbox', checked: S.pageSound, onchange: (e) => setSetting('pageSound', e.target.checked) }), ' Soft paper sound when turning')),
      el('div.pop-sec', el('label', 'Warmth (night light)'), range('warmth', 0, 100, 1, (v) => v + '%')),
      el('div.pop-sec', el('label', 'Dim screen'), range('dim', 0, 100, 1, (v) => v + '%')));
    this._floating(anchor, content, 'settings-pop');
  }

  ambientPop(anchor) {
    const S = state.settings;
    const grid = (key, items) => el('div.amb-grid', items.map((s) => el('button.amb' + (S[key] === s.id && !S.autoAmbience ? '.on' : ''), { onclick: (e) => { if (S.autoAmbience) { setSetting('autoAmbience', false); autoSeg.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === 0)); toast('Auto ambience off — playing your choice', { ms: 1600 }); } setSetting(key, s.id); const me = e.currentTarget; me.closest('.pop-sec').querySelectorAll('.amb').forEach((b) => b.classList.toggle('on', b === me)); } }, s.label)));
    const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.01, value: S.volume, oninput: (e) => setSetting('volume', +e.target.value) });
    const autoSeg = el('div.seg', [[false, 'Manual'], [true, '✨ Auto — match the story']].map(([v, l]) => el('button' + (!!S.autoAmbience === v ? '.on' : ''), { onclick: (e) => { setSetting('autoAmbience', v); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); if (v) e.target.closest('.popover').querySelectorAll('.amb.on').forEach((b) => b.classList.remove('on')); } }, l)));
    this._floating(anchor, [
      el('div.pop-sec', el('label', 'Mode'), autoSeg, el('div.hint', 'Auto reads the words on each page — rain, fire, the sea, snow, forest, night — and fades in matching sounds and scenes.')),
      el('div.pop-sec', el('label', 'Soundscape'), ['Nature', 'Moods', 'Places', 'Worlds'].map((gname) => [el('div.amb-group', gname), grid('sound', SOUNDS.filter((x) => x.group === gname))]), el('div.range-row', el('span', { html: icon('speaker', 16) }), vol)),
      el('div.pop-sec', el('label', 'Scene'), grid('scene', SCENES),
        el('div.seg', [[false, 'Over the page'], [true, 'Behind the page']].map(([v, l]) => el('button' + (!!S.sceneBehind === v ? '.on' : ''), { onclick: (e) => { setSetting('sceneBehind', v); this._applyLook(); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, l)))),
    ], 'amb-pop');
  }

  // ---------------- read aloud ----------------
  // Only one sentence is ever queued. Pausing, changing voice or speed cancels the
  // current sentence, waits for the speech engine to go quiet, then carries on from
  // the start of that same sentence — so voices never talk over each other.
  startTTS(fromOffset) {
    if (!('speechSynthesis' in window)) { toast('Read-aloud is not supported in this browser'); return; }
    const gen = (this._ttsGen = (this._ttsGen || 0) + 1);
    this.tts = { gen, paused: false, pos: fromOffset ?? (this.isPdf ? null : this.engine.currentOffset()), pdfPage: this.isPdf ? this.engine.page : null, pdfSent: 0 };
    this._renderTtsBar();
    this._quiet().then(() => { if (this._ttsGen === gen) this._ttsRun(gen); });
  }
  stopTTS() {
    this._ttsGen = (this._ttsGen || 0) + 1;
    this.tts = null; speechSynthesis.cancel(); this.ttsBar.hidden = true;
    try { CSS.highlights?.delete('tts'); } catch {}
  }
  async _quiet() {
    speechSynthesis.cancel();
    const t0 = performance.now();
    while ((speechSynthesis.speaking || speechSynthesis.pending) && performance.now() - t0 < 600) await new Promise((r) => setTimeout(r, 40));
    await new Promise((r) => setTimeout(r, 90));
  }
  async pauseTTS() {
    if (!this.tts || this.tts.paused) return;
    this._ttsGen++; this.tts.paused = true; this._renderTtsBar(); await this._quiet();
  }
  async resumeTTS() {
    if (!this.tts) return;
    const gen = (this._ttsGen = this._ttsGen + 1);
    this.tts.paused = false; this.tts.gen = gen; this._renderTtsBar();
    await this._quiet();
    if (this._ttsGen === gen) this._ttsRun(gen);
  }
  /** voice or speed changed: restart the current sentence with the new settings */
  async restartTTS() { if (!this.tts) return; if (this.tts.paused) { this._renderTtsBar(); return; } await this.pauseTTS(); await this.resumeTTS(); }

  _voiceScore(v) {
    const n = v.name;
    let sc = 0;
    if (/natural|neural|wavenet|studio|journey/i.test(n)) sc += 6;
    if (/premium/i.test(n)) sc += 5; else if (/enhanced/i.test(n)) sc += 4;
    if (/online/i.test(n)) sc += 1.5;
    if (/^google/i.test(n)) sc += 3;
    if (/siri/i.test(n)) sc += 3;
    if (/samantha|daniel|karen|moira|serena|ava|allison|zoe/i.test(n)) sc += 1.5;
    if (/espeak|compact|robot|novelty|whisper|bells|boing|bubbles|cellos|zarvox|trinoids|bahh|albert|jester|organ|superstar|wobble|bad news|good news/i.test(n)) sc -= 8;
    if (/desktop/i.test(n)) sc -= 1;
    if (!v.localService) sc += 0.5;
    return sc;
  }
  _voices() {
    const lang = (this.book.lang || navigator.language || 'en').slice(0, 2).toLowerCase();
    const all = speechSynthesis.getVoices();
    const mine = all.filter((v) => (v.lang || '').toLowerCase().startsWith(lang));
    return (mine.length ? mine : all).map((v) => ({ v, score: this._voiceScore(v) })).sort((a, b) => b.score - a.score || a.v.name.localeCompare(b.v.name));
  }
  _voice() {
    const list = this._voices();
    return list.find((x) => x.v.name === state.settings.ttsVoice)?.v || list[0]?.v || null;
  }
  async _ttsRun(gen) {
    const re = () => /[^.!?…\n]*[.!?…]+["'”’)\]]*\s*|[^.!?…\n]+\n*|\n+/g;
    const alive = () => this.tts && !this.tts.paused && this._ttsGen === gen;
    while (alive()) {
      let sents = [], full = true;
      if (this.isPdf) {
        if (this.engine.page !== this.tts.pdfPage) await this.engine.goto({ page: this.tts.pdfPage });
        const text = await this.engine.pageText(this.tts.pdfPage);
        sents = [...text.matchAll(re())].filter((m) => m[0].trim()).map((m, k) => ({ text: m[0].trim(), k })).slice(this.tts.pdfSent);
      } else {
        const base = this.tts.pos ?? 0;
        const { text, map } = this.engine.textFrom(base, 2500, true);
        const raw = (i) => map[Math.min(i, map.length - 1)] ?? base;
        full = text.length < 2500;
        const ms = [...text.matchAll(re())].filter((m) => m[0].trim());
        if (!full && ms.length > 1) ms.pop();
        sents = ms.map((m) => ({ text: m[0].trim(), start: raw(m.index), end: raw(m.index + m[0].length - 1) + 1 }));
      }
      if (!alive()) return;
      for (const sn of sents) {
        if (!alive()) return;
        if (this.isPdf) this.tts.pdfSent = sn.k; else { this.tts.pos = sn.start; this._ttsMark(sn.start, sn.end); }
        if (speechSynthesis.speaking || speechSynthesis.pending) await this._quiet();
        if (!alive()) return;
        const ok = await new Promise((res) => {
          const u = new SpeechSynthesisUtterance(sn.text);
          u.rate = state.settings.ttsRate; u.pitch = 1;
          const v = this._voice(); if (v) { u.voice = v; u.lang = v.lang; } else if (this.book.lang) u.lang = this.book.lang;
          let done = false; let guard;
          const fin = (r) => { if (!done) { done = true; clearTimeout(guard); res(r); } };
          u.onend = () => fin(true);
          u.onerror = (ev) => fin(['interrupted', 'canceled'].includes(ev.error) ? true : ev.error || 'error');
          guard = setTimeout(() => fin(true), 4000 + (sn.text.length * 160) / state.settings.ttsRate); // engines that never fire 'end'
          speechSynthesis.speak(u);
        });
        if (ok !== true && alive()) { this.stopTTS(); toast(`Read-aloud stopped — no voice is available (${ok})`, { ms: 4000 }); return; }
      }
      if (!alive()) return;
      if (this.isPdf) {
        if (this.tts.pdfPage >= this.engine.pages - 1) return this.stopTTS();
        this.tts.pdfPage++; this.tts.pdfSent = 0; await this.engine.goto({ page: this.tts.pdfPage });
      } else if (full) {
        if (this.engine.chapter >= this.opened.chapters.length - 1) return this.stopTTS();
        await this.engine.goto({ chapter: this.engine.chapter + 1 }); this.tts.pos = 0;
      } else {
        this.tts.pos = sents.length ? sents[sents.length - 1].end : (this.tts.pos || 0) + 2500;
      }
    }
  }
  _ttsMark(start, end) {
    try {
      const r = this.engine.rangeFor(start, end);
      if (r && window.Highlight && CSS.highlights) CSS.highlights.set('tts', new Highlight(r));
      if (state.settings.mode === 'scroll') { const rect = r?.getBoundingClientRect(); const cr = this.engine.clip.getBoundingClientRect(); if (rect && (rect.bottom > cr.bottom - 40 || rect.top < cr.top)) this.engine.clip.scrollBy({ top: rect.top - cr.top - 80, behavior: 'smooth' }); }
      else { const p = this.engine.offsetToPage(Math.min(end - 1, start + 20)); if (p > this.engine.page && !this.turning) this.turn(1); }
    } catch {}
  }
  _renderTtsBar() {
    if (!this.tts) return;
    const list = this._voices();
    if (!list.length) speechSynthesis.onvoiceschanged = () => this.tts && this._renderTtsBar();
    const cur = this._voice();
    const natural = list.filter((x) => x.score >= 3), other = list.filter((x) => x.score < 3);
    const opt = (x) => el('option', { value: x.v.name, selected: !!cur && x.v.name === cur.name }, `${x.v.name.replace(/^Microsoft |^Google /, '').replace(/ - .*$/, '')}${x.v.localService ? '' : ' ☁'} (${x.v.lang})`);
    const sel = el('select.input.small', { title: 'Voice', onchange: (e) => { setSetting('ttsVoice', e.target.value); this.restartTTS(); } },
      natural.length ? el('optgroup', { label: '✨ Natural voices' }, natural.map(opt)) : null,
      other.length ? el('optgroup', { label: natural.length ? 'Other voices' : 'Voices' }, other.map(opt)) : null);
    const paused = this.tts.paused;
    const pauseBtn = el('button.icon-btn', { title: paused ? 'Resume' : 'Pause', html: icon(paused ? 'play' : 'pause'), onclick: () => (this.tts.paused ? this.resumeTTS() : this.pauseTTS()) });
    const rate = el('select.input.small', { title: 'Speed', onchange: (e) => { setSetting('ttsRate', +e.target.value); this.restartTTS(); } }, [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2].map((r) => el('option', { value: r, selected: r === state.settings.ttsRate }, r + '×')));
    const tip = el('button.icon-btn.small', { title: 'How to get more natural voices', html: icon('sparkle', 16), onclick: () => this._voiceHelp() });
    this.ttsBar.replaceChildren(el('span.tts-dot' + (paused ? '.paused' : '')), el('span.tts-label', paused ? 'Paused' : 'Reading aloud'), pauseBtn, rate, sel, tip, el('button.icon-btn', { title: 'Stop', html: icon('stop'), onclick: () => this.stopTTS() }));
    this.ttsBar.hidden = false;
  }
  _voiceHelp() {
    modal({ title: 'More natural voices', body: el('div.voice-help',
      el('p', 'Hearth uses the voices built into your device and browser. Some sound far more human than others:'),
      el('ul',
        el('li', el('strong', 'Microsoft Edge'), ' (Windows or Mac) has free “Online (Natural)” voices that sound very lifelike. Open Hearth in Edge and they appear at the top of the voice list.'),
        el('li', el('strong', 'Chrome'), ' adds “Google” voices that are smoother than the default ones.'),
        el('li', el('strong', 'Mac, iPhone, iPad'), ': Settings → Accessibility → Spoken Content → Voices. Download a voice marked Enhanced or Premium.'),
        el('li', el('strong', 'Windows'), ': Settings → Time & language → Speech → Add voices.'),
        el('li', el('strong', 'Android'), ': Settings → Accessibility → Text-to-speech → install Google voices, then choose a high-quality voice.')),
      el('p.muted.small', 'Voices marked ✨ are the most natural, and ☁ means the voice streams from the internet.')) });
  }

  // ---------------- images ----------------
  _lightbox(img) {
    let src;
    if (img.tagName.toLowerCase() === 'img') src = img.src;
    else { const s = new XMLSerializer().serializeToString(img); src = URL.createObjectURL(new Blob([s], { type: 'image/svg+xml' })); }
    let z = 1, x = 0, y = 0;
    const im = el('img', { src, draggable: false });
    const apply = () => (im.style.transform = `translate(${x}px,${y}px) scale(${z})`);
    const box = el('div.lightbox', { onclick: (e) => { if (e.target === box) box.remove(); } }, im, el('div.lb-hint', 'Scroll to zoom · drag to move · Esc to close'));
    box.addEventListener('wheel', (e) => { e.preventDefault(); z = clamp(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.5, 8); apply(); }, { passive: false });
    let drag = null;
    im.addEventListener('pointerdown', (e) => { drag = { sx: e.clientX - x, sy: e.clientY - y }; im.setPointerCapture(e.pointerId); });
    im.addEventListener('pointermove', (e) => { if (drag) { x = e.clientX - drag.sx; y = e.clientY - drag.sy; apply(); } });
    im.addEventListener('pointerup', () => (drag = null));
    im.addEventListener('dblclick', () => { z = z > 1 ? 1 : 2.5; x = y = 0; apply(); });
    const esc = (e) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); box.remove(); removeEventListener('keydown', esc, true); } };
    addEventListener('keydown', esc, true);
    document.body.append(box);
  }

  // ---------------- time tracking & close ----------------
  async _tickTime() {
    const active = !document.hidden && (Date.now() - this.lastActive < 3 * 60 * 1000 || this.tts);
    if (active) { await addReadingTime(this.book, 15); this._save(); }
  }

  async close() {
    clearInterval(this._coTimer);
    this.stopTTS(); clearInterval(this._timer);
    this.disposers.forEach((d) => d()); this.disposers = [];
    this.scene.stop(); sound.play('off');
    this._hidePop(); this._floatEl?.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    await saveBook(this.book);
    cloud.openBookId = null; cloud.sync({ quiet: true });
    this.engine?.destroy(); this.opened?.destroy();
    this.root.remove();
    this.onClose?.();
  }
}
