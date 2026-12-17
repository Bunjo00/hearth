// Shared spaces: small private groups (e.g. you and your partner) that share chosen books,
// see each other's progress, ratings and reviews, and any notes you choose to share.
import { el, icon, modal, toast, confirmDialog, promptDialog, escapeHtml } from './util.js';
import { cloud } from './cloud.js';
import { listBooks, getBook } from './state.js';
import { authModal } from './account.js';
import { starsView } from './rating.js';
import { openHelp } from './help.js';

const APP_LINK = () => location.origin + location.pathname;
const avatar = (p, size = '') => el('span.avatar' + size, { title: p?.display_name || '', style: { background: p?.color || '#888' } }, (p?.display_name || '?').slice(0, 1).toUpperCase());

export async function renderSpaces(lib) {
  const body = lib.body;
  if (!cloud.ready) { body.replaceChildren(el('div.empty', el('h2', 'Spaces need an internet connection'), el('p.muted', 'Connect and refresh to use shared spaces.'))); return; }
  if (!cloud.linked) {
    body.replaceChildren(el('div.empty.spaces-intro',
      el('div.empty-art', { html: icon('layers', 48) }),
      el('h2', 'Read together'),
      el('p.muted', 'Make a space for you and someone special (or a few friends). Put books in it, and you’ll each see where the other is up to, their stars and reviews, and any notes they choose to share. Everyone keeps their own account and private shelf.'),
      el('div.row.gap.center', el('button.btn.primary', { onclick: () => authModal({ mode: 'up', onDone: () => lib.render() }) }, 'Create an account'), el('button.btn', { onclick: () => authModal({ mode: 'in', onDone: () => lib.render() }) }, 'Sign in')),
      el('p', el('button.link', { onclick: () => openHelp('friend') }, 'See how it works, step by step'))));
    return;
  }
  body.replaceChildren(el('div.center.pad', el('div.spinner'), el('p.muted', 'Loading your spaces…')));
  let data;
  try { data = await cloud.spaces(); } catch (e) { body.replaceChildren(el('div.empty', el('h2', 'Couldn’t load spaces'), el('p.muted', e.message || String(e)), el('button.btn', { onclick: () => renderSpaces(lib) }, 'Try again'))); return; }
  if (lib.tab !== 'spaces') return;
  const me = cloud.user.id;
  const local = new Map((await listBooks()).map((b) => [b.id, b]));
  const nodes = [];

  // invitations waiting for you
  for (const inv of data.invites) {
    nodes.push(el('section.invite-card',
      avatar(inv.from, '.big'),
      el('div.grow', el('strong', `${inv.from?.display_name || 'Someone'} invited you to “${inv.space?.name || 'a space'}”`), el('div.muted.small', 'Accept to see the books in it and share your progress and reviews with its members.')),
      el('button.btn', { onclick: async () => { await cloud.removeMember(inv.id); toast('Invitation declined'); renderSpaces(lib); } }, 'Decline'),
      el('button.btn.primary', { onclick: async (e) => { e.target.disabled = true; try { await cloud.accept(inv.id); toast(`You joined “${inv.space?.name}”`); } catch (err) { toast(err.message); } lib.render(); } }, 'Accept')));
  }

  nodes.push(el('div.spaces-bar', el('p.muted', 'Spaces are private groups. Only members see what’s inside. ', el('button.link', { onclick: () => openHelp('friend') }, 'How it works')),
    el('button.btn.primary', { html: icon('plus', 16) + ' New space', onclick: async () => {
      const n = await promptDialog('New space', { label: 'Give it a name, like “Us”, “Book club” or “Sam & me”.', placeholder: 'Name' });
      if (!n?.trim()) return;
      try { const s = await cloud.createSpace(n.trim().slice(0, 80)); toast(`Created “${s.name}”. Now invite someone.`); await renderSpaces(lib); inviteModal(s, lib); } catch (e) { toast(e.message); }
    } })));

  if (!data.spaces.length && !data.invites.length) {
    nodes.push(el('div.empty', el('div.empty-art', { html: icon('layers', 44) }), el('h2', 'No spaces yet'), el('p.muted', 'Create one, invite someone by their email, and add books to read together.')));
  }

  for (const s of data.spaces) {
    const active = s.members.filter((m) => m.status === 'active');
    const pending = s.members.filter((m) => m.status === 'invited');
    const stateOf = (uid, bid) => data.states.find((x) => x.user_id === uid && x.book_id === bid)?.state || null;
    const card = el('section.space');
    const head = el('div.space-head',
      el('div', el('h3', s.name), el('div.muted.small', `${active.length} member${active.length > 1 ? 's' : ''}${pending.length ? ` · ${pending.length} invited` : ''} · ${s.books.length} book${s.books.length === 1 ? '' : 's'}`)),
      el('div.space-people', active.map((m) => avatar(m.person)), pending.map((m) => el('span.avatar.ghost', { title: `${m.invited_email} (invited)` }, '…'))),
      el('div.space-actions',
        el('button.btn.small', { html: icon('plus', 15) + ' Add books', onclick: () => addBooksModal(s, lib) }),
        el('button.btn.small', { html: icon('user', 15) + ' Invite', onclick: () => inviteModal(s, lib) }),
        el('button.icon-btn', { title: 'More', html: icon('more'), onclick: () => spaceMenu(s, lib) })));
    const grid = el('div.space-books');
    for (const sb of s.books) {
      const b = local.get(sb.book_id);
      const owner = data.people[sb.added_by];
      const readers = active.map((m) => ({ m, st: stateOf(m.user_id, sb.book_id) })).filter((x) => x.st && (x.st.progress || x.st.rating));
      grid.append(el('div.space-book', { onclick: async () => {
          if (!local.has(sb.book_id)) { toast('Getting the book ready…'); await cloud.sync({ quiet: true }); if (!(await getBook(sb.book_id))) { toast('The book is still syncing — try again in a moment.'); return; } }
          lib.app.read(sb.book_id);
        } },
        el('div.cover-wrap.small', b?.cover ? el('img', { src: URL.createObjectURL(b.cover), alt: '' }) : el('div.cover-ph', { html: icon('book', 26) })),
        el('div.sb-info',
          el('div.card-title', b?.title || 'Syncing…'),
          el('div.muted.small', sb.added_by === me ? 'Added by you' : `From ${owner?.display_name || 'a member'}`),
          el('div.sb-readers', readers.map(({ m, st }) => el('div.sb-reader', avatar(m.person, '.tiny'),
            el('span', m.user_id === me ? 'You' : m.person?.display_name),
            el('span.muted', st.finished ? 'finished' : `${Math.round((st.progress || 0) * 100)}%`),
            st.rating ? starsView(st.rating, 11) : null))),
          sb.added_by === me || s.isOwner ? el('button.link.small', { onclick: async (e) => { e.stopPropagation(); if (await confirmDialog('Remove from space?', `“${b?.title || 'This book'}” will no longer be shared in “${s.name}”. ${sb.added_by === me ? 'It stays on your own shelf.' : ''}`, 'Remove')) { await cloud.removeBook(s.id, sb.book_id); renderSpaces(lib); } } }, 'Remove') : null)));
    }
    if (!s.books.length) grid.append(el('button.space-book.add', { onclick: () => addBooksModal(s, lib) }, el('span', { html: icon('plus', 26) }), el('span.muted', 'Add a book to read together')));
    // reviews from members on the books in this space
    const reviews = [];
    for (const sb of s.books) for (const m of active) { const st = stateOf(m.user_id, sb.book_id); if (st && (st.review || st.rating)) reviews.push({ m, st, b: local.get(sb.book_id) }); }
    reviews.sort((a, b) => (b.st.reviewedAt || 0) - (a.st.reviewedAt || 0));
    card.append(head, grid);
    if (reviews.length) card.append(el('div.space-reviews', el('h4', 'Reviews'), reviews.slice(0, 12).map(({ m, st, b }) => el('div.space-review', avatar(m.person, '.tiny'),
      el('div.grow', el('div', el('strong', m.user_id === me ? 'You' : m.person?.display_name), el('span.muted', ` on ${b?.title || 'a book'}`)), st.rating ? starsView(st.rating, 13) : null, st.review ? el('p.rv-text', st.review) : null)))));
    nodes.push(card);
  }
  body.replaceChildren(el('div.spaces', nodes));
}

function inviteModal(s, lib) {
  const email = el('input.input', { type: 'email', placeholder: 'their@email.com', autocomplete: 'off' });
  const msgText = () => `I made a space called “${s.name}” on Hearth so we can read together 📖\n\n1. Open ${APP_LINK()}\n2. Create an account with this email: ${email.value.trim() || '(your email)'}\n3. Open “Spaces” and accept my invite.`;
  modal({
    title: `Invite to “${s.name}”`,
    body: [el('label.lbl', 'Their email'), email,
      el('p.muted.small', 'They’ll see your invite in Spaces when they sign in to Hearth with this exact email, and they can accept or decline. Hearth doesn’t send emails, so let them know — you can copy a ready-made message.')],
    actions: [
      { label: 'Copy message', run: () => { navigator.clipboard?.writeText(msgText()); toast('Invite message copied'); return false; } },
      { label: 'Send invite', primary: true, run: async () => { try { await cloud.invite(s.id, email.value); toast(`Invited ${email.value.trim()}. Copy the message to send it to them.`); renderSpaces(lib); return false; } catch (e) { toast(e.message); return false; } } },
    ],
  });
  setTimeout(() => email.focus(), 60);
}

async function addBooksModal(s, lib) {
  const mine = (await listBooks()).filter((b) => !b.shared && !b.kindleOnly && !b.logOnly && !s.books.some((x) => x.book_id === b.id)).sort((a, b) => a.title.localeCompare(b.title));
  if (!mine.length) { toast('All your books are already in this space — add more to your shelf first.'); return; }
  const picked = new Set();
  const list = el('div.pick-list', mine.map((b) => {
    const row = el('label.pick', el('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? picked.add(b.id) : picked.delete(b.id)) }),
      b.cover ? el('img', { src: URL.createObjectURL(b.cover), alt: '' }) : null, el('div', el('div', b.title), el('div.muted.small', b.author || '')));
    return row;
  }));
  modal({
    title: `Add books to “${s.name}”`, wide: true,
    body: [el('p.muted.small', 'Members will be able to read these books. Your own notes stay private unless you switch on sharing for a book.'), list],
    actions: [{ label: 'Cancel' }, { label: 'Add', primary: true, run: async () => {
      if (!picked.size) return false;
      toast(`Sharing ${picked.size} book${picked.size > 1 ? 's' : ''}… (uploading if needed)`);
      try { for (const id of picked) await cloud.addBook(s.id, id); toast('Added to the space'); } catch (e) { toast(e.message); }
      renderSpaces(lib);
    } }],
  });
}

function spaceMenu(s, lib) {
  const me = cloud.user.id;
  const pending = s.members.filter((m) => m.status === 'invited');
  const others = s.members.filter((m) => m.status === 'active' && m.user_id !== me);
  const m = modal({
    title: s.name,
    body: el('div.space-menu',
      el('h4', 'Members'),
      s.members.filter((x) => x.status === 'active').map((x) => el('div.member-row', avatar(x.person, '.tiny'), el('span.grow', x.user_id === me ? `${x.person?.display_name} (you)` : x.person?.display_name), x.user_id === s.owner ? el('span.tag', 'owner') : null,
        s.isOwner && x.user_id !== me ? el('button.link.small', { onclick: async () => { if (await confirmDialog('Remove member?', `${x.person?.display_name} will lose access to this space.`, 'Remove', true)) { await cloud.removeMember(x.id); m.close(); renderSpaces(lib); } } }, 'Remove') : null)),
      pending.length ? [el('h4', 'Invited'), pending.map((x) => el('div.member-row', el('span.avatar.tiny.ghost', '…'), el('span.grow', x.invited_email), el('button.link.small', { onclick: async () => { await cloud.removeMember(x.id); m.close(); renderSpaces(lib); } }, 'Cancel invite')))] : null),
    actions: s.isOwner ? [
      { label: 'Delete space', danger: true, run: async () => { if (await confirmDialog('Delete this space?', `“${s.name}” will be removed for everyone${others.length ? ` (${others.map((o) => o.person?.display_name).join(', ')})` : ''}. Books stay on their owners’ shelves.`, 'Delete', true)) { await cloud.deleteSpace(s.id); renderSpaces(lib); } } },
      { label: 'Rename', primary: true, run: async () => { const n = await promptDialog('Rename space', { value: s.name }); if (n?.trim()) { await cloud.renameSpace(s.id, n.trim().slice(0, 80)); renderSpaces(lib); } } },
    ] : [
      { label: 'Leave space', danger: true, run: async () => { if (await confirmDialog('Leave this space?', 'Its books will disappear from your shelf (your own books stay). You can be invited again later.', 'Leave', true)) { await cloud.leave(s.id); lib.render(); } } },
    ],
  });
}
