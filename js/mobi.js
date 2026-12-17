// Kindle book files (MOBI / AZW / AZW3 / PRC) without copy protection.
// Reads the PalmDB container, decompresses the text, and splits it into chapters.

const u16 = (d, o) => (d[o] << 8) | d[o + 1];
const u32 = (d, o) => ((d[o] << 24) | (d[o + 1] << 16) | (d[o + 2] << 8) | d[o + 3]) >>> 0;

function palmdoc(src) {
  const out = new Uint8Array(src.length * 8); let o = 0, i = 0;
  while (i < src.length) {
    const c = src[i++];
    if (c === 0 || (c >= 9 && c <= 0x7f)) out[o++] = c;
    else if (c <= 8) { for (let k = 0; k < c; k++) out[o++] = src[i++]; }
    else if (c <= 0xbf) { const n = (c << 8) | src[i++]; const dist = (n >> 3) & 0x7ff, len = (n & 7) + 3; for (let k = 0; k < len; k++) { out[o] = out[o - dist]; o++; } }
    else { out[o++] = 32; out[o++] = c ^ 0x80; }
  }
  return out.subarray(0, o);
}
function trailing(rec, flags) {
  let size = 0;
  for (let f = flags >> 1; f; f >>= 1) {
    if (!(f & 1)) continue;
    const end = rec.length - size; let num = 0;
    for (const v of rec.subarray(Math.max(0, end - 4), end)) { if (v & 0x80) num = 0; num = (num << 7) | (v & 0x7f); }
    size += num;
  }
  if (flags & 1) size += (rec[rec.length - size - 1] & 3) + 1;
  return size;
}

export async function parseMobi(file) {
  const d = new Uint8Array(await file.arrayBuffer());
  const n = u16(d, 76);
  const offs = Array.from({ length: n }, (_, i) => u32(d, 78 + i * 8)); offs.push(d.length);
  const rec = (i) => d.subarray(offs[i], offs[i + 1]);
  const r0 = rec(0);
  const compression = u16(r0, 0), textRecords = u16(r0, 8), encryption = u16(r0, 12);
  if (encryption) throw new Error('This Kindle book is copy-protected (DRM), so only Kindle apps can open it');
  if (compression === 17480) throw new Error('This Kindle file uses a format Hearth can’t read yet. Converting it to EPUB (for example with Calibre) will work');
  const isMobi = String.fromCharCode(...r0.subarray(16, 20)) === 'MOBI';
  const hlen = isMobi ? u32(r0, 20) : 0;
  const enc = isMobi ? u32(r0, 28) : 1252;
  const firstImage = isMobi ? u32(r0, 108) : 0xffffffff;
  const extra = isMobi && hlen >= 0xe4 ? u16(r0, 0xf2) : 0;
  // metadata (EXTH)
  let title = String.fromCharCode(...d.subarray(0, 32)).replace(/\0.*$/, '').replace(/_/g, ' ');
  if (isMobi) { const fo = u32(r0, 84), fl = u32(r0, 88); if (fl) title = new TextDecoder(enc === 65001 ? 'utf-8' : 'windows-1252').decode(r0.subarray(fo, fo + fl)); }
  let author = '', lang = '', coverIdx = null;
  if (isMobi && (u32(r0, 128) & 0x40)) {
    let p = 16 + hlen;
    if (String.fromCharCode(...r0.subarray(p, p + 4)) === 'EXTH') {
      const count = u32(r0, p + 8); p += 12;
      const dec = new TextDecoder(enc === 65001 ? 'utf-8' : 'windows-1252');
      for (let k = 0; k < count && p < r0.length; k++) {
        const t = u32(r0, p), l = u32(r0, p + 4), v = r0.subarray(p + 8, p + l);
        if (t === 100 && !author) author = dec.decode(v);
        else if (t === 503) title = dec.decode(v);
        else if (t === 524) lang = dec.decode(v);
        else if (t === 201) coverIdx = u32(v, 0);
        p += l;
      }
    }
  }
  // text
  const parts = [];
  for (let i = 1; i <= textRecords && i < n; i++) {
    let r = rec(i); if (extra) r = r.subarray(0, r.length - trailing(r, extra));
    parts.push(compression === 2 ? palmdoc(r) : r);
  }
  const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  let html = new TextDecoder(enc === 65001 ? 'utf-8' : 'windows-1252').decode(all);
  // images: <img recindex="00001"> (older files) and kindle:embed:XXXX (AZW3)
  const image = (idx) => { const i = firstImage + idx; if (firstImage === 0xffffffff || i >= n) return null; const r = rec(i); return r.length > 4 ? r : null; };
  html = html.replace(/recindex=["']?(\d+)["']?/gi, (_, x) => `src="mobi-img:${parseInt(x, 10) - 1}"`)
    .replace(/kindle:embed:([0-9A-V]+)(\?[^"')\s]*)?/g, (_, x) => `mobi-img:${parseInt(x, 32) - 1}`)
    .replace(/\sfilepos=["']?\d+["']?/gi, '');
  const images = new Map();
  for (const m of html.matchAll(/mobi-img:(\d+)/g)) { const k = +m[1]; if (!images.has(k)) { const r = image(k); if (r) images.set(k, new Blob([r])); } }
  const cover = coverIdx != null ? (image(coverIdx) ? new Blob([image(coverIdx)], { type: 'image/jpeg' }) : null) : null;
  // chapters: page breaks (older files) or one per HTML part (AZW3)
  let pieces = html.split(/<mbp:pagebreak\s*\/?>|<\/html>/i).map((s) => s.replace(/<\/?(html|head|body)[^>]*>/gi, '').replace(/<head>[\s\S]*?<\/head>/gi, '')).filter((s) => s.replace(/<[^>]+>/g, '').trim().length > 20 || /<img/i.test(s));
  if (!pieces.length) pieces = [html];
  const chapters = [];
  for (const p of pieces) {
    if (chapters.length && chapters[chapters.length - 1].html.length < 1500) { chapters[chapters.length - 1].html += p; continue; }
    const h = p.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
    chapters.push({ title: h ? h[1].replace(/<[^>]+>/g, '').trim().slice(0, 80) : `Part ${chapters.length + 1}`, html: p });
  }
  return { title: title.trim() || file.name, author: author.trim(), lang, chapters, images, cover };
}
