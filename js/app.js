import { BIBLE_BOOKS, DEFAULT_VERSIONS, getBookById, normalizeText } from './books.js';
import {
  deleteFullTranslation,
  getBookmarks,
  listOfflineTranslations,
  removeBookmark,
  saveBookmark
} from './db.js';
import {
  downloadTranslationOffline,
  fetchBollsCatalog,
  getChapter,
  importLocalBibleFile,
  searchBible
} from './api.js';
import { cleanHebrewDisplay, hasHebrew, isHebrewVersion, transliterateHebrew } from './hebrew.js';

const PREFS_KEY = 'btx_biblia_prefs_v2';
const PREV_PREFS_KEY = 'btx_biblia_prefs_v1';
const CATALOG_CACHE_KEY = 'btx_biblia_catalog_v1';

const defaultPrefs = {
  book: 19,
  chapter: 23,
  versionA: 'BTX3',
  versionB: 'HEB',
  compareMode: false,
  compareLayout: 'stacked',
  theme: 'dark',
  font: 'serif',
  fontSize: 18,
  showVerseNums: true,
  showTranslit: true,
  translitStyle: 'es'
};

const state = {
  prefs: loadPrefs(),
  activeView: 'read',
  versions: [...DEFAULT_VERSIONS],
  offlineMap: new Map(),
  bookmarks: new Map(),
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
  downloadingSet: new Set()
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

function cacheDom() {
  const ids = [
    'btn-book-picker', 'current-ref-label', 'btn-version-a', 'label-version-a',
    'btn-version-b', 'label-version-b', 'btn-compare-toggle', 'btn-settings',
    'status-banner', 'main-scroll', 'chapter-testament-badge', 'chapter-title',
    'compare-layout-controls', 'btn-layout-stacked', 'btn-layout-parallel',
    'btn-toggle-translit',
    'reader-container', 'btn-prev-chapter', 'btn-next-chapter', 'chapter-source-tag',
    'search-form', 'search-input', 'btn-clear-search', 'search-version-select',
    'search-exact-word', 'search-status', 'search-results',
    'search-books-explorer', 'search-books-count', 'search-books-options',
    'search-chapters-panel', 'search-selected-book-label', 'search-chapters-count',
    'search-chapters-circles',
    'btn-pwa-install', 'btn-load-catalog', 'versions-manager-list',
    'input-import-json', 'bookmarks-list',
    'modal-book', 'modal-book-title', 'modal-book-tabs', 'book-step', 'chapter-step', 'book-filter-input',
    'book-testament-tabs', 'books-grid', 'btn-back-to-books', 'selected-book-name',
    'chapters-grid', 'modal-version', 'modal-version-title', 'version-filter-input',
    'modal-version-lang-tabs', 'version-picker-list', 'modal-settings', 'font-size-label', 'btn-font-dec',
    'btn-font-inc', 'toggle-verse-nums', 'toggle-translit', 'modal-verse', 'verse-action-ref',
    'verse-action-preview', 'btn-verse-copy', 'btn-verse-copy-both',
    'btn-verse-share', 'btn-verse-bookmark', 'toast', 'meta-theme-color'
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
  }, 2400);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function applyAppearance() {
  const { theme, font, fontSize, showVerseNums, showTranslit, translitStyle, compareMode, compareLayout } = state.prefs;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-font', font);
  document.documentElement.style.setProperty('--reader-size', `${fontSize}px`);

  const themeColors = {
    light: '#1d4ed8',
    sepia: '#b45309',
    dark: '#0b1324',
    oled: '#000000'
  };
  el['meta-theme-color'].setAttribute('content', themeColors[theme] || '#0b1324');
  el['font-size-label'].textContent = `${fontSize}px`;
  el['toggle-verse-nums'].checked = showVerseNums;
  if (el['toggle-translit']) el['toggle-translit'].checked = showTranslit;
  if (el['btn-toggle-translit']) el['btn-toggle-translit'].classList.toggle('active', showTranslit);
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

  el['btn-compare-toggle'].setAttribute('aria-pressed', String(compareMode));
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
    el['status-banner'].textContent = 'Sin conexión a internet — mostrando capítulos guardados y versiones offline';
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
  return true;
}

function bookmarkKey(book, chapter, verse) {
  return `${book}:${chapter}:${verse}`;
}

function createVerseContentFragment(rawText) {
  const frag = document.createDocumentFragment();
  if (hasHebrew(rawText)) {
    const hebEl = document.createElement('div');
    hebEl.className = 'hebrew-text';
    hebEl.dir = 'rtl';
    hebEl.lang = 'he';
    hebEl.textContent = cleanHebrewDisplay(rawText);
    frag.appendChild(hebEl);

    if (state.prefs.showTranslit) {
      const trEl = document.createElement('div');
      trEl.className = 'translit-text';
      trEl.dir = 'ltr';
      trEl.textContent = transliterateHebrew(rawText, state.prefs.translitStyle);
      frag.appendChild(trEl);
    }
  } else {
    const txtEl = document.createElement('div');
    txtEl.textContent = rawText;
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

function renderChapterVerses() {
  const { book, chapter, versionA, versionB, compareMode, compareLayout } = state.prefs;
  const container = el['reader-container'];
  container.innerHTML = '';

  const hasAnyHebrew =
    state.activeChapterA.some((v) => hasHebrew(v.text)) ||
    (compareMode && state.activeChapterB.some((v) => hasHebrew(v.text)));
  el['btn-toggle-translit'].classList.toggle('hidden', !hasAnyHebrew);

  if (!state.activeChapterA.length) return;

  const frag = document.createDocumentFragment();

  if (!compareMode) {
    for (const v of state.activeChapterA) {
      const isHeb = hasHebrew(v.text);
      const row = document.createElement('div');
      row.className = `verse-row${isHeb ? ' is-hebrew' : ''}`;
      row.dataset.verse = String(v.verse);
      if (state.bookmarks.has(bookmarkKey(book, chapter, v.verse))) {
        row.classList.add('bookmarked');
      }

      const num = document.createElement('span');
      num.className = 'verse-num';
      num.textContent = String(v.verse);

      if (isHeb) {
        const line = document.createElement('div');
        line.className = 'hebrew-verse-header';
        const hebEl = document.createElement('div');
        hebEl.className = 'hebrew-text';
        hebEl.dir = 'rtl';
        hebEl.lang = 'he';
        hebEl.textContent = cleanHebrewDisplay(v.text);
        line.append(num, hebEl);
        row.appendChild(line);

        if (state.prefs.showTranslit) {
          const trEl = document.createElement('div');
          trEl.className = 'translit-text';
          trEl.dir = 'ltr';
          trEl.textContent = transliterateHebrew(v.text, state.prefs.translitStyle);
          row.appendChild(trEl);
        }
      } else {
        const txt = document.createElement('span');
        txt.textContent = v.text;
        row.append(num, txt);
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

      const head = document.createElement('div');
      head.className = 'compare-verse-header';
      const numEl = document.createElement('span');
      numEl.className = 'compare-verse-num';
      numEl.textContent = `Versículo ${vNum}`;
      head.appendChild(numEl);

      const grid = document.createElement('div');
      grid.className = `compare-grid ${compareLayout === 'parallel' ? 'parallel' : ''}`;

      const textA = mapA.get(vNum) || '—';
      const colA = document.createElement('div');
      colA.className = `compare-col primary${hasHebrew(textA) ? ' is-hebrew' : ''}`;
      const tagA = document.createElement('div');
      tagA.className = 'version-tag';
      tagA.textContent = hasHebrew(textA) ? `${versionA} · Hebreo` : versionA;
      colA.append(tagA, createVerseContentFragment(textA));

      const fallbackBMsg = state.activeChapterBError
        ? state.activeChapterBError
        : navigator.onLine
          ? 'No disponible en esta versión'
          : 'Sin conexión';
      const textB = mapB.get(vNum) || fallbackBMsg;
      const colB = document.createElement('div');
      colB.className = `compare-col${hasHebrew(textB) ? ' is-hebrew' : ''}`;
      const tagB = document.createElement('div');
      tagB.className = 'version-tag';
      tagB.textContent = hasHebrew(textB) ? `${versionB} · Hebreo` : versionB;
      colB.append(tagB, createVerseContentFragment(textB));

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

function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.view').forEach((v) => {
    v.classList.toggle('active', v.id === `view-${viewName}`);
  });
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  if (viewName === 'search') {
    if (!state.searchSelectedBookId) {
      state.searchSelectedBookId = state.prefs.book;
    }
    renderSearchExplorer();
  }
  if (viewName === 'library') {
    renderVersionsManager();
    renderBookmarksList();
  }
}

/* ---------- MODALS ---------- */
function openModal(id) {
  el[id].classList.remove('hidden');
}

function closeModal(id) {
  el[id].classList.add('hidden');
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
    badge.className = `badge ${isOffline ? 'badge-ok' : ''}`;
    badge.textContent = isOffline
      ? 'Offline ✓'
      : isHebrewVersion(v.short_name, [v])
        ? 'Hebreo + Translit'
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

async function openVerseActionModal(verseNum) {
  const { book, chapter, versionA, compareMode, showTranslit, translitStyle } = state.prefs;
  const bookObj = getBookById(book);
  const vA = state.activeChapterA.find((x) => x.verse === verseNum);
  const vB = state.activeChapterB.find((x) => x.verse === verseNum);
  const ref = `${bookObj.nameEs} ${chapter}:${verseNum}`;

  state.selectedVerseAction = {
    book,
    chapter,
    verse: verseNum,
    ref,
    textA: vA ? vA.text : '',
    textB: vB ? vB.text : ''
  };

  el['verse-action-ref'].textContent = `${ref} (${versionA})`;
  const previewEl = el['verse-action-preview'];
  previewEl.innerHTML = '';
  if (vA && hasHebrew(vA.text)) {
    const hebSpan = document.createElement('div');
    hebSpan.className = 'hebrew-text';
    hebSpan.dir = 'rtl';
    hebSpan.lang = 'he';
    hebSpan.textContent = cleanHebrewDisplay(vA.text);
    previewEl.appendChild(hebSpan);
    if (showTranslit) {
      const trSpan = document.createElement('div');
      trSpan.className = 'translit-text';
      trSpan.dir = 'ltr';
      trSpan.textContent = transliterateHebrew(vA.text, translitStyle);
      previewEl.appendChild(trSpan);
    }
  } else {
    previewEl.textContent = vA ? vA.text : '';
  }

  el['btn-verse-copy-both'].classList.toggle('hidden', !compareMode || !vB);

  const key = bookmarkKey(book, chapter, verseNum);
  const isSaved = state.bookmarks.has(key);
  el['btn-verse-bookmark'].textContent = isSaved ? '🗑️ Quitar guardado' : '🔖 Guardar';

  openModal('modal-verse');
}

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

/* ---------- SEARCH ---------- */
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
  const match = query.trim().match(/^([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s+(\d+)(?:[:.](\d+))?$/);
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

    el['search-status'].textContent = `${results.length} resultados mostrados${total > results.length ? ` de ${total}` : ''
      } en ${version} (${modeLabel}).`;

    if (results.length === 0 && !directRef) {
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
    if (hasHebrew(bm.text)) {
      const hebEl = document.createElement('div');
      hebEl.className = 'hebrew-text';
      hebEl.dir = 'rtl';
      hebEl.lang = 'he';
      hebEl.textContent = cleanHebrewDisplay(bm.text);
      txt.appendChild(hebEl);
      if (state.prefs.showTranslit) {
        const trEl = document.createElement('div');
        trEl.className = 'translit-text';
        trEl.dir = 'ltr';
        trEl.textContent = transliterateHebrew(bm.text, state.prefs.translitStyle);
        txt.appendChild(trEl);
      }
    } else {
      txt.textContent = bm.text;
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

  // Top bar
  el['btn-book-picker'].addEventListener('click', openBookPicker);
  el['btn-version-a'].addEventListener('click', () => openVersionPicker('A'));
  el['btn-version-b'].addEventListener('click', () => openVersionPicker('B'));
  el['btn-compare-toggle'].addEventListener('click', () => {
    state.prefs.compareMode = !state.prefs.compareMode;
    savePrefs();
    applyAppearance();
    loadCurrentChapter();
  });
  el['btn-settings'].addEventListener('click', () => openModal('modal-settings'));

  // Compare layout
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
    if (hasHebrew(rawText)) {
      const heb = cleanHebrewDisplay(rawText);
      if (state.prefs.showTranslit) {
        return `${heb} (${transliterateHebrew(rawText, state.prefs.translitStyle)})`;
      }
      return heb;
    }
    return rawText;
  };

  // Verse Action Modal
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
      await navigator.serviceWorker.register('./sw.js');
    } catch {
      // ignore SW registration failure on unsupported local contexts
    }
  }
}

function mergeCatalogVersions(remote) {
  const map = new Map(state.versions.map((v) => [v.short_name, v]));
  for (const item of remote) {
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

async function init() {
  cacheDom();
  loadCachedCatalog();
  applyAppearance();
  updateNetworkBanner();
  bindEvents();
  await refreshOfflineAndBookmarks();
  await loadCurrentChapter();
  registerServiceWorker();
  syncCatalogInBackground(false).catch(() => { });
}

init();
