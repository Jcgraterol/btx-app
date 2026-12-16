import { cleanHebrewDisplay, hasHebrew, transliterateHebrew } from './hebrew.js';
import { cleanGreekDisplay, hasGreek, transliterateGreek } from './greek.js';
import { applyOfflineSpanishNormalization } from './strongs-es.js';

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
  if (['WLCA', 'TISCH', 'KJV', 'ASV'].includes(upper)) return true;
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

    const pMatch = part.match(/^(.*?)([.,;:!?·׃׀]+)$/);
    let wordBody = pMatch && pMatch[1] ? pMatch[1] : part;
    const trailingPunct = pMatch && pMatch[1] ? pMatch[2] : '';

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
 * Builds BLB-style interlinear rows for a verse using original Hebrew (WLCa)
 * or Greek (TISCH) aligned with the Spanish Strong's lexicon (and BTX3 context).
 */
export function buildInterlinearRows(bookId, originalText, btx3Text, lexiconMap, translitStyle = 'es') {
  const bNum = Number(bookId);
  const isOT = bNum <= 39;
  const rows = [];

  void btx3Text;

  if (originalText && hasStrongTags(originalText)) {
    const { tokens } = parseTaggedVerse(originalText, bNum);
    for (const t of tokens) {
      if (t.type !== 'word' || !t.word) continue;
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

      rows.push({
        original: t.word,
        punct: t.trailingPunct || '',
        translit,
        strongs: t.strongs,
        lang: isOT ? 'H' : 'G',
        esGloss: entry?.esGloss || entry?.shortDef || '',
        shortDef: entry?.shortDef || '',
        lemma: entry?.lemma || ''
      });
    }
    return rows;
  }

  // Fallback: untagged original Hebrew or Greek words (WLC/DHNT)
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
        esGloss: '',
        shortDef: '',
        lemma: ''
      });
    }
  }

  return rows;
}

/**
 * Normalizes a Bolls BDBT dictionary item into our unified Spanish-ready schema.
 */
export function normalizeBdbtEntry(raw) {
  if (!raw || !raw.topic) return null;
  const id = normalizeStrongId(raw.topic);
  if (!id) return null;
  const lang = id[0];
  const num = Number(id.slice(1));
  const defHtml = String(raw.definition || '');

  const posMatch = defHtml.match(/Part\(s\)\s*of\s*speech:\s*([^<\n]+)/i);
  const originMatch = defHtml.match(/Origin:\s*([\s\S]*?)(?:<p|TWOT|TDNT|Part\(s\)|Strong's|$)/i);
  const twotMatch = defHtml.match(/(TWOT|TDNT)\s*entry:\s*([\s\S]*?)(?:<p|Part\(s\)|Strong|$)/i);

  return applyOfflineSpanishNormalization({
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
    usosEs: '',
    twotOrTdnt: twotMatch ? `${twotMatch[1]} ${twotMatch[2].replace(/<[^>]+>/g, '').trim()}` : '',
    esGloss: '',
    translatedEs: false,
    source: 'bdbt',
    updatedAt: Date.now()
  });
}

/**
 * Normalizes an OpenScriptures Hebrew or Greek dictionary item into our Spanish-ready schema.
 */
export function normalizeOpenScripturesEntry(rawKey, rawObj) {
  const id = normalizeStrongId(rawKey);
  if (!id || !rawObj) return null;
  const lang = id[0];
  const num = Number(id.slice(1));
  const strongsDef = String(rawObj.strongs_def || '').trim();
  const rawUsage = String(rawObj.kjv_def || '').trim();
  const shortDef = rawUsage
    ? rawUsage.replace(/\[idiom\]/gi, '').split(/[;,]/)[0].trim()
    : strongsDef.slice(0, 90);

  return applyOfflineSpanishNormalization({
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
    usosEs: rawUsage,
    twotOrTdnt: '',
    esGloss: '',
    translatedEs: false,
    source: 'openscriptures',
    updatedAt: Date.now()
  });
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
