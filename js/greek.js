// Koine Greek text detection, display cleanup, and phonetic transliteration (Spanish & Standard)

const GREEK_CHAR_RE = /[\u0370-\u03FF\u1F00-\u1FFF]/;

export function hasGreek(str) {
  return GREEK_CHAR_RE.test(String(str || ''));
}

export function isGreekVersion(shortName, versionsList = []) {
  const upper = String(shortName || '').toUpperCase();
  if (['TISCH', 'TR', 'NA28', 'SBLGNT', 'NTGT', 'LXX'].includes(upper)) return true;
  const meta = versionsList.find((v) => v.short_name === shortName);
  if (!meta) return false;
  const lang = String(meta.language || '').toLowerCase();
  return lang === 'el' || lang === 'grc' || lang.includes('greek') || lang.includes('grieg') || lang.includes('ελλην');
}

export function cleanGreekDisplay(str) {
  return String(str || '')
    .replace(/<S>.*?<\/S>/gi, '')
    .replace(/<sup>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const SINGLE_LETTER_MAP_STD = {
  'α': 'a', 'β': 'b', 'γ': 'g', 'δ': 'd', 'ε': 'e',
  'ζ': 'z', 'η': 'ē', 'θ': 'th', 'ι': 'i', 'κ': 'k',
  'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'ο': 'o',
  'π': 'p', 'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't',
  'υ': 'y', 'φ': 'ph', 'χ': 'ch', 'ψ': 'ps', 'ω': 'ō'
};

const SINGLE_LETTER_MAP_ES = {
  'α': 'a', 'β': 'b', 'γ': 'g', 'δ': 'd', 'ε': 'e',
  'ζ': 'z', 'η': 'e', 'θ': 'th', 'ι': 'i', 'κ': 'k',
  'λ': 'l', 'μ': 'm', 'ν': 'n', 'ξ': 'x', 'ο': 'o',
  'π': 'p', 'ρ': 'r', 'σ': 's', 'ς': 's', 'τ': 't',
  'υ': 'u', 'φ': 'f', 'χ': 'j', 'ψ': 'ps', 'ω': 'o'
};

const DIPHTHONGS_STD = {
  'αι': 'ai', 'ει': 'ei', 'οι': 'oi', 'υι': 'ui',
  'αυ': 'au', 'ευ': 'eu', 'ηυ': 'ēu', 'ου': 'ou'
};

const DIPHTHONGS_ES = {
  'αι': 'ai', 'ει': 'ei', 'οι': 'oi', 'υι': 'ui',
  'αυ': 'au', 'ευ': 'eu', 'ηυ': 'eu', 'ου': 'u'
};

const NASAL_GAMMA = new Set(['γ', 'κ', 'ξ', 'χ']);

function stripGreekAccentsKeepInfo(ch) {
  const nfd = ch.normalize('NFD');
  const base = nfd[0];
  const marks = nfd.slice(1);
  return {
    base: base.toLowerCase(),
    isUpper: base !== base.toLowerCase(),
    rough: marks.includes('\u0314'),
    diaeresis: marks.includes('\u0308'),
    iotaSub: marks.includes('\u0345')
  };
}

function transliterateGreekWord(rawWord, style = 'es') {
  const letters = Array.from(rawWord).map(stripGreekAccentsKeepInfo);
  const map = style === 'es' ? SINGLE_LETTER_MAP_ES : SINGLE_LETTER_MAP_STD;
  const diph = style === 'es' ? DIPHTHONGS_ES : DIPHTHONGS_STD;

  let out = '';
  for (let i = 0; i < letters.length; i++) {
    const curr = letters[i];
    const next = i + 1 < letters.length ? letters[i + 1] : null;
    const prev = i > 0 ? letters[i - 1] : null;

    if (!map[curr.base]) continue;

    // Rough breathing at start of word (or second vowel of initial diphthong)
    let prefixH = '';
    if (curr.rough && curr.base === 'ρ') {
      out += curr.isUpper ? 'Rh' : 'rh';
      continue;
    }

    // Check diphthong if next letter has no diaeresis
    if (next && !next.diaeresis) {
      const pair = curr.base + next.base;
      if (diph[pair]) {
        const hasRough = curr.rough || next.rough;
        if (hasRough) prefixH = 'h';
        let chunk = prefixH + diph[pair];
        if (curr.isUpper || (hasRough && i === 0 && letters[0].isUpper)) {
          chunk = chunk[0].toUpperCase() + chunk.slice(1);
        }
        if (next.iotaSub) chunk += 'i';
        out += chunk;
        i += 1;
        continue;
      }
    }

    if (curr.rough && (!prev || prev.base === 'ρ')) {
      prefixH = 'h';
    }

    // Nasal gamma before γ, κ, ξ, χ
    let val = map[curr.base];
    if (curr.base === 'γ' && next && NASAL_GAMMA.has(next.base)) {
      val = 'n';
    }

    // Spanish orthography adjustment: hard 'g' before e/i -> 'gu' if needed? Keep 'g' phonetic or 'gu'
    // In biblical transliteration, "angelos" / "logos" / "ge" is clearer with 'g' or standard 'g'.

    let chunk = prefixH + val;
    if (curr.isUpper && chunk.length > 0) {
      chunk = chunk[0].toUpperCase() + chunk.slice(1);
    }
    if (curr.iotaSub) chunk += 'i';
    out += chunk;
  }

  return out;
}

export function transliterateGreek(text, style = 'es') {
  const cleaned = cleanGreekDisplay(text);
  if (!cleaned) return '';

  const tokens = cleaned.match(/[\u0370-\u03FF\u1F00-\u1FFF]+|[^\u0370-\u03FF\u1F00-\u1FFF]+/g);
  if (!tokens) return '';

  return tokens
    .map((tok) => (GREEK_CHAR_RE.test(tok) ? transliterateGreekWord(tok, style) : tok))
    .join('')
    .replace(/\u0387|·/g, ';')
    .replace(/\s+/g, ' ')
    .trim();
}
