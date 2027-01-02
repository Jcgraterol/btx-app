// Canonical 66 books of the Bible with Spanish & English names, abbreviations, and chapter counts
export const BIBLE_BOOKS = [
  { id: 1, nameEs: 'Génesis', nameEn: 'Genesis', abbr: 'Gén', slug: 'genesis', testament: 'AT', chapters: 50 },
  { id: 2, nameEs: 'Éxodo', nameEn: 'Exodus', abbr: 'Éx', slug: 'exodus', testament: 'AT', chapters: 40 },
  { id: 3, nameEs: 'Levítico', nameEn: 'Leviticus', abbr: 'Lev', slug: 'leviticus', testament: 'AT', chapters: 27 },
  { id: 4, nameEs: 'Números', nameEn: 'Numbers', abbr: 'Núm', slug: 'numbers', testament: 'AT', chapters: 36 },
  { id: 5, nameEs: 'Deuteronomio', nameEn: 'Deuteronomy', abbr: 'Dt', slug: 'deuteronomy', testament: 'AT', chapters: 34 },
  { id: 6, nameEs: 'Josué', nameEn: 'Joshua', abbr: 'Jos', slug: 'joshua', testament: 'AT', chapters: 24 },
  { id: 7, nameEs: 'Jueces', nameEn: 'Judges', abbr: 'Jue', slug: 'judges', testament: 'AT', chapters: 21 },
  { id: 8, nameEs: 'Rut', nameEn: 'Ruth', abbr: 'Rut', slug: 'ruth', testament: 'AT', chapters: 4 },
  { id: 9, nameEs: '1 Samuel', nameEn: '1 Samuel', abbr: '1 S', slug: '1samuel', testament: 'AT', chapters: 31 },
  { id: 10, nameEs: '2 Samuel', nameEn: '2 Samuel', abbr: '2 S', slug: '2samuel', testament: 'AT', chapters: 24 },
  { id: 11, nameEs: '1 Reyes', nameEn: '1 Kings', abbr: '1 R', slug: '1kings', testament: 'AT', chapters: 22 },
  { id: 12, nameEs: '2 Reyes', nameEn: '2 Kings', abbr: '2 R', slug: '2kings', testament: 'AT', chapters: 25 },
  { id: 13, nameEs: '1 Crónicas', nameEn: '1 Chronicles', abbr: '1 Cr', slug: '1chronicles', testament: 'AT', chapters: 29 },
  { id: 14, nameEs: '2 Crónicas', nameEn: '2 Chronicles', abbr: '2 Cr', slug: '2chronicles', testament: 'AT', chapters: 36 },
  { id: 15, nameEs: 'Esdras', nameEn: 'Ezra', abbr: 'Esd', slug: 'ezra', testament: 'AT', chapters: 10 },
  { id: 16, nameEs: 'Nehemías', nameEn: 'Nehemiah', abbr: 'Neh', slug: 'nehemiah', testament: 'AT', chapters: 13 },
  { id: 17, nameEs: 'Ester', nameEn: 'Esther', abbr: 'Est', slug: 'esther', testament: 'AT', chapters: 10 },
  { id: 18, nameEs: 'Job', nameEn: 'Job', abbr: 'Job', slug: 'job', testament: 'AT', chapters: 42 },
  { id: 19, nameEs: 'Salmos', nameEn: 'Psalms', abbr: 'Sal', slug: 'psalms', testament: 'AT', chapters: 150 },
  { id: 20, nameEs: 'Proverbios', nameEn: 'Proverbs', abbr: 'Pr', slug: 'proverbs', testament: 'AT', chapters: 31 },
  { id: 21, nameEs: 'Eclesiastés', nameEn: 'Ecclesiastes', abbr: 'Ec', slug: 'ecclesiastes', testament: 'AT', chapters: 12 },
  { id: 22, nameEs: 'Cantares', nameEn: 'Song of Solomon', abbr: 'Cnt', slug: 'songofsolomon', testament: 'AT', chapters: 8 },
  { id: 23, nameEs: 'Isaías', nameEn: 'Isaiah', abbr: 'Is', slug: 'isaiah', testament: 'AT', chapters: 66 },
  { id: 24, nameEs: 'Jeremías', nameEn: 'Jeremiah', abbr: 'Jer', slug: 'jeremiah', testament: 'AT', chapters: 52 },
  { id: 25, nameEs: 'Lamentaciones', nameEn: 'Lamentations', abbr: 'Lm', slug: 'lamentations', testament: 'AT', chapters: 5 },
  { id: 26, nameEs: 'Ezequiel', nameEn: 'Ezekiel', abbr: 'Ez', slug: 'ezekiel', testament: 'AT', chapters: 48 },
  { id: 27, nameEs: 'Daniel', nameEn: 'Daniel', abbr: 'Dn', slug: 'daniel', testament: 'AT', chapters: 12 },
  { id: 28, nameEs: 'Oseas', nameEn: 'Hosea', abbr: 'Os', slug: 'hosea', testament: 'AT', chapters: 14 },
  { id: 29, nameEs: 'Joel', nameEn: 'Joel', abbr: 'Jl', slug: 'joel', testament: 'AT', chapters: 3 },
  { id: 30, nameEs: 'Amós', nameEn: 'Amos', abbr: 'Am', slug: 'amos', testament: 'AT', chapters: 9 },
  { id: 31, nameEs: 'Abdías', nameEn: 'Obadiah', abbr: 'Abd', slug: 'obadiah', testament: 'AT', chapters: 1 },
  { id: 32, nameEs: 'Jonás', nameEn: 'Jonah', abbr: 'Jon', slug: 'jonah', testament: 'AT', chapters: 4 },
  { id: 33, nameEs: 'Miqueas', nameEn: 'Micah', abbr: 'Mi', slug: 'micah', testament: 'AT', chapters: 7 },
  { id: 34, nameEs: 'Nahúm', nameEn: 'Nahum', abbr: 'Nah', slug: 'nahum', testament: 'AT', chapters: 3 },
  { id: 35, nameEs: 'Habacuc', nameEn: 'Habakkuk', abbr: 'Hab', slug: 'habakkuk', testament: 'AT', chapters: 3 },
  { id: 36, nameEs: 'Sofonías', nameEn: 'Zephaniah', abbr: 'Sof', slug: 'zephaniah', testament: 'AT', chapters: 3 },
  { id: 37, nameEs: 'Hageo', nameEn: 'Haggai', abbr: 'Hag', slug: 'haggai', testament: 'AT', chapters: 2 },
  { id: 38, nameEs: 'Zacarías', nameEn: 'Zechariah', abbr: 'Zac', slug: 'zechariah', testament: 'AT', chapters: 14 },
  { id: 39, nameEs: 'Malaquías', nameEn: 'Malachi', abbr: 'Mal', slug: 'malachi', testament: 'AT', chapters: 4 },
  { id: 40, nameEs: 'Mateo', nameEn: 'Matthew', abbr: 'Mt', slug: 'matthew', testament: 'NT', chapters: 28 },
  { id: 41, nameEs: 'Marcos', nameEn: 'Mark', abbr: 'Mr', slug: 'mark', testament: 'NT', chapters: 16 },
  { id: 42, nameEs: 'Lucas', nameEn: 'Luke', abbr: 'Lc', slug: 'luke', testament: 'NT', chapters: 24 },
  { id: 43, nameEs: 'Juan', nameEn: 'John', abbr: 'Jn', slug: 'john', testament: 'NT', chapters: 21 },
  { id: 44, nameEs: 'Hechos', nameEn: 'Acts', abbr: 'Hch', slug: 'acts', testament: 'NT', chapters: 28 },
  { id: 45, nameEs: 'Romanos', nameEn: 'Romans', abbr: 'Ro', slug: 'romans', testament: 'NT', chapters: 16 },
  { id: 46, nameEs: '1 Corintios', nameEn: '1 Corinthians', abbr: '1 Co', slug: '1corinthians', testament: 'NT', chapters: 16 },
  { id: 47, nameEs: '2 Corintios', nameEn: '2 Corinthians', abbr: '2 Co', slug: '2corinthians', testament: 'NT', chapters: 13 },
  { id: 48, nameEs: 'Gálatas', nameEn: 'Galatians', abbr: 'Gá', slug: 'galatians', testament: 'NT', chapters: 6 },
  { id: 49, nameEs: 'Efesios', nameEn: 'Ephesians', abbr: 'Ef', slug: 'ephesians', testament: 'NT', chapters: 6 },
  { id: 50, nameEs: 'Filipenses', nameEn: 'Philippians', abbr: 'Fil', slug: 'philippians', testament: 'NT', chapters: 4 },
  { id: 51, nameEs: 'Colosenses', nameEn: 'Colossians', abbr: 'Col', slug: 'colossians', testament: 'NT', chapters: 4 },
  { id: 52, nameEs: '1 Tesalonicenses', nameEn: '1 Thessalonians', abbr: '1 Ts', slug: '1thessalonians', testament: 'NT', chapters: 5 },
  { id: 53, nameEs: '2 Tesalonicenses', nameEn: '2 Thessalonians', abbr: '2 Ts', slug: '2thessalonians', testament: 'NT', chapters: 3 },
  { id: 54, nameEs: '1 Timoteo', nameEn: '1 Timothy', abbr: '1 Ti', slug: '1timothy', testament: 'NT', chapters: 6 },
  { id: 55, nameEs: '2 Timoteo', nameEn: '2 Timothy', abbr: '2 Ti', slug: '2timothy', testament: 'NT', chapters: 4 },
  { id: 56, nameEs: 'Tito', nameEn: 'Titus', abbr: 'Tit', slug: 'titus', testament: 'NT', chapters: 3 },
  { id: 57, nameEs: 'Filemón', nameEn: 'Philemon', abbr: 'Flm', slug: 'philemon', testament: 'NT', chapters: 1 },
  { id: 58, nameEs: 'Hebreos', nameEn: 'Hebrews', abbr: 'He', slug: 'hebrews', testament: 'NT', chapters: 13 },
  { id: 59, nameEs: 'Santiago', nameEn: 'James', abbr: 'Stg', slug: 'james', testament: 'NT', chapters: 5 },
  { id: 60, nameEs: '1 Pedro', nameEn: '1 Peter', abbr: '1 P', slug: '1peter', testament: 'NT', chapters: 5 },
  { id: 61, nameEs: '2 Pedro', nameEn: '2 Peter', abbr: '2 P', slug: '2peter', testament: 'NT', chapters: 3 },
  { id: 62, nameEs: '1 Juan', nameEn: '1 John', abbr: '1 Jn', slug: '1john', testament: 'NT', chapters: 5 },
  { id: 63, nameEs: '2 Juan', nameEn: '2 John', abbr: '2 Jn', slug: '2john', testament: 'NT', chapters: 1 },
  { id: 64, nameEs: '3 Juan', nameEn: '3 John', abbr: '3 Jn', slug: '3john', testament: 'NT', chapters: 1 },
  { id: 65, nameEs: 'Judas', nameEn: 'Jude', abbr: 'Jud', slug: 'jude', testament: 'NT', chapters: 1 },
  { id: 66, nameEs: 'Apocalipsis', nameEn: 'Revelation', abbr: 'Ap', slug: 'revelation', testament: 'NT', chapters: 22 }
];

export const DEFAULT_VERSIONS = [
  { short_name: 'RV1960', full_name: 'Reina-Valera 1960', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'BTX3', full_name: 'Biblia Textual 3ª Edición', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'RV1909', full_name: 'Reina-Valera 1909 (Dominio Público)', language: 'es', label: 'Español', freeOffline: true },
  { short_name: 'NTV', full_name: 'Nueva Traducción Viviente', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'LBLA', full_name: 'La Biblia de las Américas', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'DHH', full_name: 'Dios Habla Hoy', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'PDT', full_name: 'Palabra de Dios para Todos', language: 'es', label: 'Español', freeOffline: false },
  { short_name: 'OSO', full_name: 'Biblia del Oso (Casiodoro de Reina 1569)', language: 'es', label: 'Español', freeOffline: true },
  { short_name: 'VULG', full_name: 'Vulgata Latina (Biblia Sacra Vulgata Clementina)', language: 'la', label: 'Latín', freeOffline: true },
  { short_name: 'HEB', full_name: 'Hebreo Bíblico + Transliteración (AT WLC + NT Delitzsch)', language: 'he', label: 'Hebreo', dir: 'rtl', freeOffline: true },
  { short_name: 'WLCa', full_name: 'Hebreo AT con Códigos Strong (Westminster Leningrad Codex)', language: 'he', label: 'Hebreo', dir: 'rtl', freeOffline: true, hasStrongs: true },
  { short_name: 'WLC', full_name: 'Hebreo Antiguo Testamento (Westminster Leningrad Codex)', language: 'he', label: 'Hebreo', dir: 'rtl', freeOffline: true },
  { short_name: 'DHNT', full_name: 'Hebreo Nuevo Testamento (Delitzsch 1877/1998)', language: 'he', label: 'Hebreo', dir: 'rtl', freeOffline: true },
  { short_name: 'TISCH', full_name: 'Griego NT Tischendorf 8ª Ed. (con Códigos Strong)', language: 'el', label: 'Griego', freeOffline: true, hasStrongs: true },
  { short_name: 'TR', full_name: 'Griego NT Textus Receptus (Elzevir 1624)', language: 'el', label: 'Griego', freeOffline: true },
  { short_name: 'SBLGNT', full_name: 'Griego NT SBL Edition (2010)', language: 'el', label: 'Griego', freeOffline: true },
  { short_name: 'KJV', full_name: 'King James Version (English)', language: 'en', label: 'English', freeOffline: true },
  { short_name: 'WEB', full_name: 'World English Bible (Public Domain)', language: 'en', label: 'English', freeOffline: true },
  { short_name: 'ESV', full_name: 'English Standard Version', language: 'en', label: 'English', freeOffline: false },
  { short_name: 'NIV', full_name: 'New International Version', language: 'en', label: 'English', freeOffline: false }
];

export function getBookById(id) {
  return BIBLE_BOOKS.find((b) => b.id === Number(id)) || BIBLE_BOOKS[0];
}

export function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0591-\u05c7]/g, '');
}

export function matchGlossaryTerms(text, glossary) {
  if (!text || !Array.isArray(glossary) || !glossary.length) return [];
  const norm = normalizeText(text);
  return glossary.filter((item) =>
    (item.aliases || [item.term]).some((alias) => {
      const normAlias = normalizeText(alias);
      return new RegExp(`(^|[^a-z0-9])${normAlias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(norm);
    })
  );
}
