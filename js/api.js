import { getBookById, normalizeText } from './books.js';
import { getStarterChapter, STARTER_CHAPTERS } from './starter-data.js';
import {
  findOfflineStrongOccurrences,
  getCachedChapter,
  getStrongEntriesBatch,
  getStrongEntry,
  saveCachedChapter,
  saveFullTranslation,
  saveStrongBatch,
  saveStrongEntry,
  searchOfflineStrongs,
  searchOfflineVerses,
  stripHtml
} from './db.js';
import {
  extractStrongIdsFromText,
  hasStrongTags,
  isStrongCapableVersion,
  normalizeBdbtEntry,
  normalizeOpenScripturesEntry,
  normalizeStrongId
} from './strongs.js';
import {
  hasUntranslatedEnglish,
  mapSpanishQueryToEnglishTerms,
  translateEntryToSpanishOnline
} from './strongs-es.js';

const BOLLS_BASE = 'https://bolls.life';
const OS_HEBREW_URL = 'https://cdn.jsdelivr.net/gh/openscriptures/strongs@master/hebrew/strongs-hebrew-dictionary.js';
const OS_GREEK_URL = 'https://cdn.jsdelivr.net/gh/openscriptures/strongs@master/greek/strongs-greek-dictionary.js';
const BDBT_URL = `${BOLLS_BASE}/static/dictionaries/BDBT.json`;

function preserveStrongsClean(html) {
  if (!html) return '';
  return String(html)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeBollsVerses(rawArray) {
  return rawArray
    .map((v) => ({
      verse: Number(v.verse),
      text: preserveStrongsClean(v.text)
    }))
    .filter((v) => v.verse > 0 && stripHtml(v.text).length > 0)
    .sort((a, b) => a.verse - b.verse);
}

async function fetchFromBolls(translation, book, chapter) {
  const url = `${BOLLS_BASE}/get-text/${encodeURIComponent(translation)}/${book}/${chapter}/`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('Capítulo no disponible en esta versión');
  }
  return sanitizeBollsVerses(data);
}

async function fetchFromFallbackApi(translation, book, chapter) {
  const bookObj = getBookById(book);
  const slugLower = translation.toLowerCase();

  // Fallback 1: bible-api.com (KJV, WEB, RVR/Almeida etc.)
  const bibleApiMap = {
    kjv: 'kjv',
    web: 'web',
    rv1909: 'rvr',
    rvr: 'rvr'
  };
  if (bibleApiMap[slugLower]) {
    try {
      const ref = encodeURIComponent(`${bookObj.nameEn} ${chapter}`);
      const res = await fetch(`https://bible-api.com/${ref}?translation=${bibleApiMap[slugLower]}`);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.verses) && json.verses.length > 0) {
          return json.verses.map((v) => ({
            verse: Number(v.verse),
            text: stripHtml(v.text)
          }));
        }
      }
    } catch {
      // try next fallback
    }
  }

  // Fallback 2: jsDelivr wldeh/bible-api for KJV / WEB / RV1909
  const jsdelivrMap = {
    kjv: 'en-kjv',
    web: 'en-web',
    rv1909: 'es-rvr'
  };
  if (jsdelivrMap[slugLower]) {
    const ver = jsdelivrMap[slugLower];
    const url = `https://cdn.jsdelivr.net/gh/wldeh/bible-api/bibles/${ver}/books/${bookObj.slug}/chapters/${chapter}.json`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.data) && json.data.length > 0) {
        return json.data.map((v) => ({
          verse: Number(v.verse),
          text: stripHtml(v.text)
        }));
      }
    }
  }

  // Fallback 3: GetBible API v2 for Hebrew WLC (codex), Biblia del Oso (sse), and Vulgata Latina (vulgate)
  const getBibleMap = {
    oso: 'sse',
    vulg: 'vulgate',
    ...(slugLower === 'wlc' && Number(book) <= 39 ? { wlc: 'codex' } : {})
  };
  if (getBibleMap[slugLower]) {
    try {
      const url = `https://api.getbible.net/v2/${getBibleMap[slugLower]}/${Number(book)}/${Number(chapter)}.json`;
      const res = await fetch(url);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.verses) && json.verses.length > 0) {
          return json.verses
            .map((v) => ({
              verse: Number(v.verse),
              text: stripHtml(v.text)
            }))
            .filter((v) => v.verse > 0 && v.text.length > 0)
            .sort((a, b) => a.verse - b.verse);
        }
      }
    } catch {
      // ignore and throw below
    }
  }

  throw new Error('No se pudo obtener el capítulo');
}

export async function getChapter(translation, book, chapter) {
  const bNum = Number(book);
  const resolved = translation === 'HEB' ? (bNum <= 39 ? 'WLC' : 'DHNT') : translation;

  if ((resolved === 'WLC' || resolved === 'WLCa') && bNum > 39) {
    throw new Error(`${resolved} contiene solo el Antiguo Testamento. Selecciona TISCH o DHNT para el Nuevo Testamento.`);
  }
  if ((resolved === 'DHNT' || resolved === 'TISCH') && bNum <= 39) {
    throw new Error(`${resolved} contiene solo el Nuevo Testamento. Selecciona WLCa o WLC para el Antiguo Testamento.`);
  }

  // 1. Check IndexedDB (full offline version or previously cached chapter)
  const cached = await getCachedChapter(resolved, book, chapter);
  if (cached) {
    // Upgrade legacy cached chapter if it belongs to a Strong-capable version but lacks <S> tags
    const expectsStrongs = isStrongCapableVersion(resolved);
    const cacheLacksStrongs = expectsStrongs && cached.source === 'cache' && !cached.verses.some((v) => hasStrongTags(v.text));
    if (!cacheLacksStrongs || !navigator.onLine) {
      return cached;
    }
  }

  // 2. Check built-in starter public-domain chapters
  const starter = getStarterChapter(resolved, book, chapter);
  if (starter && !navigator.onLine) {
    return { verses: starter, source: 'starter' };
  }

  // 3. Try online APIs
  try {
    const verses = await fetchFromBolls(resolved, book, chapter);
    await saveCachedChapter(resolved, book, chapter, verses);
    return { verses, source: 'online' };
  } catch (bollsErr) {
    if (cached) {
      return cached;
    }
    try {
      const verses = await fetchFromFallbackApi(resolved, book, chapter);
      await saveCachedChapter(resolved, book, chapter, verses);
      return { verses, source: 'online-fallback' };
    } catch {
      if (starter) {
        return { verses: starter, source: 'starter' };
      }
      throw bollsErr;
    }
  }
}

export async function fetchBollsCatalog() {
  const res = await fetch(`${BOLLS_BASE}/static/bolls/app/views/languages.json`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();

  const flattened = [];
  if (Array.isArray(data)) {
    for (const item of data) {
      if (Array.isArray(item.translations)) {
        const langName = item.language || 'Otro';
        for (const t of item.translations) {
          flattened.push({
            short_name: t.short_name,
            full_name: t.full_name || t.short_name,
            language: langName,
            dir: t.dir || 'ltr',
            updated: t.updated || 0
          });
        }
      } else if (item.short_name) {
        flattened.push({
          short_name: item.short_name,
          full_name: item.full_name || item.short_name,
          language: item.language || 'Otro',
          dir: item.dir || 'ltr',
          updated: item.updated || 0
        });
      }
    }
  }
  return flattened;
}

async function fetchTextWithProgress(url, onProgress, label = 'Descargando') {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const totalBytes = Number(res.headers.get('Content-Length') || 0);
  if (res.body && res.body.getReader) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let received = 0;
    const chunks = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      chunks.push(decoder.decode(value, { stream: true }));
      if (onProgress && totalBytes > 0) {
        const dlPct = Math.round((received / totalBytes) * 50);
        onProgress(dlPct, `${label} ${(received / (1024 * 1024)).toFixed(1)} MB...`);
      } else if (onProgress) {
        onProgress(25, `${label} ${(received / (1024 * 1024)).toFixed(1)} MB...`);
      }
    }
    chunks.push(decoder.decode());
    return chunks.join('');
  }

  if (onProgress) onProgress(30, `${label}...`);
  return res.text();
}

export async function downloadTranslationOffline(meta, onProgress) {
  if (meta.short_name === 'HEB') {
    const wlcCount = await downloadTranslationOffline(
      {
        short_name: 'WLC',
        full_name: 'Hebreo Antiguo Testamento (Westminster Leningrad Codex)',
        language: 'he'
      },
      (pct, msg) => {
        if (onProgress) onProgress(Math.round(pct * 0.65), `AT (WLC): ${msg}`);
      }
    );
    const dhntCount = await downloadTranslationOffline(
      {
        short_name: 'DHNT',
        full_name: 'Hebreo Nuevo Testamento (Delitzsch 1877/1998)',
        language: 'he'
      },
      (pct, msg) => {
        if (onProgress) onProgress(65 + Math.round(pct * 0.35), `NT (DHNT): ${msg}`);
      }
    );
    if (onProgress) onProgress(100, '¡Hebreo completo listo sin internet!');
    return wlcCount + dhntCount;
  }

  const url = `${BOLLS_BASE}/static/translations/${encodeURIComponent(meta.short_name)}.json`;
  let jsonText = '';
  try {
    jsonText = await fetchTextWithProgress(url, onProgress, 'Descargando');
  } catch (err) {
    throw new Error(`No se pudo descargar ${meta.short_name} (${err.message})`);
  }

  if (onProgress) onProgress(55, 'Guardando versículos offline...');
  const parsed = JSON.parse(jsonText);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Formato de traducción inválido');
  }

  await saveFullTranslation(meta, parsed, (savePct) => {
    if (onProgress) {
      onProgress(55 + Math.round(savePct * 0.45), `Indexando offline (${savePct}%)...`);
    }
  });
  if (onProgress) onProgress(100, '¡Listo sin internet!');
  return parsed.length;
}

export async function importLocalBibleFile(file, shortName, fullName, onProgress) {
  const text = await file.text();
  const data = JSON.parse(text);
  let verses = [];

  if (Array.isArray(data)) {
    verses = data
      .filter((v) => v && v.book && v.chapter && v.verse && v.text)
      .map((v) => ({
        book: Number(v.book),
        chapter: Number(v.chapter),
        verse: Number(v.verse),
        text: String(v.text)
      }));
  } else if (data && typeof data === 'object') {
    if (Array.isArray(data.books)) {
      data.books.forEach((bObj, bIdx) => {
        const bNum = Number(bObj.id || bObj.book || bIdx + 1);
        const chaps = bObj.chapters || [];
        chaps.forEach((cObj, cIdx) => {
          const cNum = Number(cObj.chapter || cIdx + 1);
          const vs = cObj.verses || [];
          vs.forEach((vObj, vIdx) => {
            verses.push({
              book: bNum,
              chapter: cNum,
              verse: Number(vObj.verse || vIdx + 1),
              text: String(vObj.text || vObj)
            });
          });
        });
      });
    } else {
      for (const [bKey, chaps] of Object.entries(data)) {
        const bNum = Number(bKey);
        if (!bNum || typeof chaps !== 'object') continue;
        for (const [cKey, vs] of Object.entries(chaps)) {
          const cNum = Number(cKey);
          if (!cNum || typeof vs !== 'object') continue;
          for (const [vKey, vText] of Object.entries(vs)) {
            const vNum = Number(vKey);
            if (!vNum) continue;
            verses.push({ book: bNum, chapter: cNum, verse: vNum, text: String(vText) });
          }
        }
      }
    }
  }

  if (verses.length === 0) {
    throw new Error('No se encontraron versículos válidos en el JSON.');
  }

  const cleanCode = (shortName || 'LOCAL').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 14) || 'LOCAL';
  await saveFullTranslation(
    { short_name: cleanCode, full_name: fullName || file.name, language: 'local' },
    verses,
    onProgress
  );
  return { short_name: cleanCode, count: verses.length };
}

export async function searchBible(translation, query, testamentFilter = 'ALL', options = {}) {
  const trimmed = (query || '').trim();
  if (!trimmed) return { results: [], mode: 'empty', total: 0 };

  if (translation === 'HEB') {
    if (testamentFilter === 'NT') {
      return searchBible('DHNT', query, testamentFilter, options);
    }
    if (testamentFilter === 'AT') {
      return searchBible('WLC', query, testamentFilter, options);
    }
    const atRes = await searchBible('WLC', query, 'AT', options);
    const ntRes = await searchBible('DHNT', query, 'NT', options);
    const merged = [...atRes.results, ...ntRes.results].slice(0, 80);
    const mode =
      atRes.mode === 'offline-full' && ntRes.mode === 'offline-full'
        ? 'offline-full'
        : atRes.mode === 'online' || ntRes.mode === 'online'
          ? 'online'
          : 'offline-cache';
    return {
      results: merged,
      mode,
      total: (atRes.total || 0) + (ntRes.total || 0)
    };
  }

  const normQuery = normalizeText(trimmed);

  // 1. Check offline full translation first
  const offline = await searchOfflineVerses(translation, normQuery, testamentFilter, 80);
  if (offline.mode === 'offline-full') {
    return { results: offline.results, mode: 'offline-full', total: offline.results.length };
  }

  // 2. Try online Bolls v2/find endpoint
  if (navigator.onLine) {
    try {
      const matchCase = options.matchCase ? 'true' : 'false';
      const matchWhole = options.matchWhole ? 'true' : 'false';
      const page = options.page || 1;
      const url = `${BOLLS_BASE}/v2/find/${encodeURIComponent(translation)}?search=${encodeURIComponent(trimmed)}&match_case=${matchCase}&match_whole=${matchWhole}&page=${page}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const rawResults = Array.isArray(data.results) ? data.results : [];
        const filtered = rawResults
          .filter((r) => {
            if (testamentFilter === 'AT') return Number(r.book) <= 39;
            if (testamentFilter === 'NT') return Number(r.book) >= 40;
            return true;
          })
          .map((r) => ({
            translation: r.translation || translation,
            book: Number(r.book),
            chapter: Number(r.chapter),
            verse: Number(r.verse),
            text: stripHtml(r.text)
          }));
        return {
          results: filtered,
          mode: 'online',
          total: data.total || filtered.length,
          exactMatches: data.exact_matches || 0
        };
      }
    } catch {
      // fall through to offline cache/starter
    }
  }

  // 3. Fallback to cached chapters + starter data
  const combined = [...offline.results];
  for (const [key, verses] of Object.entries(STARTER_CHAPTERS)) {
    const [ver, bStr, cStr] = key.split(':');
    const bNum = Number(bStr);
    const cNum = Number(cStr);
    if (ver !== translation) continue;
    if (testamentFilter === 'AT' && bNum > 39) continue;
    if (testamentFilter === 'NT' && bNum < 40) continue;
    for (const v of verses) {
      const clean = stripHtml(v.text);
      if (normalizeText(clean).includes(normQuery)) {
        const exists = combined.some((x) => x.book === bNum && x.chapter === cNum && x.verse === v.verse);
        if (!exists) {
          combined.push({ translation, book: bNum, chapter: cNum, verse: v.verse, text: clean });
        }
      }
    }
  }

  return { results: combined, mode: 'offline-cache', total: combined.length };
}

/* ---------- STRONG'S DICTIONARY & BLB INTERLINEAR APIs ---------- */

async function fetchStrongFromBollsOnline(strongId) {
  const id = normalizeStrongId(strongId);
  if (!id || !navigator.onLine) return null;
  try {
    const res = await fetch(`${BOLLS_BASE}/dictionary-definition/BDBT/${encodeURIComponent(id)}/`);
    if (!res.ok) return null;
    const arr = await res.json();
    if (!Array.isArray(arr) || arr.length === 0) return null;
    const exact = arr.find((item) => normalizeStrongId(item.topic) === id) || arr[0];
    const normalized = normalizeBdbtEntry(exact);
    if (normalized) {
      const translated = await translateEntryToSpanishOnline(normalized);
      await saveStrongEntry(translated);
      return translated;
    }
    return null;
  } catch {
    return null;
  }
}

export async function getStrongDefinition(rawId, preferOnlineEnrich = true) {
  const id = normalizeStrongId(rawId);
  if (!id) return null;

  const local = await getStrongEntry(id);
  // If we already have a full Spanish-translated entry in IndexedDB, return instantly
  if (local && ((local.translatedEs && !hasUntranslatedEnglish(local)) || local.source === 'starter')) {
    return local;
  }

  if (preferOnlineEnrich && navigator.onLine) {
    if (local && (local.source === 'bdbt' || local.source === 'openscriptures' || local.source === 'local')) {
      const translated = await translateEntryToSpanishOnline(local);
      await saveStrongEntry(translated);
      return await getStrongEntry(id);
    }
    const remote = await fetchStrongFromBollsOnline(id);
    if (remote) {
      return await getStrongEntry(id);
    }
  }

  return local;
}

export async function getInterlinearVerseBundle(book, chapter, verse) {
  const bNum = Number(book);
  const cNum = Number(chapter);
  const vNum = Number(verse);
  const origVersion = bNum <= 39 ? 'WLCa' : 'TISCH';

  const [origRes, btxRes] = await Promise.allSettled([
    getChapter(origVersion, bNum, cNum),
    getChapter('BTX3', bNum, cNum)
  ]);

  const origVerses = origRes.status === 'fulfilled' ? origRes.value.verses : [];
  const btxVerses = btxRes.status === 'fulfilled' ? btxRes.value.verses : [];

  const origVerse = origVerses.find((v) => Number(v.verse) === vNum)?.text || '';
  const btx3Verse = btxVerses.find((v) => Number(v.verse) === vNum)?.text || '';

  const strongIds = extractStrongIdsFromText(origVerse, bNum);
  const lexiconMap = await getStrongEntriesBatch(strongIds);

  // Lazy-fetch & translate to Spanish any missing or untranslated Strong IDs in this verse when online
  const uniqueIds = Array.from(new Set(strongIds));
  const idsNeedingWork = uniqueIds.filter((sid) => {
    const entry = lexiconMap.get(sid);
    return !entry || ((!entry.translatedEs || hasUntranslatedEnglish(entry)) && entry.source !== 'starter');
  });

  if (idsNeedingWork.length > 0 && navigator.onLine) {
    await Promise.allSettled(
      idsNeedingWork.slice(0, 24).map(async (sid) => {
        const existing = lexiconMap.get(sid);
        if (existing) {
          const translated = await translateEntryToSpanishOnline(existing);
          await saveStrongEntry(translated);
          lexiconMap.set(sid, translated);
        } else {
          const fetched = await fetchStrongFromBollsOnline(sid);
          if (fetched) lexiconMap.set(sid, fetched);
        }
      })
    );
  }

  return {
    origVersion,
    origVerse,
    btx3Verse,
    lexiconMap,
    totalChapterVerses: Math.max(origVerses.length, btxVerses.length)
  };
}

export async function searchStrongDictionary(query, langFilter = 'ALL') {
  const trimmed = String(query || '').trim();
  const offlineResults = await searchOfflineStrongs(trimmed, langFilter, 60);

  if (!trimmed || !navigator.onLine || offlineResults.length >= 15) {
    return { results: offlineResults, source: 'offline' };
  }

  // Query Bolls BDBT using the query AND mapped English keywords for Spanish search terms
  const mappedEn = mapSpanishQueryToEnglishTerms(trimmed);
  const queriesToTry = [trimmed, ...mappedEn.slice(0, 2)];
  const mergedMap = new Map(offlineResults.map((x) => [x.id, x]));

  for (const qTerm of queriesToTry) {
    try {
      const res = await fetch(`${BOLLS_BASE}/dictionary-definition/BDBT/${encodeURIComponent(qTerm)}/?extended=true`);
      if (!res.ok) continue;
      const arr = await res.json();
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const topSlice = arr.slice(0, 15);
      await Promise.allSettled(
        topSlice.map(async (raw) => {
          const norm = normalizeBdbtEntry(raw);
          if (!norm) return;
          if (langFilter !== 'ALL' && norm.lang !== langFilter) return;
          const existing = await getStrongEntry(norm.id);
          if (existing && ((existing.translatedEs && !hasUntranslatedEnglish(existing)) || existing.source === 'starter')) {
            if (!mergedMap.has(existing.id)) mergedMap.set(existing.id, existing);
            return;
          }
          const translated = await translateEntryToSpanishOnline(norm);
          await saveStrongEntry(translated);
          const fresh = await getStrongEntry(norm.id);
          if (fresh && !mergedMap.has(fresh.id)) {
            mergedMap.set(fresh.id, fresh);
          }
        })
      );
      if (mergedMap.size >= 25) break;
    } catch {
      // ignore individual query errors
    }
  }

  return {
    results: Array.from(mergedMap.values()).slice(0, 60),
    source: mergedMap.size > offlineResults.length ? 'online+offline' : 'offline'
  };
}

export async function findStrongOccurrences(rawId, entry = null, targetVersion = 'BTX3', versionMeta = null) {
  const id = normalizeStrongId(rawId);
  if (!id) return { refs: [], mode: 'empty', translationsSearched: [] };

  const expectedNum = id.slice(1);
  const expectedLang = id[0];
  const resolvedTarget =
    targetVersion === 'HEB' ? (expectedLang === 'H' ? 'WLC' : 'DHNT') : targetVersion || 'BTX3';

  const offline = await findOfflineStrongOccurrences(id, 120, resolvedTarget);

  // Supplement with STARTER_CHAPTERS (WLCa / TISCH) if not already present
  const seen = new Set(offline.refs.map((r) => `${r.book}:${r.chapter}:${r.verse}`));
  const tagRe = new RegExp(`<S>\\s*(?:${expectedLang})?0*${expectedNum}\\s*<\\/S>`, 'i');

  for (const [key, verses] of Object.entries(STARTER_CHAPTERS)) {
    const [ver, bStr, cStr] = key.split(':');
    const bNum = Number(bStr);
    const cNum = Number(cStr);
    if (expectedLang === 'H' && bNum > 39) continue;
    if (expectedLang === 'G' && bNum < 40) continue;
    for (const v of verses) {
      if (!tagRe.test(v.text || '')) continue;
      const bcv = `${bNum}:${cNum}:${v.verse}`;
      if (!seen.has(bcv)) {
        seen.add(bcv);
        const starterTarget = STARTER_CHAPTERS[`${resolvedTarget}:${bNum}:${cNum}`];
        const starterMatch = starterTarget?.find((sv) => Number(sv.verse) === Number(v.verse));
        offline.refs.push({
          translation: ver,
          book: bNum,
          chapter: cNum,
          verse: v.verse,
          text: v.text,
          targetTranslation: resolvedTarget,
          targetText: starterMatch ? stripHtml(starterMatch.text) : ''
        });
      }
    }
  }

  // Enrich offline/starter results with targetVersion text (e.g. BTX3, RV1960, NVI, etc.)
  if (offline.refs.length > 0) {
    const chapKeysToFetch = [];
    const seenChaps = new Set();
    for (const item of offline.refs) {
      if (item.targetText) continue;
      if (resolvedTarget === item.translation) {
        item.targetText = stripHtml(item.text);
        continue;
      }
      const ck = `${item.book}:${item.chapter}`;
      if (!seenChaps.has(ck)) {
        seenChaps.add(ck);
        chapKeysToFetch.push([item.book, item.chapter]);
      }
      if (chapKeysToFetch.length >= 10) break;
    }

    if (chapKeysToFetch.length > 0) {
      const targetChapMap = new Map();
      await Promise.allSettled(
        chapKeysToFetch.map(async ([b, c]) => {
          const res = await getChapter(resolvedTarget, b, c);
          targetChapMap.set(`${b}:${c}`, res.verses);
        })
      );
      for (const item of offline.refs) {
        if (!item.targetText) {
          const vs = targetChapMap.get(`${item.book}:${item.chapter}`);
          const found = vs?.find((x) => Number(x.verse) === Number(item.verse));
          if (found) item.targetText = stripHtml(found.text);
        }
      }
    }

    if (offline.translationsSearched.length > 0) {
      offline.refs.sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse);
      return { refs: offline.refs, mode: 'offline-full', translationsSearched: offline.translationsSearched };
    }
  }

  // Online/offline fallback when WLCa/TISCH concordance isn't downloaded yet:
  // Search in targetVersion (or BTX3 if target is Hebrew/Greek untagged) and verify <S> tag in WLCa/TISCH
  if (entry) {
    const origVersion = expectedLang === 'H' ? 'WLCa' : 'TISCH';
    const isEnglishTarget =
      versionMeta?.language === 'en' || ['KJV', 'WEB', 'ESV', 'NIV', 'ASV', 'NASB', 'NLT'].includes(resolvedTarget);
    const isOrigTarget = ['WLC', 'WLCa', 'DHNT', 'TISCH', 'TR', 'SBLGNT', 'NA28', 'LXX'].includes(resolvedTarget);
    const searchVersion = isOrigTarget ? 'BTX3' : resolvedTarget;

    const candidateTerms = [];
    if (isEnglishTarget) {
      const rawEn = (entry.shortDef || '').replace(/\[.*?\]/g, '').replace(/[^a-zA-Z\s]/g, ' ').trim();
      for (const w of rawEn.split(/\s+/)) {
        if (w.length >= 4 && !candidateTerms.includes(w)) candidateTerms.push(w);
        if (candidateTerms.length >= 2) break;
      }
    } else {
      const rawEs = (entry.esGloss || entry.shortDef || '').replace(/[()[\].,;:¿?¡!]/g, ' ');
      const stop = new Set(['para', 'como', 'todo', 'esta', 'estar', 'sobre', 'entre', 'hacia', 'desde', 'sentido']);
      for (const w of rawEs.split(/[/\s]+/)) {
        const clean = w.trim();
        if (clean.length >= 4 && !stop.has(clean.toLowerCase()) && !candidateTerms.includes(clean)) {
          candidateTerms.push(clean);
        }
        if (candidateTerms.length >= 2) break;
      }
    }

    const candidateHits = [];
    const testament = expectedLang === 'H' ? 'AT' : 'NT';

    for (const term of candidateTerms) {
      try {
        const res = await searchBible(searchVersion, term, testament, { matchWhole: false });
        for (const r of res.results || []) {
          const bNum = Number(r.book);
          if (expectedLang === 'H' && bNum > 39) continue;
          if (expectedLang === 'G' && bNum < 40) continue;
          candidateHits.push({
            book: bNum,
            chapter: Number(r.chapter),
            verse: Number(r.verse),
            targetText: stripHtml(r.text || '')
          });
        }
      } catch {
        // ignore search error
      }
    }

    // Verify Strong ID in original WLCa / TISCH chapters (capped to first 12 unique chapters)
    const uniqueChaps = [];
    const chapSet = new Set();
    for (const hit of candidateHits) {
      const ck = `${hit.book}:${hit.chapter}`;
      if (!chapSet.has(ck)) {
        chapSet.add(ck);
        uniqueChaps.push([hit.book, hit.chapter]);
      }
      if (uniqueChaps.length >= 12) break;
    }

    const origChapMap = new Map();
    const targetChapMap = new Map();
    await Promise.allSettled(
      uniqueChaps.map(async ([b, c]) => {
        try {
          const res = await getChapter(origVersion, b, c);
          origChapMap.set(`${b}:${c}`, res.verses);
        } catch {
          // ignore
        }
        if (isOrigTarget && resolvedTarget !== origVersion) {
          try {
            const tRes = await getChapter(resolvedTarget, b, c);
            targetChapMap.set(`${b}:${c}`, tRes.verses);
          } catch {
            // ignore
          }
        }
      })
    );

    for (const hit of candidateHits) {
      const vs = origChapMap.get(`${hit.book}:${hit.chapter}`);
      if (!vs) continue;
      const origV = vs.find((x) => Number(x.verse) === hit.verse);
      if (!origV || !tagRe.test(origV.text || '')) continue;
      const bcv = `${hit.book}:${hit.chapter}:${hit.verse}`;
      if (!seen.has(bcv)) {
        seen.add(bcv);
        let finalTargetText = hit.targetText;
        if (resolvedTarget === origVersion) {
          finalTargetText = stripHtml(origV.text);
        } else if (isOrigTarget) {
          const tv = targetChapMap.get(`${hit.book}:${hit.chapter}`)?.find((x) => Number(x.verse) === hit.verse);
          finalTargetText = tv ? stripHtml(tv.text) : '';
        }
        offline.refs.push({
          translation: origVersion,
          book: hit.book,
          chapter: hit.chapter,
          verse: hit.verse,
          text: origV.text,
          targetTranslation: resolvedTarget,
          targetText: finalTargetText
        });
      }
    }
  }

  offline.refs.sort((a, b) => a.book - b.book || a.chapter - b.chapter || a.verse - b.verse);
  return {
    refs: offline.refs,
    mode: offline.refs.length > 0 ? 'online+cache' : 'empty',
    translationsSearched: offline.translationsSearched
  };
}

export async function downloadBdbtLexiconPack(onProgress) {
  const jsonText = await fetchTextWithProgress(BDBT_URL, onProgress, 'Descargando Léxico BDB+Thayer');
  if (onProgress) onProgress(55, 'Procesando definiciones Hebreo y Griego...');
  const rawArr = JSON.parse(jsonText);
  if (!Array.isArray(rawArr) || rawArr.length === 0) {
    throw new Error('Formato de diccionario BDBT inválido');
  }

  const normalized = [];
  for (const item of rawArr) {
    const entry = normalizeBdbtEntry(item);
    if (entry) normalized.push(entry);
  }

  await saveStrongBatch(
    normalized,
    { packId: 'BDBT', name: 'Léxico BDB (Hebreo) + Thayer (Griego)' },
    (pct) => {
      if (onProgress) onProgress(55 + Math.round(pct * 0.45), `Indexando ${normalized.length.toLocaleString()} entradas (${pct}%)...`);
    }
  );
  if (onProgress) onProgress(100, '¡Léxico BDB + Thayer listo sin internet!');
  return normalized.length;
}

export async function downloadOpenScripturesPack(onProgress) {
  if (onProgress) onProgress(5, 'Descargando Strong Hebreo (OpenScriptures)...');
  const hebText = await fetchTextWithProgress(OS_HEBREW_URL, (p, msg) => {
    if (onProgress) onProgress(Math.round(p * 0.45), `Hebreo: ${msg}`);
  }, 'Hebreo');

  if (onProgress) onProgress(30, 'Descargando Strong Griego (OpenScriptures)...');
  const grkText = await fetchTextWithProgress(OS_GREEK_URL, (p, msg) => {
    if (onProgress) onProgress(25 + Math.round(p * 0.45), `Griego: ${msg}`);
  }, 'Griego');

  if (onProgress) onProgress(55, 'Analizando diccionarios Strong...');
  const parseJsDict = (txt) => {
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('Formato OpenScriptures inesperado');
    }
    return JSON.parse(txt.slice(start, end + 1));
  };

  const hebObj = parseJsDict(hebText);
  const grkObj = parseJsDict(grkText);

  const normalized = [];
  for (const [k, v] of Object.entries(hebObj)) {
    const entry = normalizeOpenScripturesEntry(k, v);
    if (entry) normalized.push(entry);
  }
  for (const [k, v] of Object.entries(grkObj)) {
    const entry = normalizeOpenScripturesEntry(k, v);
    if (entry) normalized.push(entry);
  }

  await saveStrongBatch(
    normalized,
    { packId: 'STRONGS_OS', name: 'Diccionario Strong Conciso (Hebreo + Griego)' },
    (pct) => {
      if (onProgress) onProgress(55 + Math.round(pct * 0.45), `Indexando ${normalized.length.toLocaleString()} entradas (${pct}%)...`);
    }
  );
  if (onProgress) onProgress(100, '¡Diccionario Strong listo sin internet!');
  return normalized.length;
}

export async function importLocalStrongsFile(file, onProgress) {
  const text = await file.text();
  const data = JSON.parse(text);
  const entries = [];

  if (Array.isArray(data)) {
    for (const item of data) {
      if (!item) continue;
      if (item.topic && item.definition) {
        const e = normalizeBdbtEntry(item);
        if (e) entries.push(e);
      } else {
        const id = normalizeStrongId(item.id || item.strong || item.codigo || item.topic || item.number);
        if (!id) continue;
        entries.push({
          id,
          lang: id[0],
          num: Number(id.slice(1)),
          lemma: String(item.lemma || item.lexeme || item.palabra || item.hebrew || item.greek || '').trim(),
          xlit: String(item.xlit || item.translit || item.transliteration || item.transliteracion || '').trim(),
          pron: String(item.pron || item.pronunciation || item.pronunciacion || '').trim(),
          pos: String(item.pos || item.tipo || '').trim(),
          shortDef: String(item.shortDef || item.short_definition || item.definicion_corta || item.def || item.definicion || '').trim(),
          strongsDef: String(item.strongs_def || item.definicion || item.definition || '').trim(),
          outlineHtml: String(item.outlineHtml || '').trim(),
          derivation: String(item.derivation || item.origen || '').trim(),
          usosEs: String(item.usosEs || item.usos || item.rv || item.kjv_def || '').trim(),
          esGloss: String(item.esGloss || item.definicion || item.short_definition || '').trim(),
          translatedEs: Boolean(item.esGloss || item.definicion || item.definicion_corta || item.usosEs),
          source: 'local',
          updatedAt: Date.now()
        });
      }
    }
  } else if (data && typeof data === 'object') {
    for (const [k, item] of Object.entries(data)) {
      if (!item || typeof item !== 'object') continue;
      const id = normalizeStrongId(k);
      if (!id) continue;
      entries.push({
        id,
        lang: id[0],
        num: Number(id.slice(1)),
        lemma: String(item.lemma || item.lexeme || item.palabra || '').trim(),
        xlit: String(item.xlit || item.translit || item.transliteration || '').trim(),
        pron: String(item.pron || item.pronunciation || '').trim(),
        pos: String(item.pos || '').trim(),
        shortDef: String(item.shortDef || item.short_definition || item.definicion || item.strongs_def || '').trim(),
        strongsDef: String(item.strongs_def || item.definicion || item.definition || '').trim(),
        outlineHtml: String(item.outlineHtml || '').trim(),
        derivation: String(item.derivation || item.origen || '').trim(),
        usosEs: String(item.usosEs || item.usos || item.rv || item.kjv_def || '').trim(),
        esGloss: String(item.esGloss || item.definicion || '').trim(),
        translatedEs: Boolean(item.esGloss || item.definicion || item.definicion_corta || item.usosEs),
        source: 'local',
        updatedAt: Date.now()
      });
    }
  }

  if (entries.length === 0) {
    throw new Error('No se encontraron entradas Strong válidas en el JSON.');
  }

  await saveStrongBatch(
    entries,
    { packId: `LOCAL_${Date.now()}`, name: `Diccionario Local (${file.name})` },
    onProgress
  );
  return entries.length;
}
