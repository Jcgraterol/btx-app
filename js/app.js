import { BIBLE_BOOKS, DEFAULT_VERSIONS, getBookById, normalizeText } from './books.js';
import {
  clearStrongsLexicon,
  deleteFullTranslation,
  getBookmarks,
  listOfflineTranslations,
  listStrongsPacks,
  removeBookmark,
  saveBookmark
} from './db.js';
import {
  downloadBdbtLexiconPack,
  downloadOpenScripturesPack,
  downloadTranslationOffline,
  fetchBollsCatalog,
  findStrongOccurrences,
  getChapter,
  getInterlinearVerseBundle,
  getStrongDefinition,
  importLocalBibleFile,
  importLocalStrongsFile,
  searchBible,
  searchStrongDictionary
} from './api.js';
import { cleanHebrewDisplay, hasHebrew, isHebrewVersion, transliterateHebrew } from './hebrew.js';
import { initDevotionalModule } from './devotional.js';
import {
  supabase,
  getCurrentUserAndProfile,
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  signOutUser,
  fetchLatestDailyVerse,
  publishDailyVerse,
  fetchRemoteTeachings,
  publishTeaching,
  deleteRemoteTeaching,
  fetchSharedDevotionals,
  shareDevotionalToChurch,
  updateSharedDevotional,
  deleteSharedDevotional
} from './supabase.js';
import { cleanGreekDisplay, hasGreek, isGreekVersion, transliterateGreek } from './greek.js';
import {
  buildInterlinearRows,
  hasStrongTags,
  isStrongCapableVersion,
  normalizeStrongId,
  parseTaggedVerse,
  renderSanitizedLexiconHtml,
  stripStrongAndHtml
} from './strongs.js';

const PREFS_KEY = 'btx_biblia_prefs_v2';
const PREV_PREFS_KEY = 'btx_biblia_prefs_v1';
const CATALOG_CACHE_KEY = 'btx_biblia_catalog_v1';
const STRONG_FAVS_KEY = 'btx_strong_favs_v1';
const STRONG_RECENT_KEY = 'btx_strong_recent_v1';
const PRAYERS_KEY = 'btx_prayers_v1';
const HIGHLIGHTS_KEY = 'btx_verse_highlights_v1';

function loadHighlights() {
  try {
    const raw = localStorage.getItem(HIGHLIGHTS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return new Map(Object.entries(obj || {}));
  } catch {
    return new Map();
  }
}

function saveHighlights() {
  try {
    localStorage.setItem(HIGHLIGHTS_KEY, JSON.stringify(Object.fromEntries(state.highlights)));
  } catch {
    // ignore storage errors
  }
}

const PRAYER_TEMPLATES = {
  gracias: {
    type: 'Agradecimiento',
    title: 'Gracias por hoy',
    verseRef: 'Salmos 107:1',
    body: 'Señor, hoy te doy gracias por:\n- \n- \n\nGracias por acompañarme y cuidar de mí.'
  },
  paz: {
    type: 'Oración',
    title: 'Oración por paz',
    verseRef: 'Filipenses 4:6-7',
    body: 'Padre, hoy siento preocupación por...\n\nEntrego esto en tus manos y te pido tu paz y sabiduría para dar el siguiente paso.'
  },
  familia: {
    type: 'Petición',
    title: 'Oración por mi familia',
    verseRef: 'Josué 24:15',
    body: 'Señor, te pido que bendigas, protejas y unas a mi familia.\nAyúdanos a escucharnos con paciencia y amarnos cada día.'
  },
  devocional: {
    type: 'Devocional',
    title: 'Mi devocional de hoy',
    verseRef: '',
    body: '¿Qué leí hoy?\n\n¿Qué me enseña sobre Dios?\n\n¿Cómo puedo aplicarlo hoy?\n\nMi oración:'
  }
};

function loadPrayers() {
  try {
    const raw = localStorage.getItem(PRAYERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePrayers() {
  try {
    localStorage.setItem(PRAYERS_KEY, JSON.stringify(state.prayers));
  } catch {
    // ignore quota errors
  }
}

const defaultPrefs = {
  book: 50,
  chapter: 4,
  versionA: 'RV1960',
  versionB: 'HEB',
  compareMode: false,
  compareLayout: 'stacked',
  theme: 'dark',
  font: 'serif',
  fontSize: 18,
  readingMode: 'easy',
  showVerseNums: true,
  showTranslit: true,
  showStrongsInline: true,
  translitStyle: 'es',
  interlinearMode: 'cards',
  concordanceVersion: 'RV1960'
};

const state = {
  prefs: loadPrefs(),
  activeView: 'home',
  versions: [...DEFAULT_VERSIONS],
  offlineMap: new Map(),
  bookmarks: new Map(),
  highlights: loadHighlights(),
  highlightFilter: 'all',
  activeChapterA: [],
  activeChapterB: [],
  activeChapterBError: '',
  pendingHighlightVerse: null,
  versionPickerTarget: 'A',
  versionPickerLangFilter: 'all',
  bookPickerFilterTestament: 'ALL',
  libraryLangFilter: 'es',
  searchTestament: 'ALL',
  searchSelectedBookId: 19,
  selectedVerseAction: null,
  deferredInstallPrompt: null,
  downloadingSet: new Set(),
  beginnerData: null,
  bookIntrosData: null,
  crossRefsData: null,
  crossRefHistory: [],
  teachingsData: null,
  teachingCategory: 'Todas',
  selectedTeaching: null,
  prayers: loadPrayers(),
  prayerFilter: 'Todas',
  currentUser: null,
  currentProfile: null,
  authMode: 'login',
  remoteDailyVerse: null,
  remoteTeachings: [],
  // Strong's & Interlinear state
  interlinearContext: null,
  interlinearBundle: null,
  strongsHistory: [],
  currentStrongEntry: null,
  lexiconLangFilter: 'ALL',
  favoriteStrongs: loadIdSet(STRONG_FAVS_KEY),
  recentStrongs: loadIdArray(STRONG_RECENT_KEY),
  strongsDownloading: false
};

const el = {};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      return { ...defaultPrefs, ...JSON.parse(raw) };
    }
    const legacyRaw = localStorage.getItem(PREV_PREFS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      const migratedTheme = legacy.theme === 'light' || !legacy.theme ? 'dark' : legacy.theme;
      return { ...defaultPrefs, ...legacy, theme: migratedTheme };
    }
    return { ...defaultPrefs };
  } catch {
    return { ...defaultPrefs };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
  } catch {
    // ignore quota errors
  }
}

function loadIdSet(key) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveIdSet(key, set) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function loadIdArray(key) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function pushRecentStrong(id) {
  state.recentStrongs = [id, ...state.recentStrongs.filter((x) => x !== id)].slice(0, 15);
  try {
    localStorage.setItem(STRONG_RECENT_KEY, JSON.stringify(state.recentStrongs));
  } catch {
    // ignore
  }
}

function cacheDom() {
  const ids = [
    'btn-book-picker', 'current-ref-label', 'btn-version-a', 'label-version-a',
    'btn-version-b', 'label-version-b', 'btn-reading-mode', 'label-reading-mode',
    'btn-compare-toggle', 'btn-settings',
    'status-banner', 'main-scroll', 'chapter-testament-badge', 'chapter-title',
    'chapter-summary-box', 'chapter-summary-text',
    'home-topics-section', 'home-topics-grid',
    'compare-layout-controls', 'btn-layout-stacked', 'btn-layout-parallel',
    'btn-toggle-translit', 'btn-toggle-strongs',
    'reader-container', 'btn-prev-chapter', 'btn-next-chapter', 'chapter-source-tag',
    'search-form', 'search-input', 'btn-clear-search', 'search-version-select',
    'search-exact-word', 'search-status', 'search-results',
    'search-books-explorer', 'search-books-count', 'search-books-options',
    'search-chapters-panel', 'search-selected-book-label', 'search-chapters-count',
    'search-chapters-circles',
    'lexicon-status-badge', 'lexicon-search-form', 'lexicon-search-input',
    'btn-clear-lexicon-search', 'lexicon-lang-tabs', 'btn-goto-strong-download',
    'lexicon-quick-chips', 'lexicon-search-status', 'lexicon-results',
    'strongs-offline-count-badge', 'badge-pack-bdbt', 'sub-pack-bdbt', 'prog-wrap-bdbt',
    'prog-fill-bdbt', 'btn-dl-bdbt', 'badge-pack-os', 'sub-pack-os', 'prog-wrap-os',
    'prog-fill-os', 'btn-dl-os', 'input-import-strongs', 'btn-clear-strongs',
    'btn-pwa-install', 'btn-load-catalog', 'versions-manager-list',
    'input-import-json', 'bookmarks-list',
    'modal-book', 'modal-book-title', 'modal-book-tabs', 'book-picker-topics', 'book-step', 'chapter-step', 'book-filter-input',
    'book-testament-tabs', 'books-grid', 'btn-back-to-books', 'selected-book-name',
    'chapters-grid', 'modal-version', 'modal-version-title', 'version-filter-input',
    'modal-version-lang-tabs', 'version-picker-list', 'modal-settings', 'font-size-label', 'btn-font-dec',
    'btn-font-inc', 'toggle-verse-nums', 'toggle-strongs-inline', 'toggle-translit',
    'modal-verse', 'verse-action-ref', 'verse-action-preview', 'verse-sheet-tabs',
    'verse-simple-body', 'verse-keywords-body', 'verse-study-refs', 'btn-verse-interlinear',
    'btn-verse-copy', 'btn-verse-copy-both', 'btn-verse-share', 'btn-verse-bookmark',
    'modal-interlinear', 'btn-interlinear-prev', 'interlinear-ref-title', 'btn-interlinear-next',
    'interlinear-view-tabs', 'interlinear-body',
    'modal-strongs', 'btn-strongs-back', 'strongs-modal-id', 'strongs-modal-lang',
    'btn-strongs-fav', 'btn-strongs-copy', 'strongs-modal-body',
    'modal-teaching',
    'toast', 'meta-theme-color'
  ];
  for (const id of ids) {
    el[id] = document.getElementById(id);
  }
}

function showToast(msg) {
  el['toast'].textContent = msg;
  el['toast'].classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    el['toast'].classList.add('hidden');
  }, 2500);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyAppearance() {
  const {
    theme,
    font,
    fontSize,
    readingMode = 'easy',
    showVerseNums,
    showTranslit,
    showStrongsInline,
    translitStyle,
    compareMode,
    compareLayout,
    interlinearMode
  } = state.prefs;
  const isEasy = readingMode === 'easy';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-font', font);
  document.documentElement.setAttribute('data-mode', readingMode);
  document.documentElement.style.setProperty('--reader-size', `${fontSize}px`);

  if (el['btn-reading-mode']) {
    el['btn-reading-mode'].classList.toggle('is-study', !isEasy);
    el['btn-reading-mode'].title = isEasy
      ? 'Modo Fácil activo (tocar para cambiar a Estudio)'
      : 'Modo Estudio activo (tocar para cambiar a Fácil)';
  }
  document.getElementById('icon-mode-easy')?.classList.toggle('hidden', !isEasy);
  document.getElementById('icon-mode-study')?.classList.toggle('hidden', isEasy);
  document.querySelectorAll('[data-reading-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.readingMode === readingMode);
  });
  if (el['home-topics-section']) {
    el['home-topics-section'].classList.toggle('hidden', !isEasy);
  }

  const themeColors = {
    light: '#1d4ed8',
    sepia: '#b45309',
    dark: '#0b1324',
    oled: '#000000'
  };
  el['meta-theme-color'].setAttribute('content', themeColors[theme] || '#0b1324');
  el['font-size-label'].textContent = `${fontSize}px`;
  el['toggle-verse-nums'].checked = showVerseNums;
  if (el['toggle-strongs-inline']) el['toggle-strongs-inline'].checked = showStrongsInline;
  if (el['toggle-translit']) el['toggle-translit'].checked = showTranslit;
  if (el['btn-toggle-translit']) el['btn-toggle-translit'].classList.toggle('active', showTranslit);
  if (el['btn-toggle-strongs']) el['btn-toggle-strongs'].classList.toggle('active', showStrongsInline);
  el['reader-container'].classList.toggle('hide-verse-nums', !showVerseNums);

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === theme);
  });
  document.querySelectorAll('[data-font-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fontChoice === font);
  });
  document.querySelectorAll('[data-translit-style]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.translitStyle === translitStyle);
  });
  if (el['interlinear-view-tabs']) {
    el['interlinear-view-tabs'].querySelectorAll('[data-il-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ilMode === interlinearMode);
    });
  }

  el['btn-compare-toggle'].setAttribute('aria-pressed', String(compareMode));
  el['btn-compare-toggle'].classList.remove('hidden');
  el['btn-version-b'].classList.toggle('hidden', !compareMode);
  el['compare-layout-controls'].classList.toggle('hidden', !compareMode);
  el['btn-layout-stacked'].classList.toggle('active', compareLayout === 'stacked');
  el['btn-layout-parallel'].classList.toggle('active', compareLayout === 'parallel');
}

function updateHeaderLabels() {
  const book = getBookById(state.prefs.book);
  const refLabel = `${book.nameEs} ${state.prefs.chapter}`;
  el['current-ref-label'].textContent = refLabel;
  el['chapter-title'].textContent = refLabel;
  el['chapter-testament-badge'].textContent =
    book.testament === 'AT' ? 'Antiguo Testamento' : 'Nuevo Testamento';
  el['label-version-a'].textContent = state.prefs.versionA;
  el['label-version-b'].textContent = state.prefs.versionB;
}

function updateNetworkBanner() {
  if (!navigator.onLine) {
    el['status-banner'].textContent = 'Sin conexión a internet — mostrando capítulos guardados, diccionario Strong y versiones offline';
    el['status-banner'].classList.remove('hidden');
  } else {
    el['status-banner'].classList.add('hidden');
  }
}

async function refreshOfflineAndBookmarks() {
  const offlineList = await listOfflineTranslations();
  state.offlineMap.clear();
  for (const item of offlineList) {
    state.offlineMap.set(item.short_name, item);
    if (!state.versions.some((v) => v.short_name === item.short_name)) {
      state.versions.push({
        short_name: item.short_name,
        full_name: item.full_name,
        language: item.language || 'local',
        hasStrongs: Boolean(item.hasStrongs),
        label: item.language === 'en' ? 'English' : 'Local/Offline'
      });
    }
  }

  const bms = await getBookmarks();
  state.bookmarks.clear();
  for (const bm of bms) {
    state.bookmarks.set(bm.key, bm);
  }

  renderSearchVersionSelect();
  renderVersionsManager();
  renderBookmarksList();
  await refreshStrongsOfflineStatus();
}

async function refreshStrongsOfflineStatus() {
  try {
    const stats = await listStrongsPacks();
    const hasBdbt = stats.packs.some((p) => p.packId === 'BDBT');
    const hasOs = stats.packs.some((p) => p.packId === 'STRONGS_OS');

    const label =
      stats.dbEntries > 0
        ? `${stats.totalEntries.toLocaleString()} entradas offline`
        : `${stats.starterEntries} iniciales (Online + Caché)`;

    if (el['lexicon-status-badge']) {
      el['lexicon-status-badge'].textContent = label;
      el['lexicon-status-badge'].className = `badge ${stats.dbEntries > 500 ? 'badge-ok' : 'badge-accent'}`;
    }
    if (el['strongs-offline-count-badge']) {
      el['strongs-offline-count-badge'].textContent = label;
      el['strongs-offline-count-badge'].className = `badge ${stats.dbEntries > 500 ? 'badge-ok' : 'badge-accent'}`;
    }

    if (el['badge-pack-bdbt']) {
      el['badge-pack-bdbt'].textContent = hasBdbt ? 'Offline ✓' : 'BLB · ~10.5 MB';
      el['badge-pack-bdbt'].className = `badge ${hasBdbt ? 'badge-ok' : ''}`;
      if (el['btn-dl-bdbt'] && !state.strongsDownloading) {
        el['btn-dl-bdbt'].textContent = hasBdbt ? 'Actualizado ✓' : 'Descargar';
      }
    }
    if (el['badge-pack-os']) {
      el['badge-pack-os'].textContent = hasOs ? 'Offline ✓' : 'H+G · ~2.8 MB';
      el['badge-pack-os'].className = `badge ${hasOs ? 'badge-ok' : ''}`;
      if (el['btn-dl-os'] && !state.strongsDownloading) {
        el['btn-dl-os'].textContent = hasOs ? 'Actualizado ✓' : 'Descargar';
      }
    }
    if (el['btn-clear-strongs']) {
      el['btn-clear-strongs'].classList.toggle('hidden', stats.dbEntries === 0);
    }
  } catch {
    // ignore stats error
  }
}

function getOfflineMeta(shortName) {
  if (shortName === 'HEB') {
    const wlc = state.offlineMap.get('WLC');
    const dhnt = state.offlineMap.get('DHNT');
    if (wlc && dhnt) {
      return {
        short_name: 'HEB',
        full_name: 'Hebreo Bíblico Completo',
        language: 'he',
        count: (wlc.count || 0) + (dhnt.count || 0)
      };
    }
    return null;
  }
  return state.offlineMap.get(shortName) || null;
}

function matchesLangFilter(v, filter) {
  if (filter === 'offline') return Boolean(getOfflineMeta(v.short_name));
  if (filter === 'es') {
    return v.language === 'es' || normalizeText(v.language).includes('espanol') || normalizeText(v.language).includes('spanish');
  }
  if (filter === 'en') {
    return v.language === 'en' || normalizeText(v.language).includes('english');
  }
  if (filter === 'he') {
    return isHebrewVersion(v.short_name, [v]) || v.language === 'he' || normalizeText(v.language).includes('hebr') || v.dir === 'rtl';
  }
  if (filter === 'el') {
    return isGreekVersion(v.short_name, [v]) || v.language === 'el' || normalizeText(v.language).includes('greek') || normalizeText(v.language).includes('grieg');
  }
  return true;
}

function bookmarkKey(book, chapter, verse) {
  return `${book}:${chapter}:${verse}`;
}

function buildInlineStrongDom(rawText, bookId) {
  const frag = document.createDocumentFragment();
  const { tokens, footnotes } = parseTaggedVerse(rawText, bookId);

  for (const tok of tokens) {
    if (tok.type === 'space') {
      frag.appendChild(document.createTextNode(' '));
      continue;
    }

    if (tok.strongs.length > 0) {
      const wrap = document.createElement('span');
      wrap.className = 'strong-word';
      wrap.textContent = tok.word;

      for (const sid of tok.strongs) {
        const sup = document.createElement('sup');
        sup.className = 'strong-tag';
        sup.textContent = sid;
        sup.addEventListener('click', (e) => {
          e.stopPropagation();
          openStrongLexiconModal(sid, { resetHistory: true });
        });
        wrap.appendChild(sup);
      }

      wrap.addEventListener('click', (e) => {
        e.stopPropagation();
        openStrongLexiconModal(tok.strongs[0], { resetHistory: true });
      });

      frag.appendChild(wrap);
      if (tok.trailingPunct) {
        frag.appendChild(document.createTextNode(tok.trailingPunct));
      }
    } else {
      frag.appendChild(document.createTextNode(`${tok.word}${tok.trailingPunct || ''}`));
    }
  }

  if (footnotes.length > 0) {
    const fnEl = document.createElement('div');
    fnEl.className = 'verse-footnotes';
    fnEl.textContent = footnotes.join(' · ');
    frag.appendChild(fnEl);
  }

  return frag;
}

function createVerseContentFragment(rawText, bookId = state.prefs.book) {
  const frag = document.createDocumentFragment();
  const plain = stripStrongAndHtml(rawText);
  const useInlineStrongs = state.prefs.showStrongsInline && hasStrongTags(rawText);

  if (hasHebrew(plain)) {
    const hebEl = document.createElement('div');
    hebEl.className = 'hebrew-text';
    hebEl.dir = 'rtl';
    hebEl.lang = 'he';
    if (useInlineStrongs) {
      hebEl.appendChild(buildInlineStrongDom(rawText, bookId));
    } else {
      hebEl.textContent = cleanHebrewDisplay(rawText);
    }
    frag.appendChild(hebEl);

    if (state.prefs.showTranslit) {
      const trEl = document.createElement('div');
      trEl.className = 'translit-text';
      trEl.dir = 'ltr';
      trEl.textContent = transliterateHebrew(plain, state.prefs.translitStyle);
      frag.appendChild(trEl);
    }
  } else if (hasGreek(plain)) {
    const grkEl = document.createElement('div');
    grkEl.className = 'greek-text';
    grkEl.dir = 'ltr';
    grkEl.lang = 'el';
    if (useInlineStrongs) {
      grkEl.appendChild(buildInlineStrongDom(rawText, bookId));
    } else {
      grkEl.textContent = cleanGreekDisplay(rawText);
    }
    frag.appendChild(grkEl);

    if (state.prefs.showTranslit) {
      const trEl = document.createElement('div');
      trEl.className = 'translit-text';
      trEl.dir = 'ltr';
      trEl.textContent = transliterateGreek(plain, state.prefs.translitStyle);
      frag.appendChild(trEl);
    }
  } else {
    const txtEl = document.createElement('div');
    if (useInlineStrongs) {
      txtEl.appendChild(buildInlineStrongDom(rawText, bookId));
    } else {
      txtEl.textContent = plain;
    }
    frag.appendChild(txtEl);
  }
  return frag;
}

async function loadCurrentChapter() {
  const { book, chapter, versionA, versionB, compareMode } = state.prefs;
  const bookObj = getBookById(book);
  updateHeaderLabels();

  el['btn-prev-chapter'].disabled = book === 1 && chapter === 1;
  el['btn-next-chapter'].disabled = book === 66 && chapter === bookObj.chapters;

  el['reader-container'].innerHTML = '<div class="loading-box">Cargando capítulo...</div>';
  state.activeChapterBError = '';

  try {
    const resA = await getChapter(versionA, book, chapter);
    state.activeChapterA = resA.verses;

    let resB = null;
    if (compareMode) {
      try {
        resB = await getChapter(versionB, book, chapter);
        state.activeChapterB = resB.verses;
      } catch (errB) {
        state.activeChapterB = [];
        state.activeChapterBError = errB?.message || '';
      }
    } else {
      state.activeChapterB = [];
    }

    const sourceNames = {
      'offline-full': 'Offline completo',
      cache: 'Guardado en caché',
      starter: 'Offline integrado',
      online: 'En línea (guardado en caché)',
      'online-fallback': 'En línea'
    };
    el['chapter-source-tag'].textContent = sourceNames[resA.source] || 'Listo';

    renderChapterVerses();
  } catch (err) {
    state.activeChapterA = [];
    state.activeChapterB = [];
    el['btn-toggle-translit'].classList.add('hidden');
    el['btn-toggle-strongs'].classList.add('hidden');
    const box = document.createElement('div');
    box.className = 'empty-state';
    const p1 = document.createElement('p');
    p1.textContent = `No se pudo cargar ${bookObj.nameEs} ${chapter} (${versionA}).`;
    const p2 = document.createElement('p');
    p2.className = 'muted small';
    p2.textContent = navigator.onLine
      ? `Detalle: ${err.message}. Prueba otra versión o descárgala en Biblioteca.`
      : 'Estás sin conexión y este capítulo aún no está guardado. Descarga una versión en la pestaña Biblioteca cuando tengas internet.';
    box.append(p1, p2);
    el['reader-container'].innerHTML = '';
    el['reader-container'].appendChild(box);
  }
}

async function loadBookIntrosData() {
  if (state.bookIntrosData) return state.bookIntrosData;
  try {
    const res = await fetch('./data/book-intros.json');
    if (res.ok) {
      state.bookIntrosData = await res.json();
    }
  } catch {
    state.bookIntrosData = null;
  }
  return state.bookIntrosData;
}

function renderBookIntroCard(book, chapter) {
  const card = document.getElementById('book-intro-card');
  if (!card) return;
  const intro = state.bookIntrosData?.[String(book)];
  if (Number(chapter) !== 1 || !intro) {
    card.classList.add('hidden');
    card.innerHTML = '';
    return;
  }

  const bookObj = getBookById(book);
  const themesHtml = (intro.themes || [])
    .map((t) => `<span class="badge">${escapeHtml(t)}</span>`)
    .join('');

  card.innerHTML = `
    <details class="book-intro-details" open>
      <summary class="book-intro-summary">
        <span>📘 Ficha rápida de ${escapeHtml(bookObj.nameEs)}</span>
        <span class="muted small">Autor, fecha y propósito ▾</span>
      </summary>
      <div class="book-intro-grid">
        <div><strong>Autor tradicional:</strong> ${escapeHtml(intro.author)}</div>
        <div><strong>Fecha aprox.:</strong> ${escapeHtml(intro.date)}</div>
        <div><strong>Propósito:</strong> ${escapeHtml(intro.purpose)}</div>
        <div><strong>Estructura:</strong> ${escapeHtml(intro.structure)}</div>
        ${themesHtml ? `<div class="book-intro-themes"><strong>Temas:</strong> ${themesHtml}</div>` : ''}
      </div>
    </details>
  `;
  card.classList.remove('hidden');
}

function renderChapterSummary(book, chapter) {
  const box = el['chapter-summary-box'];
  const txt = el['chapter-summary-text'];
  if (!box || !txt) return;
  const isEasy = (state.prefs.readingMode || 'easy') === 'easy';
  const summary = state.beginnerData?.chapterSummaries?.[`${book}:${chapter}`] || '';
  if (!isEasy || !summary) {
    box.classList.add('hidden');
    txt.textContent = '';
    return;
  }
  txt.textContent = summary;
  box.classList.remove('hidden');
}

function renderChapterVerses() {
  const { book, chapter, versionA, versionB, compareMode, compareLayout, readingMode = 'easy' } = state.prefs;
  const isEasy = readingMode === 'easy';
  const container = el['reader-container'];
  container.innerHTML = '';
  renderBookIntroCard(book, chapter);
  renderChapterSummary(book, chapter);

  const hasAnyOrig =
    state.activeChapterA.some((v) => hasHebrew(v.text) || hasGreek(v.text)) ||
    (compareMode && state.activeChapterB.some((v) => hasHebrew(v.text) || hasGreek(v.text)));
  el['btn-toggle-translit'].classList.toggle('hidden', isEasy || !hasAnyOrig);

  const hasAnyStrongs =
    state.activeChapterA.some((v) => hasStrongTags(v.text)) ||
    (compareMode && state.activeChapterB.some((v) => hasStrongTags(v.text)));
  el['btn-toggle-strongs'].classList.toggle('hidden', isEasy || !hasAnyStrongs);

  if (!state.activeChapterA.length) return;

  const frag = document.createDocumentFragment();
  const useInlineStrongs = !isEasy && state.prefs.showStrongsInline;

  if (!compareMode) {
    for (const v of state.activeChapterA) {
      const plain = stripStrongAndHtml(v.text);
      const isHeb = hasHebrew(plain);
      const isGrk = hasGreek(plain);
      const row = document.createElement('div');
      row.className = `verse-row${isHeb ? ' is-hebrew' : ''}${isGrk ? ' is-greek' : ''}`;
      row.dataset.verse = String(v.verse);
      if (state.bookmarks.has(bookmarkKey(book, chapter, v.verse))) {
        row.classList.add('bookmarked');
      }
      const hlColor = state.highlights.get(bookmarkKey(book, chapter, v.verse));
      if (hlColor) {
        row.classList.add(`hl-${hlColor}`);
      }

      const num = document.createElement('span');
      num.className = 'verse-num';
      num.textContent = String(v.verse);

      const verseHasStrongs = useInlineStrongs && hasStrongTags(v.text);

      if (isHeb) {
        const line = document.createElement('div');
        line.className = 'hebrew-verse-header';
        const hebEl = document.createElement('div');
        hebEl.className = 'hebrew-text';
        hebEl.dir = 'rtl';
        hebEl.lang = 'he';
        if (verseHasStrongs) {
          hebEl.appendChild(buildInlineStrongDom(v.text, book));
        } else {
          hebEl.textContent = cleanHebrewDisplay(v.text);
        }
        line.append(num, hebEl);
        row.appendChild(line);

        if (state.prefs.showTranslit) {
          const trEl = document.createElement('div');
          trEl.className = 'translit-text';
          trEl.dir = 'ltr';
          trEl.textContent = transliterateHebrew(plain, state.prefs.translitStyle);
          row.appendChild(trEl);
        }
      } else if (isGrk) {
        const grkEl = document.createElement('span');
        grkEl.className = 'greek-text';
        grkEl.lang = 'el';
        if (verseHasStrongs) {
          grkEl.appendChild(buildInlineStrongDom(v.text, book));
        } else {
          grkEl.textContent = cleanGreekDisplay(v.text);
        }
        row.append(num, grkEl);

        if (state.prefs.showTranslit) {
          const trEl = document.createElement('div');
          trEl.className = 'translit-text';
          trEl.dir = 'ltr';
          trEl.textContent = transliterateGreek(plain, state.prefs.translitStyle);
          row.appendChild(trEl);
        }
      } else {
        const txt = document.createElement('span');
        if (verseHasStrongs) {
          txt.appendChild(buildInlineStrongDom(v.text, book));
        } else {
          txt.textContent = plain;
        }
        row.append(num, txt);
      }

      const xrefs = getCrossReferencesForVerse(book, chapter, v.verse);
      if (xrefs.length > 0) {
        const xBtn = document.createElement('button');
        xBtn.type = 'button';
        xBtn.className = 'verse-xref-badge';
        xBtn.title = `Ver ${xrefs.length} referencias cruzadas`;
        xBtn.textContent = `🔗${xrefs.length}`;
        xBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openVerseActionModal(v.verse, 'study');
        });
        row.appendChild(xBtn);
      }

      row.addEventListener('click', () => openVerseActionModal(v.verse));
      frag.appendChild(row);
    }
  } else {
    const mapB = new Map(state.activeChapterB.map((item) => [item.verse, item.text]));
    const allVerseNums = new Set([
      ...state.activeChapterA.map((x) => x.verse),
      ...state.activeChapterB.map((x) => x.verse)
    ]);
    const mapA = new Map(state.activeChapterA.map((item) => [item.verse, item.text]));
    const sortedNums = Array.from(allVerseNums).sort((a, b) => a - b);

    for (const vNum of sortedNums) {
      const card = document.createElement('div');
      card.className = 'compare-card';
      card.dataset.verse = String(vNum);
      if (state.bookmarks.has(bookmarkKey(book, chapter, vNum))) {
        card.classList.add('bookmarked');
      }
      const hlColor = state.highlights.get(bookmarkKey(book, chapter, vNum));
      if (hlColor) {
        card.classList.add(`hl-${hlColor}`);
      }

      const head = document.createElement('div');
      head.className = 'compare-verse-header';
      const numEl = document.createElement('span');
      numEl.className = 'compare-verse-num';
      numEl.textContent = `Versículo ${vNum}`;
      head.appendChild(numEl);
      const cmpXrefs = getCrossReferencesForVerse(book, chapter, vNum);
      if (cmpXrefs.length > 0) {
        const xBtn = document.createElement('button');
        xBtn.type = 'button';
        xBtn.className = 'verse-xref-badge';
        xBtn.title = `Ver ${cmpXrefs.length} referencias cruzadas`;
        xBtn.textContent = `🔗${cmpXrefs.length}`;
        xBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openVerseActionModal(vNum, 'study');
        });
        head.appendChild(xBtn);
      }

      const grid = document.createElement('div');
      grid.className = `compare-grid ${compareLayout === 'parallel' ? 'parallel' : ''}`;

      const textA = mapA.get(vNum) || '—';
      const plainA = stripStrongAndHtml(textA);
      const colA = document.createElement('div');
      colA.className = `compare-col primary${hasHebrew(plainA) ? ' is-hebrew' : ''}`;
      const tagA = document.createElement('div');
      tagA.className = 'version-tag';
      tagA.textContent = hasHebrew(plainA) ? `${versionA} · Hebreo` : hasGreek(plainA) ? `${versionA} · Griego` : versionA;
      colA.append(tagA, createVerseContentFragment(textA, book));

      const fallbackBMsg = state.activeChapterBError
        ? state.activeChapterBError
        : navigator.onLine
          ? 'No disponible en esta versión'
          : 'Sin conexión';
      const textB = mapB.get(vNum) || fallbackBMsg;
      const plainB = stripStrongAndHtml(textB);
      const colB = document.createElement('div');
      colB.className = `compare-col${hasHebrew(plainB) ? ' is-hebrew' : ''}`;
      const tagB = document.createElement('div');
      tagB.className = 'version-tag';
      tagB.textContent = hasHebrew(plainB) ? `${versionB} · Hebreo` : hasGreek(plainB) ? `${versionB} · Griego` : versionB;
      colB.append(tagB, createVerseContentFragment(textB, book));

      grid.append(colA, colB);
      card.append(head, grid);
      card.addEventListener('click', () => openVerseActionModal(vNum));
      frag.appendChild(card);
    }
  }

  container.appendChild(frag);

  if (state.pendingHighlightVerse) {
    const target = container.querySelector(`[data-verse="${state.pendingHighlightVerse}"]`);
    if (target) {
      target.classList.add('flash');
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => target.classList.remove('flash'), 2400);
    }
    state.pendingHighlightVerse = null;
  } else {
    el['main-scroll'].scrollTop = 0;
  }
}

function goToLocation(bookId, chapter, highlightVerse = null) {
  const b = getBookById(bookId);
  const safeChap = Math.max(1, Math.min(b.chapters, Number(chapter) || 1));
  state.prefs.book = b.id;
  state.prefs.chapter = safeChap;
  state.pendingHighlightVerse = highlightVerse;
  savePrefs();
  switchView('read');
  loadCurrentChapter();
}

function navigateChapter(delta) {
  let { book, chapter } = state.prefs;
  const currentBook = getBookById(book);
  chapter += delta;
  if (chapter < 1) {
    if (book > 1) {
      book -= 1;
      chapter = getBookById(book).chapters;
    } else {
      return;
    }
  } else if (chapter > currentBook.chapters) {
    if (book < 66) {
      book += 1;
      chapter = 1;
    } else {
      return;
    }
  }
  goToLocation(book, chapter);
}

const DAILY_VERSES = [
  { book: 50, chapter: 4, verse: 13, ref: 'Filipenses 4:13', text: 'Todo lo puedo en Cristo que me fortalece.' },
  { book: 19, chapter: 23, verse: 1, ref: 'Salmos 23:1', text: 'Jehová es mi pastor; nada me faltará.' },
  { book: 20, chapter: 3, verse: 5, ref: 'Proverbios 3:5', text: 'Confía en Jehová con todo tu corazón, y no te apoyes en tu propia prudencia.' },
  { book: 43, chapter: 3, verse: 16, ref: 'Juan 3:16', text: 'Porque de tal manera amó Dios al mundo, que ha dado a su Hijo unigénito, para que todo aquel que en él cree, no se pierda, mas tenga vida eterna.' },
  { book: 23, chapter: 41, verse: 10, ref: 'Isaías 41:10', text: 'No temas, porque yo estoy contigo; no desmayes, porque yo soy tu Dios que te esfuerzo.' },
  { book: 45, chapter: 8, verse: 28, ref: 'Romanos 8:28', text: 'Y sabemos que a los que aman a Dios, todas las cosas les ayudan a bien.' },
  { book: 6, chapter: 1, verse: 9, ref: 'Josué 1:9', text: 'Mira que te mando que te esfuerces y seas valiente; no temas ni desmayes, porque Jehová tu Dios estará contigo dondequiera que vayas.' },
  { book: 19, chapter: 119, verse: 105, ref: 'Salmos 119:105', text: 'Lámpara es a mis pies tu palabra, y lumbrera a mi camino.' },
  { book: 40, chapter: 11, verse: 28, ref: 'Mateo 11:28', text: 'Venid a mí todos los que estáis trabajados y cargados, y yo os haré descansar.' },
  { book: 47, chapter: 5, verse: 7, ref: '2 Corintios 5:7', text: 'Porque por fe andamos, no por vista.' },
  { book: 50, chapter: 4, verse: 6, ref: 'Filipenses 4:6', text: 'Por nada estéis afanosos, sino sean conocidas vuestras peticiones delante de Dios en toda oración y ruego, con acción de gracias.' },
  { book: 19, chapter: 46, verse: 1, ref: 'Salmos 46:1', text: 'Dios es nuestro amparo y fortaleza, nuestro pronto auxilio en las tribulaciones.' }
];

function getDailyVerse() {
  const now = new Date();
  const dayIndex = now.getFullYear() * 366 + now.getMonth() * 31 + now.getDate();
  return DAILY_VERSES[dayIndex % DAILY_VERSES.length];
}

async function loadBeginnerData() {
  if (state.beginnerData) return state.beginnerData;
  try {
    const res = await fetch('./data/beginner-content.json');
    if (res.ok) {
      state.beginnerData = await res.json();
    }
  } catch {
    state.beginnerData = null;
  }
  return state.beginnerData;
}

function renderTopicCardsInto(container, { onPick, compact = false } = {}) {
  if (!container) return;
  container.innerHTML = '';
  const topics = state.beginnerData?.topics || [];
  if (!topics.length) return;

  for (const topic of topics) {
    const card = document.createElement('div');
    card.className = `topic-card${compact ? ' compact' : ''}`;

    const head = document.createElement('div');
    head.className = 'topic-card-head';
    head.innerHTML = `<span class="topic-icon" aria-hidden="true">${escapeHtml(topic.icon || '📖')}</span><div><div class="topic-title">${escapeHtml(topic.title)}</div><div class="topic-sub">${escapeHtml(topic.subtitle || '')}</div></div>`;
    card.appendChild(head);

    const pills = document.createElement('div');
    pills.className = 'topic-passages';
    for (const p of topic.passages || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'topic-passage-btn';
      btn.title = p.desc || p.label;
      btn.textContent = p.label;
      btn.addEventListener('click', () => {
        if (onPick) onPick(p);
        else goToLocation(p.book, p.chapter, p.verse || null);
      });
      pills.appendChild(btn);
    }
    card.appendChild(pills);
    container.appendChild(card);
  }
}

async function renderHomeView() {
  const dateEl = document.getElementById('home-date-label');
  if (dateEl) {
    const formatted = new Intl.DateTimeFormat('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    }).format(new Date());
    dateEl.textContent = formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }

  const bookObj = getBookById(state.prefs.book);
  const continueEl = document.getElementById('home-continue-label');
  if (continueEl && bookObj) {
    continueEl.textContent = `${bookObj.nameEs} ${state.prefs.chapter} · ${state.prefs.versionA}`;
  }

  renderTopicCardsInto(el['home-topics-grid']);

  const dv = state.remoteDailyVerse
    ? {
        book: state.remoteDailyVerse.book,
        chapter: state.remoteDailyVerse.chapter,
        verse: state.remoteDailyVerse.verse,
        ref: state.remoteDailyVerse.cita,
        text: state.remoteDailyVerse.texto,
        pastoral: state.remoteDailyVerse.mensaje_pastoral,
        author: state.remoteDailyVerse.autor_nombre
      }
    : getDailyVerse();
  const textEl = document.getElementById('daily-verse-text');
  const refEl = document.getElementById('daily-verse-ref');
  const verEl = document.getElementById('daily-verse-version');
  const pastoralEl = document.getElementById('daily-verse-pastoral');
  if (refEl) refEl.textContent = dv.ref;
  if (textEl) textEl.textContent = dv.text;
  if (verEl) verEl.textContent = state.prefs.versionA;
  if (pastoralEl) {
    if (dv.pastoral) {
      pastoralEl.textContent = `“${dv.pastoral}” — ${dv.author || 'Ministerio'}`;
      pastoralEl.classList.remove('hidden');
    } else {
      pastoralEl.classList.add('hidden');
    }
  }

  try {
    const data = await getChapter(state.prefs.versionA, dv.book, dv.chapter);
    const found = data?.verses?.find((v) => Number(v.verse) === dv.verse);
    if (found && textEl) {
      const clean = stripStrongAndHtml(found.text);
      if (clean) textEl.textContent = clean;
    }
  } catch {
    // Keep built-in fallback text when offline or unavailable
  }
}

async function loadTeachingsData() {
  if (state.teachingsData) return state.teachingsData;
  try {
    const res = await fetch('./data/teachings.json');
    if (res.ok) {
      state.teachingsData = await res.json();
    }
  } catch {
    state.teachingsData = null;
  }
  return state.teachingsData;
}

async function renderTeachingsView() {
  await loadTeachingsData();
  const data = state.teachingsData;
  const tabsEl = document.getElementById('teachings-category-tabs');
  const listEl = document.getElementById('teachings-list');
  if (!tabsEl || !listEl) return;

  const categories = data?.categories || ['Todas'];
  tabsEl.innerHTML = '';
  for (const cat of categories) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip${state.teachingCategory === cat ? ' active' : ''}`;
    btn.textContent = cat;
    btn.addEventListener('click', () => {
      state.teachingCategory = cat;
      renderTeachingsView();
    });
    tabsEl.appendChild(btn);
  }

  const all = [
    ...(state.remoteTeachings || []).map((t) => ({
      id: t.id,
      isRemote: true,
      category: t.categoria || 'Fe',
      icon: '🎙️',
      title: t.titulo,
      readTime: t.autor_nombre ? `Por ${t.autor_nombre}` : 'Ministerio',
      summary: t.resumen || t.cuerpo?.slice(0, 110) || '',
      verseRef: t.cita || '',
      book: t.book,
      chapter: t.chapter,
      verse: t.verse,
      body: String(t.cuerpo || '').split(/\n+/).filter(Boolean),
      prayerPrompt: t.oracion_sugerida || ''
    })),
    ...(data?.teachings || [])
  ];
  const filtered =
    state.teachingCategory === 'Todas'
      ? all
      : all.filter((t) => t.category === state.teachingCategory);

  listEl.innerHTML = '';
  if (!filtered.length) {
    listEl.innerHTML = '<div class="empty-state">No hay enseñanzas en esta categoría todavía.</div>';
    return;
  }

  for (const item of filtered) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'teaching-card';
    card.innerHTML = `
      <div class="teaching-card-top">
        <span class="teaching-icon" aria-hidden="true">${escapeHtml(item.icon || '📖')}</span>
        <div class="teaching-card-meta">
          <span class="badge">${escapeHtml(item.category || 'Enseñanza')}</span>
          <span class="muted small">${escapeHtml(item.readTime || '')}</span>
        </div>
      </div>
      <div class="teaching-card-title">${escapeHtml(item.title)}</div>
      <p class="teaching-card-summary">${escapeHtml(item.summary || '')}</p>
      <div class="teaching-card-verse">${escapeHtml(item.verseRef || '')}</div>
    `;
    card.addEventListener('click', () => openTeachingModal(item));
    listEl.appendChild(card);
  }
}

function openTeachingModal(teaching) {
  state.selectedTeaching = teaching;
  const titleEl = document.getElementById('teaching-modal-title');
  const bodyEl = document.getElementById('teaching-modal-body');
  if (!titleEl || !bodyEl) return;

  titleEl.textContent = `${teaching.icon ? `${teaching.icon} ` : ''}${teaching.title}`;
  const paragraphs = (teaching.body || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const reflectionHtml = teaching.reflection
    ? `<div class="teaching-box"><strong>Pregunta para reflexionar:</strong><p>${escapeHtml(teaching.reflection)}</p></div>`
    : '';
  const prayerHtml = teaching.prayerPrompt
    ? `<div class="teaching-box teaching-prayer-box"><strong>Oración sugerida:</strong><p>${escapeHtml(teaching.prayerPrompt)}</p></div>`
    : '';

  bodyEl.innerHTML = `
    <div class="teaching-modal-meta">
      <span class="badge badge-accent">${escapeHtml(teaching.category || 'Enseñanza')}</span>
      ${teaching.verseRef ? `<span class="badge">${escapeHtml(teaching.verseRef)}</span>` : ''}
      ${teaching.readTime ? `<span class="muted small">${escapeHtml(teaching.readTime)}</span>` : ''}
    </div>
    <div class="teaching-paragraphs">${paragraphs}</div>
    ${reflectionHtml}
    ${prayerHtml}
  `;
  const delBtn = document.getElementById('btn-teaching-delete');
  if (delBtn) {
    const canDelete = Boolean(
      teaching.isRemote && ['lider', 'apostol', 'admin'].includes(state.currentProfile?.rol || '')
    );
    delBtn.classList.toggle('hidden', !canDelete);
  }
  openModal('modal-teaching');
}

function switchPrayerTab(tabName) {
  document.getElementById('prayers-view-tabs')?.querySelectorAll('[data-prayer-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.prayerTab === tabName);
  });
  document.getElementById('prayers-tab-list')?.classList.toggle('hidden', tabName !== 'list');
  document.getElementById('prayers-tab-church')?.classList.toggle('hidden', tabName !== 'church');
  document.getElementById('prayers-tab-create')?.classList.toggle('hidden', tabName !== 'create');
  if (tabName === 'church') {
    renderChurchDevotionals();
  }
}

async function renderChurchDevotionals() {
  const listEl = document.getElementById('church-devotionals-list');
  if (!listEl) return;
  listEl.innerHTML = '<div class="loading-box">Cargando devocionales de la iglesia...</div>';
  try {
    const items = await fetchSharedDevotionals();
    listEl.innerHTML = '';
    if (!items.length) {
      listEl.innerHTML = '<div class="empty-state">Aún no hay devocionales compartidos. ¡Sé el primero en compartir uno desde «Mis devocionales»!</div>';
      return;
    }
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'prayer-card';
      const citasLine = (item.citas || []).map((c) => c.ref).join(' · ');
      const canModerate = ['lider', 'apostol', 'admin'].includes(state.currentProfile?.rol || '');
      const canDelete = canModerate || (state.currentUser && item.user_id === state.currentUser.id);
      const isPublished = item.publicado !== false;
      card.innerHTML = `
        <div class="prayer-card-head">
          <span class="badge badge-accent">Por ${escapeHtml(item.autor_nombre || 'Miembro')}</span>
          <div style="display:flex;gap:6px;align-items:center">
            ${!isPublished ? '<span class="badge">Oculto</span>' : ''}
            <span class="muted small">${escapeHtml(item.fecha || '')}</span>
          </div>
        </div>
        <h3 class="prayer-card-title">${escapeHtml(item.titulo)}</h3>
        ${citasLine ? `<div class="muted small">📖 ${escapeHtml(citasLine)}</div>` : ''}
        ${item.observacion ? `<p class="prayer-card-body"><strong>Observación:</strong> ${escapeHtml(item.observacion)}</p>` : ''}
        ${item.aplicacion ? `<p class="prayer-card-body"><strong>Aplicación:</strong> ${escapeHtml(item.aplicacion)}</p>` : ''}
        ${item.oracion ? `<p class="prayer-card-body"><strong>Oración:</strong> ${escapeHtml(item.oracion)}</p>` : ''}
        ${canModerate || canDelete ? `
          <div class="prayer-card-actions">
            ${canModerate ? `<button type="button" class="chip" data-mod="toggle">${isPublished ? '👁️ Ocultar' : '✅ Publicar'}</button>` : ''}
            ${canModerate ? '<button type="button" class="chip" data-mod="edit">✏️ Editar</button>' : ''}
            ${canDelete ? '<button type="button" class="chip chip-danger" data-mod="delete">🗑️ Eliminar</button>' : ''}
          </div>
        ` : ''}
      `;
      if (canDelete) {
        card.querySelector('[data-mod="delete"]')?.addEventListener('click', async () => {
          if (!confirm(`¿Eliminar el devocional "${item.titulo}"?`)) return;
          try {
            await deleteSharedDevotional(item.id);
            showToast('Devocional eliminado');
            renderChurchDevotionals();
          } catch (err) {
            showToast(err.message || 'No se pudo eliminar');
          }
        });
      }
      if (canModerate) {
        card.querySelector('[data-mod="toggle"]')?.addEventListener('click', async () => {
          try {
            await updateSharedDevotional(item.id, { publicado: !isPublished });
            showToast(!isPublished ? 'Devocional publicado' : 'Devocional ocultado');
            renderChurchDevotionals();
          } catch (err) {
            showToast(err.message || 'No se pudo actualizar');
          }
        });
        card.querySelector('[data-mod="edit"]')?.addEventListener('click', async () => {
          const newTitle = prompt('Editar título:', item.titulo || '');
          if (newTitle === null) return;
          const newObs = prompt('Editar observación:', item.observacion || '');
          if (newObs === null) return;
          const newApp = prompt('Editar aplicación:', item.aplicacion || '');
          if (newApp === null) return;
          const newPray = prompt('Editar oración:', item.oracion || '');
          if (newPray === null) return;
          try {
            await updateSharedDevotional(item.id, {
              titulo: newTitle.trim() || item.titulo,
              observacion: newObs.trim(),
              aplicacion: newApp.trim(),
              oracion: newPray.trim()
            });
            showToast('Devocional actualizado');
            renderChurchDevotionals();
          } catch (err) {
            showToast(err.message || 'No se pudo editar');
          }
        });
      }
      listEl.appendChild(card);
    }
  } catch {
    listEl.innerHTML = '<div class="empty-state">No se pudieron cargar los devocionales compartidos (verifica tu conexión o las tablas en Supabase).</div>';
  }
}

function renderPrayersList() {
  const listEl = document.getElementById('prayers-list');
  if (!listEl) return;

  document.getElementById('prayers-filter-tabs')?.querySelectorAll('[data-prayer-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.prayerFilter === state.prayerFilter);
  });

  const filtered =
    state.prayerFilter === 'Todas'
      ? state.prayers
      : state.prayers.filter((p) => p.type === state.prayerFilter);

  listEl.innerHTML = '';
  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        <p style="margin:0 0 8px">Aún no tienes oraciones ni devocionales${state.prayerFilter !== 'Todas' ? ` en «${escapeHtml(state.prayerFilter)}»` : ''}.</p>
        <button type="button" class="btn-primary" id="btn-empty-create-prayer">Crear mi primera oración</button>
      </div>
    `;
    document.getElementById('btn-empty-create-prayer')?.addEventListener('click', () => {
      resetPrayerForm();
      switchPrayerTab('create');
    });
    return;
  }

  for (const p of filtered) {
    const card = document.createElement('article');
    card.className = `prayer-card${p.answered ? ' is-answered' : ''}`;
    const dateStr = new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    }).format(new Date(p.updatedAt || p.createdAt || Date.now()));

    card.innerHTML = `
      <div class="prayer-card-head">
        <span class="badge ${p.answered ? 'badge-ok' : 'badge-accent'}">${escapeHtml(p.answered ? `${p.type} · Respondida` : p.type)}</span>
        <span class="muted small">${escapeHtml(dateStr)}</span>
      </div>
      <h3 class="prayer-card-title">${escapeHtml(p.title)}</h3>
      ${p.verseRef ? `<button type="button" class="prayer-verse-chip">${escapeHtml(p.verseRef)} →</button>` : ''}
      <p class="prayer-card-body">${escapeHtml(p.body)}</p>
      <div class="prayer-card-actions">
        <button type="button" class="chip" data-act="answered">${p.answered ? '↩ Reabrir' : '✓ Respondida'}</button>
        <button type="button" class="chip" data-act="edit">Editar</button>
        <button type="button" class="chip" data-act="copy">Copiar</button>
        <button type="button" class="chip" data-act="share">Compartir</button>
        <button type="button" class="chip chip-danger" data-act="delete">Eliminar</button>
      </div>
    `;

    card.querySelector('.prayer-verse-chip')?.addEventListener('click', () => {
      const parsed = parseDirectReference(p.verseRef.split('-')[0]);
      if (parsed) {
        goToLocation(parsed.book.id, parsed.chapter, parsed.verse);
      } else {
        showToast('Referencia no reconocida');
      }
    });
    card.querySelector('[data-act="answered"]')?.addEventListener('click', () => {
      p.answered = !p.answered;
      p.updatedAt = Date.now();
      savePrayers();
      renderPrayersList();
    });
    card.querySelector('[data-act="edit"]')?.addEventListener('click', () => startEditPrayer(p));
    card.querySelector('[data-act="copy"]')?.addEventListener('click', async () => {
      const text = `${p.title}${p.verseRef ? ` (${p.verseRef})` : ''}\n\n${p.body}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast('Oración copiada');
      } catch {
        showToast('No se pudo copiar');
      }
    });
    card.querySelector('[data-act="share"]')?.addEventListener('click', async () => {
      const text = `${p.title}${p.verseRef ? ` (${p.verseRef})` : ''}\n\n${p.body}`;
      if (navigator.share) {
        try {
          await navigator.share({ title: p.title, text });
        } catch {
          // cancelled
        }
      } else {
        try {
          await navigator.clipboard.writeText(text);
          showToast('Texto copiado para compartir');
        } catch {
          showToast('No se pudo compartir');
        }
      }
    });
    card.querySelector('[data-act="delete"]')?.addEventListener('click', () => {
      state.prayers = state.prayers.filter((x) => x.id !== p.id);
      savePrayers();
      renderPrayersList();
      showToast('Eliminado');
    });

    listEl.appendChild(card);
  }
}

function resetPrayerForm() {
  const editEl = document.getElementById('prayer-edit-id');
  const typeEl = document.getElementById('prayer-type');
  const titleEl = document.getElementById('prayer-title');
  const verseEl = document.getElementById('prayer-verse-ref');
  const bodyEl = document.getElementById('prayer-body');
  const cancelBtn = document.getElementById('btn-prayer-cancel');
  const saveBtn = document.getElementById('btn-prayer-save');
  if (editEl) editEl.value = '';
  if (typeEl) typeEl.value = 'Oración';
  if (titleEl) titleEl.value = '';
  if (verseEl) verseEl.value = '';
  if (bodyEl) bodyEl.value = '';
  if (cancelBtn) cancelBtn.classList.add('hidden');
  if (saveBtn) saveBtn.textContent = 'Guardar';
}

function startEditPrayer(p) {
  document.getElementById('prayer-edit-id').value = p.id;
  document.getElementById('prayer-type').value = p.type || 'Oración';
  document.getElementById('prayer-title').value = p.title || '';
  document.getElementById('prayer-verse-ref').value = p.verseRef || '';
  document.getElementById('prayer-body').value = p.body || '';
  document.getElementById('btn-prayer-cancel').classList.remove('hidden');
  document.getElementById('btn-prayer-save').textContent = 'Actualizar';
  switchPrayerTab('create');
}

function applyPrayerTemplate(tplKey) {
  const tpl = PRAYER_TEMPLATES[tplKey];
  if (!tpl) return;
  document.getElementById('prayer-type').value = tpl.type;
  document.getElementById('prayer-title').value = tpl.title;
  document.getElementById('prayer-verse-ref').value = tpl.verseRef;
  document.getElementById('prayer-body').value = tpl.body;
}

function handlePrayerSubmit(event) {
  event.preventDefault();
  const editId = document.getElementById('prayer-edit-id').value.trim();
  const type = document.getElementById('prayer-type').value;
  const title = document.getElementById('prayer-title').value.trim();
  const verseRef = document.getElementById('prayer-verse-ref').value.trim();
  const body = document.getElementById('prayer-body').value.trim();
  if (!title || !body) return;

  if (editId) {
    const existing = state.prayers.find((x) => x.id === editId);
    if (existing) {
      existing.type = type;
      existing.title = title;
      existing.verseRef = verseRef;
      existing.body = body;
      existing.updatedAt = Date.now();
    }
    showToast('Oración actualizada');
  } else {
    state.prayers.unshift({
      id: `pr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      title,
      verseRef,
      body,
      answered: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    showToast('Oración guardada');
  }

  savePrayers();
  resetPrayerForm();
  state.prayerFilter = 'Todas';
  switchPrayerTab('list');
  renderPrayersList();
}

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${viewName}`);
  });
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  if (viewName === 'home') {
    renderHomeView();
  }
  if (viewName === 'search') {
    if (!state.searchSelectedBookId) {
      state.searchSelectedBookId = state.prefs.book;
    }
    renderSearchExplorer();
  }
  if (viewName === 'lexicon') {
    runLexiconSearch();
  }
  if (viewName === 'library') {
    renderVersionsManager();
    renderHighlightsList();
    renderBookmarksList();
    refreshStrongsOfflineStatus();
  }
  if (viewName === 'teachings') {
    renderTeachingsView();
  }
}

/* ---------- MODALS ---------- */
function openModal(id) {
  const modal = el[id] || document.getElementById(id);
  modal?.classList.remove('hidden');
}

function closeModal(id) {
  const modal = el[id] || document.getElementById(id);
  modal?.classList.add('hidden');
}

function switchBookPickerTab(tab, bookObj = null) {
  el['modal-book-tabs']
    .querySelectorAll('[data-book-tab]')
    .forEach((btn) => btn.classList.toggle('active', btn.dataset.bookTab === tab));

  if (tab === 'chapters') {
    const targetBook = bookObj || getBookById(state.bookPickerPreviewBookId || state.prefs.book);
    openChapterStep(targetBook);
  } else {
    el['chapter-step'].classList.add('hidden');
    el['book-step'].classList.remove('hidden');
    el['modal-book-title'].textContent = 'Cambiar Libro';
    renderBooksGrid();
  }
}

function openBookPicker() {
  state.bookPickerPreviewBookId = state.prefs.book;
  el['book-filter-input'].value = '';
  const isEasy = (state.prefs.readingMode || 'easy') === 'easy';
  if (el['book-picker-topics']) {
    el['book-picker-topics'].classList.toggle('hidden', !isEasy);
    if (isEasy) {
      renderTopicCardsInto(el['book-picker-topics'], {
        compact: true,
        onPick: (p) => {
          closeModal('modal-book');
          goToLocation(p.book, p.chapter, p.verse || null);
        }
      });
    }
  }
  openModal('modal-book');
  switchBookPickerTab('chapters', getBookById(state.prefs.book));
}

function renderBooksGrid() {
  const raw = el['book-filter-input'].value.trim();
  const refMatch = raw.match(/^([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+?)(?:\s+(\d+))?$/);
  const q = refMatch ? normalizeText(refMatch[1]) : normalizeText(raw);
  const typedChapter = refMatch && refMatch[2] ? Number(refMatch[2]) : null;
  const tFilter = state.bookPickerFilterTestament;
  const grid = el['books-grid'];
  grid.innerHTML = '';

  const filtered = BIBLE_BOOKS.filter((b) => {
    if (tFilter !== 'ALL' && b.testament !== tFilter) return false;
    if (!q) return true;
    return (
      normalizeText(b.nameEs).includes(q) ||
      normalizeText(b.nameEn).includes(q) ||
      normalizeText(b.abbr).includes(q)
    );
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No se encontró ningún libro con ese nombre.';
    grid.appendChild(empty);
    return;
  }

  for (const b of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `book-btn ${b.id === state.prefs.book ? 'active' : ''}`;
    const nameSpan = document.createElement('span');
    nameSpan.textContent = b.nameEs;
    const countSpan = document.createElement('span');
    countSpan.className = 'book-chap-count';
    countSpan.textContent =
      typedChapter && typedChapter >= 1 && typedChapter <= b.chapters
        ? `Cap. ${typedChapter}`
        : `${b.chapters}`;
    btn.append(nameSpan, countSpan);
    btn.addEventListener('click', () => {
      if (typedChapter && typedChapter >= 1 && typedChapter <= b.chapters) {
        closeModal('modal-book');
        goToLocation(b.id, typedChapter);
      } else {
        switchBookPickerTab('chapters', b);
      }
    });
    grid.appendChild(btn);
  }
}

function openChapterStep(bookObj) {
  state.bookPickerPreviewBookId = bookObj.id;
  el['book-step'].classList.add('hidden');
  el['chapter-step'].classList.remove('hidden');
  el['modal-book-title'].textContent = 'Cambiar Capítulo o Libro';
  el['selected-book-name'].textContent = `${bookObj.nameEs} (${bookObj.chapters} cap.)`;

  const grid = el['chapters-grid'];
  grid.innerHTML = '';
  let activeBtn = null;
  for (let c = 1; c <= bookObj.chapters; c++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isActive = bookObj.id === state.prefs.book && c === state.prefs.chapter;
    btn.className = `chap-num-btn ${isActive ? 'active' : ''}`;
    btn.textContent = String(c);
    btn.addEventListener('click', () => {
      closeModal('modal-book');
      goToLocation(bookObj.id, c);
    });
    if (isActive) activeBtn = btn;
    grid.appendChild(btn);
  }
  if (activeBtn) {
    requestAnimationFrame(() => activeBtn.scrollIntoView({ block: 'center' }));
  }
}

function openVersionPicker(target) {
  state.versionPickerTarget = target;
  el['modal-version-title'].textContent =
    target === 'A' ? 'Versión Principal' : 'Segunda Versión (Comparar)';
  el['version-filter-input'].value = '';
  renderVersionPickerList();
  openModal('modal-version');
}

function renderVersionPickerList() {
  const q = normalizeText(el['version-filter-input'].value);
  const langFilter = state.versionPickerLangFilter || 'all';
  const current =
    state.versionPickerTarget === 'A' ? state.prefs.versionA : state.prefs.versionB;
  const list = el['version-picker-list'];
  list.innerHTML = '';

  const filtered = state.versions.filter((v) => {
    if (!matchesLangFilter(v, langFilter)) return false;
    if (!q) return true;
    return (
      normalizeText(v.short_name).includes(q) ||
      normalizeText(v.full_name).includes(q) ||
      normalizeText(v.language).includes(q)
    );
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No se encontraron versiones con ese filtro.';
    list.appendChild(empty);
    return;
  }

  for (const v of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `version-pick-btn ${v.short_name === current ? 'active' : ''}`;

    const left = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = v.short_name;
    const sub = document.createElement('div');
    sub.className = 'muted small';
    sub.textContent = v.full_name;
    left.append(title, sub);

    const badge = document.createElement('span');
    const isOffline = Boolean(getOfflineMeta(v.short_name));
    const hasStr = isStrongCapableVersion(v.short_name, [v]);
    badge.className = `badge ${isOffline ? 'badge-ok' : hasStr ? 'badge-accent' : ''}`;
    badge.textContent = isOffline
      ? (hasStr ? 'Offline · Strong ✓' : 'Offline ✓')
      : hasStr
        ? 'Strong (BLB)'
        : isHebrewVersion(v.short_name, [v])
          ? 'Hebreo + Translit'
          : isGreekVersion(v.short_name, [v])
            ? 'Griego + Translit'
            : 'Online';

    btn.append(left, badge);
    btn.addEventListener('click', () => {
      if (state.versionPickerTarget === 'A') {
        state.prefs.versionA = v.short_name;
      } else {
        state.prefs.versionB = v.short_name;
      }
      savePrefs();
      closeModal('modal-version');
      loadCurrentChapter();
    });
    list.appendChild(btn);
  }
}

const BOOK_ID_TO_OSIS = {
  1: 'GEN', 2: 'EXO', 3: 'LEV', 4: 'NUM', 5: 'DEU', 6: 'JOS', 7: 'JDG', 8: 'RUT',
  9: '1SA', 10: '2SA', 11: '1KI', 12: '2KI', 13: '1CH', 14: '2CH', 15: 'EZR', 16: 'NEH',
  17: 'EST', 18: 'JOB', 19: 'PSA', 20: 'PRO', 21: 'ECC', 22: 'SNG', 23: 'ISA', 24: 'JER',
  25: 'LAM', 26: 'EZK', 27: 'DAN', 28: 'HOS', 29: 'JOL', 30: 'AMO', 31: 'OBA', 32: 'JON',
  33: 'MIC', 34: 'NAM', 35: 'HAB', 36: 'ZEP', 37: 'HAG', 38: 'ZEC', 39: 'MAL', 40: 'MAT',
  41: 'MRK', 42: 'LUK', 43: 'JHN', 44: 'ACT', 45: 'ROM', 46: '1CO', 47: '2CO', 48: 'GAL',
  49: 'EPH', 50: 'PHP', 51: 'COL', 52: '1TH', 53: '2TH', 54: '1TI', 55: '2TI', 56: 'TIT',
  57: 'PHM', 58: 'HEB', 59: 'JAS', 60: '1PE', 61: '2PE', 62: '1JN', 63: '2JN', 64: '3JN',
  65: 'JUD', 66: 'REV'
};

const OSIS_TO_BOOK_ID = Object.fromEntries(
  Object.entries(BOOK_ID_TO_OSIS).map(([id, code]) => [code, Number(id)])
);

async function loadCrossReferencesData() {
  if (state.crossRefsData) return state.crossRefsData;
  try {
    const res = await fetch('./data/cross-references.json');
    if (res.ok) {
      state.crossRefsData = await res.json();
    }
  } catch {
    state.crossRefsData = null;
  }
  return state.crossRefsData;
}

function getCrossReferencesForVerse(bookId, chapter, verse) {
  const osis = BOOK_ID_TO_OSIS[Number(bookId)];
  if (!osis || !state.crossRefsData) return [];
  return state.crossRefsData[`${osis}.${Number(chapter)}.${Number(verse)}`] || [];
}

function parseOsisRef(osisRef) {
  const parts = String(osisRef || '').split('.');
  if (parts.length < 3) return null;
  const bookId = OSIS_TO_BOOK_ID[parts[0]];
  const chapter = Number(parts[1]);
  const verse = Number(parts[2]);
  if (!bookId || !chapter || !verse) return null;
  return { book: getBookById(bookId), chapter, verse };
}

function updateCrossRefBackBar() {
  const bar = document.getElementById('crossref-back-bar');
  const label = document.getElementById('crossref-back-label');
  if (!bar) return;
  const last = state.crossRefHistory[state.crossRefHistory.length - 1];
  if (!last) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  if (label) label.textContent = `Desde ${last.label}`;
}

function navigateToCrossReference(targetBookId, targetChapter, targetVerse, originVerse) {
  const originBook = getBookById(state.prefs.book);
  state.crossRefHistory.push({
    book: state.prefs.book,
    chapter: state.prefs.chapter,
    verse: originVerse,
    label: `${originBook.nameEs} ${state.prefs.chapter}:${originVerse}`
  });
  updateCrossRefBackBar();
  goToLocation(targetBookId, targetChapter, targetVerse);
}

async function openVerseActionModal(verseNum, initialTab = 'simple') {
  const { book, chapter, versionA, compareMode, showTranslit, translitStyle } = state.prefs;
  const bookObj = getBookById(book);
  const vA = state.activeChapterA.find((x) => x.verse === verseNum);
  const vB = state.activeChapterB.find((x) => x.verse === verseNum);
  const ref = `${bookObj.nameEs} ${chapter}:${verseNum}`;
  const plainA = vA ? stripStrongAndHtml(vA.text) : '';
  const plainB = vB ? stripStrongAndHtml(vB.text) : '';

  state.selectedVerseAction = {
    book,
    chapter,
    verse: verseNum,
    ref,
    textA: plainA,
    textB: plainB
  };

  el['verse-action-ref'].textContent = `${ref} (${versionA})`;
  const previewEl = el['verse-action-preview'];
  previewEl.innerHTML = '';
  if (plainA && hasHebrew(plainA)) {
    const hebSpan = document.createElement('div');
    hebSpan.className = 'hebrew-text';
    hebSpan.dir = 'rtl';
    hebSpan.lang = 'he';
    hebSpan.textContent = cleanHebrewDisplay(plainA);
    previewEl.appendChild(hebSpan);
    if (showTranslit) {
      const trSpan = document.createElement('div');
      trSpan.className = 'translit-text';
      trSpan.dir = 'ltr';
      trSpan.textContent = transliterateHebrew(plainA, translitStyle);
      previewEl.appendChild(trSpan);
    }
  } else if (plainA && hasGreek(plainA)) {
    const grkSpan = document.createElement('div');
    grkSpan.className = 'greek-text';
    grkSpan.lang = 'el';
    grkSpan.textContent = cleanGreekDisplay(plainA);
    previewEl.appendChild(grkSpan);
    if (showTranslit) {
      const trSpan = document.createElement('div');
      trSpan.className = 'translit-text';
      trSpan.dir = 'ltr';
      trSpan.textContent = transliterateGreek(plainA, translitStyle);
      previewEl.appendChild(trSpan);
    }
  } else {
    previewEl.textContent = plainA;
  }

  el['btn-verse-copy-both'].classList.toggle('hidden', !compareMode || !vB);

  const key = bookmarkKey(book, chapter, verseNum);
  const isSaved = state.bookmarks.has(key);
  el['btn-verse-bookmark'].textContent = isSaved ? '🗑️ Quitar guardado' : '🔖 Guardar';
  updateHighlightPaletteUI(key);

  // Populate 3 contextual tabs: En simple, Palabras clave, Estudio
  const vKey = `${book}:${chapter}:${verseNum}`;
  const note = state.beginnerData?.verseNotes?.[vKey];
  const chapSummary = state.beginnerData?.chapterSummaries?.[`${book}:${chapter}`];

  if (el['verse-simple-body']) {
    if (note?.simple) {
      el['verse-simple-body'].innerHTML = `<p class="verse-simple-text">${escapeHtml(note.simple)}</p>`;
    } else if (chapSummary) {
      el['verse-simple-body'].innerHTML = `<p class="verse-simple-text muted">${escapeHtml(chapSummary)}</p>`;
    } else {
      el['verse-simple-body'].innerHTML = '<p class="verse-simple-text muted">Toca «Palabras clave» para ver términos explicados o «Estudio» para ir al análisis original.</p>';
    }
  }

  if (el['verse-keywords-body']) {
    const normPlain = normalizeText(plainA);
    const glossary = state.beginnerData?.glossary || [];
    const matched = glossary.filter((item) =>
      (item.aliases || [item.term]).some((alias) => {
        const normAlias = normalizeText(alias);
        return new RegExp(`(^|[^a-z0-9])${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(normPlain);
      })
    );
    el['verse-keywords-body'].innerHTML = '';
    if (matched.length > 0) {
      for (const item of matched) {
        const div = document.createElement('div');
        div.className = 'verse-keyword-item';
        div.innerHTML = `<strong>${escapeHtml(item.term)}</strong><p>${escapeHtml(item.simple)}</p>`;
        el['verse-keywords-body'].appendChild(div);
      }
    } else {
      el['verse-keywords-body'].innerHTML = '<p class="muted small">Este versículo usa lenguaje directo. Si deseas profundizar, abre la pestaña «Estudio».</p>';
    }
  }

  if (el['verse-study-refs']) {
    el['verse-study-refs'].innerHTML = '';
    const xrefs = getCrossReferencesForVerse(book, chapter, verseNum);
    if (xrefs.length > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'verse-refs-label';
      lbl.textContent = `Referencias cruzadas (${versionA}):`;
      const list = document.createElement('div');
      list.className = 'xref-preview-list';

      for (const xr of xrefs) {
        const target = parseOsisRef(xr.target);
        if (!target) continue;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'xref-preview-card';
        const targetRefLabel = `${target.book.nameEs} ${target.chapter}:${target.verse}`;
        const typeBadge = xr.type ? `<span class="badge">${escapeHtml(xr.type)}</span>` : '';
        card.innerHTML = `
          <div class="xref-preview-head">
            <strong>${escapeHtml(targetRefLabel)}</strong>
            ${typeBadge}
          </div>
          ${xr.note ? `<div class="xref-preview-note muted small">${escapeHtml(xr.note)}</div>` : ''}
          <div class="xref-preview-text muted small">Cargando texto en RV1960...</div>
        `;
        card.addEventListener('click', () => {
          closeModal('modal-verse');
          navigateToCrossReference(target.book.id, target.chapter, target.verse, verseNum);
        });
        list.appendChild(card);

        const previewVer = ['HEB', 'WLC', 'WLCa', 'DHNT', 'TISCH', 'TR', 'SBLGNT'].includes(versionA)
          ? 'RV1960'
          : versionA;
        getChapter(previewVer, target.book.id, target.chapter)
          .then((ch) => {
            const vFound = ch?.verses?.find((v) => Number(v.verse) === target.verse);
            const txtEl = card.querySelector('.xref-preview-text');
            if (txtEl) {
              txtEl.textContent = vFound
                ? stripStrongAndHtml(vFound.text)
                : 'Texto no disponible sin conexión.';
              txtEl.classList.remove('muted');
            }
          })
          .catch(() => {
            const txtEl = card.querySelector('.xref-preview-text');
            if (txtEl) txtEl.textContent = `Vista previa disponible al conectar o descargar ${previewVer}.`;
          });
      }
      el['verse-study-refs'].append(lbl, list);
    } else if (note?.refs?.length) {
      const lbl = document.createElement('div');
      lbl.className = 'verse-refs-label';
      lbl.textContent = 'Referencias relacionadas:';
      const row = document.createElement('div');
      row.className = 'verse-refs-row';
      for (const refStr of note.refs) {
        const parsed = parseDirectReference(refStr.split('-')[0]);
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'chip';
        chip.textContent = refStr;
        if (parsed) {
          chip.addEventListener('click', () => {
            closeModal('modal-verse');
            navigateToCrossReference(parsed.book.id, parsed.chapter, parsed.verse, verseNum);
          });
        }
        row.appendChild(chip);
      }
      el['verse-study-refs'].append(lbl, row);
    }
  }

  switchVerseSheetTab(initialTab);
  openModal('modal-verse');
}

const HL_LABELS = {
  yellow: '🟡 Amarillo',
  green: '🟢 Verde',
  blue: '🔵 Azul',
  pink: '🩷 Rosa',
  purple: '🟣 Morado',
  orange: '🟠 Naranja',
  teal: '🩵 Turquesa'
};

function renderHighlightsList() {
  const list = document.getElementById('highlights-list');
  if (!list) return;

  document.querySelectorAll('#highlights-filter-row [data-hl-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.hlFilter === state.highlightFilter);
  });

  const entries = Array.from(state.highlights.entries())
    .map(([key, color]) => {
      const [bookStr, chapStr, verseStr] = key.split(':');
      return { key, color, book: Number(bookStr), chapter: Number(chapStr), verse: Number(verseStr) };
    })
    .filter((item) => item.book && item.chapter && item.verse)
    .filter((item) => state.highlightFilter === 'all' || item.color === state.highlightFilter);

  list.innerHTML = '';
  if (!entries.length) {
    list.innerHTML = `<div class="empty-state">No tienes versículos resaltados${state.highlightFilter !== 'all' ? ` en ${HL_LABELS[state.highlightFilter] || state.highlightFilter}` : ''}.</div>`;
    return;
  }

  for (const item of entries) {
    const bObj = getBookById(item.book);
    const refLabel = `${bObj.nameEs} ${item.chapter}:${item.verse}`;
    const card = document.createElement('div');
    card.className = `bookmark-card hl-${item.color}`;
    card.innerHTML = `
      <div class="bookmark-card-head">
        <strong>${escapeHtml(refLabel)}</strong>
        <span class="badge">${escapeHtml(HL_LABELS[item.color] || item.color)}</span>
      </div>
      <p class="bookmark-card-text muted small">Cargando texto...</p>
      <div style="display:flex;gap:6px;margin-top:4px">
        <button type="button" class="chip" data-act="go">📖 Ir al versículo</button>
        <button type="button" class="chip chip-danger" data-act="remove">✕ Quitar</button>
      </div>
    `;

    card.querySelector('[data-act="go"]')?.addEventListener('click', () => {
      goToLocation(item.book, item.chapter, item.verse);
    });
    card.querySelector('[data-act="remove"]')?.addEventListener('click', () => {
      state.highlights.delete(item.key);
      saveHighlights();
      renderHighlightsList();
      renderChapterVerses();
      showToast('Resaltado quitado');
    });

    list.appendChild(card);

    getChapter(state.prefs.versionA || 'RV1960', item.book, item.chapter)
      .then((ch) => {
        const found = ch?.verses?.find((v) => Number(v.verse) === item.verse);
        const txtEl = card.querySelector('.bookmark-card-text');
        if (txtEl) {
          txtEl.textContent = found ? stripStrongAndHtml(found.text) : '';
          txtEl.classList.remove('muted');
        }
      })
      .catch(() => {
        const txtEl = card.querySelector('.bookmark-card-text');
        if (txtEl) txtEl.textContent = '';
      });
  }
}

function updateHighlightPaletteUI(verseKey) {
  const activeColor = state.highlights.get(verseKey) || '';
  document.querySelectorAll('#verse-highlight-palette [data-hl-color]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.hlColor === activeColor);
  });
  document.getElementById('btn-verse-hl-clear')?.classList.toggle('hidden', !activeColor);
}

function setVerseHighlight(color) {
  const sel = state.selectedVerseAction;
  if (!sel) return;
  const key = bookmarkKey(sel.book, sel.chapter, sel.verse);
  const prev = state.highlights.get(key);
  if (!color || prev === color) {
    state.highlights.delete(key);
    showToast('Resaltado quitado');
  } else {
    state.highlights.set(key, color);
    showToast('Versículo resaltado');
  }
  saveHighlights();
  updateHighlightPaletteUI(key);
  renderChapterVerses();
}

function switchVerseSheetTab(tabName) {
  el['verse-sheet-tabs']?.querySelectorAll('[data-verse-tab]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.verseTab === tabName);
  });
  document.getElementById('verse-tab-simple')?.classList.toggle('hidden', tabName !== 'simple');
  document.getElementById('verse-tab-keywords')?.classList.toggle('hidden', tabName !== 'keywords');
  document.getElementById('verse-tab-study')?.classList.toggle('hidden', tabName !== 'study');
}

/* ---------- BLB INTERLINEAR STUDY MODAL ---------- */
async function openInterlinearModal(book, chapter, verse) {
  const bObj = getBookById(book);
  const bNum = Number(book);
  const cNum = Number(chapter);
  const vNum = Number(verse);

  state.interlinearContext = { book: bNum, chapter: cNum, verse: vNum };
  el['interlinear-ref-title'].textContent = `${bObj.nameEs} ${cNum}:${vNum}`;
  el['interlinear-body'].innerHTML = '<div class="loading-box">Cargando análisis interlineal Hebreo/Griego y códigos Strong...</div>';
  openModal('modal-interlinear');

  try {
    const bundle = await getInterlinearVerseBundle(bNum, cNum, vNum);
    state.interlinearBundle = bundle;

    const maxV = Math.max(bundle.totalChapterVerses || 0, state.activeChapterA.length || 0, vNum);
    el['btn-interlinear-prev'].disabled = vNum <= 1;
    el['btn-interlinear-next'].disabled = vNum >= maxV;

    renderInterlinearBody();
  } catch (err) {
    el['interlinear-body'].innerHTML = `<div class="empty-state">No se pudo cargar el estudio interlineal: ${escapeHtml(err.message)}</div>`;
  }
}

function renderInterlinearBody() {
  const ctx = state.interlinearContext;
  const bundle = state.interlinearBundle;
  if (!ctx || !bundle) return;

  const container = el['interlinear-body'];
  container.innerHTML = '';

  const isOT = ctx.book <= 39;
  const activeVerseObj = state.activeChapterA.find((x) => Number(x.verse) === ctx.verse);
  const activePlain = activeVerseObj ? stripStrongAndHtml(activeVerseObj.text) : '';
  const btxPlain = stripStrongAndHtml(bundle.btx3Verse);
  const origPlain = stripStrongAndHtml(bundle.origVerse);

  // 1. Context Header Card (BTX3 primary comparison + active version + original Hebrew/Greek)
  const contextCard = document.createElement('div');
  contextCard.className = 'il-context-card';

  if (btxPlain) {
    const btxDiv = document.createElement('div');
    btxDiv.className = 'il-context-ref-verse';
    const tag = document.createElement('span');
    tag.className = 'version-tag';
    tag.textContent = 'BTX3 · Comparación Principal';
    const txt = document.createElement('div');
    txt.textContent = btxPlain;
    btxDiv.append(tag, txt);
    contextCard.appendChild(btxDiv);
  }

  if (activePlain && state.prefs.versionA !== 'BTX3' && state.prefs.versionA !== bundle.origVersion) {
    const refDiv = document.createElement('div');
    refDiv.className = 'il-context-ref-verse';
    const tag = document.createElement('span');
    tag.className = 'version-tag';
    tag.textContent = state.prefs.versionA;
    const txt = document.createElement('div');
    txt.textContent = activePlain;
    refDiv.append(tag, txt);
    contextCard.appendChild(refDiv);
  }

  if (origPlain) {
    const origDiv = document.createElement('div');
    origDiv.className = 'il-context-original';
    const tag = document.createElement('span');
    tag.className = 'version-tag';
    tag.textContent = isOT ? `${bundle.origVersion} · Texto Masorético` : `${bundle.origVersion} · Griego NT`;

    const origLine = document.createElement('div');
    origLine.className = isOT ? 'hebrew-text' : 'greek-text';
    if (isOT) {
      origLine.dir = 'rtl';
      origLine.lang = 'he';
      origLine.textContent = cleanHebrewDisplay(origPlain);
    } else {
      origLine.lang = 'el';
      origLine.textContent = cleanGreekDisplay(origPlain);
    }

    const trLine = document.createElement('div');
    trLine.className = 'translit-text';
    trLine.textContent = isOT
      ? transliterateHebrew(origPlain, state.prefs.translitStyle)
      : transliterateGreek(origPlain, state.prefs.translitStyle);

    origDiv.append(tag, origLine, trLine);
    contextCard.appendChild(origDiv);
  }

  container.appendChild(contextCard);

  // 2. Word-by-word rows
  const rows = buildInterlinearRows(
    ctx.book,
    bundle.origVerse,
    bundle.btx3Verse,
    bundle.lexiconMap,
    state.prefs.translitStyle
  );

  if (rows.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = navigator.onLine
      ? 'No se encontraron datos interlineales para este versículo.'
      : 'Estás sin conexión y este capítulo aún no está guardado en WLCa/TISCH/BTX3. Descárgalos en Biblioteca para uso offline.';
    container.appendChild(empty);
    return;
  }

  if (state.prefs.interlinearMode === 'table') {
    const wrap = document.createElement('div');
    wrap.className = 'il-table-wrap';
    const table = document.createElement('table');
    table.className = 'il-table';
    table.innerHTML = `<thead><tr><th>${isOT ? 'Hebreo' : 'Griego'}</th><th>Translit.</th><th>Strong</th><th>Significado (Español)</th></tr></thead>`;
    const tbody = document.createElement('tbody');

    for (const r of rows) {
      const tr = document.createElement('tr');
      tr.className = 'il-tr-row';

      const tdOrig = document.createElement('td');
      const origSpan = document.createElement('span');
      origSpan.className = `il-orig-word ${r.lang === 'H' ? 'is-hebrew' : 'is-greek'}`;
      origSpan.textContent = r.original;
      tdOrig.appendChild(origSpan);

      const tdTranslit = document.createElement('td');
      tdTranslit.className = 'il-translit';
      tdTranslit.textContent = r.translit || '—';

      const tdStrong = document.createElement('td');
      if (r.strongs.length > 0) {
        for (const sid of r.strongs) {
          const pill = document.createElement('button');
          pill.type = 'button';
          pill.className = `strong-pill ${sid.startsWith('G') ? 'is-greek' : ''}`;
          pill.textContent = sid;
          pill.addEventListener('click', (e) => {
            e.stopPropagation();
            openStrongLexiconModal(sid, { resetHistory: true });
          });
          tdStrong.appendChild(pill);
        }
      } else {
        tdStrong.textContent = '—';
      }

      const tdGloss = document.createElement('td');
      if (r.esGloss) {
        const esSpan = document.createElement('strong');
        esSpan.textContent = r.esGloss;
        tdGloss.appendChild(esSpan);
      } else {
        tdGloss.textContent = r.shortDef || '—';
      }

      tr.append(tdOrig, tdTranslit, tdStrong, tdGloss);
      if (r.strongs.length > 0) {
        tr.addEventListener('click', () => openStrongLexiconModal(r.strongs[0], { resetHistory: true }));
      }
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    wrap.appendChild(table);
    container.appendChild(wrap);
  } else {
    const list = document.createElement('div');
    list.className = 'il-cards-list';

    for (const r of rows) {
      const card = document.createElement('div');
      card.className = 'il-card';

      const left = document.createElement('div');
      left.className = 'il-card-left';

      const top = document.createElement('div');
      top.className = 'il-card-top';
      const origSpan = document.createElement('span');
      origSpan.className = `il-orig-word ${r.lang === 'H' ? 'is-hebrew' : 'is-greek'}`;
      origSpan.textContent = r.original;
      const trSpan = document.createElement('span');
      trSpan.className = 'il-translit';
      trSpan.textContent = r.translit || '';
      top.append(origSpan, trSpan);

      const gloss = document.createElement('div');
      gloss.className = 'il-gloss';
      if (r.esGloss) {
        const esEl = document.createElement('span');
        esEl.className = 'es-gloss';
        esEl.textContent = r.esGloss;
        gloss.appendChild(esEl);
      } else {
        gloss.textContent = r.shortDef || 'Toca para ver definición';
      }

      left.append(top, gloss);

      const right = document.createElement('div');
      right.className = 'il-card-right';
      for (const sid of r.strongs) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `strong-pill ${sid.startsWith('G') ? 'is-greek' : ''}`;
        pill.textContent = sid;
        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          openStrongLexiconModal(sid, { resetHistory: true });
        });
        right.appendChild(pill);
      }

      card.append(left, right);
      if (r.strongs.length > 0) {
        card.addEventListener('click', () => openStrongLexiconModal(r.strongs[0], { resetHistory: true }));
      }
      list.appendChild(card);
    }

    container.appendChild(list);
  }
}

/* ---------- BLB STRONG'S LEXICON MODAL ---------- */
async function openStrongLexiconModal(rawId, options = {}) {
  const id = normalizeStrongId(rawId);
  if (!id) return;

  if (options.resetHistory) {
    state.strongsHistory = [];
  } else if (state.currentStrongEntry && state.currentStrongEntry.id !== id && !options.isBack) {
    state.strongsHistory.push(state.currentStrongEntry.id);
  }

  pushRecentStrong(id);

  el['btn-strongs-back'].classList.toggle('hidden', state.strongsHistory.length === 0);
  el['strongs-modal-id'].textContent = id;
  el['strongs-modal-lang'].textContent = id.startsWith('H') ? 'Hebreo (AT)' : 'Griego (NT)';
  updateStrongFavButton(id);

  el['strongs-modal-body'].innerHTML = '<div class="loading-box">Consultando Diccionario Strong...</div>';
  openModal('modal-strongs');

  try {
    const entry = await getStrongDefinition(id, true);
    state.currentStrongEntry = entry || { id, lang: id[0], num: Number(id.slice(1)) };
    renderStrongModalBody(entry, id);
  } catch (err) {
    el['strongs-modal-body'].innerHTML = `<div class="empty-state">Error al cargar ${escapeHtml(id)}: ${escapeHtml(err.message)}</div>`;
  }
}

function updateStrongFavButton(id) {
  const isFav = state.favoriteStrongs.has(id);
  el['btn-strongs-fav'].textContent = isFav ? '★' : '☆';
  el['btn-strongs-fav'].style.color = isFav ? 'var(--gold)' : '';
}

function speakPronunciation(entry) {
  if (!('speechSynthesis' in window)) {
    showToast('Tu navegador no soporta audio de pronunciación.');
    return;
  }
  const textToSpeak = entry.pron
    ? entry.pron.replace(/['’-]/g, ' ')
    : entry.xlit || entry.lemma || entry.id;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(textToSpeak);
    utter.rate = 0.85;
    window.speechSynthesis.speak(utter);
  } catch {
    showToast('No se pudo reproducir la pronunciación.');
  }
}

function renderStrongModalBody(entry, requestedId) {
  const body = el['strongs-modal-body'];
  body.innerHTML = '';

  if (!entry) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = `<p>No se encontró la entrada <strong>${escapeHtml(requestedId)}</strong> en caché local.</p>
      <p class="muted small">Conéctate a internet o descarga el Léxico BDB+Thayer en Biblioteca para consultar las 14,000+ entradas offline.</p>`;
    body.appendChild(empty);
    return;
  }

  const isHeb = entry.lang === 'H';
  const onRefClick = (targetId) => openStrongLexiconModal(targetId, { resetHistory: false });

  // 1. Hero Card
  const hero = document.createElement('div');
  hero.className = 'lex-hero-card';

  const heroTop = document.createElement('div');
  heroTop.className = 'lex-hero-top';

  const leftInfo = document.createElement('div');
  const lemmaEl = document.createElement('div');
  lemmaEl.className = `lex-lemma ${isHeb ? 'is-hebrew' : 'is-greek'}`;
  lemmaEl.textContent = entry.lemma || requestedId;

  const metaLine = document.createElement('div');
  metaLine.className = 'lex-meta-line';
  if (entry.xlit) {
    const xlitEl = document.createElement('span');
    xlitEl.innerHTML = `<strong>Transliteración:</strong> <em>${escapeHtml(entry.xlit)}</em>`;
    metaLine.appendChild(xlitEl);
  }
  if (entry.pron) {
    const pronEl = document.createElement('span');
    pronEl.className = 'lex-phonetic';
    pronEl.textContent = `/${entry.pron}/`;
    metaLine.appendChild(pronEl);
  }
  leftInfo.append(lemmaEl, metaLine);

  const speakBtn = document.createElement('button');
  speakBtn.type = 'button';
  speakBtn.className = 'btn-outline-sm';
  speakBtn.textContent = '🔊 Pronunciar';
  speakBtn.addEventListener('click', () => speakPronunciation(entry));

  heroTop.append(leftInfo, speakBtn);
  hero.appendChild(heroTop);

  const badgesRow = document.createElement('div');
  badgesRow.className = 'lex-meta-line';
  if (entry.pos) {
    const posBadge = document.createElement('span');
    posBadge.className = 'badge badge-accent';
    posBadge.textContent = entry.pos;
    badgesRow.appendChild(posBadge);
  }
  if (entry.twotOrTdnt) {
    const twBadge = document.createElement('span');
    twBadge.className = 'badge';
    twBadge.textContent = entry.twotOrTdnt;
    badgesRow.appendChild(twBadge);
  }
  const srcBadge = document.createElement('span');
  srcBadge.className = 'badge';
  srcBadge.textContent =
    entry.source === 'bdbt'
      ? 'BDB / Thayer (BLB)'
      : entry.source === 'openscriptures'
        ? 'Strong (OpenScriptures)'
        : entry.source === 'local'
          ? 'Diccionario Local'
          : 'Inicial Offline';
  badgesRow.appendChild(srcBadge);
  hero.appendChild(badgesRow);
  body.appendChild(hero);

  // 2. Short Definition / Spanish Gloss
  if (entry.esGloss || entry.shortDef) {
    const sec = document.createElement('div');
    sec.className = 'lex-section';
    const title = document.createElement('h4');
    title.className = 'lex-section-title';
    title.textContent = 'Significado Principal';
    sec.appendChild(title);

    if (entry.esGloss) {
      const esP = document.createElement('p');
      esP.className = 'lex-es-highlight';
      esP.textContent = entry.esGloss;
      sec.appendChild(esP);
    }
    if (entry.shortDef) {
      const shP = document.createElement('p');
      shP.className = 'muted small';
      shP.style.margin = '0';
      shP.textContent = `Glosa léxica: ${entry.shortDef}`;
      sec.appendChild(shP);
    }
    body.appendChild(sec);
  }

  // 3. BDB / Thayer Outline of Biblical Usage
  if (entry.outlineHtml) {
    const sec = document.createElement('div');
    sec.className = 'lex-section';
    const title = document.createElement('h4');
    title.className = 'lex-section-title';
    title.textContent = isHeb ? 'Esquema BDB (Brown-Driver-Briggs)' : 'Esquema Léxico de Thayer';
    const content = document.createElement('div');
    content.className = 'bdb-outline';
    content.appendChild(renderSanitizedLexiconHtml(entry.outlineHtml, onRefClick));
    sec.append(title, content);
    body.appendChild(sec);
  }

  // 4. Strong's Concise Definition & Spanish Usages
  if (entry.strongsDef || entry.usosEs) {
    const sec = document.createElement('div');
    sec.className = 'lex-section';
    const title = document.createElement('h4');
    title.className = 'lex-section-title';
    title.textContent = 'Definición de Strong y Usos Bíblicos';
    sec.appendChild(title);

    if (entry.strongsDef) {
      const p = document.createElement('p');
      p.style.margin = '0 0 6px';
      p.appendChild(renderSanitizedLexiconHtml(escapeHtml(entry.strongsDef), onRefClick));
      sec.appendChild(p);
    }
    if (entry.usosEs) {
      const p = document.createElement('p');
      p.className = 'muted small';
      p.style.margin = '0';
      p.innerHTML = `<strong>Usos en español:</strong> ${escapeHtml(entry.usosEs)}`;
      sec.appendChild(p);
    }
    body.appendChild(sec);
  }

  // 5. Etymology / Derivation
  if (entry.derivation) {
    const sec = document.createElement('div');
    sec.className = 'lex-section';
    const title = document.createElement('h4');
    title.className = 'lex-section-title';
    title.textContent = 'Raíz y Etimología';
    const p = document.createElement('p');
    p.style.margin = '0';
    p.appendChild(renderSanitizedLexiconHtml(escapeHtml(entry.derivation), onRefClick));
    sec.append(title, p);
    body.appendChild(sec);
  }

  // 6. BLB Concordance / Verse Occurrences (with selectable Bible version)
  const occSec = document.createElement('div');
  occSec.className = 'lex-section';
  const occHead = document.createElement('div');
  occHead.className = 'occurrences-toolbar';
  const occTitle = document.createElement('h4');
  occTitle.className = 'lex-section-title';
  occTitle.style.margin = '0';
  occTitle.textContent = `Concordancia Bíblica (${entry.id})`;

  const occControls = document.createElement('div');
  occControls.className = 'occurrences-controls';

  const verSelect = document.createElement('select');
  verSelect.className = 'compact-select';
  verSelect.setAttribute('aria-label', 'Versión para concordancia bíblica');

  const isHebEntry = entry.lang === 'H';
  const validVersions = state.versions.filter((v) => {
    const u = v.short_name.toUpperCase();
    if (isHebEntry && ['DHNT', 'TISCH', 'TR', 'SBLGNT', 'NA28', 'NTGT'].includes(u)) return false;
    if (!isHebEntry && ['WLC', 'WLCA', 'WLCC', 'HAC'].includes(u)) return false;
    return true;
  });

  for (const v of validVersions) {
    const opt = document.createElement('option');
    opt.value = v.short_name;
    const isOff = getOfflineMeta(v.short_name) ? ' (Offline)' : '';
    opt.textContent = `${v.short_name}${isOff}`;
    verSelect.appendChild(opt);
  }
  const preferredVer = state.prefs.concordanceVersion || 'RV1960';
  verSelect.value = validVersions.some((v) => v.short_name === preferredVer) ? preferredVer : 'RV1960';

  const occBtn = document.createElement('button');
  occBtn.type = 'button';
  occBtn.className = 'btn-outline-sm';
  occBtn.textContent = '🔎 Buscar';
  occControls.append(verSelect, occBtn);
  occHead.append(occTitle, occControls);

  const occList = document.createElement('div');
  occList.className = 'occurrences-list';
  const occStatus = document.createElement('div');
  occStatus.className = 'muted small';
  occStatus.textContent = 'Elige una versión y toca "Buscar" para ver todas las ocurrencias de esta raíz.';

  const loadOccurrences = async () => {
    const selectedVer = verSelect.value || 'RV1960';
    const selectedMeta = state.versions.find((v) => v.short_name === selectedVer) || null;
    occBtn.disabled = true;
    occBtn.textContent = 'Buscando...';
    occStatus.textContent = `Buscando ocurrencias en ${selectedVer}...`;
    occList.innerHTML = '';
    try {
      const res = await findStrongOccurrences(entry.id, entry, selectedVer, selectedMeta);
      if (res.refs.length === 0) {
        occStatus.textContent =
          `No se encontraron ocurrencias para ${selectedVer} en caché. Descarga ${selectedVer}, WLCa o TISCH en Biblioteca para concordancia offline completa.`;
      } else {
        const modeTxt = res.mode === 'offline-full' ? 'concordancia offline completa' : `caché y búsqueda en ${selectedVer}`;
        occStatus.textContent = `${res.refs.length} versículos encontrados (${modeTxt}):`;
        const expectedNum = entry.id.slice(1);
        const expectedLang = entry.id[0];
        const wordHighlightRe = new RegExp(`([^\\s<]+)<S>\\s*(?:${expectedLang})?0*${expectedNum}\\s*<\\/S>`, 'gi');

        for (const item of res.refs) {
          const b = getBookById(item.book);
          const card = document.createElement('div');
          card.className = 'occurrence-card';
          const targetLabel = item.targetTranslation || selectedVer;

          const refEl = document.createElement('div');
          refEl.className = 'occurrence-ref';
          refEl.textContent =
            item.targetText && targetLabel !== item.translation
              ? `${b.nameEs} ${item.chapter}:${item.verse} (${targetLabel} + ${item.translation})`
              : `${b.nameEs} ${item.chapter}:${item.verse} (${item.targetText ? targetLabel : item.translation})`;

          if (item.targetText) {
            const targetEl = document.createElement('div');
            targetEl.className = 'occurrence-text';
            targetEl.style.marginBottom = '4px';
            if (hasHebrew(item.targetText)) {
              targetEl.classList.add('hebrew-text');
              targetEl.dir = 'rtl';
              targetEl.textContent = cleanHebrewDisplay(item.targetText);
            } else if (hasGreek(item.targetText)) {
              targetEl.classList.add('greek-text');
              targetEl.textContent = cleanGreekDisplay(item.targetText);
            } else {
              targetEl.textContent = item.targetText;
            }
            card.append(refEl, targetEl);
          } else {
            card.appendChild(refEl);
          }

          if (!item.targetText || targetLabel !== item.translation) {
            const txtEl = document.createElement('div');
            txtEl.className = 'occurrence-text muted small';
            const markedHtml = escapeHtml(
              item.text.replace(wordHighlightRe, '[[MARK]]$1[[/MARK]]')
            );
            const cleanMarked = stripStrongAndHtml(
              markedHtml
                .replace(/&lt;S&gt;.*?&lt;\/S&gt;/gi, '')
                .replace(/&lt;sup&gt;.*?&lt;\/sup&gt;/gi, '')
            ).replace(/\[\[MARK\]\](.*?)\[\[\/MARK\]\]/g, '<mark>$1</mark>');

            if (hasHebrew(cleanMarked)) {
              txtEl.classList.add('hebrew-text');
              txtEl.dir = 'rtl';
            }
            txtEl.innerHTML = cleanMarked;
            card.appendChild(txtEl);
          }

          card.addEventListener('click', () => {
            if (state.prefs.versionA !== selectedVer) {
              state.prefs.versionA = selectedVer;
              savePrefs();
            }
            closeModal('modal-strongs');
            closeModal('modal-interlinear');
            closeModal('modal-verse');
            goToLocation(item.book, item.chapter, item.verse);
          });
          occList.appendChild(card);
        }
      }
    } catch (err) {
      occStatus.textContent = `Error al buscar ocurrencias: ${err.message}`;
    } finally {
      occBtn.disabled = false;
      occBtn.textContent = 'Actualizar';
    }
  };

  verSelect.addEventListener('change', () => {
    state.prefs.concordanceVersion = verSelect.value;
    savePrefs();
    loadOccurrences();
  });
  occBtn.addEventListener('click', loadOccurrences);
  occSec.append(occHead, occStatus, occList);
  body.appendChild(occSec);

  // Auto-load occurrences cleanly
  loadOccurrences();
}

/* ---------- LEXICON VIEW (SEARCH & BROWSE) ---------- */
async function runLexiconSearch() {
  const input = el['lexicon-search-input'];
  const statusEl = el['lexicon-search-status'];
  const listEl = el['lexicon-results'];
  if (!listEl) return;

  const query = (input?.value || '').trim();
  const filter = state.lexiconLangFilter || 'ALL';

  listEl.innerHTML = '<div class="loading-box">Buscando en Diccionario Strong...</div>';

  if (filter === 'FAV') {
    const favIds = Array.from(state.favoriteStrongs);
    if (favIds.length === 0) {
      statusEl.textContent = '0 raíces guardadas.';
      listEl.innerHTML = '<div class="empty-state">Toca la estrella ☆ en cualquier palabra Strong para guardarla aquí.</div>';
      return;
    }
    const entries = await Promise.all(favIds.map((id) => getStrongDefinition(id, false)));
    const valid = entries.filter(Boolean);
    statusEl.textContent = `${valid.length} raíces guardadas en favoritos.`;
    renderLexiconCards(valid, listEl);
    return;
  }

  try {
    const { results, source } = await searchStrongDictionary(query, filter);
    statusEl.textContent = query
      ? `${results.length} resultados para "${query}" (${source === 'offline' ? 'offline' : 'en línea + caché'}).`
      : `Mostrando ${results.length} entradas léxicas (${source === 'offline' ? 'disponibles localmente' : 'caché'}).`;
    renderLexiconCards(results, listEl);
  } catch (err) {
    statusEl.textContent = `Error al buscar: ${err.message}`;
    listEl.innerHTML = '';
  }
}

function renderLexiconCards(entries, container) {
  container.innerHTML = '';
  if (!entries.length) {
    container.innerHTML = '<div class="empty-state">No se encontraron términos con ese criterio. Prueba buscar por código (ej. H7462, G25) o palabra en español (pastor, gracia, paz).</div>';
    return;
  }

  const frag = document.createDocumentFragment();
  for (const e of entries) {
    const card = document.createElement('div');
    card.className = 'lex-card';

    const main = document.createElement('div');
    main.className = 'lex-card-main';

    const top = document.createElement('div');
    top.className = 'lex-card-top';

    const badge = document.createElement('span');
    badge.className = `strong-pill ${e.lang === 'G' ? 'is-greek' : ''}`;
    badge.textContent = e.id;

    const lemma = document.createElement('span');
    lemma.className = `lex-card-lemma ${e.lang === 'H' ? 'is-hebrew' : 'is-greek'}`;
    lemma.textContent = e.lemma || e.id;

    const xlit = document.createElement('span');
    xlit.className = 'il-translit';
    xlit.textContent = e.xlit || '';

    top.append(badge, lemma, xlit);

    const def = document.createElement('div');
    def.className = 'lex-card-def';
    def.textContent = e.esGloss || e.shortDef || stripStrongAndHtml(e.strongsDef || '').slice(0, 120);

    main.append(top, def);

    const arrow = document.createElement('span');
    arrow.className = 'muted';
    arrow.textContent = '›';

    card.append(main, arrow);
    card.addEventListener('click', () => openStrongLexiconModal(e.id, { resetHistory: true }));
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

/* ---------- SEARCH VIEW ---------- */
function renderSearchExplorer() {
  const explorer = el['search-books-explorer'];
  if (!explorer) return;

  const rawQuery = el['search-input'].value.trim();
  const refMatch = rawQuery.match(/^([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+?)(?:\s+(\d+)(?:[:.]\d+)?)?$/);
  const bookQuery = refMatch ? normalizeText(refMatch[1]) : normalizeText(rawQuery);
  const typedChapter = refMatch && refMatch[2] ? Number(refMatch[2]) : null;

  const matchingBooks = BIBLE_BOOKS.filter((b) => {
    if (state.searchTestament !== 'ALL' && b.testament !== state.searchTestament) return false;
    if (!bookQuery) return true;
    return (
      normalizeText(b.nameEs).includes(bookQuery) ||
      normalizeText(b.nameEn).includes(bookQuery) ||
      normalizeText(b.abbr).includes(bookQuery)
    );
  });

  if (rawQuery && matchingBooks.length === 0) {
    explorer.classList.add('hidden');
    return;
  }
  explorer.classList.remove('hidden');

  if (!matchingBooks.some((b) => b.id === state.searchSelectedBookId)) {
    state.searchSelectedBookId = matchingBooks[0].id;
  }

  el['search-books-count'].textContent = `${matchingBooks.length} libros`;

  const optionsEl = el['search-books-options'];
  optionsEl.innerHTML = '';
  const booksFrag = document.createDocumentFragment();
  for (const b of matchingBooks) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `search-book-pill ${b.id === state.searchSelectedBookId ? 'active' : ''}`;

    const nameSpan = document.createElement('span');
    nameSpan.textContent = b.nameEs;
    const countSpan = document.createElement('span');
    countSpan.className = 'pill-count';
    countSpan.textContent = String(b.chapters);

    pill.append(nameSpan, countSpan);
    pill.addEventListener('click', () => {
      state.searchSelectedBookId = b.id;
      renderSearchExplorer();
    });
    booksFrag.appendChild(pill);
  }
  optionsEl.appendChild(booksFrag);

  const selectedBook = getBookById(state.searchSelectedBookId);
  el['search-selected-book-label'].textContent = `Capítulos de ${selectedBook.nameEs}`;
  el['search-chapters-count'].textContent = `${selectedBook.chapters} cap.`;

  const circlesEl = el['search-chapters-circles'];
  circlesEl.innerHTML = '';
  const chapFrag = document.createDocumentFragment();
  for (let c = 1; c <= selectedBook.chapters; c++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const isCurrent =
      (typedChapter && typedChapter === c) ||
      (!typedChapter && selectedBook.id === state.prefs.book && c === state.prefs.chapter);
    btn.className = `chap-circle-btn ${isCurrent ? 'current' : ''}`;
    btn.textContent = String(c);
    btn.setAttribute('aria-label', `${selectedBook.nameEs} capítulo ${c}`);
    btn.addEventListener('click', () => {
      goToLocation(selectedBook.id, c);
    });
    chapFrag.appendChild(btn);
  }
  circlesEl.appendChild(chapFrag);
}

function renderSearchVersionSelect() {
  const select = el['search-version-select'];
  const prev = select.value || state.prefs.versionA;
  select.innerHTML = '';
  for (const v of state.versions) {
    const opt = document.createElement('option');
    opt.value = v.short_name;
    const isOff = getOfflineMeta(v.short_name) ? ' (Offline)' : '';
    opt.textContent = `${v.short_name} — ${v.full_name}${isOff}`;
    select.appendChild(opt);
  }
  select.value = state.versions.some((v) => v.short_name === prev) ? prev : state.prefs.versionA;
}

function parseDirectReference(query) {
  const match = query.trim().match(/^([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s+(\d+)(?:[:.\s]+(\d+))?$/);
  if (!match) return null;
  const bookTerm = normalizeText(match[1].replace(/\s+/g, ''));
  const chap = Number(match[2]);
  const verse = match[3] ? Number(match[3]) : null;
  const found = BIBLE_BOOKS.find((b) => {
    const es = normalizeText(b.nameEs).replace(/\s+/g, '');
    const en = normalizeText(b.nameEn).replace(/\s+/g, '');
    const ab = normalizeText(b.abbr).replace(/\s+/g, '');
    return es.startsWith(bookTerm) || en.startsWith(bookTerm) || ab === bookTerm;
  });
  if (!found || chap < 1 || chap > found.chapters) return null;
  return { book: found, chapter: chap, verse };
}

function findBeginnerTopicMatches(query) {
  const topics = state.beginnerData?.searchTopics || [];
  if (!topics.length) return [];
  const normQ = normalizeText(query);
  const words = normQ.split(/\s+/).filter((w) => w.length >= 3);
  if (!words.length) return [];

  return topics.filter((t) => {
    const haystack = normalizeText(`${t.title} ${(t.keywords || []).join(' ')}`);
    return words.some((w) => haystack.includes(w));
  });
}

function buildHighlightedSnippet(text, query) {
  const safeText = escapeHtml(text);
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 2)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return safeText;
  const regex = new RegExp(`(${terms.join('|')})`, 'gi');
  return safeText.replace(regex, '<mark>$1</mark>');
}

async function handleSearchSubmit(event) {
  event.preventDefault();
  const query = el['search-input'].value.trim();
  if (!query) return;

  // Allow direct Strong's lookup from Bible search too (e.g. "H7462" or "G25")
  if (/^[HG]\d{1,5}$/i.test(query)) {
    openStrongLexiconModal(query, { resetHistory: true });
    return;
  }

  const version = el['search-version-select'].value || state.prefs.versionA;
  const exactWord = el['search-exact-word'].checked;

  el['search-status'].textContent = 'Buscando...';
  el['search-results'].innerHTML = '';

  const directRef = parseDirectReference(query);
  if (directRef) {
    const jumpCard = document.createElement('div');
    jumpCard.className = 'search-result-card';
    const refTitle = document.createElement('div');
    refTitle.className = 'search-result-ref';
    refTitle.textContent = `Ir directamente a ${directRef.book.nameEs} ${directRef.chapter}${directRef.verse ? `:${directRef.verse}` : ''
      } →`;
    const sub = document.createElement('p');
    sub.className = 'muted small';
    sub.textContent = 'Toca para abrir este pasaje en el lector.';
    jumpCard.append(refTitle, sub);
    jumpCard.addEventListener('click', () => {
      goToLocation(directRef.book.id, directRef.chapter, directRef.verse);
    });
    el['search-results'].appendChild(jumpCard);
  }

  await Promise.all([loadBeginnerData(), loadCrossReferencesData(), loadBookIntrosData()]);
  const topicMatches = findBeginnerTopicMatches(query);
  let topicVerseCount = 0;

  if (topicMatches.length > 0) {
    const resolvedTopics = await Promise.all(
      topicMatches.map(async (topic) => {
        const filteredRefs = (topic.refs || []).filter((r) => {
          if (state.searchTestament === 'AT') return Number(r.book) <= 39;
          if (state.searchTestament === 'NT') return Number(r.book) >= 40;
          return true;
        });
        const items = await Promise.all(
          filteredRefs.map(async (r) => {
            try {
              const ch = await getChapter(version, r.book, r.chapter);
              const foundV = ch?.verses?.find((v) => Number(v.verse) === Number(r.verse));
              if (foundV) {
                return { ...r, text: stripStrongAndHtml(foundV.text), fromVersion: true };
              }
            } catch {
              // fallback to preview
            }
            return { ...r, text: r.preview || '', fromVersion: false };
          })
        );
        return { topic, items };
      })
    );

    for (const { topic, items } of resolvedTopics) {
      if (!items.length) continue;
      const groupCard = document.createElement('div');
      groupCard.className = 'search-result-card search-topic-card';
      const head = document.createElement('div');
      head.className = 'search-result-ref';
      head.textContent = `💡 Tema relacionado: ${topic.title}`;
      groupCard.appendChild(head);

      for (const item of items) {
        topicVerseCount++;
        const itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        itemBtn.className = 'search-topic-ref-btn';
        const verTag = item.fromVersion ? ` (${version})` : '';
        itemBtn.innerHTML = `<strong>${escapeHtml(item.ref)}${escapeHtml(verTag)}</strong> — <span>${escapeHtml(item.text)}</span>`;
        itemBtn.addEventListener('click', () => {
          goToLocation(item.book, item.chapter, item.verse);
        });
        groupCard.appendChild(itemBtn);
      }
      el['search-results'].appendChild(groupCard);
    }
  }

  try {
    const { results, mode, total } = await searchBible(version, query, state.searchTestament, {
      matchWhole: exactWord
    });

    const modeLabel =
      mode === 'offline-full'
        ? 'búsqueda offline completa'
        : mode === 'online'
          ? 'búsqueda en línea'
          : 'búsqueda en capítulos guardados';

    const topicPrefix = topicVerseCount > 0 ? `${topicVerseCount} versículos por tema + ` : '';
    el['search-status'].textContent = `${topicPrefix}${results.length} coincidencias de texto${total > results.length ? ` de ${total}` : ''
      } en ${version} (${modeLabel}).`;

    if (results.length === 0 && !directRef && topicVerseCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = `No se encontraron versículos con "${query}" en ${version}.`;
      el['search-results'].appendChild(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (const r of results) {
      const b = getBookById(r.book);
      const card = document.createElement('div');
      card.className = 'search-result-card';

      const refEl = document.createElement('div');
      refEl.className = 'search-result-ref';
      refEl.textContent = `${b.nameEs} ${r.chapter}:${r.verse} (${r.translation})`;

      const textEl = document.createElement('p');
      textEl.className = 'search-result-text';
      if (hasHebrew(r.text)) {
        textEl.classList.add('hebrew-text');
        textEl.dir = 'rtl';
        textEl.lang = 'he';
        textEl.innerHTML = buildHighlightedSnippet(cleanHebrewDisplay(r.text), query);
        card.append(refEl, textEl);
        if (state.prefs.showTranslit) {
          const trEl = document.createElement('p');
          trEl.className = 'translit-text';
          trEl.dir = 'ltr';
          trEl.innerHTML = buildHighlightedSnippet(
            transliterateHebrew(r.text, state.prefs.translitStyle),
            query
          );
          card.appendChild(trEl);
        }
      } else if (hasGreek(r.text)) {
        textEl.classList.add('greek-text');
        textEl.lang = 'el';
        textEl.innerHTML = buildHighlightedSnippet(cleanGreekDisplay(r.text), query);
        card.append(refEl, textEl);
        if (state.prefs.showTranslit) {
          const trEl = document.createElement('p');
          trEl.className = 'translit-text';
          trEl.dir = 'ltr';
          trEl.innerHTML = buildHighlightedSnippet(
            transliterateGreek(r.text, state.prefs.translitStyle),
            query
          );
          card.appendChild(trEl);
        }
      } else {
        textEl.innerHTML = buildHighlightedSnippet(r.text, query);
        card.append(refEl, textEl);
      }

      card.addEventListener('click', () => {
        if (state.prefs.versionA !== r.translation) {
          state.prefs.versionA = r.translation;
          savePrefs();
        }
        goToLocation(r.book, r.chapter, r.verse);
      });
      frag.appendChild(card);
    }
    el['search-results'].appendChild(frag);
  } catch (err) {
    el['search-status'].textContent = `Error al buscar: ${err.message}`;
  }
}

/* ---------- LIBRARY / OFFLINE DOWNLOADS ---------- */
function renderVersionsManager() {
  const container = el['versions-manager-list'];
  if (!container) return;
  container.innerHTML = '';

  const filter = state.libraryLangFilter;
  const filtered = state.versions.filter((v) => matchesLangFilter(v, filter));

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent =
      filter === 'offline'
        ? 'Aún no has descargado ninguna Biblia completa para usar sin internet.'
        : 'No hay versiones en este filtro. Pulsa "Ver +100 versiones" para cargar el catálogo.';
    container.appendChild(empty);
    return;
  }

  for (const v of filtered) {
    const row = document.createElement('div');
    row.className = 'version-item';

    const info = document.createElement('div');
    info.className = 'version-item-info';

    const title = document.createElement('div');
    title.className = 'version-item-title';
    const nameEl = document.createElement('span');
    nameEl.textContent = v.short_name;
    title.appendChild(nameEl);

    const offlineMeta = getOfflineMeta(v.short_name);
    if (offlineMeta) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-ok';
      badge.textContent = `Offline (${offlineMeta.count.toLocaleString()} vers.)`;
      title.appendChild(badge);
    } else if (isStrongCapableVersion(v.short_name, [v])) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-accent';
      badge.textContent = 'Códigos Strong';
      title.appendChild(badge);
    } else if (v.freeOffline) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = 'Dominio público';
      title.appendChild(badge);
    }

    const sub = document.createElement('div');
    sub.className = 'version-item-sub';
    sub.textContent = v.full_name;
    info.append(title, sub);

    const progressWrap = document.createElement('div');
    progressWrap.className = 'progress-bar-wrap hidden';
    const progressFill = document.createElement('div');
    progressFill.className = 'progress-bar-fill';
    progressWrap.appendChild(progressFill);
    info.appendChild(progressWrap);

    const actionWrap = document.createElement('div');
    if (offlineMeta) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-outline-sm';
      delBtn.textContent = 'Eliminar';
      delBtn.addEventListener('click', async () => {
        if (v.short_name === 'HEB') {
          await deleteFullTranslation('WLC');
          await deleteFullTranslation('DHNT');
        } else {
          await deleteFullTranslation(v.short_name);
        }
        await refreshOfflineAndBookmarks();
        showToast(`${v.short_name} eliminada del almacenamiento offline.`);
      });
      actionWrap.appendChild(delBtn);
    } else {
      const dlBtn = document.createElement('button');
      dlBtn.type = 'button';
      dlBtn.className = 'btn-outline-sm';
      dlBtn.textContent = state.downloadingSet.has(v.short_name) ? 'Descargando...' : 'Descargar';
      dlBtn.disabled = state.downloadingSet.has(v.short_name);
      dlBtn.addEventListener('click', async () => {
        if (!navigator.onLine) {
          showToast('Necesitas internet para descargar la versión.');
          return;
        }
        state.downloadingSet.add(v.short_name);
        dlBtn.disabled = true;
        dlBtn.textContent = '0%';
        progressWrap.classList.remove('hidden');
        try {
          const count = await downloadTranslationOffline(v, (pct, msg) => {
            progressFill.style.width = `${pct}%`;
            dlBtn.textContent = `${pct}%`;
            sub.textContent = msg;
          });
          await refreshOfflineAndBookmarks();
          showToast(`${v.short_name} descargada (${count.toLocaleString()} versículos offline).`);
        } catch (err) {
          showToast(`Error al descargar ${v.short_name}: ${err.message}`);
          progressWrap.classList.add('hidden');
          dlBtn.disabled = false;
          dlBtn.textContent = 'Reintentar';
          sub.textContent = v.full_name;
        } finally {
          state.downloadingSet.delete(v.short_name);
        }
      });
      actionWrap.appendChild(dlBtn);
    }

    row.append(info, actionWrap);
    container.appendChild(row);
  }
}

function renderBookmarksList() {
  const container = el['bookmarks-list'];
  if (!container) return;
  container.innerHTML = '';

  const items = Array.from(state.bookmarks.values());
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Toca cualquier versículo mientras lees para guardarlo aquí.';
    container.appendChild(empty);
    return;
  }

  for (const bm of items) {
    const b = getBookById(bm.book);
    const plain = stripStrongAndHtml(bm.text);
    const card = document.createElement('div');
    card.className = 'bookmark-card';

    const top = document.createElement('div');
    top.className = 'bookmark-top';

    const refBtn = document.createElement('span');
    refBtn.className = 'bookmark-ref';
    refBtn.textContent = `${b.nameEs} ${bm.chapter}:${bm.verse} (${bm.translation})`;
    refBtn.addEventListener('click', () => {
      state.prefs.versionA = bm.translation;
      savePrefs();
      goToLocation(bm.book, bm.chapter, bm.verse);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-outline-sm';
    delBtn.textContent = 'Quitar';
    delBtn.addEventListener('click', async () => {
      await removeBookmark(bm.key);
      await refreshOfflineAndBookmarks();
      renderChapterVerses();
    });

    const txt = document.createElement('div');
    txt.className = 'bookmark-text';
    if (hasHebrew(plain)) {
      const hebEl = document.createElement('div');
      hebEl.className = 'hebrew-text';
      hebEl.dir = 'rtl';
      hebEl.lang = 'he';
      hebEl.textContent = cleanHebrewDisplay(plain);
      txt.appendChild(hebEl);
      if (state.prefs.showTranslit) {
        const trEl = document.createElement('div');
        trEl.className = 'translit-text';
        trEl.dir = 'ltr';
        trEl.textContent = transliterateHebrew(plain, state.prefs.translitStyle);
        txt.appendChild(trEl);
      }
    } else if (hasGreek(plain)) {
      const grkEl = document.createElement('div');
      grkEl.className = 'greek-text';
      grkEl.lang = 'el';
      grkEl.textContent = cleanGreekDisplay(plain);
      txt.appendChild(grkEl);
      if (state.prefs.showTranslit) {
        const trEl = document.createElement('div');
        trEl.className = 'translit-text';
        trEl.dir = 'ltr';
        trEl.textContent = transliterateGreek(plain, state.prefs.translitStyle);
        txt.appendChild(trEl);
      }
    } else {
      txt.textContent = plain;
    }
    txt.addEventListener('click', () => goToLocation(bm.book, bm.chapter, bm.verse));

    top.append(refBtn, delBtn);
    card.append(top, txt);
    container.appendChild(card);
  }
}

/* ---------- EVENTS & TOUCH GESTURES ---------- */
function bindEvents() {
  // Bottom Nav
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Home / Portada quick actions
  document.getElementById('btn-home-continue')?.addEventListener('click', () => switchView('read'));
  document.getElementById('btn-home-bible')?.addEventListener('click', () => switchView('read'));
  document.getElementById('btn-home-lexicon')?.addEventListener('click', () => switchView('lexicon'));
  document.getElementById('btn-home-search')?.addEventListener('click', () => switchView('search'));
  document.getElementById('btn-home-library')?.addEventListener('click', () => switchView('library'));
  document.getElementById('btn-home-teachings')?.addEventListener('click', () => switchView('teachings'));
  document.getElementById('btn-home-prayers')?.addEventListener('click', () => {
    switchPrayerTab('list');
    switchView('prayers');
  });
  document.getElementById('btn-teachings-back-home')?.addEventListener('click', () => switchView('home'));
  document.getElementById('btn-prayers-back-home')?.addEventListener('click', () => switchView('home'));
  document.getElementById('btn-teaching-read-verse')?.addEventListener('click', () => {
    const t = state.selectedTeaching;
    if (t && t.book && t.chapter) {
      closeModal('modal-teaching');
      goToLocation(t.book, t.chapter, t.verse || null);
    }
  });
  document.getElementById('btn-teaching-delete')?.addEventListener('click', async () => {
    const t = state.selectedTeaching;
    if (!t || !t.isRemote) return;
    if (!confirm(`¿Eliminar la enseñanza "${t.title}"?`)) return;
    try {
      await deleteRemoteTeaching(t.id);
      state.remoteTeachings = (state.remoteTeachings || []).filter((x) => x.id !== t.id);
      closeModal('modal-teaching');
      renderTeachingsView();
      showToast('Enseñanza eliminada');
    } catch (err) {
      showToast(err.message || 'No se pudo eliminar');
    }
  });
  document.getElementById('btn-teaching-create-prayer')?.addEventListener('click', () => {
    const t = state.selectedTeaching;
    closeModal('modal-teaching');
    if (t && devotionalApi?.setTeachingDraft) {
      devotionalApi.setTeachingDraft(t);
    }
    switchPrayerTab('create');
    switchView('prayers');
  });
  document.getElementById('prayers-view-tabs')?.querySelectorAll('[data-prayer-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchPrayerTab(btn.dataset.prayerTab));
  });
  document.getElementById('prayers-filter-tabs')?.querySelectorAll('[data-prayer-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prayerFilter = btn.dataset.prayerFilter;
      renderPrayersList();
    });
  });
  document.querySelectorAll('[data-prayer-tpl]').forEach((btn) => {
    btn.addEventListener('click', () => applyPrayerTemplate(btn.dataset.prayerTpl));
  });
  document.getElementById('prayer-form')?.addEventListener('submit', handlePrayerSubmit);
  document.getElementById('btn-prayer-cancel')?.addEventListener('click', () => {
    resetPrayerForm();
    switchPrayerTab('list');
  });
  document.getElementById('btn-home-read-daily')?.addEventListener('click', () => {
    const dv = state.remoteDailyVerse
      ? {
          book: state.remoteDailyVerse.book,
          chapter: state.remoteDailyVerse.chapter,
          verse: state.remoteDailyVerse.verse
        }
      : getDailyVerse();
    goToLocation(dv.book, dv.chapter, dv.verse);
  });

  // Top bar
  document.getElementById('btn-top-auth')?.addEventListener('click', async () => {
    openModal('modal-auth');
    try {
      const { user, profile } = await getCurrentUserAndProfile();
      state.currentUser = user;
      state.currentProfile = profile;
      updateAuthUI();
    } catch {
      // ignore offline
    }
  });
  document.getElementById('btn-toggle-auth-pass')?.addEventListener('click', () => {
    const inp = document.getElementById('auth-password');
    const btn = document.getElementById('btn-toggle-auth-pass');
    if (!inp || !btn) return;
    const isPass = inp.type === 'password';
    inp.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? '🙈' : '👁️';
    btn.title = isPass ? 'Ocultar contraseña' : 'Mostrar contraseña';
  });
  document.getElementById('btn-auth-google')?.addEventListener('click', async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      showToast(err.message || 'Error al conectar con Google');
    }
  });
  document.getElementById('auth-mode-tabs')?.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.authMode = btn.dataset.authMode;
      document.getElementById('auth-mode-tabs')?.querySelectorAll('[data-auth-mode]').forEach((b) => {
        b.classList.toggle('active', b.dataset.authMode === state.authMode);
      });
      document.getElementById('auth-name-field')?.classList.toggle('hidden', state.authMode !== 'register');
      const submitBtn = document.getElementById('btn-auth-submit');
      if (submitBtn) submitBtn.textContent = state.authMode === 'register' ? 'Crear cuenta' : 'Entrar';
    });
  });
  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const nombre = document.getElementById('auth-name')?.value.trim() || '';
    try {
      if (state.authMode === 'register') {
        await signUpWithEmail(email, password, nombre || email.split('@')[0]);
        showToast('Cuenta creada. Revisa tu correo si pide confirmación.');
      } else {
        await signInWithEmail(email, password);
        showToast('Sesión iniciada');
      }
      closeModal('modal-auth');
    } catch (err) {
      showToast(err.message || 'Error de autenticación');
    }
  });
  document.getElementById('btn-auth-logout')?.addEventListener('click', async () => {
    await signOutUser();
    state.currentUser = null;
    state.currentProfile = null;
    updateAuthUI();
    closeModal('modal-auth');
    showToast('Sesión cerrada');
  });

  // Apostle Panel
  document.getElementById('btn-open-apostle-verse')?.addEventListener('click', () => {
    document.getElementById('apostle-modal-title').textContent = 'Publicar Versículo del Día';
    document.getElementById('apostle-verse-form')?.classList.remove('hidden');
    document.getElementById('apostle-teaching-form')?.classList.add('hidden');
    openModal('modal-apostle');
  });
  document.getElementById('btn-open-apostle-teaching')?.addEventListener('click', () => {
    document.getElementById('apostle-modal-title').textContent = 'Publicar Enseñanza';
    document.getElementById('apostle-verse-form')?.classList.add('hidden');
    document.getElementById('apostle-teaching-form')?.classList.remove('hidden');
    openModal('modal-apostle');
  });
  document.getElementById('apostle-verse-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const refRaw = document.getElementById('apostle-verse-ref').value.trim();
    const msg = document.getElementById('apostle-verse-msg').value.trim();
    const parsed = parseDirectReference(refRaw);
    if (!parsed || !parsed.verse) {
      showToast('Escribe una cita completa (ej. Filipenses 4:13)');
      return;
    }
    try {
      const ch = await getChapter(state.prefs.versionA || 'RV1960', parsed.book.id, parsed.chapter);
      const vObj = ch?.verses?.find((v) => Number(v.verse) === parsed.verse);
      const saved = await publishDailyVerse({
        cita: `${parsed.book.nameEs} ${parsed.chapter}:${parsed.verse}`,
        texto: vObj ? stripStrongAndHtml(vObj.text) : refRaw,
        book: parsed.book.id,
        chapter: parsed.chapter,
        verse: parsed.verse,
        mensaje_pastoral: msg,
        autor_id: state.currentUser.id,
        autor_nombre: state.currentProfile?.nombre || 'Apóstol'
      });
      state.remoteDailyVerse = saved;
      renderHomeView();
      closeModal('modal-apostle');
      showToast('Versículo del día publicado');
    } catch (err) {
      showToast(err.message || 'No se pudo publicar');
    }
  });
  document.getElementById('apostle-teaching-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cat = document.getElementById('apostle-t-cat').value;
    const titulo = document.getElementById('apostle-t-title').value.trim();
    const refRaw = document.getElementById('apostle-t-ref').value.trim();
    const cuerpo = document.getElementById('apostle-t-body').value.trim();
    const parsed = refRaw ? parseDirectReference(refRaw) : null;
    try {
      const saved = await publishTeaching({
        categoria: cat,
        titulo,
        resumen: cuerpo.slice(0, 120),
        cuerpo,
        cita: parsed ? `${parsed.book.nameEs} ${parsed.chapter}${parsed.verse ? `:${parsed.verse}` : ''}` : refRaw,
        book: parsed?.book?.id || null,
        chapter: parsed?.chapter || null,
        verse: parsed?.verse || null,
        autor_id: state.currentUser.id,
        autor_nombre: state.currentProfile?.nombre || 'Apóstol'
      });
      state.remoteTeachings = [saved, ...(state.remoteTeachings || [])];
      closeModal('modal-apostle');
      showToast('Enseñanza publicada para la iglesia');
    } catch (err) {
      showToast(err.message || 'No se pudo publicar');
    }
  });

  document.getElementById('btn-top-home')?.addEventListener('click', () => switchView('home'));
  el['btn-book-picker'].addEventListener('click', openBookPicker);
  el['btn-version-a'].addEventListener('click', () => openVersionPicker('A'));
  el['btn-version-b'].addEventListener('click', () => openVersionPicker('B'));
  el['btn-compare-toggle'].addEventListener('click', () => {
    state.prefs.compareMode = !state.prefs.compareMode;
    savePrefs();
    applyAppearance();
    loadCurrentChapter();
  });
  document.getElementById('btn-crossref-back')?.addEventListener('click', () => {
    const prev = state.crossRefHistory.pop();
    updateCrossRefBackBar();
    if (prev) {
      goToLocation(prev.book, prev.chapter, prev.verse);
    }
  });
  el['btn-settings'].addEventListener('click', () => openModal('modal-settings'));
  el['btn-reading-mode']?.addEventListener('click', () => {
    state.prefs.readingMode = (state.prefs.readingMode || 'easy') === 'easy' ? 'study' : 'easy';
    savePrefs();
    applyAppearance();
    renderChapterVerses();
    showToast(state.prefs.readingMode === 'easy' ? 'Modo Fácil activado' : 'Modo Estudio activado');
  });
  document.querySelectorAll('[data-reading-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.readingMode = btn.dataset.readingMode;
      savePrefs();
      applyAppearance();
      renderChapterVerses();
    });
  });
  el['verse-sheet-tabs']?.querySelectorAll('[data-verse-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchVerseSheetTab(btn.dataset.verseTab));
  });
  document.querySelectorAll('#verse-highlight-palette [data-hl-color]').forEach((btn) => {
    btn.addEventListener('click', () => setVerseHighlight(btn.dataset.hlColor));
  });
  document.getElementById('btn-verse-hl-clear')?.addEventListener('click', () => setVerseHighlight(''));
  document.querySelectorAll('#highlights-filter-row [data-hl-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.highlightFilter = btn.dataset.hlFilter;
      renderHighlightsList();
    });
  });

  // Compare layout & toggles
  el['btn-layout-stacked'].addEventListener('click', () => {
    state.prefs.compareLayout = 'stacked';
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });
  el['btn-layout-parallel'].addEventListener('click', () => {
    state.prefs.compareLayout = 'parallel';
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });
  el['btn-toggle-translit'].addEventListener('click', () => {
    state.prefs.showTranslit = !state.prefs.showTranslit;
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });
  el['btn-toggle-strongs'].addEventListener('click', () => {
    state.prefs.showStrongsInline = !state.prefs.showStrongsInline;
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });

  // Chapter Navigation
  el['btn-prev-chapter'].addEventListener('click', () => navigateChapter(-1));
  el['btn-next-chapter'].addEventListener('click', () => navigateChapter(1));

  // Swipe left/right on reader
  let touchStartX = 0;
  let touchStartY = 0;
  el['reader-container'].addEventListener(
    'touchstart',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      touchStartX = e.changedTouches[0].clientX;
      touchStartY = e.changedTouches[0].clientY;
    },
    { passive: true }
  );
  el['reader-container'].addEventListener(
    'touchend',
    (e) => {
      if (e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 1.8) {
        if (dx < 0) navigateChapter(1);
        else navigateChapter(-1);
      }
    },
    { passive: true }
  );

  // Close modals
  document.querySelectorAll('.close-modal').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Book Picker
  el['modal-book-tabs'].querySelectorAll('[data-book-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchBookPickerTab(btn.dataset.bookTab);
    });
  });
  el['book-filter-input'].addEventListener('input', renderBooksGrid);
  el['book-filter-input'].addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const firstBtn = el['books-grid'].querySelector('.book-btn');
      if (firstBtn) {
        e.preventDefault();
        firstBtn.click();
      }
    }
  });
  el['btn-back-to-books'].addEventListener('click', () => {
    switchBookPickerTab('books');
  });
  el['book-testament-tabs'].querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      el['book-testament-tabs'].querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.bookPickerFilterTestament = btn.dataset.t;
      renderBooksGrid();
    });
  });

  // Version Picker
  el['version-filter-input'].addEventListener('input', renderVersionPickerList);
  el['modal-version-lang-tabs'].querySelectorAll('[data-picker-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el['modal-version-lang-tabs']
        .querySelectorAll('[data-picker-lang]')
        .forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.versionPickerLangFilter = btn.dataset.pickerLang;
      renderVersionPickerList();
    });
  });

  // Settings
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.theme = btn.dataset.themeChoice;
      savePrefs();
      applyAppearance();
    });
  });
  document.querySelectorAll('[data-font-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.font = btn.dataset.fontChoice;
      savePrefs();
      applyAppearance();
    });
  });
  el['btn-font-dec'].addEventListener('click', () => {
    state.prefs.fontSize = Math.max(14, state.prefs.fontSize - 2);
    savePrefs();
    applyAppearance();
  });
  el['btn-font-inc'].addEventListener('click', () => {
    state.prefs.fontSize = Math.min(28, state.prefs.fontSize + 2);
    savePrefs();
    applyAppearance();
  });
  el['toggle-verse-nums'].addEventListener('change', (e) => {
    state.prefs.showVerseNums = e.target.checked;
    savePrefs();
    applyAppearance();
  });
  el['toggle-strongs-inline'].addEventListener('change', (e) => {
    state.prefs.showStrongsInline = e.target.checked;
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });
  el['toggle-translit'].addEventListener('change', (e) => {
    state.prefs.showTranslit = e.target.checked;
    savePrefs();
    applyAppearance();
    renderChapterVerses();
  });
  document.querySelectorAll('[data-translit-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.translitStyle = btn.dataset.translitStyle;
      savePrefs();
      applyAppearance();
      renderChapterVerses();
      renderBookmarksList();
    });
  });

  const formatForShare = (rawText) => {
    const plain = stripStrongAndHtml(rawText);
    if (hasHebrew(plain)) {
      const heb = cleanHebrewDisplay(plain);
      if (state.prefs.showTranslit) {
        return `${heb} (${transliterateHebrew(plain, state.prefs.translitStyle)})`;
      }
      return heb;
    }
    if (hasGreek(plain)) {
      const grk = cleanGreekDisplay(plain);
      if (state.prefs.showTranslit) {
        return `${grk} (${transliterateGreek(plain, state.prefs.translitStyle)})`;
      }
      return grk;
    }
    return plain;
  };

  // Verse Action Modal
  el['btn-verse-interlinear'].addEventListener('click', () => {
    const a = state.selectedVerseAction;
    if (!a) return;
    closeModal('modal-verse');
    openInterlinearModal(a.book, a.chapter, a.verse);
  });

  el['btn-verse-copy'].addEventListener('click', async () => {
    const a = state.selectedVerseAction;
    if (!a) return;
    const text = `${a.ref} (${state.prefs.versionA}): "${formatForShare(a.textA)}"`;
    await navigator.clipboard.writeText(text);
    closeModal('modal-verse');
    showToast('Versículo copiado');
  });

  el['btn-verse-copy-both'].addEventListener('click', async () => {
    const a = state.selectedVerseAction;
    if (!a) return;
    const text = `${a.ref}\n[${state.prefs.versionA}] ${formatForShare(a.textA)}\n[${state.prefs.versionB}] ${formatForShare(a.textB)}`;
    await navigator.clipboard.writeText(text);
    closeModal('modal-verse');
    showToast('Ambas versiones copiadas');
  });

  el['btn-verse-share'].addEventListener('click', async () => {
    const a = state.selectedVerseAction;
    if (!a) return;
    const text = `${a.ref} (${state.prefs.versionA})\n"${formatForShare(a.textA)}"`;
    if (navigator.share) {
      try {
        await navigator.share({ title: a.ref, text });
        closeModal('modal-verse');
        return;
      } catch {
        // fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(text);
    closeModal('modal-verse');
    showToast('Texto copiado para compartir');
  });

  el['btn-verse-bookmark'].addEventListener('click', async () => {
    const a = state.selectedVerseAction;
    if (!a) return;
    const key = bookmarkKey(a.book, a.chapter, a.verse);
    if (state.bookmarks.has(key)) {
      await removeBookmark(key);
      showToast('Eliminado de guardados');
    } else {
      await saveBookmark({
        key,
        translation: state.prefs.versionA,
        book: a.book,
        chapter: a.chapter,
        verse: a.verse,
        text: a.textA,
        createdAt: Date.now()
      });
      showToast('Versículo guardado');
    }
    await refreshOfflineAndBookmarks();
    renderChapterVerses();
    closeModal('modal-verse');
  });

  // Interlinear Modal Controls
  el['btn-interlinear-prev'].addEventListener('click', () => {
    const ctx = state.interlinearContext;
    if (ctx && ctx.verse > 1) {
      openInterlinearModal(ctx.book, ctx.chapter, ctx.verse - 1);
    }
  });
  el['btn-interlinear-next'].addEventListener('click', () => {
    const ctx = state.interlinearContext;
    if (ctx) {
      openInterlinearModal(ctx.book, ctx.chapter, ctx.verse + 1);
    }
  });
  el['interlinear-view-tabs'].querySelectorAll('[data-il-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefs.interlinearMode = btn.dataset.ilMode;
      savePrefs();
      applyAppearance();
      renderInterlinearBody();
    });
  });

  // Strong's Lexicon Modal Controls
  el['btn-strongs-back'].addEventListener('click', () => {
    const prevId = state.strongsHistory.pop();
    if (prevId) {
      openStrongLexiconModal(prevId, { isBack: true });
    }
  });
  el['btn-strongs-fav'].addEventListener('click', () => {
    const entry = state.currentStrongEntry;
    if (!entry) return;
    if (state.favoriteStrongs.has(entry.id)) {
      state.favoriteStrongs.delete(entry.id);
      showToast(`${entry.id} eliminado de favoritos`);
    } else {
      state.favoriteStrongs.add(entry.id);
      showToast(`${entry.id} guardado en favoritos`);
    }
    saveIdSet(STRONG_FAVS_KEY, state.favoriteStrongs);
    updateStrongFavButton(entry.id);
    if (state.activeView === 'lexicon' && state.lexiconLangFilter === 'FAV') {
      runLexiconSearch();
    }
  });
  el['btn-strongs-copy'].addEventListener('click', async () => {
    const entry = state.currentStrongEntry;
    if (!entry) return;
    const text = `${entry.id} (${entry.lemma || ''}, ${entry.xlit || ''}): ${entry.esGloss || entry.shortDef || entry.strongsDef || ''}`;
    await navigator.clipboard.writeText(text);
    showToast('Entrada Strong copiada');
  });

  // Lexicon View
  el['lexicon-search-form'].addEventListener('submit', (e) => {
    e.preventDefault();
    runLexiconSearch();
  });
  el['lexicon-search-input'].addEventListener('input', () => {
    el['btn-clear-lexicon-search'].classList.toggle('hidden', !el['lexicon-search-input'].value);
  });
  el['btn-clear-lexicon-search'].addEventListener('click', () => {
    el['lexicon-search-input'].value = '';
    el['btn-clear-lexicon-search'].classList.add('hidden');
    runLexiconSearch();
  });
  el['lexicon-lang-tabs'].querySelectorAll('[data-lex-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      el['lexicon-lang-tabs'].querySelectorAll('[data-lex-lang]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.lexiconLangFilter = btn.dataset.lexLang;
      runLexiconSearch();
    });
  });
  el['btn-goto-strong-download'].addEventListener('click', () => {
    switchView('library');
    el['main-scroll'].scrollTop = 0;
  });
  el['lexicon-quick-chips'].querySelectorAll('[data-quick-strong]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openStrongLexiconModal(btn.dataset.quickStrong, { resetHistory: true });
    });
  });

  // Search View
  el['search-form'].addEventListener('submit', handleSearchSubmit);
  el['search-input'].addEventListener('input', () => {
    el['btn-clear-search'].classList.toggle('hidden', !el['search-input'].value);
    renderSearchExplorer();
  });
  el['btn-clear-search'].addEventListener('click', () => {
    el['search-input'].value = '';
    el['btn-clear-search'].classList.add('hidden');
    el['search-status'].textContent = '';
    el['search-results'].innerHTML = '';
    renderSearchExplorer();
  });
  document.querySelectorAll('#view-search .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#view-search .seg-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.searchTestament = btn.dataset.testament;
      renderSearchExplorer();
    });
  });

  // Library Strong's Packs
  el['btn-dl-bdbt'].addEventListener('click', async () => {
    if (!navigator.onLine) {
      showToast('Necesitas internet para descargar el léxico BDB+Thayer.');
      return;
    }
    if (state.strongsDownloading) return;
    state.strongsDownloading = true;
    el['btn-dl-bdbt'].disabled = true;
    el['btn-dl-os'].disabled = true;
    el['prog-wrap-bdbt'].classList.remove('hidden');
    try {
      const count = await downloadBdbtLexiconPack((pct, msg) => {
        el['prog-fill-bdbt'].style.width = `${pct}%`;
        el['btn-dl-bdbt'].textContent = `${pct}%`;
        el['sub-pack-bdbt'].textContent = msg;
      });
      showToast(`Léxico BDB+Thayer descargado (${count.toLocaleString()} entradas offline).`);
      await refreshStrongsOfflineStatus();
    } catch (err) {
      showToast(`Error al descargar BDBT: ${err.message}`);
      el['sub-pack-bdbt'].textContent = 'Error en descarga. Intenta de nuevo.';
    } finally {
      state.strongsDownloading = false;
      el['btn-dl-bdbt'].disabled = false;
      el['btn-dl-os'].disabled = false;
      el['prog-wrap-bdbt'].classList.add('hidden');
      refreshStrongsOfflineStatus();
    }
  });

  el['btn-dl-os'].addEventListener('click', async () => {
    if (!navigator.onLine) {
      showToast('Necesitas internet para descargar OpenScriptures Strong.');
      return;
    }
    if (state.strongsDownloading) return;
    state.strongsDownloading = true;
    el['btn-dl-os'].disabled = true;
    el['btn-dl-bdbt'].disabled = true;
    el['prog-wrap-os'].classList.remove('hidden');
    try {
      const count = await downloadOpenScripturesPack((pct, msg) => {
        el['prog-fill-os'].style.width = `${pct}%`;
        el['btn-dl-os'].textContent = `${pct}%`;
        el['sub-pack-os'].textContent = msg;
      });
      showToast(`Strong Hebreo+Griego descargado (${count.toLocaleString()} entradas offline).`);
      await refreshStrongsOfflineStatus();
    } catch (err) {
      showToast(`Error al descargar Strong: ${err.message}`);
      el['sub-pack-os'].textContent = 'Error en descarga. Intenta de nuevo.';
    } finally {
      state.strongsDownloading = false;
      el['btn-dl-os'].disabled = false;
      el['btn-dl-bdbt'].disabled = false;
      el['prog-wrap-os'].classList.add('hidden');
      refreshStrongsOfflineStatus();
    }
  });

  el['input-import-strongs'].addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      showToast('Importando diccionario Strong JSON...');
      const count = await importLocalStrongsFile(file);
      await refreshStrongsOfflineStatus();
      showToast(`Importadas ${count.toLocaleString()} entradas Strong.`);
    } catch (err) {
      showToast(`Error al importar JSON: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  el['btn-clear-strongs'].addEventListener('click', async () => {
    await clearStrongsLexicon();
    await refreshStrongsOfflineStatus();
    showToast('Caché de diccionario Strong eliminada (entradas iniciales preservadas).');
  });

  // Library filters & catalog
  document.querySelectorAll('[data-lang-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-lang-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.libraryLangFilter = btn.dataset.langFilter;
      renderVersionsManager();
    });
  });

  el['btn-load-catalog'].addEventListener('click', async () => {
    if (!navigator.onLine) {
      showToast('Necesitas internet para cargar el catálogo.');
      return;
    }
    el['btn-load-catalog'].disabled = true;
    el['btn-load-catalog'].textContent = 'Cargando...';
    try {
      await syncCatalogInBackground(true);
      renderVersionsManager();
      showToast(`Catálogo actualizado (${state.versions.length} versiones).`);
    } catch (err) {
      showToast(`No se pudo cargar el catálogo: ${err.message}`);
    } finally {
      el['btn-load-catalog'].disabled = false;
      el['btn-load-catalog'].textContent = 'Ver +100 versiones';
    }
  });

  el['input-import-json'].addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base = file.name.replace(/\.json$/i, '');
    const code = prompt('Escribe un código corto para esta versión (ej. RV60, BTX):', base.slice(0, 8).toUpperCase());
    if (!code) return;
    try {
      showToast('Importando archivo JSON...');
      const res = await importLocalBibleFile(file, code, base);
      await refreshOfflineAndBookmarks();
      showToast(`Importada ${res.short_name} (${res.count.toLocaleString()} versículos).`);
    } catch (err) {
      showToast(`Error al importar: ${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  // PWA Install Prompt (Android / Chrome / Edge)
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    el['btn-pwa-install'].classList.remove('hidden');
  });

  el['btn-pwa-install'].addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const { outcome } = await state.deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      el['btn-pwa-install'].classList.add('hidden');
      showToast('¡App instalada!');
    }
    state.deferredInstallPrompt = null;
  });

  window.addEventListener('online', updateNetworkBanner);
  window.addEventListener('offline', updateNetworkBanner);
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    try {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const reg = await navigator.serviceWorker.register('./sw.js');
      reg.update?.();
      if (hadController) {
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (refreshing) return;
          refreshing = true;
          window.location.reload();
        });
      }
    } catch {
      // ignore SW registration failure on unsupported local contexts
    }
  }
}

function mergeCatalogVersions(remote) {
  const map = new Map(state.versions.map((v) => [v.short_name, v]));
  for (const item of remote) {
    if (item.short_name === 'NVI') continue;
    if (!map.has(item.short_name)) {
      map.set(item.short_name, item);
    } else {
      const existing = map.get(item.short_name);
      map.set(item.short_name, { ...existing, ...item });
    }
  }
  state.versions = Array.from(map.values());
}

function loadCachedCatalog() {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.items)) {
      mergeCatalogVersions(parsed.items);
      return parsed.ts || 0;
    }
  } catch {
    // ignore corrupt cache
  }
  return null;
}

async function syncCatalogInBackground(force = false) {
  if (!navigator.onLine) return;
  const cachedTs = loadCachedCatalog();
  const ONE_DAY = 24 * 60 * 60 * 1000;
  if (!force && cachedTs && Date.now() - cachedTs < ONE_DAY) return;

  const remote = await fetchBollsCatalog();
  mergeCatalogVersions(remote);
  try {
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ ts: Date.now(), items: remote }));
  } catch {
    // ignore storage limits
  }
  renderSearchVersionSelect();
  if (state.activeView === 'library') {
    renderVersionsManager();
  }
}

let devotionalApi = null;

async function init() {
  if (state.prefs.versionA === 'NVI') state.prefs.versionA = 'RV1960';
  if (state.prefs.versionB === 'NVI') state.prefs.versionB = 'HEB';
  if (state.prefs.concordanceVersion === 'NVI') state.prefs.concordanceVersion = 'RV1960';
  cacheDom();
  loadCachedCatalog();
  applyAppearance();
  updateNetworkBanner();
  bindEvents();
  await Promise.all([loadBeginnerData(), loadCrossReferencesData(), loadBookIntrosData()]);
  devotionalApi = initDevotionalModule({
    BIBLE_BOOKS,
    getBookById,
    normalizeText,
    stripStrongAndHtml,
    getChapter,
    searchStrongDictionary,
    getCrossReferencesForVerse,
    parseOsisRef,
    shareDevotionalToChurch,
    updateSharedDevotional,
    getState: () => state,
    showToast,
    escapeHtml,
    goToLocation,
    openAuthModal: () => openModal('modal-auth')
  });
  await refreshOfflineAndBookmarks();
  initSupabaseSessionAndData().catch(() => {});
  renderHomeView();
  await loadCurrentChapter();
  registerServiceWorker();
  syncCatalogInBackground(false).catch(() => { });
}

function updateAuthUI() {
  const user = state.currentUser;
  const profile = state.currentProfile;
  const topLabel = document.getElementById('label-top-auth');
  const loggedOut = document.getElementById('auth-logged-out-view');
  const loggedIn = document.getElementById('auth-logged-in-view');
  const apostleCard = document.getElementById('apostle-panel-card');

  if (user && profile) {
    if (topLabel) topLabel.textContent = profile.nombre.split(' ')[0] || 'Cuenta';
    loggedOut?.classList.add('hidden');
    loggedIn?.classList.remove('hidden');
    const nameEl = document.getElementById('auth-user-name');
    const emailEl = document.getElementById('auth-user-email');
    const roleEl = document.getElementById('auth-user-role');
    if (nameEl) nameEl.textContent = profile.nombre;
    if (emailEl) emailEl.textContent = profile.email || '';
    if (roleEl) {
      roleEl.textContent =
        profile.rol === 'apostol'
          ? 'Apóstol'
          : profile.rol === 'lider'
            ? 'Líder'
            : profile.rol === 'admin'
              ? 'Administrador'
              : 'Miembro';
    }
    const canEditVerse = profile.rol === 'apostol' || profile.rol === 'admin';
    const canTeach = canEditVerse || profile.rol === 'lider';
    apostleCard?.classList.toggle('hidden', !canTeach);
    document.getElementById('btn-open-apostle-verse')?.classList.toggle('hidden', !canEditVerse);
    document.getElementById('btn-open-apostle-teaching')?.classList.toggle('hidden', !canTeach);
    const roleBadge = document.getElementById('apostle-role-badge');
    if (roleBadge) {
      roleBadge.textContent = profile.rol === 'lider' ? 'Líder' : profile.rol === 'admin' ? 'Admin' : 'Apóstol';
    }
  } else {
    if (topLabel) topLabel.textContent = 'Entrar';
    loggedOut?.classList.remove('hidden');
    loggedIn?.classList.add('hidden');
    apostleCard?.classList.add('hidden');
  }
}

async function initSupabaseSessionAndData() {
  const refreshSession = async () => {
    try {
      const { user, profile } = await getCurrentUserAndProfile();
      state.currentUser = user;
      state.currentProfile = profile;
      updateAuthUI();
    } catch {
      // ignore offline
    }
  };

  await refreshSession();
  supabase.auth.onAuthStateChange(() => {
    refreshSession();
  });

  // Load pastoral daily verse & teachings
  try {
    const [dv, teachings] = await Promise.all([fetchLatestDailyVerse(), fetchRemoteTeachings()]);
    if (dv) {
      state.remoteDailyVerse = dv;
      renderHomeView();
    }
    if (Array.isArray(teachings)) {
      state.remoteTeachings = teachings;
    }
  } catch {
    // offline or tables not created yet
  }
}

init();
