// Export notes as Markdown, and back up / restore the whole library as a .zip.
import { db } from './db.js';
import { state, listBooks, saveBook, saveAnnot } from './state.js';
import { download, safeName, toast } from './util.js';

export function exportNotesMarkdown(book, annots) {
  const key = (a) => (a.loc?.page ?? a.loc?.chapter ?? 0) * 1e9 + (a.start ?? a.loc?.offset ?? (a.rects?.[0]?.y || 0) * 1e6);
  const items = annots.filter((a) => a.type !== 'bookmark').sort((a, b) => key(a) - key(b));
  let md = `# ${book.title}\n${book.author ? `*${book.author}*\n` : ''}\n_Notes exported from Hearth on ${new Date().toLocaleDateString()}_\n\n`;
  let lastWhere = null;
  for (const a of items) {
    if (a.where && a.where !== lastWhere) { md += `## ${a.where}\n\n`; lastWhere = a.where; }
    if (a.text) md += `> ${a.text.replace(/\n/g, '\n> ')}\n\n`;
    if (a.note) md += `${a.note}\n\n`;
    if (a.audioId) md += `🎙 _Voice note (${Math.round(a.duration || 0)}s)_\n\n`;
    if (a.snippet) md += `_⭐ snippet_\n\n`;
    md += `---\n\n`;
  }
  const bms = annots.filter((a) => a.type === 'bookmark');
  if (bms.length) { md += `## Bookmarks\n\n`; for (const b of bms) md += `- ${b.where || ''} (${Math.round((b.percent || 0) * 100)}%)${b.context ? ` — “${b.context}…”` : ''}\n`; }
  download(new Blob([md], { type: 'text/markdown' }), `${safeName(book.title)} notes.md`);
}

const ext = (blob) => ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg' }[(blob?.type || '').split(';')[0]] || 'bin');

export async function backupLibrary(onlyBookIds) {
  const zip = new window.JSZip();
  const books = (await listBooks()).filter((b) => !onlyBookIds || onlyBookIds.includes(b.id));
  const annots = (await db.byIndex('annots', 'profile', state.profile.id)).filter((a) => books.some((b) => b.id === a.bookId));
  const meta = { app: 'hearth', version: 1, exported: Date.now(), profile: state.profile.name, books: [], annots };
  for (const b of books) {
    const { cover, ...rest } = b;
    const f = await db.get('files', b.id);
    if (f) zip.file(`books/${b.id}`, f.blob);
    if (cover) zip.file(`covers/${b.id}.${ext(cover)}`, cover);
    meta.books.push({ ...rest, coverFile: cover ? `covers/${b.id}.${ext(cover)}` : null });
  }
  for (const a of annots) if (a.audioId) { const r = await db.get('audio', a.audioId); if (r) zip.file(`audio/${a.audioId}`, r.blob); }
  if (!onlyBookIds) { meta.settings = state.settings; meta.stats = await db.kvGet(`stats:${state.profile.id}`, {}); }
  zip.file('hearth.json', JSON.stringify(meta, null, 1));
  const blob = await zip.generateAsync({ type: 'blob' });
  const name = onlyBookIds && books.length === 1 ? `${safeName(books[0].title)}.hearth.zip` : `Hearth library ${state.profile.name} ${new Date().toISOString().slice(0, 10)}.zip`;
  download(blob, name);
}

export async function restoreLibrary(file) {
  const zip = await window.JSZip.loadAsync(file);
  const mf = zip.file('hearth.json'); if (!mf) throw new Error('This is not a Hearth backup');
  const meta = JSON.parse(await mf.async('string'));
  const existing = new Set((await listBooks()).map((b) => b.id));
  let added = 0;
  for (const b of meta.books) {
    if (existing.has(b.id)) continue;
    const f = zip.file(`books/${b.id}`); if (!f) continue;
    const mime = { pdf: 'application/pdf', epub: 'application/epub+zip' }[b.format] || 'text/plain';
    await db.put('files', { id: b.id, blob: new Blob([await f.async('arraybuffer')], { type: mime }) });
    const cf = b.coverFile && zip.file(b.coverFile);
    const cover = cf ? new Blob([await cf.async('arraybuffer')], { type: b.coverFile.endsWith('png') ? 'image/png' : 'image/jpeg' }) : null;
    const { coverFile, ...rest } = b;
    await saveBook({ ...rest, cover, profileId: state.profile.id });
    for (const a of meta.annots.filter((x) => x.bookId === b.id)) {
      if (a.audioId) { const af = zip.file(`audio/${a.audioId}`); if (af) await db.put('audio', { id: a.audioId, blob: new Blob([await af.async('arraybuffer')], { type: 'audio/webm' }) }); }
      await saveAnnot({ ...a, profileId: state.profile.id });
    }
    added++;
  }
  if (meta.stats && added) {
    const key = `stats:${state.profile.id}`; const s = await db.kvGet(key, {});
    for (const [d, v] of Object.entries(meta.stats)) s[d] = Math.max(s[d] || 0, v);
    await db.kvSet(key, s);
  }
  toast(added ? `Restored ${added} book${added > 1 ? 's' : ''}` : 'Nothing new to restore — those books are already here');
  return added;
}
