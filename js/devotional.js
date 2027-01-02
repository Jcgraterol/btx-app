/**
 * Módulo desacoplado: Editor Guiado de Devocionales (Estructura SOAP)
 * - 4 bloques colapsables: Pasaje (S), Observación (O), Aplicación (A), Oración (P)
 * - Extracción inteligente de citas con comandos `/cita` y detección natural (debounce 300ms)
 * - Escaneo automático de palabras clave del glosario/diccionario local
 * - Tooltip contextual "Ver en diccionario" al seleccionar texto
 * - Drawer lateral (escritorio) / Bottom Sheet (móvil) para consultar e insertar definiciones
 */

const DEVOTIONALS_KEY = 'btx_devotionals_v1';
const DEVOTIONAL_DRAFT_KEY = 'btx_devotional_draft_v1';

// Regex para comandos `/jn 3:16` o referencias naturales `Juan 3:16`, `1 Co 13:4-7`
const SLASH_REF_RE = /\/([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ]{2,}\.?\s+\d+(?:[:.]\d+(?:-\d+)?)?)$/;
const NATURAL_REF_RE = /\b([1-3]?\s?[A-ZÁÉÍÓÚÑa-záéíóúñ]{2,}\.?\s+\d+[:.]\d+(?:-\d+)?)\b/g;

function createEmptyDraft() {
  return {
    id: '',
    fecha: new Date().toISOString().slice(0, 10),
    titulo: '',
    citas: [],
    observacion: '',
    aplicacion: '',
    oracion: '',
    definicionesAnexadas: []
  };
}

export function initDevotionalModule(deps) {
  const {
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
    getState,
    showToast,
    escapeHtml,
    goToLocation,
    openAuthModal
  } = deps;

  let draft = loadDraft();
  let savedList = loadSavedDevotionals();
  let isSharing = false;
  let activeCitationPreview = null; // { ref, book, chapter, verseStart, verseEnd, text, version, targetInput }
  let debounceTimer = null;
  let activeDrawerEntry = null; // { term, summary, source }
  let lastSelectionInfo = null; // { word, targetInput }

  const dom = {
    form: document.getElementById('soap-devotional-form'),
    titleInput: document.getElementById('soap-title'),
    dateInput: document.getElementById('soap-date'),
    passageSearchInput: document.getElementById('soap-passage-input'),
    passageSearchBtn: document.getElementById('soap-passage-add-btn'),
    citasContainer: document.getElementById('soap-citas-list'),
    keywordsContainer: document.getElementById('soap-keywords-chips'),
    obsInput: document.getElementById('soap-observacion'),
    appInput: document.getElementById('soap-aplicacion'),
    prayInput: document.getElementById('soap-oracion'),
    annexedContainer: document.getElementById('soap-annexed-defs'),
    resetBtn: document.getElementById('btn-soap-reset'),
    saveBtn: document.getElementById('btn-soap-save'),
    exportBtn: document.getElementById('btn-soap-export'),
    // Floating citation preview
    citationPopover: document.getElementById('soap-citation-popover'),
    citationPopoverRef: document.getElementById('soap-pop-ref'),
    citationPopoverText: document.getElementById('soap-pop-text'),
    citationInsertBtn: document.getElementById('btn-soap-pop-insert'),
    citationCloseBtn: document.getElementById('btn-soap-pop-close'),
    // Selection tooltip
    dictTooltip: document.getElementById('soap-dict-tooltip'),
    dictTooltipBtn: document.getElementById('btn-soap-lookup-selection'),
    // Dictionary Drawer / Bottom Sheet
    drawerBackdrop: document.getElementById('soap-dict-drawer'),
    drawerCloseBtn: document.getElementById('btn-soap-drawer-close'),
    drawerTerm: document.getElementById('soap-drawer-term'),
    drawerBadge: document.getElementById('soap-drawer-badge'),
    drawerBody: document.getElementById('soap-drawer-body'),
    drawerInsertBtn: document.getElementById('btn-soap-drawer-insert'),
    // Saved devotionals list
    savedContainer: document.getElementById('soap-saved-list')
  };

  if (!dom.form) return null;

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DEVOTIONAL_DRAFT_KEY);
      if (raw) {
        return { ...createEmptyDraft(), ...JSON.parse(raw) };
      }
    } catch {
      // ignore
    }
    return createEmptyDraft();
  }

  function persistDraft() {
    try {
      localStorage.setItem(DEVOTIONAL_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // ignore quota
    }
  }

  function loadSavedDevotionals() {
    try {
      const raw = localStorage.getItem(DEVOTIONALS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function persistSavedDevotionals() {
    try {
      localStorage.setItem(DEVOTIONALS_KEY, JSON.stringify(savedList));
    } catch {
      // ignore quota
    }
  }

  /**
   * Parsea referencias flexibles como "Juan 3:16", "jn 3 16", "Sal 23:1-3", "1 Co 13:4".
   */
  function parseReference(rawStr) {
    const clean = String(rawStr || '').trim().replace(/\./g, '');
    const match = clean.match(/^([1-3]?\s?[a-zA-ZáéíóúÁÉÍÓÚñÑ]+)\s+(\d+)(?:[:.\s]+(\d+)(?:-(\d+))?)?$/);
    if (!match) return null;

    const bookTerm = normalizeText(match[1].replace(/\s+/g, ''));
    const chapter = Number(match[2]);
    const verseStart = match[3] ? Number(match[3]) : 1;
    const verseEnd = match[4] ? Number(match[4]) : (match[3] ? verseStart : null);

    const found = BIBLE_BOOKS.find((b) => {
      const es = normalizeText(b.nameEs).replace(/\s+/g, '');
      const en = normalizeText(b.nameEn).replace(/\s+/g, '');
      const ab = normalizeText(b.abbr).replace(/\s+/g, '');
      return es.startsWith(bookTerm) || en.startsWith(bookTerm) || ab === bookTerm || ab.startsWith(bookTerm);
    });

    if (!found || chapter < 1 || chapter > found.chapters) return null;
    return {
      book: found,
      chapter,
      verseStart,
      verseEnd
    };
  }

  async function resolveCitationData(parsed, versionOverride = null) {
    const state = getState();
    const version = versionOverride || state.prefs.versionA || 'BTX3';
    const data = await getChapter(version, parsed.book.id, parsed.chapter);
    const verses = data?.verses || [];

    const start = parsed.verseStart || 1;
    const end = parsed.verseEnd || start;
    const selected = verses.filter((v) => Number(v.verse) >= start && Number(v.verse) <= end);
    const text = selected
      .map((v) => `${selected.length > 1 ? `${v.verse}. ` : ''}${stripStrongAndHtml(v.text)}`)
      .join(' ')
      .trim();

    const refLabel =
      parsed.verseEnd && parsed.verseEnd !== parsed.verseStart
        ? `${parsed.book.nameEs} ${parsed.chapter}:${start}-${end}`
        : `${parsed.book.nameEs} ${parsed.chapter}:${start}`;

    return {
      ref: refLabel,
      book: parsed.book.id,
      chapter: parsed.chapter,
      verseStart: start,
      verseEnd: end,
      version,
      text: text || '(Versículo no disponible en esta versión)'
    };
  }

  /* ---------- 1. BLOQUES COLAPSABLES SOAP ---------- */
  dom.form.querySelectorAll('.soap-step-header').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.closest('.soap-step');
      if (!step) return;
      const isOpen = step.classList.toggle('open');
      btn.setAttribute('aria-expanded', String(isOpen));
    });
  });

  function openSoapStep(stepName) {
    const step = dom.form.querySelector(`.soap-step[data-soap-step="${stepName}"]`);
    if (step && !step.classList.contains('open')) {
      step.classList.add('open');
      step.querySelector('.soap-step-header')?.setAttribute('aria-expanded', 'true');
    }
  }

  /* ---------- 2. PASAJE, COMPARADOR DE VERSIÓN Y PALABRAS CLAVE ---------- */
  function renderCitas() {
    if (!dom.citasContainer) return;
    dom.citasContainer.innerHTML = '';

    if (!draft.citas.length) {
      dom.citasContainer.innerHTML =
        '<p class="muted small" style="margin:4px 0">Escribe una cita arriba (ej. <code>Juan 3:16</code>) o usa <code>/jn 3:16</code> dentro de tus notas.</p>';
      renderSuggestedKeywords();
      return;
    }

    const state = getState();
    const availableVersions = state.versions.slice(0, 12);

    draft.citas.forEach((cita, idx) => {
      const card = document.createElement('div');
      card.className = 'soap-cita-card';

      // Collect cross-references for all verses in this citation
      const xrefs = [];
      if (getCrossReferencesForVerse && parseOsisRef) {
        const vStart = Number(cita.verseStart || 1);
        const vEnd = Number(cita.verseEnd || vStart);
        const seenTargets = new Set();
        for (let v = vStart; v <= vEnd; v++) {
          for (const xr of getCrossReferencesForVerse(cita.book, cita.chapter, v)) {
            if (!seenTargets.has(xr.target)) {
              seenTargets.add(xr.target);
              xrefs.push(xr);
            }
          }
        }
      }

      const head = document.createElement('div');
      head.className = 'soap-cita-head';
      head.innerHTML = `
        <strong>${escapeHtml(cita.ref)} <span class="badge">${escapeHtml(cita.version)}</span></strong>
        <div class="soap-cita-actions">
          ${xrefs.length > 0 ? `<button type="button" class="chip" data-act="xrefs">🔗 Ref. cruzadas (${xrefs.length})</button>` : ''}
          <button type="button" class="chip" data-act="compare">Comparar versión</button>
          <button type="button" class="chip" data-act="open-reader" title="Abrir en el lector">📖</button>
          <button type="button" class="chip chip-danger" data-act="remove" title="Quitar pasaje">✕</button>
        </div>
      `;

      const textEl = document.createElement('p');
      textEl.className = 'soap-cita-text';
      textEl.textContent = cita.text;

      const compareWrap = document.createElement('div');
      compareWrap.className = 'soap-compare-box hidden';

      const select = document.createElement('select');
      select.className = 'compact-select';
      for (const v of availableVersions) {
        const opt = document.createElement('option');
        opt.value = v.short_name;
        opt.textContent = `${v.short_name} — ${v.full_name}`;
        if (v.short_name === (cita.compareVersion || 'RV1960')) opt.selected = true;
        select.appendChild(opt);
      }

      const compareText = document.createElement('p');
      compareText.className = 'soap-compare-text muted small';
      compareText.textContent = 'Selecciona una versión para comparar aquí mismo.';

      const loadComparison = async (ver) => {
        compareText.textContent = `Cargando ${ver}...`;
        try {
          const parsed = {
            book: getBookById(cita.book),
            chapter: cita.chapter,
            verseStart: cita.verseStart,
            verseEnd: cita.verseEnd
          };
          const res = await resolveCitationData(parsed, ver);
          compareText.textContent = `${ver}: ${res.text}`;
        } catch {
          compareText.textContent = `No se pudo cargar ${ver} (sin conexión o no disponible).`;
        }
      };

      select.addEventListener('change', () => {
        cita.compareVersion = select.value;
        loadComparison(select.value);
      });

      compareWrap.append(select, compareText);

      head.querySelector('[data-act="compare"]')?.addEventListener('click', () => {
        const willOpen = compareWrap.classList.contains('hidden');
        compareWrap.classList.toggle('hidden', !willOpen);
        if (willOpen) loadComparison(select.value);
      });

      head.querySelector('[data-act="open-reader"]')?.addEventListener('click', () => {
        goToLocation(cita.book, cita.chapter, cita.verseStart);
      });

      head.querySelector('[data-act="remove"]')?.addEventListener('click', () => {
        draft.citas.splice(idx, 1);
        persistDraft();
        renderCitas();
      });

      const xrefsWrap = document.createElement('div');
      xrefsWrap.className = 'soap-compare-box hidden';

      if (xrefs.length > 0) {
        let xrefsLoaded = false;
        const loadXrefs = () => {
          if (xrefsLoaded) return;
          xrefsLoaded = true;
          xrefsWrap.innerHTML = '';
          const list = document.createElement('div');
          list.className = 'xref-preview-list';

          for (const xr of xrefs) {
            const target = parseOsisRef(xr.target);
            if (!target) continue;
            const targetRefLabel = `${target.book.nameEs} ${target.chapter}:${target.verse}`;
            const item = document.createElement('div');
            item.className = 'xref-preview-card';
            item.innerHTML = `
              <div class="xref-preview-head">
                <strong>${escapeHtml(targetRefLabel)}</strong>
                ${xr.type ? `<span class="badge">${escapeHtml(xr.type)}</span>` : ''}
              </div>
              ${xr.note ? `<div class="xref-preview-note muted small">${escapeHtml(xr.note)}</div>` : ''}
              <div class="xref-preview-text muted small">Cargando texto en RV1960...</div>
              <div style="display:flex;gap:6px;margin-top:4px">
                <button type="button" class="chip" data-xact="add">＋ Agregar al pasaje</button>
                <button type="button" class="chip" data-xact="go">📖 Ir al lector</button>
              </div>
            `;

            item.querySelector('[data-xact="add"]')?.addEventListener('click', () => {
              addCitationFromString(targetRefLabel);
            });
            item.querySelector('[data-xact="go"]')?.addEventListener('click', () => {
              goToLocation(target.book.id, target.chapter, target.verse);
            });

            list.appendChild(item);

            getChapter('RV1960', target.book.id, target.chapter)
              .then((ch) => {
                const vFound = ch?.verses?.find((v) => Number(v.verse) === target.verse);
                const txtEl = item.querySelector('.xref-preview-text');
                if (txtEl) {
                  txtEl.textContent = vFound
                    ? stripStrongAndHtml(vFound.text)
                    : 'Texto no disponible sin conexión.';
                  txtEl.classList.remove('muted');
                }
              })
              .catch(() => {
                const txtEl = item.querySelector('.xref-preview-text');
                if (txtEl) txtEl.textContent = 'Vista previa disponible al conectar o descargar RV1960.';
              });
          }
          xrefsWrap.appendChild(list);
        };

        head.querySelector('[data-act="xrefs"]')?.addEventListener('click', () => {
          const willOpen = xrefsWrap.classList.contains('hidden');
          xrefsWrap.classList.toggle('hidden', !willOpen);
          if (willOpen) loadXrefs();
        });
      }

      card.append(head, textEl, compareWrap, xrefsWrap);
      dom.citasContainer.appendChild(card);
    });

    renderSuggestedKeywords();
  }

  /**
   * Escanea las citas cargadas contra el glosario local (beginner-content.json)
   * y muestra etiquetas clicables para consultar su definición sin salir del editor.
   */
  function renderSuggestedKeywords() {
    if (!dom.keywordsContainer) return;
    dom.keywordsContainer.innerHTML = '';

    const state = getState();
    const glossary = state.beginnerData?.glossary || [];
    if (!draft.citas.length || !glossary.length) return;

    const fullText = normalizeText(draft.citas.map((c) => c.text).join(' '));
    const matches = glossary.filter((item) =>
      (item.aliases || [item.term]).some((alias) => {
        const normAlias = normalizeText(alias);
        return new RegExp(`(^|[^a-z0-9])${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(fullText);
      })
    );

    if (!matches.length) return;

    const label = document.createElement('span');
    label.className = 'muted small';
    label.textContent = 'Palabras clave del pasaje:';
    dom.keywordsContainer.appendChild(label);

    for (const item of matches) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip soap-kw-chip';
      chip.textContent = `📖 ${item.term}`;
      chip.addEventListener('click', () => openDictionaryDrawer(item.term, item));
      dom.keywordsContainer.appendChild(chip);
    }
  }

  function renderAnnexedDefinitions() {
    if (!dom.annexedContainer) return;
    dom.annexedContainer.innerHTML = '';
    if (!draft.definicionesAnexadas.length) return;

    for (let i = 0; i < draft.definicionesAnexadas.length; i++) {
      const def = draft.definicionesAnexadas[i];
      const pill = document.createElement('span');
      pill.className = 'badge badge-accent soap-annex-pill';
      pill.innerHTML = `${escapeHtml(def.term)} <button type="button" aria-label="Quitar">✕</button>`;
      pill.querySelector('button')?.addEventListener('click', () => {
        draft.definicionesAnexadas.splice(i, 1);
        persistDraft();
        renderAnnexedDefinitions();
      });
      dom.annexedContainer.appendChild(pill);
    }
  }

  async function addCitationFromString(rawStr) {
    const parsed = parseReference(rawStr);
    if (!parsed) {
      showToast('Cita no reconocida (ej. Juan 3:16 o Sal 23:1)');
      return false;
    }
    try {
      const citaObj = await resolveCitationData(parsed);
      const exists = draft.citas.some(
        (c) => c.ref === citaObj.ref && c.version === citaObj.version
      );
      if (!exists) {
        draft.citas.push(citaObj);
        persistDraft();
        renderCitas();
      }
      return true;
    } catch {
      showToast('No se pudo cargar el pasaje');
      return false;
    }
  }

  dom.passageSearchBtn?.addEventListener('click', async () => {
    const q = dom.passageSearchInput?.value.trim();
    if (!q) return;
    const ok = await addCitationFromString(q);
    if (ok && dom.passageSearchInput) dom.passageSearchInput.value = '';
  });

  dom.passageSearchInput?.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const q = dom.passageSearchInput.value.trim();
      if (!q) return;
      const ok = await addCitationFromString(q);
      if (ok) dom.passageSearchInput.value = '';
    }
  });

  /* ---------- 3. DETECCIÓN INTELIGENTE DE CITAS (/comando y Regex + debounce 300ms) ---------- */
  function hideCitationPopover() {
    activeCitationPreview = null;
    dom.citationPopover?.classList.add('hidden');
  }

  async function detectCitationInTextarea(textarea) {
    const cursorPos = textarea.selectionStart ?? textarea.value.length;
    const textBefore = textarea.value.slice(0, cursorPos);

    let rawCandidate = null;
    let matchStart = -1;
    let isSlash = false;

    const slashMatch = textBefore.match(SLASH_REF_RE);
    if (slashMatch) {
      rawCandidate = slashMatch[1];
      matchStart = textBefore.lastIndexOf('/' + slashMatch[1]);
      isSlash = true;
    } else {
      const allNatural = [...textBefore.matchAll(NATURAL_REF_RE)];
      if (allNatural.length > 0) {
        const last = allNatural[allNatural.length - 1];
        // Solo sugerir si está justo al final del texto antes del cursor
        if (last.index + last[0].length >= textBefore.length - 2) {
          rawCandidate = last[1];
          matchStart = last.index;
        }
      }
    }

    if (!rawCandidate) {
      hideCitationPopover();
      return;
    }

    const parsed = parseReference(rawCandidate);
    if (!parsed) {
      hideCitationPopover();
      return;
    }

    try {
      const cita = await resolveCitationData(parsed);
      // Evitar mostrar si ya fue insertada inmediatamente antes
      if (!isSlash && draft.citas.some((c) => c.ref === cita.ref) && textBefore.includes(`«${cita.text.slice(0, 15)}`)) {
        hideCitationPopover();
        return;
      }
      activeCitationPreview = {
        ...cita,
        targetInput: textarea,
        matchStart,
        matchEnd: cursorPos,
        isSlash
      };
      if (dom.citationPopoverRef) dom.citationPopoverRef.textContent = `${cita.ref} (${cita.version})`;
      if (dom.citationPopoverText) dom.citationPopoverText.textContent = cita.text;
      dom.citationPopover?.classList.remove('hidden');
    } catch {
      hideCitationPopover();
    }
  }

  function applyCitationPreview() {
    if (!activeCitationPreview) return;
    const { ref, text, version, targetInput, matchStart, matchEnd, isSlash } = activeCitationPreview;

    // 1. Añadir a citas[] del devocional si no está
    if (!draft.citas.some((c) => c.ref === ref && c.version === version)) {
      draft.citas.push({
        ref,
        book: activeCitationPreview.book,
        chapter: activeCitationPreview.chapter,
        verseStart: activeCitationPreview.verseStart,
        verseEnd: activeCitationPreview.verseEnd,
        version,
        text
      });
      renderCitas();
    }

    // 2. Insertar texto bíblico en el textarea sin perder la posición
    if (targetInput) {
      const val = targetInput.value;
      const replacement = `${ref} (${version}): «${text}»\n`;
      const before = isSlash && matchStart >= 0 ? val.slice(0, matchStart) : val.slice(0, matchEnd) + '\n';
      const after = val.slice(matchEnd);
      targetInput.value = before + replacement + after;
      const newPos = before.length + replacement.length;
      targetInput.focus();
      targetInput.setSelectionRange(newPos, newPos);
      syncDraftFromInputs();
    }

    hideCitationPopover();
    showToast(`Insertado: ${ref}`);
  }

  dom.citationInsertBtn?.addEventListener('click', applyCitationPreview);
  dom.citationCloseBtn?.addEventListener('click', hideCitationPopover);

  [dom.obsInput, dom.appInput, dom.prayInput].forEach((ta) => {
    if (!ta) return;
    ta.addEventListener('input', () => {
      syncDraftFromInputs();
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => detectCitationInTextarea(ta), 300);
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && activeCitationPreview && activeCitationPreview.targetInput === ta) {
        e.preventDefault();
        applyCitationPreview();
      } else if (e.key === 'Escape' && activeCitationPreview) {
        hideCitationPopover();
      }
    });
  });

  /* ---------- 4. TOOLTIP AL SELECCIONAR TEXTO -> "VER EN DICCIONARIO" ---------- */
  function hideDictTooltip() {
    dom.dictTooltip?.classList.add('hidden');
  }

  function handleTextSelection(sourceEl = null) {
    let selectedWord = '';
    if (sourceEl && (sourceEl.tagName === 'TEXTAREA' || sourceEl.tagName === 'INPUT')) {
      const start = sourceEl.selectionStart;
      const end = sourceEl.selectionEnd;
      if (start !== end) {
        selectedWord = sourceEl.value.slice(start, end).trim();
      }
    } else {
      selectedWord = window.getSelection()?.toString().trim() || '';
    }

    const cleanWord = selectedWord.replace(/[.,;:¡!¿?«»"()]/g, '').split(/\s+/)[0];
    if (!cleanWord || cleanWord.length < 3) {
      hideDictTooltip();
      return;
    }

    lastSelectionInfo = { word: cleanWord, targetInput: sourceEl };
    if (dom.dictTooltipBtn) {
      dom.dictTooltipBtn.textContent = `📖 Ver "${cleanWord}" en diccionario`;
    }
    dom.dictTooltip?.classList.remove('hidden');
  }

  [dom.obsInput, dom.appInput, dom.prayInput].forEach((ta) => {
    ta?.addEventListener('mouseup', () => handleTextSelection(ta));
    ta?.addEventListener('keyup', () => handleTextSelection(ta));
    ta?.addEventListener('touchend', () => setTimeout(() => handleTextSelection(ta), 80));
  });

  dom.citasContainer?.addEventListener('mouseup', () => handleTextSelection(null));
  dom.citasContainer?.addEventListener('touchend', () => setTimeout(() => handleTextSelection(null), 80));

  dom.dictTooltipBtn?.addEventListener('click', () => {
    if (lastSelectionInfo?.word) {
      openDictionaryDrawer(lastSelectionInfo.word);
      hideDictTooltip();
    }
  });

  /* ---------- 5. DRAWER / BOTTOM SHEET DEL DICCIONARIO ---------- */
  async function openDictionaryDrawer(term, localGlossaryMatch = null) {
    if (!dom.drawerBackdrop) return;
    dom.drawerBackdrop.classList.remove('hidden');
    if (dom.drawerTerm) dom.drawerTerm.textContent = term;
    if (dom.drawerBadge) dom.drawerBadge.textContent = 'Buscando...';
    if (dom.drawerBody) dom.drawerBody.innerHTML = '<p class="muted small">Consultando diccionario interno...</p>';
    activeDrawerEntry = null;

    const state = getState();
    const glossary = state.beginnerData?.glossary || [];
    const normTerm = normalizeText(term);
    const localHit =
      localGlossaryMatch ||
      glossary.find((g) =>
        (g.aliases || [g.term]).some((a) => normalizeText(a) === normTerm || normalizeText(a).includes(normTerm))
      );

    if (localHit) {
      activeDrawerEntry = {
        term: localHit.term,
        summary: localHit.simple,
        source: 'Glosario sencillo'
      };
      if (dom.drawerBadge) dom.drawerBadge.textContent = 'Glosario Offline';
      if (dom.drawerBody) {
        dom.drawerBody.innerHTML = `<p class="soap-drawer-def">${escapeHtml(localHit.simple)}</p>`;
      }
      return;
    }

    try {
      const { results, source } = await searchStrongDictionary(term, 'ALL');
      if (results && results.length > 0) {
        const top = results[0];
        const summaryText = top.esGloss || top.shortDef || stripStrongAndHtml(top.strongsDef || '');
        activeDrawerEntry = {
          term: `${term} (${top.id})`,
          summary: summaryText,
          source: `Strong ${top.id}`
        };
        if (dom.drawerBadge) {
          dom.drawerBadge.textContent = `${top.id} · ${source === 'offline' ? 'Offline' : 'Strong'}`;
        }
        if (dom.drawerBody) {
          dom.drawerBody.innerHTML = `
            <div class="soap-drawer-lemma">
              <strong>${escapeHtml(top.lemma || '')}</strong>
              ${top.xlit ? `<span class="muted">(${escapeHtml(top.xlit)})</span>` : ''}
            </div>
            <p class="soap-drawer-def">${escapeHtml(summaryText)}</p>
            ${top.usosEs ? `<p class="muted small"><strong>Usos:</strong> ${escapeHtml(top.usosEs)}</p>` : ''}
          `;
        }
        return;
      }
    } catch {
      // fallback below
    }

    if (dom.drawerBadge) dom.drawerBadge.textContent = 'Sin resultados';
    if (dom.drawerBody) {
      dom.drawerBody.innerHTML = `<p class="muted small">No se encontró «${escapeHtml(term)}» en el diccionario local. Puedes descargar el paquete Strong en Biblioteca para consultas 100% offline.</p>`;
    }
  }

  dom.drawerCloseBtn?.addEventListener('click', () => {
    dom.drawerBackdrop?.classList.add('hidden');
  });

  dom.drawerBackdrop?.addEventListener('click', (e) => {
    if (e.target === dom.drawerBackdrop) {
      dom.drawerBackdrop.classList.add('hidden');
    }
  });

  dom.drawerInsertBtn?.addEventListener('click', () => {
    if (!activeDrawerEntry) {
      showToast('No hay definición para insertar');
      return;
    }
    const line = `• ${activeDrawerEntry.term}: ${activeDrawerEntry.summary}`;
    const current = dom.obsInput?.value || '';
    const next = current ? `${current.trimEnd()}\n${line}` : line;
    if (dom.obsInput) dom.obsInput.value = next;

    if (!draft.definicionesAnexadas.some((d) => d.term === activeDrawerEntry.term)) {
      draft.definicionesAnexadas.push({ ...activeDrawerEntry });
    }
    syncDraftFromInputs();
    renderAnnexedDefinitions();
    openSoapStep('observacion');
    dom.drawerBackdrop?.classList.add('hidden');
    showToast('Definición anexada a Observación');
  });

  /* ---------- 6. SINCRONIZACIÓN, GUARDADO Y EXPORTACIÓN DEL BORRADOR ---------- */
  function syncDraftFromInputs() {
    draft.titulo = dom.titleInput?.value || '';
    draft.fecha = dom.dateInput?.value || new Date().toISOString().slice(0, 10);
    draft.observacion = dom.obsInput?.value || '';
    draft.aplicacion = dom.appInput?.value || '';
    draft.oracion = dom.prayInput?.value || '';
    persistDraft();
  }

  function populateFormFromDraft() {
    if (dom.titleInput) dom.titleInput.value = draft.titulo || '';
    if (dom.dateInput) dom.dateInput.value = draft.fecha || new Date().toISOString().slice(0, 10);
    if (dom.obsInput) dom.obsInput.value = draft.observacion || '';
    if (dom.appInput) dom.appInput.value = draft.aplicacion || '';
    if (dom.prayInput) dom.prayInput.value = draft.oracion || '';
    renderCitas();
    renderAnnexedDefinitions();
  }

  dom.titleInput?.addEventListener('input', syncDraftFromInputs);
  dom.dateInput?.addEventListener('change', syncDraftFromInputs);

  dom.resetBtn?.addEventListener('click', () => {
    draft = createEmptyDraft();
    persistDraft();
    populateFormFromDraft();
    showToast('Borrador limpio');
  });

  function formatDevotionalText(d) {
    const citasTxt = (d.citas || []).map((c) => `${c.ref} (${c.version}):\n"${c.text}"`).join('\n\n');
    const defsTxt = (d.definicionesAnexadas || []).map((x) => `- ${x.term}: ${x.summary}`).join('\n');
    return [
      d.titulo ? `${d.titulo}${d.fecha ? ` (${d.fecha})` : ''}` : '',
      citasTxt,
      d.observacion,
      defsTxt,
      d.aplicacion,
      d.oracion
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  dom.exportBtn?.addEventListener('click', async () => {
    syncDraftFromInputs();
    const text = formatDevotionalText(draft);
    try {
      await navigator.clipboard.writeText(text);
      showToast('Devocional copiado al portapapeles');
    } catch {
      showToast('No se pudo copiar');
    }
  });

  dom.form.addEventListener('submit', (e) => {
    e.preventDefault();
    syncDraftFromInputs();
    if (!draft.titulo.trim()) {
      showToast('Escribe un título para tu devocional');
      dom.titleInput?.focus();
      return;
    }

    const record = {
      ...draft,
      id: draft.id || `dev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      updatedAt: Date.now()
    };

    const existingIdx = savedList.findIndex((x) => x.id === record.id);
    if (existingIdx >= 0) {
      savedList[existingIdx] = record;
      showToast('Devocional actualizado');
    } else {
      savedList.unshift(record);
      showToast('Devocional guardado');
    }

    persistSavedDevotionals();
    draft = createEmptyDraft();
    persistDraft();
    populateFormFromDraft();
    renderSavedDevotionals();
    document.querySelector('[data-prayer-tab="list"]')?.click();
  });

  function renderSavedDevotionals() {
    if (!dom.savedContainer) return;
    dom.savedContainer.innerHTML = '';
    if (!savedList.length) {
      dom.savedContainer.innerHTML = `
        <div class="empty-state">
          <p style="margin:0 0 8px">Aún no tienes devocionales guardados.</p>
          <button type="button" class="btn-primary" id="btn-empty-create-devotional">Crear mi primer devocional</button>
        </div>
      `;
      document.getElementById('btn-empty-create-devotional')?.addEventListener('click', () => {
        document.querySelector('[data-prayer-tab="create"]')?.click();
      });
      return;
    }

    const heading = document.createElement('h3');
    heading.className = 'section-heading';
    heading.style.margin = '12px 0 8px';
    heading.textContent = 'Devocionales SOAP guardados';
    dom.savedContainer.appendChild(heading);

    for (const item of savedList) {
      const card = document.createElement('article');
      card.className = 'prayer-card';
      const citasLine = (item.citas || []).map((c) => c.ref).join(' · ');
      const isShared = Boolean(item.sharedRemoteId);
      card.innerHTML = `
        <div class="prayer-card-head">
          <div style="display:flex;gap:6px;align-items:center">
            <span class="badge badge-accent">Devocional SOAP</span>
            ${isShared ? '<span class="badge badge-ok">✓ Compartido</span>' : ''}
          </div>
          <span class="muted small">${escapeHtml(item.fecha || '')}</span>
        </div>
        <h3 class="prayer-card-title">${escapeHtml(item.titulo)}</h3>
        ${citasLine ? `<div class="muted small">📖 ${escapeHtml(citasLine)}</div>` : ''}
        ${item.observacion ? `<p class="prayer-card-body"><strong>O:</strong> ${escapeHtml(item.observacion.slice(0, 140))}${item.observacion.length > 140 ? '...' : ''}</p>` : ''}
        <div class="prayer-card-actions">
          <button type="button" class="chip" data-act="edit">Editar</button>
          <button type="button" class="chip" data-act="copy">Copiar</button>
          <button type="button" class="chip" data-act="share-church">${isShared ? '🔄 Actualizar en iglesia' : '🤝 Compartir con la iglesia'}</button>
          <button type="button" class="chip chip-danger" data-act="delete">Eliminar</button>
        </div>
      `;
      const shareBtn = card.querySelector('[data-act="share-church"]');
      shareBtn?.addEventListener('click', async () => {
        if (isSharing) {
          showToast('Ya se está publicando un devocional, espera un momento...');
          return;
        }
        const st = getState();
        if (!st.currentUser) {
          showToast('Inicia sesión para compartir con la iglesia');
          openAuthModal?.();
          return;
        }
        isSharing = true;
        shareBtn.disabled = true;
        const prevLabel = shareBtn.textContent;
        shareBtn.textContent = 'Publicando...';
        try {
          const payload = {
            user_id: st.currentUser.id,
            autor_nombre: st.currentProfile?.nombre || 'Miembro',
            fecha: item.fecha || new Date().toISOString().slice(0, 10),
            titulo: item.titulo,
            citas: item.citas || [],
            observacion: item.observacion || '',
            aplicacion: item.aplicacion || '',
            oracion: item.oracion || ''
          };
          let result = null;
          if (item.sharedRemoteId && updateSharedDevotional) {
            try {
              result = await updateSharedDevotional(item.sharedRemoteId, {
                titulo: payload.titulo,
                fecha: payload.fecha,
                citas: payload.citas,
                observacion: payload.observacion,
                aplicacion: payload.aplicacion,
                oracion: payload.oracion,
                autor_nombre: payload.autor_nombre
              });
              showToast('Devocional actualizado en la iglesia');
            } catch {
              result = null;
            }
          }
          if (!result) {
            result = await shareDevotionalToChurch(payload);
            showToast(result._updatedExisting ? 'Devocional actualizado (ya existía)' : 'Devocional compartido con la iglesia');
          }
          if (result?.id) {
            item.sharedRemoteId = result.id;
            persistSavedDevotionals();
          }
          renderSavedDevotionals();
        } catch (err) {
          showToast(err.message || 'No se pudo compartir');
          shareBtn.disabled = false;
          shareBtn.textContent = prevLabel;
        } finally {
          isSharing = false;
        }
      });
      card.querySelector('[data-act="edit"]')?.addEventListener('click', () => {
        draft = { ...createEmptyDraft(), ...JSON.parse(JSON.stringify(item)) };
        persistDraft();
        populateFormFromDraft();
        document.querySelector('[data-prayer-tab="create"]')?.click();
      });
      card.querySelector('[data-act="copy"]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(formatDevotionalText(item));
          showToast('Devocional copiado');
        } catch {
          showToast('No se pudo copiar');
        }
      });
      card.querySelector('[data-act="delete"]')?.addEventListener('click', () => {
        savedList = savedList.filter((x) => x.id !== item.id);
        persistSavedDevotionals();
        renderSavedDevotionals();
        showToast('Devocional eliminado');
      });
      dom.savedContainer.appendChild(card);
    }
  }

  populateFormFromDraft();
  renderSavedDevotionals();

  return {
    addCitationFromString,
    setTeachingDraft(teaching) {
      draft = createEmptyDraft();
      draft.titulo = teaching.title ? `Devocional: ${teaching.title}` : '';
      draft.oracion = teaching.prayerPrompt || '';
      persistDraft();
      populateFormFromDraft();
      if (teaching.verseRef) {
        addCitationFromString(teaching.verseRef);
      }
    }
  };
}
