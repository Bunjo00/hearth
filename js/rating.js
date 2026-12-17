// Star ratings, favourites and written reviews.
import { el, icon, modal, toast } from './util.js';
import { saveBook } from './state.js';
import { snippetCard } from './snippet.js';

const STAR = '<path d="M12 2.8l2.83 5.73 6.32.92-4.57 4.46 1.08 6.3L12 17.24l-5.66 2.97 1.08-6.3L2.85 9.45l6.32-.92z"/>';
const WORDS = ['', 'Not for me', 'It was okay', 'Liked it', 'Really liked it', 'Loved it'];

function starSvg(fill, size) {
  // fill: 0, 0.5 or 1
  const id = 'g' + Math.random().toString(36).slice(2, 8);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="${id}"><stop offset="${fill * 100}%" stop-color="var(--star)"/><stop offset="${fill * 100}%" stop-color="var(--star-empty)"/></linearGradient></defs><g fill="url(#${id})" stroke="var(--star-line)" stroke-width="1" stroke-linejoin="round">${STAR}</g></svg>`;
}

/** Read-only stars, e.g. on book cards. */
export function starsView(value, size = 13) {
  const wrap = el('span.stars-view', { title: value ? `${value} out of 5` : 'Not rated', 'aria-label': value ? `${value} out of 5 stars` : 'Not rated' });
  for (let i = 1; i <= 5; i++) wrap.insertAdjacentHTML('beforeend', starSvg(value >= i ? 1 : value >= i - 0.5 ? 0.5 : 0, size));
  return wrap;
}

/** Interactive stars with half steps. Click the same value again to clear. */
export function starsInput(value, onChange, size = 30) {
  let cur = value || 0, hover = null;
  const label = el('span.stars-word');
  const row = el('div.stars-input', { role: 'slider', tabindex: 0, 'aria-label': 'Rating', 'aria-valuemin': 0, 'aria-valuemax': 5 });
  const paint = () => {
    const v = hover ?? cur;
    row.querySelectorAll('.st').forEach((s, i) => {
      const f = (v >= i + 1 ? 1 : v >= i + 0.5 ? 0.5 : 0) * 100 + '%';
      s.querySelectorAll('stop').forEach((st) => st.setAttribute('offset', f)); // update in place so the clicked element is never replaced
    });
    label.textContent = v ? `${v} · ${WORDS[Math.ceil(v)]}` : 'Tap a star to rate';
    row.setAttribute('aria-valuenow', cur);
  };
  const valAt = (e, i) => { const r = e.currentTarget.getBoundingClientRect(); return e.clientX - r.left < r.width / 2 ? i + 0.5 : i + 1; };
  for (let i = 0; i < 5; i++) {
    const s = el('span.st', { html: starSvg(0, size) });
    s.querySelector('svg').style.pointerEvents = 'none';
    s.addEventListener('pointermove', (e) => { hover = valAt(e, i); paint(); });
    s.addEventListener('click', (e) => { const v = valAt(e, i); cur = v === cur ? 0 : v; hover = null; paint(); onChange(cur); s.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1)' }], { duration: 250 }); });
    row.append(s);
  }
  row.addEventListener('pointerleave', () => { hover = null; paint(); });
  row.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') cur = Math.min(5, cur + 0.5);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') cur = Math.max(0, cur - 0.5);
    else return;
    e.preventDefault(); paint(); onChange(cur);
  });
  paint();
  return el('div.stars-field', row, label);
}

export function favButton(book, onChange) {
  const b = el('button.fav-btn' + (book.favorite ? '.on' : ''), { title: 'Favourite', 'aria-pressed': !!book.favorite });
  const paint = () => { b.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24" fill="${book.favorite ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 20s-7.5-4.6-9.2-9.4C1.7 7.3 4 4 7.3 4c2 0 3.6 1.1 4.7 2.8C13.1 5.1 14.7 4 16.7 4 20 4 22.3 7.3 21.2 10.6 19.5 15.4 12 20 12 20z"/></svg><span>${book.favorite ? 'Favourite' : 'Add to favourites'}</span>`; b.classList.toggle('on', !!book.favorite); };
  b.onclick = async () => { book.favorite = !book.favorite; await saveBook(book); paint(); onChange?.(); };
  paint();
  return b;
}

/** The rating + review editor, used in book details and after finishing a book. */
export function reviewEditor(book, onChange) {
  const text = el('textarea.input.review-text', { rows: 5, placeholder: 'What stayed with you? Favourite moments, who you would give it to…' });
  text.value = book.review || '';
  let t;
  text.addEventListener('input', () => { clearTimeout(t); t = setTimeout(async () => { book.review = text.value.trim(); book.reviewedAt = Date.now(); await saveBook(book); onChange?.(); }, 500); });
  const stars = starsInput(book.rating || 0, async (v) => { book.rating = v; book.reviewedAt = Date.now(); await saveBook(book); onChange?.(); });
  return el('div.review-editor', el('div.review-top', stars, favButton(book, onChange)), text);
}

export function reviewModal(book, { title = 'Your review', intro = null, onClose } = {}) {
  return modal({
    title, onClose,
    body: [intro ? el('p.muted', intro) : null, el('div.review-book', book.cover ? el('img', { src: URL.createObjectURL(book.cover), alt: '' }) : null, el('div', el('strong', book.title), el('div.muted.small', book.author || ''))), reviewEditor(book)],
    actions: [
      { label: 'Share as image', run: () => { if (!book.rating && !book.review) { toast('Add a rating or a few words first'); return false; } shareReview(book); return false; } },
      { label: 'Done', primary: true, run: () => { if (book.rating || book.review) toast('Review saved'); } },
    ],
  });
}

export function shareReview(book) {
  const stars = '★'.repeat(Math.floor(book.rating || 0)) + ((book.rating || 0) % 1 ? '½' : '');
  snippetCard({ text: book.review || WORDS[Math.ceil(book.rating || 0)] || '', note: '', where: stars ? `${stars} ${book.rating}/5` : '' }, book);
}
