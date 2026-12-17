// Accounts, sync and shared spaces (Supabase).
//
// Hearth stays offline-first: everything lives in IndexedDB on the device, and when you
// are signed in this module keeps it in step with your account. Each record is merged
// "newest wins". Book files and voice notes go to private storage; only you, and people
// in a space you share the book with, can read them.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { db } from './db.js';
import { state, changes, listBooks, getBook, saveBook, deleteBook, annotations, saveAnnot, deleteAnnot, profiles, createProfile, useProfile } from './state.js';
import { toast, uid } from './util.js';

const STATE_FIELDS = ['pos', 'progress', 'furthest', 'furthestPos', 'lastRead', 'timeRead', 'finished', 'finishedAt', 'prefs', 'rating', 'review', 'favorite', 'reviewedAt', 'chapterTitle', 'pagesRead'];
const META_FIELDS = ['title', 'author', 'format', 'size', 'pages', 'chapterLens', 'lang', 'fileName', 'added', 'logOnly', 'totalPages', 'kindleOnly'];
const MAX_UPLOAD = 50 * 1024 * 1024; // free-plan file limit
const ts = (iso) => (iso ? new Date(iso).getTime() : 0);
const iso = (ms) => new Date(ms || Date.now()).toISOString();
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

class Cloud extends EventTarget {
  constructor() {
    super();
    this.sb = null; this.user = null; this.status = 'off'; this.lastSync = 0; this.openBookId = null;
    this.profileCache = new Map();
  }

  get ready() { return !!this.sb; }
  get signedIn() { return !!this.user; }
  /** true when the reader on screen is linked to the signed-in account */
  get linked() { return !!(this.user && state.profile?.cloud?.userId === this.user.id); }
  _set(status, detail) { this.status = status; this.dispatchEvent(new CustomEvent('status', { detail: { status, ...detail } })); }

  async init() {
    if (!window.supabase?.createClient) return;
    this.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, storageKey: 'hearth-auth', detectSessionInUrl: true } });
    const { data } = await this.sb.auth.getSession();
    this.user = data.session?.user || null;
    this.sb.auth.onAuthStateChange((ev, session) => {
      const was = this.user?.id; this.user = session?.user || null;
      if (this.user?.id !== was) this.dispatchEvent(new CustomEvent('auth', { detail: { event: ev } }));
    });
    // follow local edits
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(() => this.sync({ quiet: true }), 4000); };
    for (const ev of ['book', 'annot']) changes.addEventListener(ev, soon);
    changes.addEventListener('book-deleted', (e) => this._queueDelete('book', e.detail));
    changes.addEventListener('annot-deleted', (e) => this._queueDelete('annot', e.detail));
    addEventListener('online', () => this.sync({ quiet: true }));
    // sync when you come back to the app, and push your place right away when you leave it
    document.addEventListener('visibilitychange', () => { if (document.hidden || Date.now() - this.lastSync > 5000) this.sync({ quiet: true }); });
    addEventListener('pagehide', () => this.sync({ quiet: true }));
    setInterval(() => this.sync({ quiet: true }), 60 * 1000);
    if (this.user) await this.afterSignIn({ initial: true });
  }

  // ------------------------------------------------------------------ auth
  async signUp(name, email, password) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
    if (error) throw error;
    if (data.session) { this.user = data.user; await this.afterSignIn({ name }); return 'in'; }
    return 'confirm';
  }
  async signIn(email, password) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user = data.user; await this.afterSignIn({});
    return 'in';
  }
  async resetPassword(email) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  }
  async updatePassword(password) { const { error } = await this.sb.auth.updateUser({ password }); if (error) throw error; }
  async signOut() { await this.sb.auth.signOut(); this.user = null; this._set('off'); }

  /** Make sure the local reader is linked to this account, then sync. */
  async afterSignIn({ name, initial } = {}) {
    const uidNow = this.user.id;
    const all = await profiles();
    const mine = all.find((p) => p.cloud?.userId === uidNow);
    if (mine && mine.id !== state.profile.id) await useProfile(mine.id);
    else if (!mine) {
      if (!state.profile.cloud) { state.profile.cloud = { userId: uidNow, email: this.user.email }; await db.put('profiles', state.profile); }
      else { const p = await createProfile(name || this.user.email.split('@')[0]); p.cloud = { userId: uidNow, email: this.user.email }; await db.put('profiles', p); await useProfile(p.id); }
    }
    // names: a fresh account takes the local reader's name and colour; otherwise the account wins
    const { data: prof } = await this.sb.from('profiles').select('*').eq('id', uidNow).maybeSingle();
    if (prof) {
      if (name || initial === undefined && prof.display_name === this.user.email.split('@')[0]) {
        await this.sb.from('profiles').update({ display_name: state.profile.name.slice(0, 60), color: state.profile.color }).eq('id', uidNow);
      } else if (prof.display_name !== state.profile.name || prof.color !== state.profile.color) {
        state.profile.name = prof.display_name; state.profile.color = prof.color; await db.put('profiles', state.profile);
      }
    }
    this.dispatchEvent(new CustomEvent('linked'));
    const p = this.sync({ quiet: !!initial });
    if (!initial) await p;
  }
  async saveProfile() {
    if (!this.linked) return;
    await this.sb.from('profiles').update({ display_name: state.profile.name.slice(0, 60), color: state.profile.color }).eq('id', this.user.id);
  }

  // ------------------------------------------------------------------ deletes made while offline are remembered
  async _queueDelete(kind, item) {
    if (!state.profile?.cloud) return;
    if (kind === 'book' && item.ownerId && item.ownerId !== state.profile.cloud.userId) return; // shared copy: nothing to delete in the cloud
    const key = 'pendingDel:' + state.profile.id;
    const list = await db.kvGet(key, []);
    list.push({ kind, id: item.id, bookId: item.bookId, audioId: item.audioId });
    await db.kvSet(key, list);
    this.sync({ quiet: true });
  }
  async _flushDeletes(me) {
    const key = 'pendingDel:' + state.profile.id;
    const list = await db.kvGet(key, []);
    if (!list.length) return;
    const left = [];
    for (const d of list) {
      try {
        if (d.kind === 'book') {
          const { error } = await this.sb.from('books').update({ deleted: true, updated_at: iso(), meta: {} }).eq('id', d.id).eq('owner', me);
          if (error) throw error;
          await this.sb.storage.from('books').remove([`${me}/${d.id}/file`, `${me}/${d.id}/cover`]);
          await this.sb.from('space_books').delete().eq('book_id', d.id);
        } else {
          const { error } = await this.sb.from('annots').update({ deleted: true, data: {}, updated_at: iso() }).eq('id', d.id).eq('user_id', me);
          if (error) throw error;
          if (d.audioId && d.bookId) await this.sb.storage.from('audio').remove([`${me}/${d.bookId}/${d.audioId}`]);
        }
      } catch { left.push(d); }
    }
    await db.kvSet(key, left);
  }

  // ------------------------------------------------------------------ the sync
  async sync({ quiet = false } = {}) {
    if (!this.linked || !navigator.onLine) return;
    if (this._syncing) { this._again = true; return; }
    this._syncing = true; this._set('syncing');
    const me = this.user.id;
    try {
      await this._flushDeletes(me);
      const [rb, rs, ra, rsb] = await Promise.all([
        this.sb.from('books').select('id, owner, meta, has_file, has_cover, deleted, updated_at'),
        this.sb.from('book_state').select('book_id, state, updated_at').eq('user_id', me),
        this.sb.from('annots').select('id, book_id, data, shared, deleted, updated_at').eq('user_id', me),
        this.sb.from('space_books').select('space_id, book_id'),
      ]);
      for (const r of [rb, rs, ra, rsb]) if (r.error) throw r.error;
      const sharedIds = new Set(rsb.data.map((x) => x.book_id));
      const remoteBooks = new Map(rb.data.map((r) => [r.id, r]));
      const remoteState = new Map(rs.data.map((r) => [r.book_id, r]));
      const local = new Map((await listBooks()).map((b) => [b.id, b]));

      // 1. books that exist in the cloud
      for (const r of remoteBooks.values()) {
        let b = local.get(r.id);
        const mineRemote = r.owner === me;
        if (r.deleted || (!mineRemote && !sharedIds.has(r.id))) { if (b) { await deleteBook(r.id, { fromCloud: true }); local.delete(r.id); } continue; }
        if (!b) {
          b = { id: r.id, profileId: state.profile.id, ...r.meta, ownerId: r.owner, shared: !mineRemote, cover: null, prefs: {}, progress: 0, furthest: 0, lastRead: 0, timeRead: 0,
            cloudUploaded: mineRemote && r.has_file, hasRemoteFile: r.has_file, metaUpdatedAt: ts(r.updated_at), metaPushedAt: ts(r.updated_at), stateUpdatedAt: 0, needsFile: true };
          if (r.has_cover) b.cover = await this._download('books', `${r.owner}/${r.id}/cover`);
          await saveBook(b, { fromCloud: true }); local.set(r.id, b);
        } else if (ts(r.updated_at) > (b.metaUpdatedAt || 0) && this.openBookId !== b.id) {
          Object.assign(b, r.meta); b.metaUpdatedAt = b.metaPushedAt = ts(r.updated_at); b.hasRemoteFile = r.has_file;
          if (r.has_cover) b.cover = (await this._download('books', `${r.owner}/${r.id}/cover`)) || b.cover;
          await saveBook(b, { fromCloud: true });
        } else if (!mineRemote && !b.shared) { b.shared = true; b.ownerId = r.owner; await saveBook(b, { fromCloud: true }); }
        b.shared = !mineRemote; b.ownerId = r.owner;
      }
      // 2. shared books that disappeared (removed from the space, or you left it)
      for (const b of local.values()) {
        if (b.shared && !remoteBooks.has(b.id)) { await deleteBook(b.id, { fromCloud: true }); local.delete(b.id); }
      }
      // 3. push your own books (new ones get their file and cover uploaded)
      for (const b of local.values()) {
        if (b.shared || b.welcome || (b.ownerId && b.ownerId !== me)) continue;
        if (!b.cloudUploaded) await this._uploadBook(b, me);
        else if ((b.metaUpdatedAt || 0) > (b.metaPushedAt || 0)) await this._pushMeta(b, me, true);
      }
      // 4. reading state (place, progress, reviews…) — newest wins
      const upState = [];
      for (const b of local.values()) {
        const r = remoteState.get(b.id);
        const lt = b.stateUpdatedAt || 0;
        if (r && ts(r.updated_at) > lt + 500) {
          if (this.openBookId === b.id) continue;
          Object.assign(b, r.state); b.stateUpdatedAt = ts(r.updated_at); await saveBook(b, { fromCloud: true });
        } else if (lt && (!r || lt > ts(r.updated_at) + 500) && (remoteBooks.has(b.id) || b.cloudUploaded)) {
          upState.push({ user_id: me, book_id: b.id, state: pick(b, STATE_FIELDS), updated_at: iso(lt) });
        }
      }
      if (upState.length) { const { error } = await this.sb.from('book_state').upsert(upState); if (error) throw error; }
      // 5. your notes, highlights, bookmarks and voice notes
      await this._syncAnnots(me, ra.data, local);
      this.lastSync = Date.now();
      this._set('ok', { at: this.lastSync });
      this.dispatchEvent(new CustomEvent('synced'));
    } catch (e) {
      console.warn('sync failed', e);
      this._set('error', { message: e.message || String(e) });
      if (!quiet) toast('Sync paused: ' + (e.message || e), { ms: 4000 });
    } finally {
      this._syncing = false;
      if (this._again) { this._again = false; setTimeout(() => this.sync({ quiet: true }), 500); }
    }
  }

  async _uploadBook(b, me) {
    const file = (await db.get('files', b.id))?.blob;
    let hasFile = false;
    if (file && file.size <= MAX_UPLOAD) {
      const { error } = await this.sb.storage.from('books').upload(`${me}/${b.id}/file`, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
      if (error) throw error;
      hasFile = true;
    } else if (file && !b.tooBigWarned) { b.tooBigWarned = true; toast(`“${b.title}” is over 50 MB, so it stays on this device only (its notes and progress still sync).`, { ms: 6000 }); }
    if (b.cover) await this.sb.storage.from('books').upload(`${me}/${b.id}/cover`, b.cover, { upsert: true, contentType: b.cover.type || 'image/jpeg' });
    b.ownerId = me; b.cloudUploaded = true; b.hasRemoteFile = hasFile;
    await this._pushMeta(b, me, false);
  }
  async _pushMeta(b, me, withCover) {
    if (withCover && b.cover && b.coverChanged) { await this.sb.storage.from('books').upload(`${me}/${b.id}/cover`, b.cover, { upsert: true, contentType: b.cover.type || 'image/jpeg' }); b.coverChanged = false; }
    const at = b.metaUpdatedAt || Date.now();
    const { error } = await this.sb.from('books').upsert({ id: b.id, owner: me, meta: pick(b, META_FIELDS), has_file: !!b.hasRemoteFile, has_cover: !!b.cover, deleted: false, updated_at: iso(at) });
    if (error) throw error;
    b.metaPushedAt = at; b.metaUpdatedAt = at;
    await saveBook(b, { fromCloud: true });
  }

  async _syncAnnots(me, remote, localBooks) {
    const localAll = (await db.byIndex('annots', 'profile', state.profile.id));
    const lmap = new Map(localAll.map((a) => [a.id, a]));
    const rmap = new Map(remote.map((r) => [r.id, r]));
    for (const r of remote) {
      const a = lmap.get(r.id);
      if (r.deleted) { if (a) await deleteAnnot(a, { fromCloud: true }); continue; }
      if (!a || ts(r.updated_at) > (a.updated || 0) + 500) {
        if (!localBooks.has(r.book_id)) continue;
        const na = { ...r.data, id: r.id, bookId: r.book_id, profileId: state.profile.id, updated: ts(r.updated_at), audioUploaded: !!r.data.audioId, cloudUser: me };
        if (a?.audioId && a.audioId !== na.audioId) await db.del('audio', a.audioId);
        await saveAnnot(na, { fromCloud: true });
      }
    }
    const up = [];
    for (const a of localAll) {
      const r = rmap.get(a.id);
      if (r && (r.deleted || ts(r.updated_at) + 500 >= (a.updated || 0))) continue;
      const book = localBooks.get(a.bookId); if (!book || !book.cloudUploaded && !book.shared) continue;
      if (a.audioId && !a.audioUploaded) {
        const blob = (await db.get('audio', a.audioId))?.blob;
        if (blob) {
          const { error } = await this.sb.storage.from('audio').upload(`${me}/${a.bookId}/${a.audioId}`, blob, { upsert: true, contentType: blob.type || 'audio/webm' });
          if (error) throw error;
        }
        a.audioUploaded = true; a.cloudUser = me; await saveAnnot(a, { fromCloud: true });
      }
      const { profileId, audioUploaded, ...data } = a;
      up.push({ id: a.id, user_id: me, book_id: a.bookId, data, shared: book.prefs?.shareNotes !== false, deleted: false, updated_at: iso(a.updated) });
    }
    for (let i = 0; i < up.length; i += 200) { const { error } = await this.sb.from('annots').upsert(up.slice(i, i + 200)); if (error) throw error; }
  }

  /** When you change "share my notes" for a book, update the flag on all its notes at once. */
  async setNotesShared(bookId, shared) {
    if (!this.linked) return;
    await this.sb.from('annots').update({ shared }).eq('book_id', bookId).eq('user_id', this.user.id);
  }

  async _download(bucket, path) {
    try { const { data, error } = await this.sb.storage.from(bucket).download(path); if (error) return null; return data; } catch { return null; }
  }

  /** The book's file, fetched from the cloud the first time you open it on this device. */
  async fetchBookFile(b) {
    if (!this.signedIn) return null;
    const blob = await this._download('books', `${b.ownerId || this.user.id}/${b.id}/file`);
    if (!blob) return null;
    const mime = { pdf: 'application/pdf', epub: 'application/epub+zip' }[b.format] || 'text/plain';
    const file = new Blob([blob], { type: mime });
    await db.put('files', { id: b.id, blob: file });
    b.needsFile = false; await saveBook(b, { fromCloud: true });
    return file;
  }
  async fetchAudio(a) {
    if (!this.signedIn || !a.audioId) return null;
    const owner = a.cloudUser || a.userId || this.user.id;
    const blob = await this._download('audio', `${owner}/${a.bookId}/${a.audioId}`);
    if (blob && owner === this.user.id) await db.put('audio', { id: a.audioId, blob });
    return blob;
  }

  // ------------------------------------------------------------------ people
  async people(ids) {
    const need = [...new Set(ids)].filter((id) => id && !this.profileCache.has(id));
    if (need.length) {
      const { data } = await this.sb.from('profiles').select('id, display_name, color').in('id', need);
      for (const p of data || []) this.profileCache.set(p.id, p);
    }
    return Object.fromEntries([...new Set(ids)].map((id) => [id, this.profileCache.get(id) || { id, display_name: 'Someone', color: '#888' }]));
  }

  /** Your own latest place in a book, as saved by any of your devices. */
  async myState(bookId) {
    if (!this.linked || !navigator.onLine) return null;
    const { data } = await this.sb.from('book_state').select('state, updated_at').eq('book_id', bookId).eq('user_id', this.user.id).maybeSingle();
    return data ? { ...data.state, at: ts(data.updated_at) } : null;
  }

  /** What co-readers have shared about a book: their place, rating, review and shared notes. */
  async coReaders(bookId) {
    if (!this.signedIn) return { states: [], annots: [], people: {} };
    const me = this.user.id;
    const [s, a] = await Promise.all([
      this.sb.from('book_state').select('user_id, state, updated_at').eq('book_id', bookId).neq('user_id', me),
      this.sb.from('annots').select('id, user_id, data, updated_at').eq('book_id', bookId).neq('user_id', me).eq('deleted', false),
    ]);
    const states = s.data || [], annots = (a.data || []).map((r) => ({ ...r.data, id: r.id, bookId, userId: r.user_id, cloudUser: r.user_id, updated: ts(r.updated_at), other: true }));
    const people = await this.people([...states.map((x) => x.user_id), ...annots.map((x) => x.userId)]);
    return { states, annots, people };
  }

  // ------------------------------------------------------------------ spaces
  async spaces() {
    const me = this.user.id;
    const [sp, mem, sb] = await Promise.all([
      this.sb.from('spaces').select('*').order('created_at'),
      this.sb.from('space_members').select('*'),
      this.sb.from('space_books').select('*'),
    ]);
    for (const r of [sp, mem, sb]) if (r.error) throw r.error;
    const email = (this.user.email || '').toLowerCase();
    const invites = mem.data.filter((m) => m.status === 'invited' && m.invited_email === email);
    const active = sp.data.filter((s) => mem.data.some((m) => m.space_id === s.id && m.user_id === me && m.status === 'active'));
    const people = await this.people([...mem.data.map((m) => m.user_id), ...mem.data.map((m) => m.invited_by), ...sp.data.map((s) => s.owner)].filter(Boolean));
    const books = sb.data;
    const bookIds = [...new Set(books.map((b) => b.book_id))];
    let states = [];
    if (bookIds.length) { const r = await this.sb.from('book_state').select('user_id, book_id, state').in('book_id', bookIds); states = r.data || []; }
    return {
      invites: invites.map((i) => ({ ...i, space: sp.data.find((s) => s.id === i.space_id), from: people[i.invited_by] })),
      spaces: active.map((s) => ({
        ...s, isOwner: s.owner === me,
        members: mem.data.filter((m) => m.space_id === s.id).map((m) => ({ ...m, person: m.user_id ? people[m.user_id] : null })),
        books: books.filter((b) => b.space_id === s.id),
      })),
      people, states,
    };
  }
  async createSpace(name) { const { data, error } = await this.sb.from('spaces').insert({ name, owner: this.user.id }).select().single(); if (error) throw error; return data; }
  async renameSpace(id, name) { const { error } = await this.sb.from('spaces').update({ name }).eq('id', id); if (error) throw error; }
  async deleteSpace(id) { const { error } = await this.sb.from('spaces').delete().eq('id', id); if (error) throw error; await this.sync({ quiet: true }); }
  async invite(spaceId, email) {
    email = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('That email address doesn’t look right');
    if (email === (this.user.email || '').toLowerCase()) throw new Error('That’s your own email');
    const { error } = await this.sb.from('space_members').insert({ space_id: spaceId, invited_email: email, status: 'invited', invited_by: this.user.id });
    if (error) throw new Error(error.code === '23505' ? 'That person is already invited' : error.message);
  }
  async accept(inviteId) { const { error } = await this.sb.rpc('accept_invite', { invite: inviteId }); if (error) throw error; await this.sync({ quiet: true }); }
  async removeMember(memberRowId) { const { error } = await this.sb.from('space_members').delete().eq('id', memberRowId); if (error) throw error; await this.sync({ quiet: true }); }
  async leave(spaceId) { const { error } = await this.sb.from('space_members').delete().eq('space_id', spaceId).eq('user_id', this.user.id); if (error) throw error; await this.sync({ quiet: true }); }
  async addBook(spaceId, bookId) {
    const b = await getBook(bookId);
    if (!b.cloudUploaded) await this._uploadBook(b, this.user.id);
    const { error } = await this.sb.from('space_books').insert({ space_id: spaceId, book_id: bookId, added_by: this.user.id });
    if (error && error.code !== '23505') throw error;
  }
  async removeBook(spaceId, bookId) { const { error } = await this.sb.from('space_books').delete().eq('space_id', spaceId).eq('book_id', bookId); if (error) throw error; }
}

export const cloud = new Cloud();
