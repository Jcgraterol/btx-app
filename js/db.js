import { hasHebrew, transliterateHebrew } from './hebrew.js';
import { STARTER_STRONGS } from './starter-strongs.js';
import { applyOfflineSpanishNormalization, mapSpanishQueryToEnglishTerms } from './strongs-es.js';
import {
  extractStrongIdsFromText,
  hasStrongTags,
  normalizeStrongId,
  stripStrongAndHtml
} from './strongs.js';

// IndexedDB persistence for cached chapters, full offline translations, bookmarks, Strong's lexicon & concordance
const DB_NAME = 'btx-biblia-db';
const DB_VERSION = 2;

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
      if (!db.objectStoreNames.contains('strongs_lexicon')) {
        const sl = db.createObjectStore('strongs_lexicon', { keyPath: 'id' });
        sl.createIndex('lang', 'lang', { unique: false });
        sl.createIndex('num', 'num', { unique: false });
      }
      if (!db.objectStoreNames.contains('strongs_meta')) {
        db.createObjectStore('strongs_meta', { keyPath: 'packId' });
      }
      if (!db.objectStoreNames.contains('strongs_concordance')) {
        const sc = db.createObjectStore('strongs_concordance', { keyPath: 'key' });
        sc.createIndex('strongId', 'strongId', { unique: false });
        sc.createIndex('translation', 'translation', { unique: false });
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

  // Delete previous bulk entries and Strong's concordance entries for this translation
  await deleteFullTranslation(shortName);

  const sampleHasStrongs = allVerses.slice(0, 30).some((item) => hasStrongTags(item.text));
  const concordanceMap = sampleHasStrongs ? new Map() : null;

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
        const rawText = item.text || '';
        store.put({
          key: `${shortName}:${b}:${c}:${v}`,
          translation: shortName,
          book: b,
          chapter: c,
          verse: v,
          text: rawText
        });

        if (concordanceMap && rawText.includes('<S>')) {
          const strongIds = extractStrongIdsFromText(rawText, b);
          for (const sid of strongIds) {
            let refs = concordanceMap.get(sid);
            if (!refs) {
              refs = [];
              concordanceMap.set(sid, refs);
            }
            refs.push([b, c, v]);
          }
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (onProgress) {
      const weight = concordanceMap ? 75 : 100;
      onProgress(Math.min(weight, Math.round(((i + slice.length) / total) * weight)));
    }
  }

  // Index Strong's inverted concordance if this translation carries <S> tags
  if (concordanceMap && concordanceMap.size > 0) {
    const entries = Array.from(concordanceMap.entries());
    const CONC_CHUNK = 1200;
    for (let i = 0; i < entries.length; i += CONC_CHUNK) {
      const slice = entries.slice(i, i + CONC_CHUNK);
      await new Promise((resolve, reject) => {
        const tx = db.transaction('strongs_concordance', 'readwrite');
        const store = tx.objectStore('strongs_concordance');
        for (const [sid, refs] of slice) {
          store.put({
            key: `${shortName}:${sid}`,
            translation: shortName,
            strongId: sid,
            refs
          });
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      if (onProgress) {
        onProgress(75 + Math.min(25, Math.round(((i + slice.length) / entries.length) * 25)));
      }
    }
  }

  const txMeta = db.transaction('translations', 'readwrite');
  await reqPromise(
    txMeta.objectStore('translations').put({
      short_name: shortName,
      full_name: meta.full_name || shortName,
      language: meta.language || 'es',
      hasStrongs: Boolean(sampleHasStrongs),
      count: total,
      downloadedAt: Date.now()
    })
  );
}

export async function deleteFullTranslation(shortName) {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['verses_bulk', 'translations', 'strongs_concordance'], 'readwrite');
    tx.objectStore('translations').delete(shortName);

    const vbIdx = tx.objectStore('verses_bulk').index('translation');
    const vbReq = vbIdx.openKeyCursor(IDBKeyRange.only(shortName));
    vbReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        tx.objectStore('verses_bulk').delete(cursor.primaryKey);
        cursor.continue();
      }
    };

    const scIdx = tx.objectStore('strongs_concordance').index('translation');
    const scReq = scIdx.openKeyCursor(IDBKeyRange.only(shortName));
    scReq.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        tx.objectStore('strongs_concordance').delete(cursor.primaryKey);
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
  if (terms.length === 0) return { results, mode: 'empty' };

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

/* ---------- STRONG'S LEXICON & CONCORDANCE STORES ---------- */

function mergeWithStarter(id, dbEntry) {
  const starter = STARTER_STRONGS[id];
  if (!dbEntry && !starter) return null;
  if (!dbEntry) return { ...starter, source: 'starter', translatedEs: true };
  const normalized = applyOfflineSpanishNormalization(dbEntry);
  if (!starter) return normalized;
  return {
    ...starter,
    ...normalized,
    esGloss: normalized.esGloss || starter.esGloss || '',
    shortDef: (normalized.translatedEs ? normalized.shortDef : '') || starter.shortDef || normalized.shortDef || '',
    strongsDef: (normalized.translatedEs ? normalized.strongsDef : '') || starter.strongsDef || normalized.strongsDef || '',
    usosEs: normalized.usosEs || starter.usosEs || ''
  };
}

export async function getStrongEntry(rawId) {
  const id = normalizeStrongId(rawId);
  if (!id) return null;
  const db = await openDB();
  const tx = db.transaction('strongs_lexicon', 'readonly');
  const row = await reqPromise(tx.objectStore('strongs_lexicon').get(id));
  return mergeWithStarter(id, row);
}

export async function getStrongEntriesBatch(ids) {
  const normalized = Array.from(new Set(ids.map((x) => normalizeStrongId(x)).filter(Boolean)));
  const map = new Map();
  if (!normalized.length) return map;

  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('strongs_lexicon', 'readonly');
    const store = tx.objectStore('strongs_lexicon');
    for (const id of normalized) {
      const req = store.get(id);
      req.onsuccess = () => {
        const merged = mergeWithStarter(id, req.result);
        if (merged) map.set(id, merged);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return map;
}

export async function saveStrongEntry(entry) {
  if (!entry || !entry.id) return;
  const db = await openDB();
  const tx = db.transaction('strongs_lexicon', 'readwrite');
  const store = tx.objectStore('strongs_lexicon');
  const existing = await reqPromise(store.get(entry.id));
  const starter = STARTER_STRONGS[entry.id];
  const merged = {
    ...(starter || {}),
    ...(existing || {}),
    ...entry,
    esGloss: entry.esGloss || existing?.esGloss || starter?.esGloss || '',
    updatedAt: Date.now()
  };
  await reqPromise(store.put(merged));
}

export async function saveStrongBatch(entries, packMeta, onProgress) {
  const db = await openDB();
  const CHUNK_SIZE = 1000;
  const total = entries.length;

  for (let i = 0; i < total; i += CHUNK_SIZE) {
    const slice = entries.slice(i, i + CHUNK_SIZE);
    await new Promise((resolve, reject) => {
      const tx = db.transaction('strongs_lexicon', 'readwrite');
      const store = tx.objectStore('strongs_lexicon');
      for (const entry of slice) {
        if (!entry || !entry.id) continue;
        const starter = STARTER_STRONGS[entry.id];
        store.put({
          ...(starter || {}),
          ...entry,
          esGloss: entry.esGloss || starter?.esGloss || '',
          updatedAt: Date.now()
        });
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    if (onProgress) {
      onProgress(Math.min(100, Math.round(((i + slice.length) / total) * 100)));
    }
  }

  if (packMeta && packMeta.packId) {
    const txMeta = db.transaction('strongs_meta', 'readwrite');
    await reqPromise(
      txMeta.objectStore('strongs_meta').put({
        packId: packMeta.packId,
        name: packMeta.name,
        count: total,
        downloadedAt: Date.now()
      })
    );
  }
}

export async function listStrongsPacks() {
  const db = await openDB();
  const tx = db.transaction(['strongs_meta', 'strongs_lexicon'], 'readonly');
  const [packs, totalDbCount] = await Promise.all([
    reqPromise(tx.objectStore('strongs_meta').getAll()),
    reqPromise(tx.objectStore('strongs_lexicon').count())
  ]);
  const starterCount = Object.keys(STARTER_STRONGS).length;
  return {
    packs: packs || [],
    totalEntries: Math.max(totalDbCount, starterCount),
    dbEntries: totalDbCount,
    starterEntries: starterCount
  };
}

export async function clearStrongsLexicon() {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['strongs_lexicon', 'strongs_meta'], 'readwrite');
    tx.objectStore('strongs_lexicon').clear();
    tx.objectStore('strongs_meta').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function searchOfflineStrongs(rawQuery, langFilter = 'ALL', limit = 60) {
  const q = String(rawQuery || '').trim();
  const qLower = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0591-\u05c7]/g, '');

  const normStrongQuery = normalizeStrongId(q, langFilter === 'G' ? 'G' : 'H');
  const isNumericOnly = /^\d+$/.test(q);
  const candidates = new Map();

  // Include starter entries first
  for (const [id, entry] of Object.entries(STARTER_STRONGS)) {
    if (langFilter !== 'ALL' && entry.lang !== langFilter) continue;
    candidates.set(id, entry);
  }

  // Scan IndexedDB lexicon store
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('strongs_lexicon', 'readonly');
    const store = tx.objectStore('strongs_lexicon');
    const source = langFilter === 'ALL' ? store : store.index('lang');
    const req = langFilter === 'ALL' ? source.openCursor() : source.openCursor(IDBKeyRange.only(langFilter));

    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) {
        resolve();
        return;
      }
      const row = cursor.value;
      candidates.set(row.id, mergeWithStarter(row.id, row));
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });

  if (!qLower) {
    return Array.from(candidates.values())
      .sort((a, b) => (a.lang === b.lang ? a.num - b.num : a.lang.localeCompare(b.lang)))
      .slice(0, limit);
  }

  const mappedEnTerms = mapSpanishQueryToEnglishTerms(q);
  const scored = [];
  for (const entry of candidates.values()) {
    let score = 0;
    if (normStrongQuery && entry.id === normStrongQuery) score = 1000;
    else if (isNumericOnly && String(entry.num) === q) score = 950;
    else if (isNumericOnly && String(entry.num).startsWith(q)) score = 700;
    else if (entry.id.toLowerCase().startsWith(qLower)) score = 800;
    else {
      const fields = [
        { val: entry.esGloss, w: 650 },
        { val: entry.shortDef, w: 580 },
        { val: entry.xlit, w: 500 },
        { val: entry.lemma, w: 500 },
        { val: entry.usosEs || entry.kjvDef, w: 350 },
        { val: entry.strongsDef, w: 280 },
        { val: entry.outlineHtml ? stripStrongAndHtml(entry.outlineHtml) : '', w: 160 }
      ];
      for (const f of fields) {
        if (!f.val) continue;
        const normVal = String(f.val)
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[\u0591-\u05c7]/g, '');
        if (normVal === qLower) {
          score = Math.max(score, f.w + 200);
        } else if (normVal.includes(qLower)) {
          score = Math.max(score, f.w);
        } else if (mappedEnTerms.length > 0 && mappedEnTerms.some((en) => normVal.includes(en))) {
          score = Math.max(score, Math.round(f.w * 0.8));
        }
      }
    }
    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.entry.num - b.entry.num);
  return scored.slice(0, limit).map((x) => x.entry);
}

export async function findOfflineStrongOccurrences(strongId, limit = 120, targetVersion = 'BTX3') {
  const id = normalizeStrongId(strongId);
  if (!id) return { refs: [], translationsSearched: [] };

  const expectedLang = id[0];
  const resolvedTarget =
    targetVersion === 'HEB' ? (expectedLang === 'H' ? 'WLC' : 'DHNT') : targetVersion || 'BTX3';

  const db = await openDB();
  const tx = db.transaction(['strongs_concordance', 'verses_bulk', 'chapters'], 'readonly');
  const concIdx = tx.objectStore('strongs_concordance').index('strongId');
  const concMatches = await reqPromise(concIdx.getAll(IDBKeyRange.only(id)));

  const results = [];
  const seenKeys = new Set();
  const translationsSearched = new Set();

  // Prefer original language translations first (WLCa / TISCH)
  const priorityOrder = { WLCa: 1, TISCH: 1, ASV: 2, KJV: 3 };
  concMatches.sort((a, b) => (priorityOrder[a.translation] || 9) - (priorityOrder[b.translation] || 9));

  const vbStore = tx.objectStore('verses_bulk');
  const verseRequests = [];

  for (const match of concMatches) {
    if (match.translation === 'KJV') continue;
    translationsSearched.add(match.translation);
    for (const [b, c, v] of match.refs || []) {
      const bcvKey = `${b}:${c}:${v}`;
      if (seenKeys.has(bcvKey)) continue;
      seenKeys.add(bcvKey);
      if (verseRequests.length >= limit) break;
      verseRequests.push({
        translation: match.translation,
        book: b,
        chapter: c,
        verse: v,
        key: `${match.translation}:${b}:${c}:${v}`
      });
    }
    if (verseRequests.length >= limit) break;
  }

  await Promise.all(
    verseRequests.map(
      (item) =>
        new Promise((resolve) => {
          const req = vbStore.get(item.key);
          req.onsuccess = () => {
            if (req.result) {
              const targetReq = vbStore.get(`${resolvedTarget}:${item.book}:${item.chapter}:${item.verse}`);
              targetReq.onsuccess = () => {
                results.push({
                  translation: item.translation,
                  book: item.book,
                  chapter: item.chapter,
                  verse: item.verse,
                  text: req.result.text,
                  targetTranslation: resolvedTarget,
                  targetText: targetReq.result ? stripHtml(targetReq.result.text) : ''
                });
                resolve();
              };
              targetReq.onerror = () => {
                results.push({
                  translation: item.translation,
                  book: item.book,
                  chapter: item.chapter,
                  verse: item.verse,
                  text: req.result.text,
                  targetTranslation: resolvedTarget,
                  targetText: ''
                });
                resolve();
              };
            } else {
              resolve();
            }
          };
          req.onerror = () => resolve();
        })
    )
  );

  // Also scan individual cached chapters (WLCa / TISCH) if we have room
  if (results.length < limit) {
    const chStore = tx.objectStore('chapters');
    const allChapters = await reqPromise(chStore.getAll());
    const expectedNum = id.slice(1);
    const tagRe = new RegExp(`<S>\\s*(?:${expectedLang})?0*${expectedNum}\\s*<\\/S>`, 'i');

    for (const ch of allChapters) {
      if (ch.translation === 'KJV') continue;
      if (expectedLang === 'H' && ch.book > 39) continue;
      if (expectedLang === 'G' && ch.book < 40) continue;
      for (const v of ch.verses || []) {
        if (!tagRe.test(v.text || '')) continue;
        const bcvKey = `${ch.book}:${ch.chapter}:${v.verse}`;
        if (seenKeys.has(bcvKey)) continue;
        seenKeys.add(bcvKey);
        translationsSearched.add(ch.translation);
        const targetChap = allChapters.find(
          (x) => x.translation === resolvedTarget && x.book === ch.book && x.chapter === ch.chapter
        );
        const targetVerse = targetChap?.verses?.find((tv) => Number(tv.verse) === Number(v.verse));
        results.push({
          translation: ch.translation,
          book: ch.book,
          chapter: ch.chapter,
          verse: v.verse,
          text: v.text,
          targetTranslation: resolvedTarget,
          targetText: targetVerse ? stripHtml(targetVerse.text) : ''
        });
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }
  }

  results.sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse);
  return { refs: results, translationsSearched: Array.from(translationsSearched) };
}

/* ---------- BOOKMARKS ---------- */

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
  return stripStrongAndHtml(html);
}
