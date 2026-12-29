// cache.js — zapis gotowych analiz: IndexedDB, a gdy niedostępne, localStorage.
// Nazwa bazy i wersja schematu: config.js → cache.
import { CONFIG } from './config.js';

const { dbName, store, lsPrefix, schema } = CONFIG.cache;
let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(dbName, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function run(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// FNV-1a (działa także bez HTTPS, w przeciwieństwie do crypto.subtle).
function hash(text) {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 0x01000193);
  }
  return (value >>> 0).toString(16);
}

export function makeSignature(startFen, uciMoves, depth) {
  return `${schema}|${depth}|${startFen}|${uciMoves.join(' ')}`;
}

const keyOf = (signature) => `${hash(signature)}-${signature.length}`;

export async function getCached(signature) {
  const key = keyOf(signature);
  let record = null;
  try {
    const db = await openDb();
    if (db) record = await run(db, 'readonly', (s) => s.get(key));
  } catch { /* przechodzimy do localStorage */ }
  if (!record) {
    try { record = JSON.parse(localStorage.getItem(lsPrefix + key)); } catch { record = null; }
  }
  return record?.signature === signature ? record.data : null;
}

export async function setCached(signature, data) {
  const key = keyOf(signature);
  const record = { signature, data };
  try {
    const db = await openDb();
    if (db) {
      await run(db, 'readwrite', (s) => s.put(record, key));
      return;
    }
  } catch { /* przechodzimy do localStorage */ }
  try { localStorage.setItem(lsPrefix + key, JSON.stringify(record)); } catch { /* brak miejsca: trudno */ }
}

export async function clearCache() {
  try {
    const db = await openDb();
    if (db) await run(db, 'readwrite', (s) => s.clear());
  } catch { /* czyścimy chociaż localStorage */ }
  try {
    Object.keys(localStorage)
      .filter((key) => key.startsWith(lsPrefix))
      .forEach((key) => localStorage.removeItem(key));
  } catch { /* storage zablokowany */ }
}
