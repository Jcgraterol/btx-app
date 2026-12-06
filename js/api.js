import { getBookById, normalizeText } from './books.js';
import { getStarterChapter, STARTER_CHAPTERS } from './starter-data.js';
import {
  getCachedChapter,
  saveCachedChapter,
  saveFullTranslation,
  searchOfflineVerses,
  stripHtml
} from './db.js';

const BOLLS_BASE = 'https://bolls.life';

function sanitizeBollsVerses(rawArray) {
  return rawArray
    .map((v) => ({
      verse: Number(v.verse),
      text: stripHtml(v.text)
    }))
    .filter((v) => v.verse > 0 && v.text.length > 0)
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

  // Fallback 3: GetBible API v2 for Hebrew WLC (codex)
  if (slugLower === 'wlc' && Number(book) <= 39) {
    try {
      const url = `https://api.getbible.net/v2/codex/${Number(book)}/${Number(chapter)}.json`;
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

  if (resolved === 'WLC' && bNum > 39) {
    throw new Error('WLC contiene solo el Antiguo Testamento. Selecciona HEB o DHNT para el Nuevo Testamento.');
  }
  if (resolved === 'DHNT' && bNum <= 39) {
    throw new Error('DHNT contiene solo el Nuevo Testamento. Selecciona HEB o WLC para el Antiguo Testamento.');
  }

  // 1. Check IndexedDB (full offline version or previously cached chapter)
  const cached = await getCachedChapter(resolved, book, chapter);
  if (cached) {
    return cached;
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
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`No se pudo descargar ${meta.short_name} (HTTP ${res.status})`);
  }

  let jsonText = '';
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
        onProgress(dlPct, `Descargando ${(received / (1024 * 1024)).toFixed(1)} MB...`);
      } else if (onProgress) {
        onProgress(25, `Descargando ${(received / (1024 * 1024)).toFixed(1)} MB...`);
      }
    }
    chunks.push(decoder.decode());
    jsonText = chunks.join('');
  } else {
    if (onProgress) onProgress(30, 'Descargando archivo...');
    jsonText = await res.text();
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
    // Support nested { book: { chapter: { verse: text } } } or { books: [...] }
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
      const url = `${BOLLS_BASE}/v2/find/${encodeURIComponent(translation)}/?search=${encodeURIComponent(trimmed)}&match_case=${matchCase}&match_whole=${matchWhole}&page=${page}`;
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
      if (normalizeText(v.text).includes(normQuery)) {
        const exists = combined.some((x) => x.book === bNum && x.chapter === cNum && x.verse === v.verse);
        if (!exists) {
          combined.push({ translation, book: bNum, chapter: cNum, verse: v.verse, text: v.text });
        }
      }
    }
  }

  return { results: combined, mode: 'offline-cache', total: combined.length };
}
