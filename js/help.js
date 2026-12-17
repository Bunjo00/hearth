// The in-app guide: short, simple, and opened from the ? button.
import { el, icon, modal } from './util.js';

const SECTIONS = [
  { id: 'start', title: 'Getting started', icon: 'book', body: [
    ['ol', [
      '<b>Add books:</b> tap <b>Add books</b>, or drag files onto the page. EPUB, PDF, Kindle files (MOBI/AZW3 without copy protection), TXT and Markdown all work.',
      '<b>Log a book:</b> reading a paper book or on Kindle? Tap <b>Log a book</b> to add it without a file — pick your own cover, track pages read, then rate and review it.',
      '<b>Kindle highlights:</b> plug a Kindle into a computer, open <b>documents</b>, and add the file <b>My Clippings.txt</b>. Every highlight and note appears in your Notebook, and moves onto the book when you add it to Hearth.',
      '<b>Open a book:</b> tap its cover. Hearth always remembers where you stopped.',
      '<b>Install it (optional):</b> on a computer, click the install icon in the address bar (Chrome or Edge). On a phone, choose Share or ⋮ → <b>Add to Home Screen</b>.',
    ]],
    ['p', 'It works without an account, and your books stay private on your device.'],
  ] },
  { id: 'reading', title: 'Reading', icon: 'type', body: [
    ['table', [
      ['Turn the page', 'Tap the right or left side, use the arrow keys, swipe, or scroll'],
      ['Turn it like paper', 'Drag the page with your finger, or with the mouse from the page edge'],
      ['Hide everything but the words', 'Tap the middle of the page'],
      ['One page or two', 'The open-book icon in the top bar'],
      ['Theme, font, size', '<b>Aa</b>'],
      ['Make white PDF pages dark', '<b>Aa</b> → Dark pages'],
      ['Zoom', '<b>+</b> / <b>−</b>, Ctrl + scroll, or <b>Aa</b>'],
      ['Night reading', '<b>Aa</b> → Warmth and Dim'],
      ['Jump anywhere', 'Drag the slider at the bottom'],
      ['Back to where you got furthest', '<b>Jump to furthest</b> at the bottom'],
      ['Back to your library', '<b>←</b> or <b>Esc</b>'],
    ]],
  ] },
  { id: 'notes', title: 'Notes & voice', icon: 'highlight', body: [
    ['p', 'Select any words in a book and a small menu appears:'],
    ['ul', [
      '<b>Coloured dots:</b> highlight in one of 5 colours.',
      '<b>Note:</b> write your thoughts.',
      '<b>Voice:</b> record yourself talking about that part.',
      '<b>Snippet:</b> turn the quote into a picture to share.',
      '<b>Read:</b> have Hearth read aloud from there.',
    ]],
    ['p', 'In the top bar: the <b>list icon</b> shows contents, notes and bookmarks · the <b>magnifier</b> searches · the <b>bookmark</b> (or <b>B</b>) saves the page · the <b>speaker</b> reads aloud and turns pages for you.'],
  ] },
  { id: 'ambience', title: 'Sounds & scenes', icon: 'leaf', body: [
    ['p', 'Tap the <b>leaf icon</b> while reading.'],
    ['ul', [
      '<b>Soundscape:</b> rain, storm, fireplace, ocean, river, desert, jungle, underwater; places like a café, train, tavern, palace ballroom or noir city; worlds like deep space, cyberpunk, wasteland or the Wild West; and moods like cheerful, eerie, mystery, romance, magic or whimsical.',
      '<b>Scene:</b> gentle rain, snow, fireflies, fog, sparkles, petals, stars, bubbles, blowing sand, digital rain or falling ash over the page.',
      '<b>Auto:</b> Hearth reads the page and picks matching sounds and scenes by itself.',
    ]],
  ] },
  { id: 'library', title: 'Your library', icon: 'layers', body: [
    ['ul', [
      '<b>Shelf:</b> all your books. Filter by reading, finished or favourites.',
      '<b>··· on a cover:</b> change the cover or title, rate and review, export notes, or delete.',
      '<b>Notebook:</b> every highlight and note from all your books, searchable.',
      '<b>Reviews:</b> your star ratings and reviews in one place.',
      '<b>Gear icon:</b> themes, daily goal, and <b>Back up everything</b> to save your library as one file.',
      '<b>Sign in</b> (cloud icon): keep your library on all your devices.',
    ]],
  ] },
  { id: 'friend', title: 'Read with a friend', icon: 'user', body: [
    ['p', 'A <b>space</b> is a private group where you share chosen books and see each other’s progress and reviews. Everyone keeps their own account and private shelf.'],
    ['ol', [
      '<b>Both make an account:</b> tap <b>Sign in → Create an account</b>, then confirm your email.',
      '<b>Make a space:</b> go to <b>Spaces → New space</b> and name it, like “Us”.',
      '<b>Invite your friend:</b> tap <b>Invite</b> and type the email they signed up with. Tap <b>Copy message</b> and send it to them.',
      '<b>Your friend accepts:</b> they open <b>Spaces</b> and tap <b>Accept</b>.',
      '<b>Share books:</b> in the space, tap <b>Add books</b> and pick the ones to read together.',
      '<b>Share notes (optional):</b> open a shared book → list icon → <b>Notes</b> → tick <b>Share my notes on this book with my spaces</b>.',
    ]],
    ['p', 'Once your friend joins, the space shows only names, never emails. To stop sharing, remove a book from the space, or use <b>··· → Leave space</b>.'],
  ] },
];

function render(sec) {
  return sec.body.map(([kind, content]) => {
    if (kind === 'p') return el('p', { html: content });
    if (kind === 'ul' || kind === 'ol') return el(kind, content.map((c) => el('li', { html: c })));
    if (kind === 'table') return el('table.help-table', el('tbody', content.map(([a, b]) => el('tr', el('td', { html: a }), el('td', { html: b })))));
    return null;
  });
}

export function openHelp(start = 'start') {
  let cur = SECTIONS.find((s) => s.id === start) || SECTIONS[0];
  const nav = el('nav.help-nav');
  const body = el('div.help-body');
  const paint = () => {
    nav.replaceChildren(...SECTIONS.map((s) => el('button.help-tab' + (s === cur ? '.on' : ''), { onclick: () => { cur = s; paint(); } }, el('span', { html: icon(s.icon, 17) }), el('span', s.title))));
    body.replaceChildren(el('h3', cur.title), ...render(cur));
    body.scrollTop = 0;
    requestAnimationFrame(() => nav.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  };
  paint();
  modal({ title: 'How to use Hearth', wide: true, body: el('div.help', nav, body) });
}
