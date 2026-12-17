// Import Kindle highlights and notes from a Kindle's "My Clippings.txt".
import { db } from './db.js';
import { state, listBooks, saveBook, saveAnnot } from './state.js';
import { generateCover } from './covers.js';
import { uid } from './util.js';

export const norm = (t) => (t || '').toLowerCase().replace(/\(.*?\)|[^a-z0-9]+/g, ' ').trim();

export async function looksLikeClippings(file) {
  if (!/\.txt$/i.test(file.name) || file.size > 30e6) return false;
  const head = await file.slice(0, 4000).text();
  return /clippings/i.test(file.name) ? head.includes('==========') : (head.match(/==========/g) || []).length >= 2 && /- (Your|La tua|Ihre|Votre|Tu) /.test(head);
}

function parse(text) {
  const out = [];
  for (const block of text.replace(/\r/g, '').replace(/^\uFEFF/, '').split('==========')) {
    const lines = block.split('\n').map((l) => l.trim()).filter((l, i, a) => l || (i > 1 && i < a.length - 1));
    if (lines.length < 2) continue;
    const head = lines[0].replace(/^\uFEFF/, '');
    const m = head.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
    const meta = lines[1];
    const body = lines.slice(2).join('\n').trim();
    const kind = /note|nota|notiz/i.test(meta) ? 'note' : /bookmark|segnalibro|lesezeichen|signet/i.test(meta) ? 'bookmark' : 'highlight';
    const page = (meta.match(/page (\d+)/i) || [])[1];
    const loc = (meta.match(/location[s]? ([\d-]+)/i) || meta.match(/loc\.? ([\d-]+)/i) || [])[1];
    const date = (meta.match(/added on (.*)$/i) || [])[1];
    if (kind !== 'bookmark' && !body) continue;
    out.push({ title: (m ? m[1] : head).trim(), author: m ? m[2].trim() : '', kind, page, loc, date, text: body });
  }
  return out;
}
const key = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); };

/** Returns { books, notes } counts. Safe to run again with the same file: nothing is duplicated. */
export async function importClippings(file) {
  const items = parse(await file.text());
  const books = await listBooks();
  const byTitle = new Map(books.map((b) => [norm(b.title), b]));
  let made = 0, notes = 0;
  const groups = new Map();
  for (const it of items) { const k = norm(it.title); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  for (const [k, list] of groups) {
    let book = byTitle.get(k) || books.find((b) => k && norm(b.title).includes(k)) || books.find((b) => k && k.includes(norm(b.title)) && norm(b.title).length > 6);
    if (!book) {
      const first = list[0];
      book = { id: uid(), profileId: state.profile.id, title: first.title, author: first.author, format: 'kindle', kindleOnly: true, size: 0,
        cover: await generateCover(first.title, first.author), added: Date.now(), lastRead: 0, progress: 0, furthest: 0, timeRead: 0, finished: false, prefs: {}, metaUpdatedAt: Date.now() };
      await saveBook(book); byTitle.set(k, book); made++;
    }
    const hl = list.filter((x) => x.kind === 'highlight');
    for (const it of list) {
      if (it.kind === 'bookmark') continue;
      const where = ['Kindle', it.page && `page ${it.page}`, it.loc && `location ${it.loc}`].filter(Boolean).join(' · ');
      if (it.kind === 'note') {
        // a Kindle note sits next to the highlight it belongs to: attach it there when we can
        const near = hl.find((h) => h.loc && it.loc && h.loc.split('-').some((x) => it.loc.split('-').includes(x)));
        const id = 'k' + key(book.id + (near ? near.text : 'note' + it.text));
        const a = (await db.get('annots', id)) || { id, type: near ? 'highlight' : 'note', bookId: book.id, color: 'yellow', kindle: true, where, text: near?.text || '' };
        a.note = it.text; await saveAnnot(a); notes++;
      } else {
        const id = 'k' + key(book.id + it.text);
        const a = (await db.get('annots', id)) || { id, type: 'highlight', bookId: book.id, color: 'yellow', kindle: true, where };
        a.text = it.text; await saveAnnot(a); notes++;
      }
    }
  }
  return { books: groups.size, made, notes };
}

/** When the real book is added later, move its Kindle highlights onto it. */
export async function adoptKindleNotes(book) {
  const k = norm(book.title);
  const holder = (await listBooks()).find((b) => b.kindleOnly && b.id !== book.id && (norm(b.title) === k || (k.length > 6 && (norm(b.title).includes(k) || k.includes(norm(b.title))))));
  if (!holder) return 0;
  const notes = await db.byIndex('annots', 'book', holder.id);
  for (const a of notes) { a.bookId = book.id; await saveAnnot(a); }
  const { deleteBook } = await import('./state.js');
  await deleteBook(holder.id);
  return notes.length;
}
