// PDF reader engine on top of pdf.js: paged or continuous, zoom, text selection,
// highlight overlays, and "dark pages" handled by CSS filters on the canvas.
import { pdfjsLib } from './formats.js';
import { el, clamp } from './util.js';

export class PdfView {
  constructor(host, opened, meta, { onLocation, getHighlights }) {
    this.doc = opened.doc; this.meta = meta; this.pages = this.doc.numPages;
    this.onLocation = onLocation; this.getHighlights = getHighlights;
    this.viewport = el('div.pv-viewport');
    this.scroller = el('div.pv-scroller');
    this.viewport.append(this.scroller); host.append(this.viewport);
    this.page = 0; this.mode = 'paged'; this.fit = 'page'; this.zoom = 1; this.spreadPref = 'auto';
    this.pageCache = new Map(); this.tasks = new Set();
    this.scroller.addEventListener('scroll', () => { if (this.mode === 'scroll') { clearTimeout(this._st); this._st = setTimeout(() => this._trackScroll(), 120); } }, { passive: true });
    this._ro = new ResizeObserver(() => { clearTimeout(this._rt); this._rt = setTimeout(() => this.relayout(), 150); });
    this._ro.observe(this.viewport);
  }
  destroy() { this._ro.disconnect(); this._io?.disconnect(); this.viewport.remove(); }

  setLayout({ mode, spread, fit, zoom }) {
    if (mode) this.mode = mode === 'scroll' ? 'scroll' : 'paged';
    if (spread) this.spreadPref = spread;
    if (fit) this.fit = fit;
    if (zoom != null) this.zoom = clamp(zoom, 0.3, 5);
    this.viewport.classList.toggle('scroll', this.mode === 'scroll');
  }

  async _getPage(i) {
    if (!this.pageCache.has(i)) this.pageCache.set(i, this.doc.getPage(i + 1));
    return this.pageCache.get(i);
  }
  get spread() {
    if (this.mode === 'scroll') return false;
    const w = this.viewport.clientWidth, h = this.viewport.clientHeight;
    return this.spreadPref === 'double' || (this.spreadPref === 'auto' && w > 1000 && w > h * 1.25 && this.fit === 'page' && this.zoom <= 1);
  }
  _group(p) { if (!this.spread) return [p]; const s = p === 0 ? 0 : (p % 2 ? p : p - 1); return s === 0 ? [0] : [s, s + 1].filter((x) => x < this.pages); }

  async _scaleFor(i, nAcross = 1) {
    const pg = await this._getPage(i); const vp = pg.getViewport({ scale: 1 });
    const pad = this.mode === 'scroll' ? 32 : 28;
    const W = (this.viewport.clientWidth - pad * 2 - (nAcross - 1) * 6) / nAcross, H = this.viewport.clientHeight - pad * 2;
    const base = this.fit === 'width' ? W / vp.width : Math.min(W / vp.width, H / vp.height);
    return base * this.zoom;
  }

  _pageShell(i, w, h) {
    const d = el('div.pdf-page', { dataset: { page: i } });
    d.style.width = w + 'px'; d.style.height = h + 'px';
    d.append(el('canvas'), el('div.hl-layer'), el('div.textLayer'));
    return d;
  }

  async _renderInto(div, i, scale) {
    const pg = await this._getPage(i);
    const vp = pg.getViewport({ scale });
    div.style.width = vp.width + 'px'; div.style.height = vp.height + 'px';
    div.style.setProperty('--scale-factor', vp.scale);
    const canvas = div.querySelector('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
    canvas.style.width = vp.width + 'px'; canvas.style.height = vp.height + 'px';
    const ctx = canvas.getContext('2d');
    const task = pg.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
    this.tasks.add(task);
    try { await task.promise; } catch (e) { if (e?.name !== 'RenderingCancelledException') console.warn(e); return; } finally { this.tasks.delete(task); }
    const tl = div.querySelector('.textLayer'); tl.replaceChildren();
    try { await new pdfjsLib.TextLayer({ textContentSource: pg.streamTextContent(), container: tl, viewport: vp }).render(); } catch {}
    div.dataset.rendered = scale;
    this._paintHighlightsOn(div);
  }

  async _renderPaged() {
    this.tasks.forEach((t) => t.cancel()); this.tasks.clear();
    const group = this._group(this.page);
    const scale = await this._scaleFor(group[0], group.length);
    const row = el('div.pdf-row' + (group.length > 1 ? '.spread' : ''));
    const divs = [];
    for (const i of group) { const pg = await this._getPage(i); const vp = pg.getViewport({ scale }); const d = this._pageShell(i, vp.width, vp.height); divs.push(d); row.append(d); }
    this.scroller.replaceChildren(row);
    this.scroller.scrollTop = 0;
    await Promise.all(divs.map((d, k) => this._renderInto(d, group[k], scale)));
    // prefetch next page object
    if (group[group.length - 1] + 1 < this.pages) this._getPage(group[group.length - 1] + 1);
  }

  async _renderScroll() {
    this._io?.disconnect();
    const scale = await this._scaleFor(0);
    const pg0 = await this._getPage(0); const vp0 = pg0.getViewport({ scale });
    const col = el('div.pdf-col');
    this.shells = [];
    for (let i = 0; i < this.pages; i++) { const d = this._pageShell(i, vp0.width, vp0.height); this.shells.push(d); col.append(d); }
    this.scroller.replaceChildren(col);
    this._scrollScale = scale;
    this._io = new IntersectionObserver((ents) => {
      for (const e of ents) if (e.isIntersecting && e.target.dataset.rendered != String(this._scrollScale)) {
        this._renderInto(e.target, +e.target.dataset.page, this._scrollScale);
      }
    }, { root: this.scroller, rootMargin: '600px 0px' });
    this.shells.forEach((s) => this._io.observe(s));
  }

  _trackScroll() {
    const top = this.scroller.scrollTop + this.scroller.clientHeight * 0.3;
    let p = 0;
    for (const s of this.shells || []) { if (s.offsetTop <= top) p = +s.dataset.page; else break; }
    this.page = p; this._report();
  }

  location() {
    const last = this._group(this.page).slice(-1)[0];
    return { page: this.page, pages: this.pages, pagesLeft: this.pages - 1 - last, percent: this.pages <= 1 ? 1 : last / (this.pages - 1), chapterTitle: `Page ${this.page + 1} of ${this.pages}` };
  }
  _report() { this.onLocation?.(this.location()); }

  async goto({ page = 0 }) {
    this.page = clamp(page, 0, this.pages - 1);
    if (this.mode === 'scroll') {
      if (!this.shells) await this._renderScroll();
      this.scroller.scrollTop = this.shells[this.page].offsetTop - 16;
    } else { this.page = this._group(this.page)[0]; await this._renderPaged(); }
    this._report();
  }

  canStep(dir) {
    if (this.mode === 'scroll') return dir > 0 ? this.scroller.scrollTop + this.scroller.clientHeight < this.scroller.scrollHeight - 2 : this.scroller.scrollTop > 0;
    const g = this._group(this.page);
    return dir > 0 ? g[g.length - 1] < this.pages - 1 : g[0] > 0;
  }
  async step(dir) {
    if (!this.canStep(dir)) return false;
    if (this.mode === 'scroll') { this.scroller.scrollBy({ top: dir * this.scroller.clientHeight * 0.88, behavior: 'smooth' }); return true; }
    const g = this._group(this.page);
    const target = dir > 0 ? g[g.length - 1] + 1 : g[0] - 1;
    this.page = this._group(target)[0];
    await this._renderPaged(); this._report();
    return true;
  }

  async relayout() {
    if (this.mode === 'scroll') { const p = this.page; this.shells = null; await this._renderScroll(); this.scroller.scrollTop = this.shells[p].offsetTop - 16; }
    else await this._renderPaged();
    this._report();
  }

  // ----- highlights (stored as normalized rects per page) -----
  selectionToHighlight(range) {
    const startDiv = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.pdf-page');
    if (!startDiv) return null;
    const box = startDiv.getBoundingClientRect();
    const rects = [...range.getClientRects()]
      .filter((r) => r.width > 1 && r.height > 1 && r.left >= box.left - 2 && r.right <= box.right + 2 && r.top >= box.top - 2 && r.bottom <= box.bottom + 2)
      .map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height }));
    // merge rects on the same line
    rects.sort((a, b) => a.y - b.y || a.x - b.x);
    const merged = [];
    for (const r of rects) {
      const m = merged.find((q) => Math.abs(q.y - r.y) < q.h * 0.5 && r.x <= q.x + q.w + 0.02);
      if (m) { const x2 = Math.max(m.x + m.w, r.x + r.w); m.x = Math.min(m.x, r.x); m.w = x2 - m.x; m.h = Math.max(m.h, r.h); }
      else merged.push({ ...r });
    }
    if (!merged.length) return null;
    return { page: +startDiv.dataset.page, rects: merged, text: range.toString().replace(/\s+/g, ' ').trim() };
  }
  _paintHighlightsOn(div) {
    const layer = div.querySelector('.hl-layer'); layer.replaceChildren();
    const p = +div.dataset.page;
    for (const h of (this.getHighlights?.() || []).filter((x) => x.page === p)) {
      for (const r of h.rects) {
        layer.append(el(`div.pdf-hl.hl-${h.color || 'yellow'}${h.note || h.audioId ? '.has-note' : ''}`, { dataset: { id: h.id }, style: { '--oc': h.ocolor || '', left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.w * 100 + '%', height: r.h * 100 + '%' } }));
      }
    }
  }
  refreshHighlights() { this.scroller.querySelectorAll('.pdf-page[data-rendered]').forEach((d) => this._paintHighlightsOn(d)); }

  async pageText(i) {
    const pg = await this._getPage(i); const tc = await pg.getTextContent();
    return tc.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join('').replace(/[ \t]+/g, ' ');
  }
  async search(q, onResult) {
    q = q.toLowerCase(); let count = 0;
    for (let i = 0; i < this.pages && count < 300; i++) {
      const t = (await this.pageText(i)).replace(/\s+/g, ' '); const low = t.toLowerCase();
      let k = low.indexOf(q);
      while (k >= 0 && count < 300) { onResult({ page: i, excerpt: t.slice(Math.max(0, k - 50), k + q.length + 60) }); count++; k = low.indexOf(q, k + q.length); }
    }
    return count;
  }
}
