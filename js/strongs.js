import { cleanHebrewDisplay, hasHebrew, transliterateHebrew } from './hebrew.js';
import { cleanGreekDisplay, hasGreek, transliterateGreek } from './greek.js';

const STRONG_TAG_ANY_RE = /<S>\s*([HG]?\d+)\s*<\/S>/i;
const SUP_RE = /<sup>(.*?)<\/sup>/gi;

export function normalizeStrongId(raw, hint = '') {
  const str = String(raw || '').trim().toUpperCase();
  if (!str) return '';
  const match = str.match(/^([HG])?0*(\d+)$/);
  if (!match) return '';
  let prefix = match[1] || '';
  const num = Number(match[2]);
  if (!num || Number.isNaN(num)) return '';
  if (!prefix) {
    if (typeof hint === 'number') {
      prefix = hint <= 39 ? 'H' : 'G';
    } else {
      const h = String(hint || '').toUpperCase();
      if (h === 'NT' || h === 'G' || h === 'EL' || h === 'GRC') prefix = 'G';
      else prefix = 'H';
    }
  }
  return `${prefix}${num}`;
}

export function extractStrongIdsFromText(text, bookOrHint = '') {
  if (!text) return [];
  const ids = [];
  const seen = new Set();
  const re = /<S>\s*([HG]?\d+)\s*<\/S>/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    const id = normalizeStrongId(m[1], bookOrHint);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function hasStrongTags(text) {
  return STRONG_TAG_ANY_RE.test(String(text || ''));
}

export function isStrongCapableVersion(shortName, versionsList = []) {
  const upper = String(shortName || '').toUpperCase();
  if (['KJV', 'ASV', 'WLCA', 'TISCH'].includes(upper)) return true;
  const meta = versionsList.find((v) => v.short_name === shortName);
  return Boolean(meta && meta.hasStrongs);
}

export function stripStrongAndHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<S>.*?<\/S>/gi, '')
    .replace(/<sup>.*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\{[פס]\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses a verse with <S>...</S> tags into renderable tokens.
 * Supports adjacent tags (e.g. "ever<S>753</S> <S>3117</S>"),
 * Hebrew maqaf-joined words ("עַל־<S>5921</S>מֵי<S>4325</S>"),
 * and standalone leading/untranslated Strong tags ("<S>1161</S>").
 */
export function parseTaggedVerse(rawText, bookOrHint = '') {
  const footnotes = [];
  const withoutSup = String(rawText || '').replace(SUP_RE, (_, note) => {
    const cleanNote = String(note || '').replace(/<S>.*?<\/S>/gi, '').replace(/<[^>]+>/g, '').trim();
    if (cleanNote) footnotes.push(cleanNote);
    return '';
  });

  const cleanedSource = withoutSup.replace(/\{[פס]\}/g, '');
  const scanner = /(<S>\s*[HG]?\d+\s*<\/S>|\s+|[^\s<\u05BE]+(?:\u05BE)?)/gi;
  const rawParts = cleanedSource.match(scanner) || [];

  const tokens = [];
  let lastWordToken = null;

  for (const part of rawParts) {
    const sMatch = part.match(/^<S>\s*([HG]?\d+)\s*<\/S>$/i);
    if (sMatch) {
      const strongId = normalizeStrongId(sMatch[1], bookOrHint);
      if (!strongId) continue;
      if (lastWordToken) {
        if (!lastWordToken.strongs.includes(strongId)) {
          lastWordToken.strongs.push(strongId);
        }
      } else {
        const implied = { type: 'implied', word: '·', trailingPunct: '', strongs: [strongId] };
        tokens.push(implied);
        lastWordToken = implied;
      }
      continue;
    }

    if (/^\s+$/.test(part)) {
      tokens.push({ type: 'space', text: ' ' });
      continue;
    }

    // Separate trailing punctuation (keeping Hebrew Sof Pasuq/Maqaf/Greek middle dot neat)
    const pMatch = part.match(/^(.*?)([.,;:!?·׃׀]+)$/);
    let wordBody = pMatch && pMatch[1] ? pMatch[1] : part;
    const trailingPunct = pMatch && pMatch[1] ? pMatch[2] : '';

    // Clean cantillation marks for Hebrew display while keeping niqqud
    if (hasHebrew(wordBody)) {
      wordBody = cleanHebrewDisplay(wordBody);
    }

    const tok = {
      type: 'word',
      word: wordBody,
      trailingPunct,
      strongs: []
    };
    tokens.push(tok);
    lastWordToken = tok;
  }

  return { tokens, footnotes };
}

/**
 * Builds BLB-style interlinear rows for a verse.
 * Prefers original Hebrew (WLCa) or Greek (TISCH) with KJV glosses + lexicon lookup.
 */
export function buildInterlinearRows(bookId, originalText, kjvText, lexiconMap, translitStyle = 'es') {
  const bNum = Number(bookId);
  const isOT = bNum <= 39;

  // Build KJV gloss index: strongId -> array of English renderings in this verse
  const kjvGlossMap = new Map();
  if (kjvText && hasStrongTags(kjvText)) {
    const { tokens: kjvTokens } = parseTaggedVerse(kjvText, bNum);
    for (let i = 0; i < kjvTokens.length; i++) {
      const t = kjvTokens[i];
      if ((t.type === 'word' || t.type === 'implied') && t.strongs.length > 0) {
        const wordText = t.type === 'word' ? t.word : '';
        if (!wordText) continue;
        for (const sid of t.strongs) {
          if (!kjvGlossMap.has(sid)) kjvGlossMap.set(sid, []);
          const arr = kjvGlossMap.get(sid);
          if (!arr.includes(wordText)) arr.push(wordText);
        }
      }
    }
  }

  const rows = [];

  if (originalText && hasStrongTags(originalText)) {
    const { tokens } = parseTaggedVerse(originalText, bNum);
    for (const t of tokens) {
      if (t.type !== 'word' || !t.word) continue;
      // Skip standalone paseq separator marks
      if (/^[׃׀\s]+$/.test(t.word)) continue;

      const isHeb = hasHebrew(t.word);
      const isGrk = hasGreek(t.word);
      const translit = isHeb
        ? transliterateHebrew(t.word, translitStyle)
        : isGrk
          ? transliterateGreek(t.word, translitStyle)
          : '';

      const primaryStrong = t.strongs[0] || '';
      const entry = primaryStrong ? lexiconMap.get(primaryStrong) : null;
      const kjvGloss = t.strongs
        .map((sid) => (kjvGlossMap.get(sid) || []).join('/'))
        .filter(Boolean)
        .join(' · ');

      rows.push({
        original: t.word,
        punct: t.trailingPunct || '',
        translit,
        strongs: t.strongs,
        lang: isOT ? 'H' : 'G',
        kjvGloss: kjvGloss || entry?.shortDef || '',
        esGloss: entry?.esGloss || '',
        shortDef: entry?.shortDef || '',
        lemma: entry?.lemma || ''
      });
    }
    return rows;
  }

  // Fallback: build rows from KJV tagged text enriched with lexicon lemma + transliteration
  if (kjvText && hasStrongTags(kjvText)) {
    const { tokens } = parseTaggedVerse(kjvText, bNum);
    for (const t of tokens) {
      if ((t.type !== 'word' && t.type !== 'implied') || t.strongs.length === 0) continue;
      const primaryStrong = t.strongs[0];
      const entry = lexiconMap.get(primaryStrong);
      rows.push({
        original: entry?.lemma || (isOT ? 'עברית' : 'Ελληνικά'),
        punct: '',
        translit: entry?.xlit || '',
        strongs: t.strongs,
        lang: isOT ? 'H' : 'G',
        kjvGloss: t.type === 'word' ? t.word : '[implícito]',
        esGloss: entry?.esGloss || '',
        shortDef: entry?.shortDef || '',
        lemma: entry?.lemma || ''
      });
    }
    return rows;
  }

  // Last fallback: untagged original Hebrew or Greek words (e.g. WLC/DHNT)
  if (originalText) {
    const clean = isOT ? cleanHebrewDisplay(originalText) : cleanGreekDisplay(originalText);
    const words = clean.split(/\s+/).filter(Boolean);
    for (const w of words) {
      const translit = hasHebrew(w)
        ? transliterateHebrew(w, translitStyle)
        : hasGreek(w)
          ? transliterateGreek(w, translitStyle)
          : '';
      rows.push({
        original: w,
        punct: '',
        translit,
        strongs: [],
        lang: isOT ? 'H' : 'G',
        kjvGloss: '',
        esGloss: '',
        shortDef: '',
        lemma: ''
      });
    }
  }

  return rows;
}

/**
 * Normalizes a Bolls BDBT dictionary item into our unified schema.
 */
export function normalizeBdbtEntry(raw) {
  if (!raw || !raw.topic) return null;
  const id = normalizeStrongId(raw.topic);
  if (!id) return null;
  const lang = id[0];
  const num = Number(id.slice(1));
  const defHtml = String(raw.definition || '');

  // Extract Part of Speech, Origin, TWOT/TDNT, Strong's section from BDBT HTML if present
  const posMatch = defHtml.match(/Part\(s\)\s*of\s*speech:\s*([^<\n]+)/i);
  const originMatch = defHtml.match(/Origin:\s*([\s\S]*?)(?:<p|TWOT|TDNT|Part\(s\)|Strong's|$)/i);
  const twotMatch = defHtml.match(/(TWOT|TDNT)\s*entry:\s*([\s\S]*?)(?:<p|Part\(s\)|Strong|$)/i);

  return {
    id,
    lang,
    num,
    lemma: String(raw.lexeme || '').trim(),
    xlit: String(raw.transliteration || '').trim(),
    pron: String(raw.pronunciation || '').trim(),
    pos: posMatch ? posMatch[1].trim() : '',
    shortDef: String(raw.short_definition || '').trim(),
    strongsDef: '',
    outlineHtml: defHtml,
    derivation: originMatch ? originMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '',
    kjvDef: '',
    twotOrTdnt: twotMatch ? `${twotMatch[1]} ${twotMatch[2].replace(/<[^>]+>/g, '').trim()}` : '',
    esGloss: '',
    source: 'bdbt',
    updatedAt: Date.now()
  };
}

/**
 * Normalizes an OpenScriptures Hebrew or Greek dictionary item.
 */
export function normalizeOpenScripturesEntry(rawKey, rawObj) {
  const id = normalizeStrongId(rawKey);
  if (!id || !rawObj) return null;
  const lang = id[0];
  const num = Number(id.slice(1));
  const strongsDef = String(rawObj.strongs_def || '').trim();
  const kjvDef = String(rawObj.kjv_def || '').trim();
  const shortDef = kjvDef
    ? kjvDef.replace(/\[idiom\]/gi, '').split(/[;,]/)[0].trim()
    : strongsDef.slice(0, 90);

  return {
    id,
    lang,
    num,
    lemma: String(rawObj.lemma || '').trim(),
    xlit: String(rawObj.xlit || rawObj.translit || '').trim(),
    pron: String(rawObj.pron || '').trim(),
    pos: '',
    shortDef,
    strongsDef,
    outlineHtml: '',
    derivation: String(rawObj.derivation || '').trim(),
    kjvDef,
    twotOrTdnt: '',
    esGloss: '',
    source: 'openscriptures',
    updatedAt: Date.now()
  };
}

/**
 * Safely renders BDBT / Strong's HTML definition into a DOM DocumentFragment,
 * converting Strong's cross-references (H#### / G####) into interactive buttons.
 */
export function renderSanitizedLexiconHtml(htmlStr, onStrongClick) {
  const frag = document.createDocumentFragment();
  if (!htmlStr) return frag;

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${htmlStr}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return frag;

  const ALLOWED_TAGS = new Set(['P', 'OL', 'UL', 'LI', 'B', 'STRONG', 'I', 'EM', 'BR', 'SPAN', 'DIV', 'HE', 'EL', 'A']);

  function processTextWithStrongRefs(text) {
    const out = document.createDocumentFragment();
    const parts = text.split(/(\b[HG]\d{1,5}\b)/gi);
    for (const part of parts) {
      if (/^[HG]\d{1,5}$/i.test(part)) {
        const sid = normalizeStrongId(part);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'strong-inline-ref';
        btn.dataset.strongId = sid;
        btn.textContent = sid;
        if (onStrongClick) {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            onStrongClick(sid);
          });
        }
        out.appendChild(btn);
      } else if (part) {
        out.appendChild(document.createTextNode(part));
      }
    }
    return out;
  }

  function walk(node, targetParent) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        targetParent.appendChild(processTextWithStrongRefs(child.textContent || ''));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const tag = child.tagName.toUpperCase();
      if (!ALLOWED_TAGS.has(tag)) {
        walk(child, targetParent);
        continue;
      }

      if (tag === 'A') {
        const href = child.getAttribute('href') || '';
        const refMatch = href.match(/S:([HG]\d+)/i) || (child.textContent || '').match(/\b([HG]\d+)\b/i);
        if (refMatch) {
          const sid = normalizeStrongId(refMatch[1]);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'strong-inline-ref';
          btn.dataset.strongId = sid;
          btn.textContent = child.textContent?.trim() || sid;
          if (onStrongClick) {
            btn.addEventListener('click', (e) => {
              e.stopPropagation();
              onStrongClick(sid);
            });
          }
          targetParent.appendChild(btn);
        } else {
          const span = document.createElement('span');
          span.className = 'lex-ref-tag';
          span.textContent = child.textContent || '';
          targetParent.appendChild(span);
        }
        continue;
      }

      if (tag === 'HE') {
        const span = document.createElement('span');
        span.className = 'hebrew-inline';
        span.dir = 'rtl';
        span.lang = 'he';
        span.textContent = child.textContent || '';
        targetParent.appendChild(span);
        continue;
      }

      if (tag === 'EL') {
        const span = document.createElement('span');
        span.className = 'greek-inline';
        span.lang = 'el';
        span.textContent = child.textContent || '';
        targetParent.appendChild(span);
        continue;
      }

      if (tag === 'BR') {
        targetParent.appendChild(document.createElement('br'));
        continue;
      }

      const el = document.createElement(tag.toLowerCase());
      if (tag === 'OL' && child.getAttribute('type')) {
        el.setAttribute('type', child.getAttribute('type'));
      }
      if (child.className && typeof child.className === 'string') {
        if (child.className.includes('li260')) el.className = 'bdb-li';
        if (child.className.includes('bdb_def') || child.className.includes('def')) el.className = 'bdb-section-head';
      }
      walk(child, el);
      targetParent.appendChild(el);
    }
  }

  walk(root, frag);
  return frag;
}
