// Reflowable reader engine: paginates EPUB / text chapters with CSS columns,
// tracks positions as character offsets, and paints highlights.
import { el, clamp } from './util.js';

const DROP = 'script,style,link,meta,iframe,object,embed,form,input,button,select,textarea,audio,video,noscript,title,head';
const KEEP_STYLE = /^(text-align|font-style|font-weight|text-indent|margin-left|margin-right|padding-left|text-decoration|font-variant|vertical-align|list-style-type|white-space|float|clear|width)$/i;

/** Turn a chapter's (X)HTML into a clean fragment that inherits the reader theme. */
export function sanitize(src, isXml) {
  let doc = new DOMParser().parseFromString(src, isXml ? 'application/xhtml+xml' : 'text/html');
  if (doc.getElementsByTagName('parsererror').length) doc = new DOMParser().parseFromString(src, 'text/html');
  const body = doc.body || doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
  const frag = document.createElement('div');
  for (const n of [...body.childNodes]) frag.append(document.importNode(n, true));
  frag.querySelectorAll(DROP).forEach((n) => n.remove());
  for (const n of frag.querySelectorAll('*')) {
    for (const a of [...n.attributes]) {
      const name = a.name.toLowerCase();
      if (name.startsWith('on') || ['bgcolor', 'color', 'background', 'face', 'size', 'class', 'align', 'xml:lang'].includes(name)) n.removeAttribute(a.name);
      else if (name === 'style') {
        const keep = a.value.split(';').map((d) => d.trim()).filter((d) => KEEP_STYLE.test(d.split(':')[0]?.trim() || '') && !/(px|pt)\b/.test(d.split(':')[0]) && !/width\s*:\s*\d{3,}px/i.test(d));
        keep.length ? n.setAttribute('style', keep.join(';')) : n.removeAttribute('style');
      } else if (name === 'id' || (name === 'name' && n.localName === 'a')) {
        n.setAttribute(name, 'bk-' + a.value);
      }
    }
    if (n.localName === 'body') n.replaceWith(...n.childNodes);
  }
  return frag;
}

export class FlowView {
  constructor(host, book, meta, { onLocation, onLink, getHighlights }) {
    this.book = book; this.meta = meta;
    this.onLocation = onLocation; this.onLink = onLink; this.getHighlights = getHighlights;
    this.host = host;
    this.viewport = el('div.fv-viewport');
    this.clip = el('div.fv-clip');
    this.flow = el('div.fv-flow.book-content');
    this.clip.append(this.flow); this.viewport.append(this.clip);
    host.append(this.viewport);
    this.chapter = -1; this.page = 0; this.pages = 1; this.mode = 'paged'; this.columns = 1;
    this.flow.addEventListener('click', (e) => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      e.preventDefault(); e.stopPropagation();
      const r = book.resolve(this.book.chapters[this.chapter].href, a.getAttribute('href'));
      if (r.external) window.open(r.external, '_blank', 'noopener');
      else if (r.chapter >= 0) this.onLink?.(r);
    });
    this.clip.addEventListener('scroll', () => { if (this.mode === 'scroll') this._scrollReport(); }, { passive: true });
    const ro = new ResizeObserver(() => { if (this.chapter >= 0) this._resizeT = clearTimeout(this._resizeT) || setTimeout(() => this.relayout(), 120); });
    ro.observe(this.viewport); this._ro = ro;
  }

  destroy() { this._ro.disconnect(); this.viewport.remove(); }

  // ----- layout -----
  setLayout({ mode, spread }) {
    this.mode = mode === 'scroll' ? 'scroll' : 'paged';
    this.spreadPref = spread;
    this.viewport.classList.toggle('scroll', this.mode === 'scroll');
  }
  get W() { return this.clip.clientWidth; }
  get H() { return this.clip.clientHeight; }
  get gap() { return this.columns === 2 ? Math.max(48, Math.round(this.W * 0.06)) : 80; }
  get stride() { return this.W + this.gap; }

  _applyColumns() {
    const f = this.flow.style;
    if (this.mode === 'scroll') {
      this.columns = 1;
      Object.assign(f, { columnWidth: '', columnCount: '', columnGap: '', width: '', height: 'auto', transform: '' });
      this.viewport.classList.remove('spread');
      return;
    }
    this.columns = this.spreadPref === 'double' ? 2 : 1;
    this.viewport.classList.toggle('spread', this.columns === 2);
    Object.assign(f, { width: this.W + 'px', height: this.H + 'px', columnCount: String(this.columns), columnGap: this.gap + 'px', columnFill: 'auto' });
    this.flow.style.setProperty('--page-h', this.H + 'px');
  }

  async _renderChapter(i) {
    this.chapter = i;
    const html = await this.book.load(i);
    const frag = sanitize(html, this.book.isXml);
    const href = this.book.chapters[i].href;
    // resolve images (img + svg image)
    const jobs = [];
    for (const img of frag.querySelectorAll('img')) {
      const src = img.getAttribute('src'); img.removeAttribute('src'); img.setAttribute('loading', 'eager');
      jobs.push(this.book.resource(href, src || '').then((u) => { if (u) img.src = u; else img.remove(); }));
    }
    for (const im of frag.querySelectorAll('image')) {
      const src = im.getAttribute('href') || im.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
      jobs.push(this.book.resource(href, src || '').then((u) => { if (u) { im.setAttribute('href', u); im.setAttributeNS('http://www.w3.org/1999/xlink', 'href', u); } }));
    }
    for (const svg of frag.querySelectorAll('svg')) { svg.removeAttribute('width'); svg.removeAttribute('height'); svg.classList.add('bk-svg'); }
    await Promise.all(jobs);
    this.flow.replaceChildren(...frag.childNodes, el('span.fv-end', '\u200b'));
    this._applyColumns();
    await Promise.race([Promise.all([...this.flow.querySelectorAll('img')].map((im) => im.decode?.().catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
    this._paintHighlights();
    this._measure();
  }

  _index() {
    const nodes = []; let pos = 0;
    const tw = document.createTreeWalker(this.flow, NodeFilter.SHOW_TEXT);
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (n.parentNode.classList?.contains('fv-end')) continue;
      nodes.push({ node: n, start: pos }); pos += n.data.length;
    }
    this.nodes = nodes; this.textLen = pos;
    this.visNodes = nodes.filter((x) => x.node.data.trim());
  }

  _measure() {
    this._index();
    if (this.mode === 'scroll') { this.pages = Math.max(1, Math.ceil(this.clip.scrollHeight / this.H)); return; }
    const end = this.flow.querySelector('.fv-end');
    const fl = this.flow.getBoundingClientRect().left;
    const x = end.getBoundingClientRect().left - fl;
    this.pages = Math.max(1, Math.floor((x + 2) / this.stride) + 1);
  }

  _pageOfRect(r) {
    if (this.mode === 'scroll') return r.top - this.flow.getBoundingClientRect().top;
    return Math.floor((r.left - this.flow.getBoundingClientRect().left + 2) / this.stride);
  }

  _rangeAt(offset, len = 1) {
    const list = this.nodes; if (!list.length) return null;
    let lo = 0, hi = list.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (list[mid].start <= offset) lo = mid; else hi = mid - 1; }
    const { node, start } = list[lo];
    const r = document.createRange();
    const a = clamp(offset - start, 0, node.data.length);
    r.setStart(node, a); r.setEnd(node, clamp(a + len, 0, node.data.length));
    return r;
  }

  offsetToPage(offset) {
    // find nearest visible text at or after offset
    const vis = this.visNodes;
    let k = vis.findIndex((v) => v.start + v.node.data.length > offset);
    if (k < 0) return this.mode === 'scroll' ? this.clip.scrollHeight : this.pages - 1;
    const o = Math.max(offset, vis[k].start + (vis[k].node.data.search(/\S/) || 0));
    const r = this._rangeAt(o); const rect = r && [...r.getClientRects()][0];
    if (!rect) return 0;
    return this.mode === 'scroll' ? this._pageOfRect(rect) : clamp(this._pageOfRect(rect), 0, this.pages - 1);
  }

  /** first character offset visible on current page */
  currentOffset() {
    const vis = this.visNodes; if (!vis?.length) return 0;
    let target;
    if (this.mode === 'scroll') target = this.clip.scrollTop + 2; else target = this.page;
    const posOf = (rect) => (this.mode === 'scroll' ? this._pageOfRect(rect) + rect.height : this._pageOfRect(rect));
    const nodeEnd = (v) => { const r = document.createRange(); r.selectNodeContents(v.node); const rs = r.getClientRects(); return rs.length ? posOf(rs[rs.length - 1]) : -Infinity; };
    let lo = 0, hi = vis.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (nodeEnd(vis[mid]) >= target) hi = mid; else lo = mid + 1; }
    const v = vis[lo]; const n = v.node.data.length;
    let a = 0, b = n - 1;
    const r = document.createRange();
    const charPos = (i) => { r.setStart(v.node, i); r.setEnd(v.node, i + 1); const rr = r.getClientRects()[0]; return rr ? posOf(rr) : -Infinity; };
    while (a < b) { const m = (a + b) >> 1; if (charPos(m) >= target) b = m; else a = m + 1; }
    return v.start + a;
  }

  _show() {
    if (this.mode === 'scroll') return;
    this.flow.style.transform = `translateX(${-this.page * this.stride}px)`;
  }

  location() {
    const offset = this.currentOffset();
    const lens = this.meta.chapterLens || [];
    const total = lens.reduce((a, b) => a + b, 0) || 1;
    const before = lens.slice(0, this.chapter).reduce((a, b) => a + b, 0);
    const chLen = lens[this.chapter] || this.textLen || 1;
    const within = this.mode === 'scroll' ? clamp(this.clip.scrollTop / Math.max(1, this.clip.scrollHeight - this.H), 0, 1) : (this.pages <= 1 ? 1 : this.page / (this.pages - 1));
    const percent = clamp((before + within * chLen) / total, 0, 1);
    const pagesLeft = this.mode === 'scroll' ? Math.max(0, Math.round((this.clip.scrollHeight - this.clip.scrollTop - this.H) / this.H)) : this.pages - 1 - this.page;
    const atEnd = this.chapter === this.book.chapters.length - 1 && pagesLeft === 0;
    return { chapter: this.chapter, offset, page: this.page, pages: this.pages, pagesLeft, percent: atEnd ? 1 : percent, chapterTitle: this.book.chapters[this.chapter]?.title, remainingChars: Math.max(0, chLen - offset) };
  }

  _report() { const l = this.location(); this._lastOffset = l.offset; this.onLocation?.(l); }
  _scrollReport() { clearTimeout(this._st); this._st = setTimeout(() => { this.page = Math.floor(this.clip.scrollTop / this.H); this._report(); }, 150); }

  // ----- navigation -----
  async goto({ chapter = 0, offset = null, anchor = null, page = null }) {
    chapter = clamp(chapter, 0, this.book.chapters.length - 1);
    if (chapter !== this.chapter) await this._renderChapter(chapter);
    if (anchor) {
      const t = this.flow.querySelector(`[id="bk-${CSS.escape(anchor)}"],[name="bk-${CSS.escape(anchor)}"]`);
      if (t) {
        const rect = t.getBoundingClientRect();
        if (this.mode === 'scroll') this.clip.scrollTop = this._pageOfRect(rect);
        else this.page = clamp(this._pageOfRect(rect), 0, this.pages - 1);
      } else this._setTop(0);
    } else if (page === 'last') this._setTop(Infinity);
    else if (offset != null) {
      const p = this.offsetToPage(offset);
      if (this.mode === 'scroll') this.clip.scrollTop = Math.max(0, p); else this.page = p;
    } else this._setTop(0);
    this._show(); this._report();
  }
  _setTop(which) {
    if (this.mode === 'scroll') this.clip.scrollTop = which === Infinity ? this.clip.scrollHeight : 0;
    else this.page = which === Infinity ? this.pages - 1 : 0;
  }

  canStep(dir) {
    if (this.mode === 'scroll') {
      if (dir > 0) return this.clip.scrollTop + this.H < this.clip.scrollHeight - 4 || this.chapter < this.book.chapters.length - 1;
      return this.clip.scrollTop > 0 || this.chapter > 0;
    }
    return dir > 0 ? this.page < this.pages - 1 || this.chapter < this.book.chapters.length - 1 : this.page > 0 || this.chapter > 0;
  }

  /** move one page; returns false at the edges of the book */
  async step(dir) {
    if (!this.canStep(dir)) return false;
    if (this.mode === 'scroll') {
      const atEnd = this.clip.scrollTop + this.H >= this.clip.scrollHeight - 4;
      if (dir > 0 && atEnd) await this.goto({ chapter: this.chapter + 1 });
      else if (dir < 0 && this.clip.scrollTop <= 0) await this.goto({ chapter: this.chapter - 1, page: 'last' });
      else this.clip.scrollBy({ top: dir * this.H * 0.88, behavior: 'smooth' });
      return true;
    }
    if (dir > 0 && this.page >= this.pages - 1) { await this.goto({ chapter: this.chapter + 1 }); return true; }
    if (dir < 0 && this.page <= 0) { await this.goto({ chapter: this.chapter - 1, page: 'last' }); return true; }
    this.page += dir; this._show(); this._report();
    return true;
  }

  async relayout() {
    if (this.chapter < 0) return;
    const off = this._keepOffset ?? this._lastOffset ?? this.currentOffset();
    this._keepOffset = null;
    this._applyColumns(); this._measure();
    const p = this.offsetToPage(off);
    if (this.mode === 'scroll') this.clip.scrollTop = Math.max(0, p); else this.page = p;
    this._show(); this.onLocation?.(this.location());
  }

  // ----- selection / highlights -----
  offsetOf(container, off) {
    const r = document.createRange(); r.setStart(this.flow, 0); r.setEnd(container, off);
    return r.toString().length;
  }
  selectionOffsets(range) { return { start: this.offsetOf(range.startContainer, range.startOffset), end: this.offsetOf(range.endContainer, range.endOffset) }; }

  rangeFor(start, end) {
    const a = this._rangeAt(start); const b = this._rangeAt(Math.max(start, end - 1));
    if (!a || !b) return null;
    const r = document.createRange(); r.setStart(a.startContainer, a.startOffset); r.setEnd(b.endContainer, b.endOffset);
    return r;
  }

  _paintHighlights() {
    // unwrap old
    for (const m of this.flow.querySelectorAll('mark.hl')) m.replaceWith(...m.childNodes);
    this.flow.normalize();
    this._index();
    const hs = (this.getHighlights?.() || []).filter((h) => h.chapter === this.chapter && h.end > h.start);
    // one layer: cut the chapter into pieces where the set of highlights changes, and paint each piece once
    const cuts = [...new Set(hs.flatMap((h) => [h.start, h.end]))].sort((a, b) => a - b);
    const pieces = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const s = cuts[i], e = cuts[i + 1], on = hs.filter((h) => h.start <= s && h.end >= e);
      if (!on.length) continue;
      const last = pieces[pieces.length - 1];
      if (last && last.end === s && last.on.length === on.length && last.on.every((h) => on.includes(h))) last.end = e;
      else pieces.push({ start: s, end: e, on });
    }
    for (const pc of pieces.reverse()) {
      const mine = pc.on.find((h) => !h.ocolor), others = pc.on.filter((h) => h.ocolor), top = mine || others[0];
      const first = others.find((h) => h.start === pc.start);
      const segs = [];
      for (const { node, start } of this.nodes) {
        const s = Math.max(pc.start, start), e = Math.min(pc.end, start + node.data.length);
        if (e > s && node.data.slice(s - start, e - start).trim()) segs.push([node, s - start, e - start]);
      }
      segs.forEach(([node, a, b], k) => {
        let mid = node;
        if (a > 0) mid = node.splitText(a);
        if (b - a < mid.data.length) mid.splitText(b - a);
        const m = document.createElement('mark');
        m.className = `hl hl-${top.color || 'yellow'}${pc.on.some((h) => h.note || h.audioId) ? ' has-note' : ''}${mine && others.length ? ' hl-both' : ''}`;
        m.dataset.id = top.id; m.dataset.ids = pc.on.map((h) => h.id).join(' ');
        m.title = pc.on.map((h) => (h.who || 'You') + (h.audioId ? ' 🎙' : h.note ? ' ✎' : '')).join(' · ');
        if (others.length) m.style.setProperty('--oc', others[0].ocolor);
        if (first && k === 0) { m.classList.add('hl-start'); m.dataset.who = (first.who || '?')[0].toUpperCase() + (first.audioId ? ' 🎙' : first.note ? ' ✎' : ''); }
        mid.replaceWith(m); m.append(mid);
      });
      this._index();
    }
  }
  refreshHighlights() {
    if (this.chapter < 0) return;
    const off = this.currentOffset();
    this._paintHighlights(); this._measure();
    if (this.mode !== 'scroll') { this.page = this.offsetToPage(off); this._show(); }
  }

  /** Text from an offset; a newline is added between blocks so headings and paragraphs don't run together.
   *  With wantMap, also returns map[i] = chapter offset of text[i]. */
  textFrom(offset, maxLen = 4000, wantMap = false) {
    this._index();
    let s = ''; const map = []; let lastBlock = null;
    for (const { node, start } of this.nodes) {
      const len = node.data.length;
      if (start + len <= offset) continue;
      const blk = node.parentElement?.closest('p,div,h1,h2,h3,h4,h5,h6,li,blockquote,pre,td,th,figcaption,dt,dd,section');
      if (lastBlock && blk !== lastBlock && s && !/\s$/.test(s)) { s += '\n'; if (wantMap) map.push(start); }
      lastBlock = blk;
      const from = Math.max(0, offset - start);
      s += node.data.slice(from);
      if (wantMap) for (let i = from; i < len; i++) map.push(start + i);
      if (s.length > maxLen) break;
    }
    return wantMap ? { text: s, map } : s;
  }
  /** Flash a range so the reader can see where a jump landed. */
  flash(start, end) {
    const r = this.rangeFor(start, end); if (!r) return;
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    setTimeout(() => sel.removeAllRanges(), 1400);
  }

  async search(q, onResult) {
    q = q.toLowerCase(); let count = 0;
    for (let i = 0; i < this.book.chapters.length && count < 300; i++) {
      const frag = sanitize(await this.book.load(i), this.book.isXml);
      const text = frag.textContent; const low = text.toLowerCase();
      let k = low.indexOf(q);
      while (k >= 0 && count < 300) {
        onResult({ chapter: i, offset: k, length: q.length, excerpt: text.slice(Math.max(0, k - 50), k + q.length + 60).replace(/\s+/g, ' '), matchAt: Math.min(50, k) });
        count++; k = low.indexOf(q, k + q.length);
      }
    }
    return count;
  }
}
