// What the library remembers, in this browser only (IndexedDB): for every .pub file of the chosen folder its
// words page by page and a small picture of the first page, plus the folder itself where the browser allows
// keeping it. Nothing here ever leaves the computer.
const DB = 'pw-library', VERSION = 1;
let opening = null;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error); };
    req.onblocked = () => { opening = null; reject(new Error('blocked')); };
  });
  return opening;
}

const run = async (store, mode, fn) => {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode), st = tx.objectStore(store);
    let out;
    Promise.resolve(fn(st)).then((v) => { out = v; });
    tx.oncomplete = () => resolve(out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
};
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export const allFiles = () => run('files', 'readonly', (st) => req(st.getAll())).catch(() => []);
export const putFile = (entry) => run('files', 'readwrite', (st) => { st.put(entry); });
export const dropFiles = (keys) => run('files', 'readwrite', (st) => { for (const k of keys) st.delete(k); });
export const getMeta = (k) => run('meta', 'readonly', (st) => req(st.get(k))).catch(() => undefined);
export const setMeta = (k, v) => run('meta', 'readwrite', (st) => { st.put(v, k); });
export async function forgetAll() {
  await run('files', 'readwrite', (st) => { st.clear(); });
  await run('meta', 'readwrite', (st) => { st.clear(); });
}
