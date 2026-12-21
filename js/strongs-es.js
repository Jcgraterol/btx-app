// Offline + Online Spanish translation engine for Strong's, BDB, and Thayer's entries

const POS_MAP = [
  [/\bNoun Masculine Plural\b/gi, 'Sustantivo Masculino Plural'],
  [/\bNoun Feminine Plural\b/gi, 'Sustantivo Femenino Plural'],
  [/\bNoun Masculine\b/gi, 'Sustantivo Masculino'],
  [/\bNoun Feminine\b/gi, 'Sustantivo Femenino'],
  [/\bNoun Common\b/gi, 'Sustantivo Común'],
  [/\bNoun Neuter\b/gi, 'Sustantivo Neutro'],
  [/\bNoun\b/gi, 'Sustantivo'],
  [/\bProper Name Masculine\b/gi, 'Nombre Propio Masculino'],
  [/\bProper Name Feminine\b/gi, 'Nombre Propio Femenino'],
  [/\bProper Name Location\b/gi, 'Nombre Propio de Lugar'],
  [/\bProper Name\b/gi, 'Nombre Propio'],
  [/\bVerb\b/gi, 'Verbo'],
  [/\bAdjective\b/gi, 'Adjetivo'],
  [/\bAdverb\b/gi, 'Adverbio'],
  [/\bPreposition\b/gi, 'Preposición'],
  [/\bConjunction\b/gi, 'Conjunción'],
  [/\bPronoun\b/gi, 'Pronombre'],
  [/\bInterjection\b/gi, 'Interjección'],
  [/\bParticle\b/gi, 'Partícula'],
  [/\bArticle\b/gi, 'Artículo'],
  [/\bLetter\b/gi, 'Letra']
];

const STRUCTURAL_REPLACEMENTS = [
  [/Part\(s\)\s*of\s*speech:/gi, 'Categoría gramatical:'],
  [/\bBDB Definition\b/gi, 'Definición BDB'],
  [/\bDefinition\b/gi, 'Definición'],
  [/\bTransliteration\b/gi, 'Transliteración'],
  [/\bPhonetic\b/gi, 'Fonética'],
  [/\bOrigin:/gi, 'Origen:'],
  [/\bTWOT entry:/gi, 'Entrada TWOT:'],
  [/\bTDNT entry:/gi, 'Entrada TDNT:'],
  [/\bStrongs:/gi, 'Strong:'],
  [/\bStrong's:/gi, 'Strong:'],
  [/\ba primitive root\b/gi, 'raíz primitiva'],
  [/\ba primitive word\b/gi, 'palabra primitiva'],
  [/\bunused root\b/gi, 'raíz en desuso'],
  [/\bof hebrew origin\b/gi, 'de origen hebreo'],
  [/\bof aramaic origin\b/gi, 'de origen arameo'],
  [/\bof chaldee origin\b/gi, 'de origen caldeo'],
  [/\bof foreign origin\b/gi, 'de origen extranjero'],
  [/\bof uncertain affinity\b/gi, 'de afinidad incierta'],
  [/\bof uncertain derivation\b/gi, 'de derivación incierta'],
  [/\bof uncertain origin\b/gi, 'de origen incierto'],
  [/\bprimary verb\b/gi, 'verbo primario'],
  [/\bprimary preposition\b/gi, 'preposición primaria'],
  [/\bprimary particle\b/gi, 'partícula primaria'],
  [/\bapparently a\b/gi, 'aparentemente'],
  [/\bprobably from\b/gi, 'probablemente de'],
  [/\bperhaps from\b/gi, 'quizás de'],
  [/\bcontracted from\b/gi, 'contraído de'],
  [/\bprolonged from\b/gi, 'prolongado de'],
  [/\breduplicated from\b/gi, 'reduplicado de'],
  [/\bshortened from\b/gi, 'abreviado de'],
  [/\bfrom the same as\b/gi, 'de lo mismo que'],
  [/\bakin to\b/gi, 'afín a'],
  [/\bby implication\b/gi, 'por implicación'],
  [/\bin the sense of\b/gi, 'en el sentido de'],
  [/\bthat is\b/gi, 'es decir'],
  [/\bespecially\b/gi, 'especialmente'],
  [/\bfiguratively\b/gi, 'en sentido figurado'],
  [/\bliterally\b/gi, 'literalmente'],
  [/\bspecifically\b/gi, 'específicamente'],
  [/\bproperly\b/gi, 'propiamente'],
  [/\bgenerally\b/gi, 'en general'],
  [/\bcollectively\b/gi, 'colectivamente'],
  [/\bcorresponding to\b/gi, 'correspondiente a'],
  [/\bcompare with\b/gi, 'comparar con'],
  [/\bcompare\b/gi, 'comparar con'],
  [/\bsee also\b/gi, 'véase también'],
  [/\bneuter of\b/gi, 'neutro de'],
  [/\bplural of\b/gi, 'plural de'],
  [/\bfeminine of\b/gi, 'femenino de'],
  [/\bmasculine of\b/gi, 'masculino de'],
  [/\bfrom\s+([HG]\d+)/gi, 'de $1'],
  [/\band\s+([HG]\d+)/gi, 'y $1'],
  [/\b\(Niphal\)/gi, '(Nifal)'],
  [/\b\(Hiphil\)/gi, '(Hifil)'],
  [/\b\(Hophal\)/gi, '(Hofal)'],
  [/\b\(Hithpael\)/gi, '(Hitpael)'],
  [/\b\(Piel\)/gi, '(Piel)'],
  [/\b\(Pual\)/gi, '(Pual)'],
  [/\b\(Qal\)/gi, '(Qal)'],
  [/\b\(Polel\)/gi, '(Polel)'],
  [/\b\(of persons\)/gi, '(de personas)'],
  [/\b\(of things\)/gi, '(de cosas)'],
  [/\b\(substantive\)/gi, '(sustantivo)'],
  [/\b\(meaning probable\)/gi, '(significado probable)'],
  [/\[idiom\]/gi, '[modismo]']
];

// Frequent biblical English <-> Spanish terms for instant offline translation & search mapping
const BIBLICAL_EN_TO_ES = {
  god: 'Dios', lord: 'Señor', jehovah: 'YHWH (Jehová)', jesus: 'Jesús', christ: 'Cristo',
  spirit: 'espíritu', holy: 'santo', love: 'amor / amar', beloved: 'amado', peace: 'paz',
  grace: 'gracia', faith: 'fe', believe: 'creer', hope: 'esperanza', truth: 'verdad',
  righteousness: 'justicia', righteous: 'justo', justice: 'justicia', mercy: 'misericordia',
  kindness: 'bondad', lovingkindness: 'amor leal', goodness: 'bondad', good: 'bueno / bien',
  evil: 'mal / maldad', sin: 'pecado', salvation: 'salvación', save: 'salvar',
  shepherd: 'pastor / pastorear', pasture: 'pasto / pastorear', feed: 'apacentar / alimentar',
  lead: 'guiar / conducir', guide: 'guiar', restore: 'restaurar', soul: 'alma / ser',
  heart: 'corazón', mind: 'mente', strength: 'fuerza', power: 'poder', glory: 'gloria',
  king: 'rey', kingdom: 'reino', house: 'casa', temple: 'templo', dwelling: 'morada',
  dwell: 'habitar / morar', abide: 'permanecer', walk: 'caminar / andar', way: 'camino',
  path: 'senda', name: 'nombre', word: 'palabra / verbo', saying: 'dicho',
  father: 'padre', mother: 'madre', son: 'hijo', daughter: 'hija', brother: 'hermano',
  brothers: 'hermanos', brethren: 'hermanos', man: 'hombre / ser humano', men: 'hombres',
  woman: 'mujer', people: 'pueblo', nation: 'nación', nations: 'naciones',
  heaven: 'cielo', earth: 'tierra', world: 'mundo', water: 'agua', waters: 'aguas',
  light: 'luz', darkness: 'tinieblas', life: 'vida', live: 'vivir', living: 'viviente',
  death: 'muerte', die: 'morir', fear: 'temer / temor', comfort: 'consolar / aliento',
  rejoice: 'regocijarse', joy: 'gozo', glad: 'alegre', praise: 'alabanza / alabar',
  bless: 'bendecir', blessing: 'bendición', pray: 'orar', prayer: 'oración',
  supplication: 'súplica', thanksgiving: 'acción de gracias', covenant: 'pacto',
  law: 'ley / Torá', commandment: 'mandamiento', command: 'mandar',
  blood: 'sangre', flesh: 'carne', body: 'cuerpo', head: 'cabeza', hand: 'mano',
  eye: 'ojo', ear: 'oído', voice: 'voz', mouth: 'boca', tongue: 'lengua',
  day: 'día', night: 'noche', time: 'tiempo', always: 'siempre', ever: 'siempre / eternidad',
  eternal: 'eterno', everlasting: 'eterno', beginning: 'principio', end: 'fin',
  all: 'todo / todos', every: 'cada / todo', none: 'ninguno', nothing: 'nada',
  not: 'no', no: 'no', in: 'en', into: 'hacia / en', through: 'por medio de',
  with: 'con', from: 'de / desde', unto: 'hacia / a', before: 'delante de',
  against: 'contra', among: 'entre', above: 'encima de', under: 'debajo de',
  psalm: 'salmo', song: 'cántico', david: 'David', israel: 'Israel',
  jerusalem: 'Jerusalén', zion: 'Sión', angel: 'ángel / mensajero',
  prophet: 'profeta', priest: 'sacerdote', apostle: 'apóstol', church: 'iglesia / congregación',
  gospel: 'evangelio', cross: 'cruz', resurrection: 'resurrección', judgment: 'juicio',
  judge: 'juez / juzgar', wisdom: 'sabiduría', knowledge: 'conocimiento',
  understanding: 'entendimiento', know: 'conocer / saber', see: 'ver', hear: 'oír / escuchar',
  speak: 'hablar', say: 'decir', tell: 'contar / decir', ask: 'pedir / preguntar',
  give: 'dar', receive: 'recibir', take: 'tomar', make: 'hacer', do: 'hacer',
  come: 'venir', go: 'ir', return: 'volver', stand: 'estar firme / permanecer',
  sit: 'sentarse', lie: 'recostarse', sleep: 'dormir', wake: 'despertar',
  table: 'mesa', cup: 'copa', oil: 'aceite / ungüento', anoint: 'ungir',
  rod: 'vara', staff: 'cayado', valley: 'valle', shadow: 'sombra',
  enemy: 'enemigo', enemies: 'enemigos', war: 'guerra', sword: 'espada',
  shield: 'escudo', rock: 'roca', mountain: 'monte', sea: 'mar', river: 'río',
  fire: 'fuego', wind: 'viento', cloud: 'nube', rain: 'lluvia',
  bread: 'pan', wine: 'vino', fruit: 'fruto', tree: 'árbol', seed: 'semilla',
  servant: 'siervo', slave: 'esclavo', master: 'amo / maestro', teacher: 'maestro',
  disciple: 'discípulo', saint: 'santo', saints: 'santos', sinner: 'pecador',
  repent: 'arrepentirse', forgive: 'perdonar', forgiveness: 'perdón',
  heal: 'sanar', clean: 'limpio / puro', pure: 'puro', true: 'verdadero',
  great: 'grande', small: 'pequeño', new: 'nuevo', old: 'antiguo / viejo',
  first: 'primero', last: 'último', one: 'uno', two: 'dos', three: 'tres',
  seven: 'siete', twelve: 'doce', thousand: 'mil'
};

// Reverse map Spanish -> English keywords to help search raw BDBT/OpenScriptures offline/online
const SPANISH_TO_ENGLISH_SEARCH = {
  dios: 'god', senor: 'lord', jesus: 'jesus', cristo: 'christ', espiritu: 'spirit',
  santo: 'holy', amor: 'love', amar: 'love', paz: 'peace', gracia: 'grace',
  fe: 'faith', creer: 'believe', esperanza: 'hope', verdad: 'truth', justicia: 'righteousness',
  justo: 'righteous', misericordia: 'mercy', bondad: 'goodness', piedad: 'mercy',
  bueno: 'good', bien: 'good', mal: 'evil', pecado: 'sin', salvacion: 'salvation',
  salvar: 'save', pastor: 'shepherd', pastorear: 'shepherd', apacentar: 'feed',
  alma: 'soul', corazon: 'heart', mente: 'mind', fuerza: 'strength', poder: 'power',
  gloria: 'glory', rey: 'king', reino: 'kingdom', casa: 'house', templo: 'temple',
  morar: 'dwell', habitar: 'dwell', caminar: 'walk', camino: 'way', senda: 'path',
  nombre: 'name', palabra: 'word', verbo: 'word', padre: 'father', hijo: 'son',
  hermano: 'brother', hombre: 'man', pueblo: 'people', cielo: 'heaven', tierra: 'earth',
  mundo: 'world', agua: 'water', aguas: 'water', luz: 'light', vida: 'life',
  muerte: 'death', temer: 'fear', temor: 'fear', consolar: 'comfort', aliento: 'comfort',
  gozo: 'joy', regocijarse: 'rejoice', alabanza: 'praise', alabar: 'praise',
  bendecir: 'bless', bendicion: 'blessing', orar: 'pray', oracion: 'prayer',
  pacto: 'covenant', ley: 'law', mandamiento: 'commandment', sangre: 'blood',
  carne: 'flesh', cabeza: 'head', mano: 'hand', voz: 'voice', dia: 'day',
  noche: 'night', siempre: 'always', eterno: 'eternal', salmo: 'psalm',
  angel: 'angel', profeta: 'prophet', sacerdote: 'priest', iglesia: 'church',
  evangelio: 'gospel', sabiduria: 'wisdom', conocer: 'know', conocimiento: 'knowledge',
  entendimiento: 'understanding', ver: 'see', oir: 'hear', hablar: 'speak',
  dar: 'give', recibir: 'receive', perdon: 'forgive', sanar: 'heal', puro: 'pure',
  mesa: 'table', copa: 'cup', aceite: 'oil', ungir: 'anoint', vara: 'rod',
  cayado: 'staff', valle: 'valley', enemigo: 'enemy', pan: 'bread', vino: 'wine',
  fruto: 'fruit', siervo: 'servant', maestro: 'teacher', discipulo: 'disciple'
};

export function mapSpanishQueryToEnglishTerms(query) {
  const norm = String(query || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  const words = norm.split(/\s+/).filter(Boolean);
  const mapped = [];
  for (const w of words) {
    if (SPANISH_TO_ENGLISH_SEARCH[w]) {
      mapped.push(SPANISH_TO_ENGLISH_SEARCH[w]);
    }
  }
  return mapped;
}

export function translatePosToSpanish(pos) {
  let out = String(pos || '').trim();
  if (!out) return '';
  for (const [re, rep] of POS_MAP) {
    out = out.replace(re, rep);
  }
  return out;
}

export function translateShortEnglishPhraseOffline(text) {
  if (!text) return '';
  let out = String(text).replace(/\[idiom\]/gi, '').trim();
  for (const [re, rep] of STRUCTURAL_REPLACEMENTS) {
    out = out.replace(re, rep);
  }
  // Translate standalone English keywords when the phrase is short
  const parts = out.split(/([,;:/()\[\]\s]+)/);
  let translatedHits = 0;
  const result = parts.map((p) => {
    const clean = p.toLowerCase();
    if (BIBLICAL_EN_TO_ES[clean]) {
      translatedHits++;
      return BIBLICAL_EN_TO_ES[clean];
    }
    return p;
  });
  return translatedHits > 0 ? result.join('').replace(/\s+/g, ' ').trim() : out;
}

const ENGLISH_PROSE_HINT_RE = /\b(the|and|that is|which|with|from|into|unto|against|among|before|between|without|through|because|specifically|figuratively|literally|properly|generally|collectively|especially|implication|apparently|probably|perhaps|uncertain|primitive root|primary verb|affection|benevolence|brotherly|meaning|plural|singular|masculine|feminine|neuter|denoting|referring|corresponding|compare|unused|contracted|prolonged|shortened|reduplicated|compound)\b/i;

export function hasUntranslatedEnglish(entry) {
  if (!entry || entry.source === 'starter') return false;
  const fields = [
    entry.shortDef,
    entry.strongsDef,
    entry.derivation,
    entry.usosEs,
    entry.outlineHtml ? entry.outlineHtml.replace(/<[^>]+>/g, ' ') : ''
  ].filter(Boolean);
  return fields.some((f) => ENGLISH_PROSE_HINT_RE.test(f));
}

export function applyOfflineSpanishNormalization(entry) {
  if (!entry) return entry;
  if ((entry.translatedEs && !hasUntranslatedEnglish(entry)) || entry.source === 'starter') return entry;

  const posEs = translatePosToSpanish(entry.pos);
  let outline = entry.outlineHtml || '';
  if (outline) {
    for (const [re, rep] of STRUCTURAL_REPLACEMENTS) {
      outline = outline.replace(re, rep);
    }
    for (const [re, rep] of POS_MAP) {
      outline = outline.replace(re, rep);
    }
  }

  let deriv = entry.derivation || '';
  if (deriv) {
    deriv = translateShortEnglishPhraseOffline(deriv);
  }

  const esShort = entry.esGloss && !ENGLISH_PROSE_HINT_RE.test(entry.esGloss)
    ? entry.esGloss
    : translateShortEnglishPhraseOffline(entry.shortDef);
  const esStrongs = entry.strongsDef ? translateShortEnglishPhraseOffline(entry.strongsDef) : '';
  const esUsos = entry.usosEs ? translateShortEnglishPhraseOffline(entry.usosEs) : '';

  return {
    ...entry,
    pos: posEs || entry.pos,
    esGloss: esShort || entry.esGloss || '',
    shortDef: esShort || entry.shortDef || '',
    strongsDef: esStrongs || entry.strongsDef || '',
    usosEs: esUsos || entry.usosEs || '',
    outlineHtml: outline,
    derivation: deriv
  };
}

/**
 * Online translation helper using public GTX endpoint with MyMemory fallback,
 * returning { text, ok } so callers know if translation actually succeeded.
 */
async function translateSegmentOnlineDetailed(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed || !navigator.onLine) return { text: trimmed, ok: false };
  // Skip if already predominantly Spanish/non-Latin (Hebrew/Greek only)
  if (!/[a-zA-Z]{2,}/.test(trimmed)) return { text: trimmed, ok: true };

  // 1. Try Google Translate GTX
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=es&dt=t&q=${encodeURIComponent(trimmed)}`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json) && Array.isArray(json[0])) {
        const out = json[0].map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('').trim();
        if (out) return { text: out, ok: true };
      }
    }
  } catch {
    // try fallback below
  }

  // 2. Fallback: MyMemory API (for segments up to 480 chars)
  if (trimmed.length <= 480) {
    try {
      const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|es`;
      const res = await fetch(mmUrl);
      if (res.ok) {
        const json = await res.json();
        const out = json?.responseData?.translatedText;
        if (out && typeof out === 'string' && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) {
          return { text: out.trim(), ok: true };
        }
      }
    } catch {
      // ignore
    }
  }

  return { text: trimmed, ok: false };
}

/**
 * Translates BDB / Thayer outlineHtml by grouping into coherent prose blocks
 * (preserving <he>, <el>, <a> via placeholders) so sentences translate naturally
 * in 1-2 requests instead of fragmenting on every <i> or <b> tag.
 */
async function translateOutlineHtmlOnline(html) {
  if (!html) return { html: '', ok: true };
  // Split HTML into block-level chunks while preserving tags like <p>, <ol>, <ul>, <li>, <br>
  const tokenMap = [];
  let masked = html.replace(/<(he|el|a)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const idx = tokenMap.length;
    tokenMap.push(match);
    return `[[T${idx}]]`;
  });

  // Remove inline formatting tags inside prose so sentences aren't fragmented
  masked = masked.replace(/<\/?(?:i|em|b|strong|span)\b[^>]*>/gi, '');

  const blockParts = masked.split(/(<\/?(?:p|div|ol|ul|li|br)\b[^>]*\/?>)/i);
  const textIndices = [];
  const textValues = [];

  for (let i = 0; i < blockParts.length; i++) {
    const part = blockParts[i];
    if (!part || /^</.test(part)) continue;
    const stripped = part.replace(/\[\[T\d+\]\]/g, '').trim();
    if (stripped && /[a-zA-Z]{2,}/.test(stripped) && !/^[HG]\d+$/.test(stripped)) {
      textIndices.push(i);
      textValues.push(part.trim());
    }
  }

  if (textValues.length === 0) {
    return { html, ok: true };
  }

  let allOk = true;
  const BATCH_SEP = '\n@@\n';
  let cursor = 0;
  while (cursor < textValues.length) {
    const batchIdx = [];
    const batchStr = [];
    let len = 0;
    while (cursor < textValues.length && len + textValues[cursor].length < 1100) {
      batchIdx.push(textIndices[cursor]);
      batchStr.push(textValues[cursor]);
      len += textValues[cursor].length;
      cursor++;
    }

    const joined = batchStr.join(BATCH_SEP);
    const { text: translatedBatch, ok } = await translateSegmentOnlineDetailed(joined);
    const splitParts = translatedBatch.split(/\s*@@\s*/);

    if (ok && splitParts.length === batchStr.length) {
      batchIdx.forEach((bIdx, j) => {
        blockParts[bIdx] = ` ${splitParts[j].trim()} `;
      });
    } else {
      // Sequential fallback for this small batch to avoid 429 rate-limiting
      for (let j = 0; j < batchIdx.length; j++) {
        const res = await translateSegmentOnlineDetailed(batchStr[j]);
        if (!res.ok) allOk = false;
        blockParts[batchIdx[j]] = ` ${res.text} `;
      }
    }
  }

  let restored = blockParts.join('');
  restored = restored.replace(/\[\[\s*T\s*(\d+)\s*\]\]/gi, (_, idxStr) => tokenMap[Number(idxStr)] || '');
  return { html: restored, ok: allOk };
}

/**
 * Translates a full Strong's entry (shortDef, strongsDef, derivation, outlineHtml)
 * to natural Spanish when online, preserving HTML & Strong's cross-references.
 */
export async function translateEntryToSpanishOnline(entry) {
  if (!entry) return entry;
  if ((entry.translatedEs && !hasUntranslatedEnglish(entry)) || entry.source === 'starter' || !navigator.onLine) {
    return applyOfflineSpanishNormalization(entry);
  }

  const base = applyOfflineSpanishNormalization(entry);

  // Batch plain-text fields into a single delimited request to minimize network calls
  const SEP = ' ||| ';
  const fieldsToTranslate = [
    base.shortDef || '',
    base.strongsDef || '',
    base.derivation || '',
    base.usosEs || base.kjvDef || ''
  ];

  let translatedFields = fieldsToTranslate;
  let fieldsOk = true;
  if (fieldsToTranslate.some((x) => /[a-zA-Z]{2,}/.test(x))) {
    const joined = fieldsToTranslate.join(SEP);
    const { text: resText, ok } = await translateSegmentOnlineDetailed(joined);
    const splitRes = resText.split(/\s*\|\|\|\s*/);
    if (ok && splitRes.length === fieldsToTranslate.length) {
      translatedFields = splitRes;
    } else {
      const results = [];
      for (const f of fieldsToTranslate) {
        const r = await translateSegmentOnlineDetailed(f);
        if (!r.ok && /[a-zA-Z]{2,}/.test(f)) fieldsOk = false;
        results.push(r.text);
      }
      translatedFields = results;
    }
  }

  const outlineRes = await translateOutlineHtmlOnline(base.outlineHtml || '');
  const shortEs = translatedFields[0] || base.shortDef;
  const result = {
    ...base,
    esGloss: shortEs,
    shortDef: shortEs,
    strongsDef: translatedFields[1] || base.strongsDef,
    derivation: translatedFields[2] || base.derivation,
    usosEs: translatedFields[3] || base.usosEs || '',
    outlineHtml: outlineRes.html || base.outlineHtml || '',
    updatedAt: Date.now()
  };

  result.translatedEs = Boolean(fieldsOk && outlineRes.ok && !hasUntranslatedEnglish(result));
  return result;
}
