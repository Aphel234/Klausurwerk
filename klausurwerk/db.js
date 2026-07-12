const DB_NAME = 'klausurwerk-db';
const DB_VERSION = 1;
const STORE = 'state';
const KEY = 'app-state';

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadState() {
  try {
    const db = await openDb();
    if (!db) {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    }
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (error) {
    console.warn('IndexedDB konnte nicht gelesen werden, localStorage wird verwendet.', error);
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }
}

export async function saveState(state) {
  const copy = globalThis.structuredClone ? structuredClone(state) : JSON.parse(JSON.stringify(state));
  try {
    const db = await openDb();
    if (!db) {
      localStorage.setItem(KEY, JSON.stringify(copy));
      return;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(copy, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.warn('IndexedDB konnte nicht geschrieben werden, localStorage wird verwendet.', error);
    localStorage.setItem(KEY, JSON.stringify(copy));
  }
}

export async function clearState() {
  localStorage.removeItem(KEY);
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.warn(error);
  }
}
