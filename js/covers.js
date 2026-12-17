// Generated covers for books that don't ship with one, and helpers for cover images.

const PALETTES = [
  ['#3f5a4a', '#e8dcc4'], ['#5b4a6b', '#efe4d6'], ['#2f4858', '#f2e9dc'], ['#7a4f3a', '#f4e6d4'],
  ['#45503b', '#eee6cf'], ['#6b3f4a', '#f3e2dc'], ['#334a5e', '#e6ecef'], ['#8a6a3c', '#f7efdd'],
  ['#2e3d36', '#d9e4d4'], ['#4b3b5c', '#e6dcef'],
];

function hash(s) { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }

function wrap(ctx, text, maxW) {
  const words = text.split(/\s+/); const lines = []; let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

export async function generateCover(title = 'Untitled', author = '') {
  const W = 600, H = 900;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const h = hash(title + author);
  const [bg, fg] = PALETTES[h % PALETTES.length];
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // soft texture: layered translucent shapes
  const rnd = (n) => { const x = Math.sin(h + n * 99.13) * 10000; return x - Math.floor(x); };
  ctx.globalAlpha = 0.08; ctx.fillStyle = fg;
  for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(rnd(i) * W, rnd(i + 10) * H, 80 + rnd(i + 20) * 260, 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  // frame
  ctx.strokeStyle = fg; ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.strokeRect(36, 36, W - 72, H - 72); ctx.globalAlpha = 1;
  // spine shade
  const g = ctx.createLinearGradient(0, 0, 40, 0); g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 40, H);
  // title
  ctx.fillStyle = fg; ctx.textAlign = 'center';
  let size = 64; ctx.font = `600 ${size}px Georgia, 'Iowan Old Style', serif`;
  let lines = wrap(ctx, title, W - 150);
  while (lines.length > 5 && size > 32) { size -= 6; ctx.font = `600 ${size}px Georgia, serif`; lines = wrap(ctx, title, W - 150); }
  const startY = H * 0.36 - (lines.length * size * 1.15) / 2;
  lines.forEach((l, i) => ctx.fillText(l, W / 2, startY + i * size * 1.15 + size));
  // ornament
  ctx.globalAlpha = 0.7; ctx.fillRect(W / 2 - 30, startY + lines.length * size * 1.15 + 40, 60, 2); ctx.globalAlpha = 1;
  if (author) { ctx.font = `italic 30px Georgia, serif`; wrap(ctx, author, W - 160).slice(0, 2).forEach((l, i) => ctx.fillText(l, W / 2, H - 130 + i * 38)); }
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
}

/** Downscale any image blob into a reasonable cover JPEG. */
export async function normalizeCover(blob, maxH = 900) {
  try {
    const bmp = await createImageBitmap(blob);
    const s = Math.min(1, maxH / bmp.height);
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
  } catch { return blob; }
}
