import { hasHebrew, transliterateHebrew } from './hebrew.js';

// IndexedDB persistence for cached chapters, full offline translations, bookmarks, and preferences
const DB_NAME = 'btx-biblia-db';
const DB_VERSION = 1;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('chapters')) {
        const ch = db.createObjectStore('chapters', { keyPath: 'key' });
        ch.createIndex('translation', 'translation', { unique: false });
      }
      if (!db.objectStoreNames.contains('translations')) {
        db.createObjectStore('translations', { keyPath: 'short_name' });
      }
      if (!db.objectStoreNames.contains('verses_bulk')) {
        const vb = db.createObjectStore('verses_bulk', { keyPath: 'key' });
        vb.createIndex('tbc', ['translation', 'book', 'chapter'], { unique: false });
        vb.createIndex('translation', 'translation', { unique: false });
      }
      if (!db.objectStoreNames.contains('bookmarks')) {
        db.createObjectStore('bookmarks', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCachedChapter(translation, book, chapter) {
  const db = await openDB();
  const key = `${translation}:${book}:${chapter}`;
  const tx = db.transaction(['chapters', 'verses_bulk'], 'readonly');

  // 1. Check full offline translation store first
  const bulkIndex = tx.objectStore('verses_bulk').index('tbc');
  const bulkVerses = await reqPromise(bulkIndex.getAll([translation, Number(book), Number(chapter)]));
  if (bulkVerses && bulkVerses.length > 0) {
    bulkVerses.sort((a, b) => a.verse - b.verse);
    return { verses: bulkVerses, source: 'offline-full' };
  }

  // 2. Check individual chapter cache
  const cached = await reqPromise(tx.objectStore('chapters').get(key));
  if (cached && Array.isArray(cached.verses) && cached.verses.length > 0) {
    return { verses: cached.verses, source: 'cache' };
  }

  return null;
}

export async function saveCachedChapter(translation, book, chapter, verses) {
  const db = await openDB();
  const tx = db.transaction('chapters', 'readwrite');
  const key = `${translation}:${book}:${chapter}`;
  await reqPromise(
    tx.objectStore('chapters').put({
      key,
      translation,
      book: Number(book),
      chapter: Number(chapter),
      verses,
      updatedAt: Date.now()
    })
  );
}

export async function saveFullTranslation(meta, allVerses, onProgress) {
  const db = await openDB();
  const shortName = meta.short_name;

  // Delete previous bulk entries for this translation if re-downloading
  await deleteFullTranslation(shortName);

  const CHUNK_SIZE = 1500;
  const total = allVerses.length;
  for (let i = 0; i < total; i += CHUNK_SIZE) {
    const slice = allVerses.slice(i, i + CHUNK_SIZE);
    await new Promise((resolve, reject) => {
      const tx = db.transaction('verses_bulk', 'readwrite');
      const store = tx.objectStore('verses_bulk');
      for (const item of slice) {
        const b = Number(item.book);
        const c = Number(item.chapter);
        const v = Number(item.verse);
        store.put({
          key: `${shortName}:${b}:${c}:${v}`,
          translation: shortName,
          book: b,
          chapter: c,
          verse: v,
          text: item.text || ''
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (onProgress) {
      onProgress(Math.min(100, Math.round(((i + slice.length) / total) * 100)));
    }
  }

  const txMeta = db.transaction('translations', 'readwrite');
  await reqPromise(
    txMeta.objectStore('translations').put({
      short_name: shortName,
      full_name: meta.full_name || shortName,
      language: meta.language || 'es',
      count: total,
      downloadedAt: Date.now()
    })
  );
}

export async function deleteFullTranslation(shortName) {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['verses_bulk', 'translations'], 'readwrite');
    tx.objectStore('translations').delete(shortName);
    const idx = tx.objectStore('verses_bulk').index('translation');
    const cursorReq = idx.openKeyCursor(IDBKeyRange.only(shortName));
    cursorReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        tx.objectStore('verses_bulk').delete(cursor.primaryKey);
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineTranslations() {
  const db = await openDB();
  const tx = db.transaction('translations', 'readonly');
  return reqPromise(tx.objectStore('translations').getAll());
}

export async function searchOfflineVerses(translation, normalizedQuery, testamentFilter = 'ALL', limit = 80) {
  const db = await openDB();
  const results = [];
  const terms = normalizedQuery.trim().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return results;

  const matchesBookTestament = (bookId) => {
    if (testamentFilter === 'AT') return bookId <= 39;
    if (testamentFilter === 'NT') return bookId >= 40;
    return true;
  };

  const isLatinQuery = /^[a-z0-9\s'-]+$/i.test(normalizedQuery);

  const matchText = (plain) => {
    const norm = plain
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u0591-\u05c7]/g, '');
    if (terms.every((t) => norm.includes(t))) return true;
    if (isLatinQuery && hasHebrew(plain)) {
      const translit = transliterateHebrew(plain, 'es').toLowerCase();
      return terms.every((t) => translit.includes(t));
    }
    return false;
  };

  // Search full translation if downloaded
  const offlineList = await listOfflineTranslations();
  const hasFull = offlineList.some((t) => t.short_name === translation);

  if (hasFull) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('verses_bulk', 'readonly');
      const idx = tx.objectStore('verses_bulk').index('translation');
      const req = idx.openCursor(IDBKeyRange.only(translation));
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor || results.length >= limit) {
          resolve();
          return;
        }
        const row = cursor.value;
        if (matchesBookTestament(row.book)) {
          const clean = stripHtml(row.text);
          if (matchText(clean)) {
            results.push({
              translation: row.translation,
              book: row.book,
              chapter: row.chapter,
              verse: row.verse,
              text: clean
            });
          }
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
    });
    return { results, mode: 'offline-full' };
  }

  // Otherwise search cached chapters for this translation
  await new Promise((resolve, reject) => {
    const tx = db.transaction('chapters', 'readonly');
    const idx = tx.objectStore('chapters').index('translation');
    const req = idx.openCursor(IDBKeyRange.only(translation));
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor || results.length >= limit) {
        resolve();
        return;
      }
      const ch = cursor.value;
      if (matchesBookTestament(ch.book)) {
        for (const v of ch.verses) {
          const clean = stripHtml(v.text);
          if (matchText(clean)) {
            results.push({
              translation,
              book: ch.book,
              chapter: ch.chapter,
              verse: v.verse,
              text: clean
            });
            if (results.length >= limit) break;
          }
        }
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });

  return { results, mode: 'offline-cache' };
}

export async function getBookmarks() {
  const db = await openDB();
  const tx = db.transaction('bookmarks', 'readonly');
  const items = await reqPromise(tx.objectStore('bookmarks').getAll());
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveBookmark(bookmark) {
  const db = await openDB();
  const tx = db.transaction('bookmarks', 'readwrite');
  await reqPromise(tx.objectStore('bookmarks').put(bookmark));
}

export async function removeBookmark(key) {
  const db = await openDB();
  const tx = db.transaction('bookmarks', 'readwrite');
  await reqPromise(tx.objectStore('bookmarks').delete(key));
}

export function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<S>.*?<\/S>/gi, '')
    .replace(/<sup>.*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
