// Snippet cards: turn a quote into a calm, shareable image.
import { el, modal, toast, download, safeName } from './util.js';

const STYLES = [
  { id: 'paper', bg: '#f6f1e7', ink: '#2c2a26', accent: '#8b6a45' },
  { id: 'dusk', bg: '#1e2024', ink: '#e4dfd4', accent: '#c9a978' },
  { id: 'sage', bg: '#dfe7da', ink: '#26332a', accent: '#5b7d58' },
  { id: 'ocean', bg: '#152231', ink: '#d6e1ec', accent: '#7fb0d8' },
  { id: 'rose', bg: '#f3e3df', ink: '#3d2b2c', accent: '#a86a6a' },
];

function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    out.push(line);
  }
  return out;
}

function render(canvas, a, book, st) {
  const W = 1080, H = 1080; canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  g.fillStyle = st.bg; g.fillRect(0, 0, W, H);
  g.globalAlpha = 0.07; g.fillStyle = st.accent; g.beginPath(); g.arc(W * 0.85, H * 0.15, 260, 0, 7); g.fill(); g.beginPath(); g.arc(W * 0.1, H * 0.95, 200, 0, 7); g.fill(); g.globalAlpha = 1;
  g.fillStyle = st.accent; g.font = '700 200px Georgia, serif'; g.fillText('“', 90, 260);
  const text = a.text.length > 700 ? a.text.slice(0, 700) + '…' : a.text;
  let size = 54, lines;
  do { g.font = `${size}px 'Iowan Old Style', Palatino, Georgia, serif`; lines = wrap(g, text, W - 220); size -= 2; } while (lines.length * size * 1.45 > 600 && size > 24);
  size += 2; g.fillStyle = st.ink; g.textBaseline = 'top';
  const top = 290 + Math.max(0, (600 - lines.length * size * 1.45) / 2) - 40;
  lines.forEach((l, i) => g.fillText(l, 110, top + i * size * 1.45));
  if (a.note) { g.globalAlpha = 0.75; g.font = `italic 30px Georgia, serif`; wrap(g, '— ' + a.note, W - 220).slice(0, 2).forEach((l, i) => g.fillText(l, 110, H - 270 + i * 40)); g.globalAlpha = 1; }
  g.fillStyle = st.accent; g.fillRect(110, H - 180, 70, 3);
  g.fillStyle = st.ink; g.font = `600 34px Georgia, serif`; g.fillText(book.title.slice(0, 48), 110, H - 155);
  g.globalAlpha = 0.65; g.font = `28px Georgia, serif`; g.fillText([book.author, a.where].filter(Boolean).join(' · ').slice(0, 60), 110, H - 110); g.globalAlpha = 1;
}

export function snippetCard(a, book) {
  const canvas = el('canvas.snip-canvas');
  let st = STYLES[0];
  const swatches = el('div.row.gap.center', STYLES.map((s) => el('button.theme-sw' + (s === st ? '.on' : ''), { style: { background: s.bg, color: s.ink, borderColor: s.accent }, title: s.id, onclick: (e) => { st = s; render(canvas, a, book, st); [...e.target.parentNode.children].forEach((b) => b.classList.toggle('on', b === e.target)); } }, 'Aa')));
  render(canvas, a, book, st);
  modal({
    title: 'Snippet', wide: true,
    body: el('div.snip', canvas, swatches),
    actions: [
      { label: 'Copy text', run: () => { navigator.clipboard?.writeText(`“${a.text}”\n— ${book.title}${book.author ? ', ' + book.author : ''}`); toast('Quote copied'); return false; } },
      { label: 'Copy image', run: async () => { try { const blob = await new Promise((r) => canvas.toBlob(r)); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied'); } catch { toast('Copying images is not supported here, use Download'); } return false; } },
      { label: 'Download', primary: true, run: async () => { const blob = await new Promise((r) => canvas.toBlob(r)); download(blob, `${safeName(book.title)} snippet.png`); return false; } },
    ],
  });
}
