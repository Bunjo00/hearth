// IndexedDB storage: everything stays on this device.
const DB_NAME = 'hearth-library';
const VERSION = 1;
let dbp;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('profiles', { keyPath: 'id' });
      const books = db.createObjectStore('books', { keyPath: 'id' });
      books.createIndex('profile', 'profileId');
      db.createObjectStore('files', { keyPath: 'id' });          // {id, blob}
      const an = db.createObjectStore('annots', { keyPath: 'id' }); // highlights, notes, bookmarks, snippets, voice
      an.createIndex('book', 'bookId');
      an.createIndex('profile', 'profileId');
      db.createObjectStore('audio', { keyPath: 'id' });          // {id, blob}
      db.createObjectStore('kv', { keyPath: 'key' });            // settings, stats
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  // ask the browser not to evict the library
  navigator.storage?.persist?.().catch(() => {});
  return dbp;
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

async function store(name, mode = 'readonly') {
  const db = await open();
  return db.transaction(name, mode).objectStore(name);
}

export const db = {
  async get(name, key) { return req((await store(name)).get(key)); },
  async put(name, val) { return req((await store(name, 'readwrite')).put(val)); },
  async del(name, key) { return req((await store(name, 'readwrite')).delete(key)); },
  async all(name) { return req((await store(name)).getAll()); },
  async byIndex(name, index, value) { return req((await store(name)).index(index).getAll(value)); },
  async kvGet(key, fallback) { const r = await this.get('kv', key); return r ? r.value : fallback; },
  async kvSet(key, value) { return this.put('kv', { key, value }); },
  async clearAll() {
    const db_ = await open();
    const names = [...db_.objectStoreNames];
    const tx = db_.transaction(names, 'readwrite');
    names.forEach((n) => tx.objectStore(n).clear());
    return new Promise((res) => (tx.oncomplete = res));
  },
  async estimate() { return navigator.storage?.estimate ? navigator.storage.estimate() : null; },
};
