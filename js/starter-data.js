// Verbatim public-domain starter chapters so the app works immediately offline on first launch
export const STARTER_CHAPTERS = {
  'RV1909:19:23': [
    { verse: 1, text: 'Jehová es mi pastor; nada me faltará.' },
    { verse: 2, text: 'En lugares de delicados pastos me hará yacer: Junto á aguas de reposo me pastoreará.' },
    { verse: 3, text: 'Confortará mi alma; Guiárame por sendas de justicia por amor de su nombre.' },
    { verse: 4, text: 'Aunque ande en valle de sombra de muerte, No temeré mal alguno; porque tú estarás conmigo: Tu vara y tu cayado me infundirán aliento.' },
    { verse: 5, text: 'Aderezarás mesa delante de mí, en presencia de mis angustiadores: Ungiste mi cabeza con aceite: mi copa está rebosando.' },
    { verse: 6, text: 'Ciertamente el bien y la misericordia me seguirán todos los días de mi vida: Y en la casa de Jehová moraré por largos días.' }
  ],
  'KJV:19:23': [
    { verse: 1, text: 'The LORD is my shepherd; I shall not want.' },
    { verse: 2, text: 'He maketh me to lie down in green pastures: he leadeth me beside the still waters.' },
    { verse: 3, text: 'He restoreth my soul: he leadeth me in the paths of righteousness for his name\'s sake.' },
    { verse: 4, text: 'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.' },
    { verse: 5, text: 'Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.' },
    { verse: 6, text: 'Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.' }
  ],
  'WEB:19:23': [
    { verse: 1, text: 'Yahweh is my shepherd; I shall lack nothing.' },
    { verse: 2, text: 'He makes me lie down in green pastures. He leads me beside still waters.' },
    { verse: 3, text: 'He restores my soul. He guides me in the paths of righteousness for his name\'s sake.' },
    { verse: 4, text: 'Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me. Your rod and your staff, they comfort me.' },
    { verse: 5, text: 'You prepare a table before me in the presence of my enemies. You anoint my head with oil. My cup runs over.' },
    { verse: 6, text: 'Surely goodness and loving kindness shall follow me all the days of my life, and I will dwell in Yahweh\'s house forever.' }
  ]
};

export function getStarterChapter(translation, book, chapter) {
  return STARTER_CHAPTERS[`${translation}:${book}:${chapter}`] || null;
}
