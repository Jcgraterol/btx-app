// Hebrew text detection, display cleanup, and phonetic transliteration (Spanish & Standard)

const HEBREW_CHAR_RE = /[\u0590-\u05FF]/;
const CANTILLATION_AND_METEG_RE = /[\u0591-\u05AF\u05BD\u05BF\u05C4\u05C5]/g;
const ALL_HEBREW_MARKS_RE = /[\u0591-\u05C7]/g;

// Unicode constants
const SHEVA = '\u05B0';
const HATAF_SEGOL = '\u05B1';
const HATAF_PATAH = '\u05B2';
const HATAF_QAMATS = '\u05B3';
const HIRIQ = '\u05B4';
const TSERE = '\u05B5';
const SEGOL = '\u05B6';
const PATAH = '\u05B7';
const QAMATS = '\u05B8';
const HOLAM = '\u05B9';
const HOLAM_VAV = '\u05BA';
const QUBUTS = '\u05BB';
const DAGESH = '\u05BC';
const METEG = '\u05BD';
const MAQAF = '\u05BE';
const PASEQ = '\u05C0';
const SHIN_DOT = '\u05C1';
const SIN_DOT = '\u05C2';
const SOF_PASUQ = '\u05C3';
const QAMATS_QATAN = '\u05C7';

const VOWEL_SET = new Set([
  SHEVA,
  HATAF_SEGOL,
  HATAF_PATAH,
  HATAF_QAMATS,
  HIRIQ,
  TSERE,
  SEGOL,
  PATAH,
  QAMATS,
  HOLAM,
  HOLAM_VAV,
  QUBUTS,
  QAMATS_QATAN
]);

const SHORT_VOWELS = new Set([HIRIQ, PATAH, SEGOL, QUBUTS, QAMATS_QATAN]);

const VOWEL_VALUE = {
  [HATAF_SEGOL]: 'e',
  [HATAF_PATAH]: 'a',
  [HATAF_QAMATS]: 'o',
  [HIRIQ]: 'i',
  [TSERE]: 'e',
  [SEGOL]: 'e',
  [PATAH]: 'a',
  [QAMATS]: 'a',
  [HOLAM]: 'o',
  [HOLAM_VAV]: 'o',
  [QUBUTS]: 'u',
  [QAMATS_QATAN]: 'o'
};

export function hasHebrew(str) {
  return HEBREW_CHAR_RE.test(String(str || ''));
}

export function stripHebrewMarks(str) {
  return String(str || '').replace(ALL_HEBREW_MARKS_RE, '');
}

export function cleanHebrewDisplay(str) {
  return String(str || '')
    .replace(/<S>.*?<\/S>/gi, '')
    .replace(/<sup>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(CANTILLATION_AND_METEG_RE, '')
    .replace(/\{[פס]\}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isHebrewVersion(shortName, versionsList = []) {
  const upper = String(shortName || '').toUpperCase();
  if (upper === 'WLC' || upper === 'WLCA' || upper === 'WLCC' || upper === 'DHNT' || upper === 'HEB' || upper === 'HAC') return true;
  const meta = versionsList.find((v) => v.short_name === shortName);
  if (!meta) return false;
  const lang = String(meta.language || '').toLowerCase();
  return meta.dir === 'rtl' || lang === 'he' || lang.includes('hebr') || lang.includes('עבר');
}

function isHebrewLetter(ch) {
  const code = ch.charCodeAt(0);
  return code >= 0x05d0 && code <= 0x05ea;
}

function isHebrewMark(ch) {
  const code = ch.charCodeAt(0);
  return code >= 0x0591 && code <= 0x05c7;
}

function parseHebrewWord(word) {
  const clusters = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (isHebrewLetter(ch)) {
      clusters.push({
        base: ch,
        dagesh: false,
        shinDot: false,
        sinDot: false,
        meteg: false,
        vowel: ''
      });
    } else if (isHebrewMark(ch) && clusters.length > 0) {
      const curr = clusters[clusters.length - 1];
      if (ch === DAGESH) {
        curr.dagesh = true;
      } else if (ch === SHIN_DOT) {
        curr.shinDot = true;
      } else if (ch === SIN_DOT) {
        curr.sinDot = true;
      } else if (ch === METEG) {
        curr.meteg = true;
      } else if (VOWEL_SET.has(ch)) {
        curr.vowel = ch;
      }
    }
  }
  return clusters;
}

function hasAnyVowels(clusters) {
  return clusters.some((c) => c.vowel !== '' || c.dagesh || c.shinDot || c.sinDot);
}

function getConsonantText(cluster, nextCluster, style, isFinal) {
  const isEs = style === 'es';
  const b = cluster.base;

  switch (b) {
    case 'א':
      return '';
    case 'ב':
      return cluster.dagesh ? 'b' : 'v';
    case 'ג':
      return 'g';
    case 'ד':
      return 'd';
    case 'ה':
      if (isFinal && !cluster.dagesh && !cluster.vowel) return '';
      return 'h';
    case 'ו':
      return 'v';
    case 'ז':
      return 'z';
    case 'ח':
      return isEs ? 'j' : 'kh';
    case 'ט':
      return 't';
    case 'י':
      return 'y';
    case 'כ':
    case 'ך':
      return cluster.dagesh ? 'k' : isEs ? 'j' : 'kh';
    case 'ל':
      return 'l';
    case 'מ':
    case 'ם':
      return 'm';
    case 'נ':
    case 'ן':
      return 'n';
    case 'ס':
      return 's';
    case 'ע':
      return "'";
    case 'פ':
    case 'ף':
      return cluster.dagesh ? 'p' : 'f';
    case 'צ':
    case 'ץ':
      return isEs ? 'ts' : 'tz';
    case 'ק':
      return 'k';
    case 'ר':
      return 'r';
    case 'ש':
      if (cluster.sinDot) return 's';
      return 'sh';
    case 'ת':
      return 't';
    default:
      return '';
  }
}

function isQamatsQatan(clusters, idx, prevClosedVowel) {
  const c = clusters[idx];
  if (c.vowel === QAMATS_QATAN) return true;
  if (c.vowel !== QAMATS || c.meteg) return false;

  const plain = clusters.map((x) => x.base).join('');
  if (plain === 'כל' && !c.meteg) return true;

  // Closed unaccented syllable: Qamats without meteg followed by silent sheva
  const next = clusters[idx + 1];
  if (next && next.vowel === SHEVA) {
    // Check if next's sheva is silent (followed by another consonant without dagesh forte)
    const afterNext = clusters[idx + 2];
    if (afterNext && !next.dagesh) return true;
  }
  // Qamats without meteg followed by Hataf Qamats
  if (next && next.vowel === HATAF_QAMATS) return true;

  void prevClosedVowel;
  return false;
}

function isVocalSheva(clusters, idx, prevCluster, prevHadVocalSheva) {
  // Final letter sheva is always silent
  if (idx === clusters.length - 1) return false;
  // Word-initial sheva is always vocal
  if (idx === 0) return true;

  const curr = clusters[idx];
  const next = clusters[idx + 1];

  // First of two identical consonants has vocal sheva
  if (next && curr.base === next.base) return true;
  // Dagesh forte (medial dagesh after a vowel) makes sheva vocal
  if (curr.dagesh && prevCluster && prevCluster.vowel && prevCluster.vowel !== SHEVA) return true;
  // Second of two consecutive shevas in middle of word is vocal
  if (prevCluster && prevCluster.vowel === SHEVA && !prevHadVocalSheva) return true;
  // After a short vowel (and not dagesh forte), sheva is silent
  if (prevCluster && SHORT_VOWELS.has(prevCluster.vowel)) return false;
  // After Qamats Qatan, sheva is silent
  if (prevCluster && prevCluster.vowel === QAMATS && isQamatsQatan(clusters, idx - 1)) return false;
  // After a long vowel without meteg, sheva is typically silent (e.g. yomru, shomrim),
  // whereas with meteg it is vocal.
  if (prevCluster && prevCluster.meteg) return true;

  return false;
}

function transliterateWord(rawWord, style = 'es') {
  const clusters = parseHebrewWord(rawWord);
  if (clusters.length === 0) return '';

  const plain = clusters.map((c) => c.base).join('');

  // Special handling for the Tetragrammaton (יהוה)
  if (plain === 'יהוה') {
    const hasElohimVowels = clusters[0]?.vowel === HATAF_SEGOL || clusters[3]?.vowel === HIRIQ;
    if (hasElohimVowels) return 'Elohim';
    return style === 'es' ? 'Adonai' : 'YHWH';
  }
  // Prefixed Tetragrammaton (e.g. ביהוה, ליהוה, מיהוה, ויהוה, כיהוה, היהוה)
  if (plain.length === 5 && plain.endsWith('יהוה') && 'בכלמוה'.includes(plain[0])) {
    const prefixCons = getConsonantText(clusters[0], clusters[1], style, false);
    const prefixVowel = clusters[0].vowel
      ? clusters[0].vowel === SHEVA
        ? 'e'
        : VOWEL_VALUE[clusters[0].vowel] || ''
      : '';
    const hasElohimVowels = clusters[1]?.vowel === HATAF_SEGOL || clusters[4]?.vowel === HIRIQ;
    const name = hasElohimVowels ? 'Elohim' : style === 'es' ? 'Adonai' : 'YHWH';
    return `${prefixCons}${prefixVowel ? prefixVowel + '-' : ''}${name}`;
  }

  // Fallback for unpointed Hebrew text
  if (!hasAnyVowels(clusters)) {
    return clusters
      .map((c, idx) => getConsonantText(c, clusters[idx + 1], style, idx === clusters.length - 1))
      .join('');
  }

  let out = '';
  let prevHadVocalSheva = false;
  let lastVowel = '';

  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const prev = i > 0 ? clusters[i - 1] : null;
    const next = i + 1 < clusters.length ? clusters[i + 1] : null;
    const isFirst = i === 0;
    const isFinal = i === clusters.length - 1;

    // 1. Handle Shuruq: וּ with no other vowel (and not word-initial consonant vav with dagesh)
    if (c.base === 'ו' && c.dagesh && !c.vowel) {
      out += 'u';
      lastVowel = 'u';
      prevHadVocalSheva = false;
      continue;
    }

    // 2. Handle Holam Male: וֹ (vav with holam and no other vowel)
    if (c.base === 'ו' && (c.vowel === HOLAM || c.vowel === HOLAM_VAV) && !isFirst) {
      // If previous letter had no vowel and wasn't quiescent alef, it's 'o'
      if (prev && !prev.vowel) {
        out += 'o';
        lastVowel = 'o';
        prevHadVocalSheva = false;
        continue;
      }
      // If previous letter had a vowel (like אֱלֹהִים? no, עָוֺן -> avon), it's 'vo'
    }

    // 3. Handle Mater Lectionis Yod (י without vowel after i/e/a/o/u)
    if (c.base === 'י' && !c.vowel && !c.dagesh) {
      if (prev && prev.vowel === HIRIQ) {
        lastVowel = 'i';
        prevHadVocalSheva = false;
        continue;
      }
      if (prev && (prev.vowel === TSERE || prev.vowel === SEGOL)) {
        out += 'i';
        lastVowel = 'i';
        prevHadVocalSheva = false;
        continue;
      }
      // Suffix ָיו (e.g. יָדָיו -> yadav, פָּנָיו -> panav)
      if (isFinal === false && next && next.base === 'ו' && !next.vowel && next === clusters[clusters.length - 1] && prev && prev.vowel === QAMATS) {
        continue;
      }
      if (isFinal && prev && (prev.vowel === QAMATS || prev.vowel === PATAH || prev.vowel === HOLAM || prev.vowel === HOLAM_VAV || prev.vowel === QUBUTS || (prev.base === 'ו' && prev.dagesh))) {
        out += 'i';
        lastVowel = 'i';
        prevHadVocalSheva = false;
        continue;
      }
    }

    // 4. Handle Furtive Patah (Patah Genuva): final חַ, עַ, or הַּ after i, u, o, or tsere
    if (
      isFinal &&
      c.vowel === PATAH &&
      (c.base === 'ח' || c.base === 'ע' || (c.base === 'ה' && c.dagesh)) &&
      (lastVowel === 'i' || lastVowel === 'u' || lastVowel === 'o' || (prev && prev.vowel === TSERE))
    ) {
      const cons = c.base === 'ה' ? 'h' : getConsonantText(c, null, style, true);
      out += 'a' + cons;
      lastVowel = 'a';
      prevHadVocalSheva = false;
      continue;
    }

    // 5. Determine consonant output
    let cons = getConsonantText(c, next, style, isFinal);

    // Medial Alef with a vowel (or followed by Vav-vowel after silent sheva) gets glottal separator
    if (c.base === 'א' && !isFirst && !isFinal) {
      if (c.vowel && c.vowel !== SHEVA && lastVowel !== '') {
        cons = "'";
      } else if (!c.vowel && prev && prev.vowel === SHEVA && next && next.base === 'ו') {
        cons = "'";
      }
    }

    // Ayin at very start or very end can be omitted for cleaner phonetic reading in Spanish
    if (c.base === 'ע' && style === 'es' && (isFirst || isFinal)) {
      cons = '';
    }

    // 6. Determine vowel output
    let vowel = '';
    if (c.vowel === SHEVA) {
      const vocal = isVocalSheva(clusters, i, prev, prevHadVocalSheva);
      prevHadVocalSheva = vocal;
      if (vocal) vowel = 'e';
    } else if (c.vowel === QAMATS) {
      prevHadVocalSheva = false;
      vowel = isQamatsQatan(clusters, i) ? 'o' : 'a';
    } else if (c.vowel) {
      prevHadVocalSheva = false;
      vowel = VOWEL_VALUE[c.vowel] || '';
    } else {
      prevHadVocalSheva = false;
    }

    // Spanish orthographic adjustment: hard 'g' before 'e' or 'i' needs 'gu'
    if (style === 'es' && cons === 'g') {
      const upcomingVowel = vowel || (next && next.base === 'י' && !next.vowel ? 'i' : '');
      if (upcomingVowel === 'e' || upcomingVowel === 'i') {
        cons = 'gu';
      }
    }

    out += cons + vowel;
    if (vowel) {
      lastVowel = vowel;
    } else if (c.base === 'ו' && !c.vowel) {
      // consonant vav did not set a vowel
    }
  }

  return out;
}

export function transliterateHebrew(text, style = 'es') {
  const cleaned = cleanHebrewDisplay(text);
  if (!cleaned) return '';

  // Tokenize into Hebrew word sequences vs punctuation/whitespace/Maqaf/Sof Pasuq
  const tokens = cleaned.match(/[\u0590-\u05EA]+|[^\u0590-\u05EA]+/g);
  if (!tokens) return '';

  const parts = [];
  for (const tok of tokens) {
    if (HEBREW_CHAR_RE.test(tok)) {
      parts.push(transliterateWord(tok, style));
    } else {
      let sep = tok
        .replace(new RegExp(MAQAF, 'g'), '-')
        .replace(new RegExp(SOF_PASUQ, 'g'), '.')
        .replace(new RegExp(PASEQ, 'g'), ' ');
      parts.push(sep);
    }
  }

  let result = parts
    .join('')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  // Capitalize first letter of the verse
  result = result.replace(/^([^a-zA-Z]*)([a-z])/, (_, pre, ch) => pre + ch.toUpperCase());
  return result;
}
