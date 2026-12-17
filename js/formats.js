// Importing and opening books: EPUB, PDF, TXT, Markdown, HTML.
import * as pdfjsLib from '../lib/pdf.min.mjs';
import { generateCover, normalizeCover } from './covers.js';
import { escapeHtml } from './util.js';
import { parseMobi } from './mobi.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../lib/pdf.worker.min.mjs', import.meta.url).href;
export { pdfjsLib };

const JSZip = () => window.JSZip;

export function detectFormat(file) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.epub') || file.type === 'application/epub+zip') return 'epub';
  if (n.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (/\.(mobi|azw3?|prc)$/.test(n)) return 'mobi';
  if (n.endsWith('.md') || n.endsWith('.markdown')) return 'md';
  if (n.endsWith('.html') || n.endsWith('.htm') || n.endsWith('.xhtml')) return 'html';
  if (n.endsWith('.txt') || file.type.startsWith('text/')) return 'txt';
  return null;
}
export const ACCEPT = '.epub,.pdf,.mobi,.azw,.azw3,.prc,.txt,.md,.markdown,.html,.htm,.xhtml,application/epub+zip,application/pdf,text/plain';

const titleFromName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---------------- path helpers ----------------
export function resolvePath(base, rel) {
  if (!rel) return base;
  if (/^[a-z]+:/i.test(rel)) return rel;
  rel = rel.split('#')[0];
  const parts = base.split('/'); parts.pop();
  for (const seg of decodeURIComponent(rel).split('/')) {
    if (seg === '..') parts.pop(); else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}
const tag = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];

function parseXml(text, type = 'application/xhtml+xml') {
  let doc = new DOMParser().parseFromString(text, type);
  if (doc.getElementsByTagName('parsererror').length) doc = new DOMParser().parseFromString(text, 'text/html');
  return doc;
}

// ---------------- EPUB ----------------
async function parseEpub(blob) {
  const zip = await JSZip().loadAsync(blob);
  const file = (p) => zip.file(p) || zip.file(decodeURIComponent(p)) || Object.values(zip.files).find((f) => f.name.toLowerCase() === p.toLowerCase());
  const container = parseXml(await file('META-INF/container.xml').async('string'), 'application/xml');
  const opfPath = tag(container, 'rootfile')[0].getAttribute('full-path');
  const opf = parseXml(await file(opfPath).async('string'), 'application/xml');
  const text = (n) => (tag(opf, n)[0]?.textContent || '').trim();
  const manifest = {};
  for (const it of tag(opf, 'item')) {
    manifest[it.getAttribute('id')] = { href: resolvePath(opfPath, it.getAttribute('href')), type: it.getAttribute('media-type') || '', props: it.getAttribute('properties') || '' };
  }
  const spineEl = tag(opf, 'spine')[0];
  const spine = tag(opf, 'itemref').map((r) => manifest[r.getAttribute('idref')]).filter((m) => m && /html|xml/.test(m.type));
  // cover
  let coverItem = Object.values(manifest).find((m) => m.props.includes('cover-image'));
  if (!coverItem) {
    const metaCover = tag(opf, 'meta').find((m) => m.getAttribute('name') === 'cover');
    if (metaCover) coverItem = manifest[metaCover.getAttribute('content')];
  }
  if (!coverItem) coverItem = Object.entries(manifest).find(([id, m]) => /^image\//.test(m.type) && /cover/i.test(id + m.href))?.[1];
  // toc
  let toc = [];
  const navItem = Object.values(manifest).find((m) => m.props.split(/\s+/).includes('nav'));
  try {
    if (navItem) {
      const nav = parseXml(await file(navItem.href).async('string'));
      const tocNav = [...nav.getElementsByTagName('nav')].find((n) => (n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '').includes('toc')) || nav.getElementsByTagName('nav')[0];
      const walk = (ol, depth) => {
        for (const li of [...(ol?.children || [])].filter((c) => c.localName === 'li')) {
          const a = [...li.children].find((c) => c.localName === 'a' || c.localName === 'span');
          if (a) toc.push({ label: a.textContent.trim().replace(/\s+/g, ' '), href: a.getAttribute('href') ? resolvePath(navItem.href, a.getAttribute('href')) + (a.getAttribute('href').includes('#') ? '#' + a.getAttribute('href').split('#')[1] : '') : null, depth });
          const sub = [...li.children].find((c) => c.localName === 'ol');
          if (sub) walk(sub, depth + 1);
        }
      };
      if (tocNav) walk([...tocNav.children].find((c) => c.localName === 'ol'), 0);
    }
    if (!toc.length) {
      const ncxId = spineEl?.getAttribute('toc');
      const ncxItem = manifest[ncxId] || Object.values(manifest).find((m) => m.type.includes('ncx'));
      if (ncxItem) {
        const ncx = parseXml(await file(ncxItem.href).async('string'), 'application/xml');
        const walk = (parent, depth) => {
          for (const np of [...parent.children].filter((c) => c.localName === 'navPoint')) {
            const label = tag(np, 'text')[0]?.textContent.trim() || '';
            const src = tag(np, 'content')[0]?.getAttribute('src') || '';
            toc.push({ label, href: resolvePath(ncxItem.href, src) + (src.includes('#') ? '#' + src.split('#')[1] : ''), depth });
            walk(np, depth + 1);
          }
        };
        const navMap = tag(ncx, 'navMap')[0];
        if (navMap) walk(navMap, 0);
      }
    }
  } catch (e) { console.warn('toc parse failed', e); }
  return { zip, file, opfPath, title: text('title'), author: text('creator'), spine, coverItem, toc, lang: text('language') };
}

// ---------------- plain text & markdown ----------------
function decodeText(buf) {
  let s = new TextDecoder('utf-8').decode(buf);
  if ((s.match(/\uFFFD/g) || []).length > 5) s = new TextDecoder('windows-1252').decode(buf);
  return s.replace(/\r\n?/g, '\n');
}

const CHAPTER_RE = /^\s*((chapter|part|book|prologue|epilogue|section)\b[^\n]{0,80}|[IVXLC]{1,7}\.?)\s*$/i;

function textToChapters(s) {
  const lines = s.split('\n');
  const chunks = []; let cur = { title: null, lines: [] };
  for (const line of lines) {
    if (CHAPTER_RE.test(line) && cur.lines.join('').trim().length > 200) { chunks.push(cur); cur = { title: line.trim(), lines: [line] }; }
    else { if (!cur.title && CHAPTER_RE.test(line)) cur.title = line.trim(); cur.lines.push(line); }
  }
  chunks.push(cur);
  // split oversize chunks at paragraph boundaries (~40k chars) to keep pages fast
  const out = [];
  for (const c of chunks) {
    const paras = c.lines.join('\n').split(/\n\s*\n/);
    let buf = [], len = 0, part = 0;
    for (const p of paras) {
      buf.push(p); len += p.length;
      if (len > 40000) { out.push({ title: c.title ? `${c.title}${part ? ' (cont.)' : ''}` : null, paras: buf }); buf = []; len = 0; part++; }
    }
    if (buf.join('').trim()) out.push({ title: c.title ? `${c.title}${part ? ' (cont.)' : ''}` : null, paras: buf });
  }
  return out.map((c, i) => ({
    title: c.title || `Part ${i + 1}`,
    html: c.paras.filter((p) => p.trim()).map((p) => {
      const t = p.trim();
      if (CHAPTER_RE.test(t) && t.length < 90) return `<h2>${escapeHtml(t)}</h2>`;
      return `<p>${escapeHtml(t).replace(/\n/g, '<br>')}</p>`;
    }).join('\n'),
  }));
}

function inlineMd(s) {
  return escapeHtml(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>');
}

export function mdToHtml(md) {
  const lines = md.split('\n'); const out = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^```/.test(l)) { const buf = []; i++; while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++; out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`); continue; }
    const h = l.match(/^(#{1,6})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inlineMd(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*([-*_])\s*\1\s*\1[\s\1]*$/.test(l)) { out.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(l)) { const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote>${mdToHtml(buf.join('\n'))}</blockquote>`); continue; }
    if (/^\s*([-*+]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const buf = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) buf.push(`<li>${inlineMd(lines[i++].replace(/^\s*([-*+]|\d+\.)\s+/, ''))}</li>`);
      out.push(ordered ? `<ol>${buf.join('')}</ol>` : `<ul>${buf.join('')}</ul>`); continue;
    }
    if (!l.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*([-*+]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inlineMd(buf.join(' '))}</p>`);
  }
  return out.join('\n');
}

function mdToChapters(md) {
  // split at top-level headings (# or ##)
  const parts = md.split(/\n(?=#{1,2}\s)/);
  const chapters = [];
  for (const p of parts) {
    if (!p.trim()) continue;
    const t = p.match(/^#{1,2}\s+(.*)$/m);
    chapters.push({ title: t ? t[1].replace(/[*_`]/g, '') : `Part ${chapters.length + 1}`, html: mdToHtml(p) });
  }
  // merge tiny parts
  const merged = [];
  for (const c of chapters) {
    const last = merged[merged.length - 1];
    if (last && last.html.length < 600) { last.html += c.html; } else merged.push({ ...c });
  }
  return merged.length ? merged : [{ title: 'Text', html: mdToHtml(md) }];
}

function htmlToChapters(s) {
  const doc = new DOMParser().parseFromString(s, 'text/html');
  return { title: doc.title, chapters: [{ title: doc.title || 'Document', html: doc.body?.innerHTML || '' }] };
}

const strippedLength = (html) => { const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html'); return (d.body.textContent || '').length; };

// ---------------- import (called once when a file is added) ----------------
export async function importFile(file) {
  const format = detectFormat(file);
  if (!format) throw new Error(`Unsupported file type: ${file.name}`);
  const meta = { format, size: file.size, fileName: file.name, title: titleFromName(file.name), author: '' };
  let cover = null;

  if (format === 'epub') {
    const ep = await parseEpub(file);
    meta.title = ep.title || meta.title; meta.author = ep.author; meta.lang = ep.lang;
    if (ep.coverItem) { try { cover = await normalizeCover(await ep.file(ep.coverItem.href).async('blob')); } catch {} }
    meta.chapterLens = [];
    for (const it of ep.spine) {
      try { meta.chapterLens.push(strippedLength(parseXml(await ep.file(it.href).async('string')).body?.innerHTML || '')); } catch { meta.chapterLens.push(0); }
    }
  } else if (format === 'mobi') {
    const mb = await parseMobi(file);
    meta.title = mb.title || meta.title; meta.author = mb.author; meta.lang = mb.lang;
    meta.chapterLens = mb.chapters.map((c) => strippedLength(c.html));
    if (mb.cover) cover = await normalizeCover(mb.cover);
  } else if (format === 'pdf') {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    try {
      const md = await doc.getMetadata();
      if (md.info?.Title && md.info.Title.trim().length > 1 && !/^untitled|^microsoft word|\.[a-z0-9]{2,5}$/i.test(md.info.Title.trim())) meta.title = md.info.Title.trim();
      if (md.info?.Author) meta.author = md.info.Author.trim();
    } catch {}
    meta.pages = doc.numPages;
    try {
      const page = await doc.getPage(1);
      const vp0 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: 900 / vp0.height });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      cover = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    } catch {}
    doc.destroy();
  } else {
    const s = decodeText(await file.arrayBuffer());
    const chapters = format === 'md' ? mdToChapters(s) : format === 'html' ? htmlToChapters(s).chapters : textToChapters(s);
    if (format === 'html') meta.title = htmlToChapters(s).title || meta.title;
    if (format === 'md') { const h = s.match(/^#\s+(.+)$/m); if (h) meta.title = h[1].trim(); }
    meta.chapterLens = chapters.map((c) => strippedLength(c.html));
  }
  if (!cover) cover = await generateCover(meta.title, meta.author);
  return { meta, cover };
}

// ---------------- open (called when reading) ----------------
export async function openBook(book, blob) {
  if (book.format === 'pdf') {
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const toc = [];
    try {
      const outline = await doc.getOutline();
      const walk = async (items, depth) => {
        for (const it of items || []) {
          let page = null;
          try {
            let dest = it.dest;
            if (typeof dest === 'string') dest = await doc.getDestination(dest);
            if (Array.isArray(dest)) page = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]);
          } catch {}
          toc.push({ label: it.title, page, depth });
          await walk(it.items, depth + 1);
        }
      };
      await walk(outline, 0);
    } catch {}
    return { kind: 'pdf', doc, toc, destroy: () => doc.destroy() };
  }

  const urls = [];
  if (book.format === 'epub') {
    const ep = await parseEpub(blob);
    const resCache = new Map();
    const idx = (path) => ep.spine.findIndex((s) => s.href === path);
    const chapters = ep.spine.map((s, i) => ({ href: s.href, title: ep.toc.find((t) => t.href && t.href.split('#')[0] === s.href)?.label || `Section ${i + 1}` }));
    return {
      kind: 'flow', chapters,
      toc: ep.toc.map((t) => ({ label: t.label, depth: t.depth, chapter: t.href ? idx(t.href.split('#')[0]) : -1, anchor: t.href?.split('#')[1] || null })).filter((t) => t.chapter >= 0),
      async load(i) { const f = ep.file(chapters[i].href); return f ? f.async('string') : '<p>(missing chapter)</p>'; },
      isXml: true,
      async resource(fromHref, src) {
        const p = resolvePath(fromHref, src);
        if (resCache.has(p)) return resCache.get(p);
        const f = ep.file(p); if (!f) return null;
        const u = URL.createObjectURL(await f.async('blob')); urls.push(u); resCache.set(p, u); return u;
      },
      resolve(fromHref, href) {
        if (/^(https?|mailto):/i.test(href)) return { external: href };
        if (href.startsWith('#')) return { chapter: idx(fromHref), anchor: href.slice(1) };
        const p = resolvePath(fromHref, href);
        return { chapter: idx(p), anchor: href.split('#')[1] || null };
      },
      destroy() { urls.forEach(URL.revokeObjectURL); },
    };
  }
  if (book.format === 'mobi') {
    const mb = await parseMobi(blob); const cache = new Map();
    return {
      kind: 'flow', chapters: mb.chapters.map((c, i) => ({ href: `ch${i}`, title: c.title })),
      toc: mb.chapters.map((c, i) => ({ label: c.title, depth: 0, chapter: i, anchor: null })),
      async load(i) { return mb.chapters[i].html; }, isXml: false,
      async resource(_, src) {
        const m = /^mobi-img:(\d+)/.exec(src || ''); if (!m) return /^(https?:|data:)/.test(src) ? src : null;
        if (!cache.has(m[1])) { const b = mb.images.get(+m[1]); cache.set(m[1], b ? URL.createObjectURL(b) : null); }
        return cache.get(m[1]);
      },
      resolve(_, href) { return /^(https?|mailto):/i.test(href) ? { external: href } : { chapter: -1 }; },
      destroy() { cache.forEach((u) => u && URL.revokeObjectURL(u)); },
    };
  }
  const s = decodeText(await blob.arrayBuffer());
  const chs = book.format === 'md' ? mdToChapters(s) : book.format === 'html' ? htmlToChapters(s).chapters : textToChapters(s);
  return {
    kind: 'flow', chapters: chs.map((c, i) => ({ href: `ch${i}`, title: c.title })),
    toc: chs.map((c, i) => ({ label: c.title, depth: 0, chapter: i, anchor: null })),
    async load(i) { return chs[i].html; },
    isXml: false,
    async resource(_, src) { return /^(https?:|data:)/.test(src) ? src : null; },
    resolve(_, href) { return /^(https?|mailto):/i.test(href) ? { external: href } : { chapter: -1 }; },
    destroy() {},
  };
}
