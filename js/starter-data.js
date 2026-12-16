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
  'WLC:19:23': [
    { verse: 1, text: 'מִזְמוֹר לְדָוִד יְהוָה רֹעִי לֹא אֶחְסָר׃' },
    { verse: 2, text: 'בִּנְאוֹת דֶּשֶׁא יַרְבִּיצֵנִי עַל־מֵי מְנֻחוֹת יְנַהֲלֵנִי׃' },
    { verse: 3, text: 'נַפְשִׁי יְשׁוֹבֵב יַנְחֵנִי בְמַעְגְּלֵי־צֶדֶק לְמַעַן שְׁמוֹ׃' },
    { verse: 4, text: 'גַּם כִּי־אֵלֵךְ בְּגֵיא צַלְמָוֶת לֹא־אִירָא רָע כִּי־אַתָּה עִמָּדִי שִׁבְטְךָ וּמִשְׁעַנְתֶּךָ הֵמָּה יְנַחֲמֻנִי׃' },
    { verse: 5, text: 'תַּעֲרֹךְ לְפָנַי שֻׁלְחָן נֶגֶד צֹרְרָי דִּשַּׁנְתָּ בַשֶּׁמֶן רֹאשִׁי כּוֹסִי רְוָיָה׃' },
    { verse: 6, text: 'אַךְ טוֹב וָחֶסֶד יִרְדְּפוּנִי כָּל־יְמֵי חַיָּי וְשַׁבְתִּי בְּבֵית־יְהוָה לְאֹרֶךְ יָמִים׃' }
  ],
  'WLCa:19:23': [
    { verse: 1, text: 'מִזְמ֥וֹר<S>4210</S> לְדָוִ֑ד<S>1732</S> יְהוָ֥ה<S>3068</S> רֹ֝עִ֗י<S>7462</S> לֹ֣א<S>3808</S> אֶחְסָֽר׃<S>2637</S>' },
    { verse: 2, text: 'בִּנְא֣וֹת<S>4999</S> דֶּ֭שֶׁא<S>1877</S> יַרְבִּיצֵ֑נִי<S>7257</S> עַל־<S>5921</S>מֵ֖י<S>4325</S> מְנֻח֣וֹת<S>4496</S> יְנַהֲלֵֽנִי׃<S>5095</S>' },
    { verse: 3, text: 'נַפְשִׁ֥י<S>5315</S> יְשׁוֹבֵ֑ב<S>7725</S> יַֽנְחֵ֥נִי<S>5148</S> בְמַעְגְּלֵי־<S>4570</S>צֶ֝֗דֶק<S>6664</S> לְמַ֣עַן<S>4616</S> שְׁמֽוֹ׃<S>8034</S>' },
    { verse: 4, text: 'גַּ֤ם<S>1571</S> כִּֽי־<S>3588</S>אֵלֵ֨ךְ<S>1980</S> בְּגֵ֪יא<S>1516</S> צַלְמָ֡וֶת<S>6757</S> לֹא־<S>3808</S>אִ֘ירָ֤א<S>3372</S> רָ֗ע<S>7451</S> כִּי־<S>3588</S>אַתָּ֥ה<S>859</S> עִמָּדִ֑י<S>5978</S> שִׁבְטְךָ֥<S>7626</S> וּ֝מִשְׁעַנְתֶּ֗ךָ<S>4938</S> הֵ֣מָּה<S>1992</S> יְנַחֲמֻֽנִי׃<S>5162</S>' },
    { verse: 5, text: 'תַּעֲרֹ֬ךְ<S>6186</S> לְפָנַ֨י<S>6440</S> ׀ שֻׁלְחָ֗ן<S>7979</S> נֶ֥גֶד<S>5048</S> צֹרְרָ֑י<S>6887</S> דִּשַּׁ֖נְתָּ<S>1878</S> בַשֶּׁ֥מֶן<S>8081</S> רֹ֝אשִׁ֗י<S>7218</S> כּוֹסִ֥י<S>3563</S> רְוָיָֽה׃<S>7310</S>' },
    { verse: 6, text: 'אַ֤ךְ<S>389</S> ׀ ט֤וֹב<S>2896</S> וָחֶ֣סֶד<S>2617</S> יִ֭רְדְּפוּנִי<S>7291</S> כָּל־<S>3605</S>יְמֵ֣י<S>3117</S> חַיָּ֑י<S>2416</S> וְשַׁבְתִּ֥י<S>3427</S> בְּבֵית־<S>1004</S>יְ֝הוָ֗ה<S>3068</S> לְאֹ֣רֶךְ<S>753</S> יָמִֽים׃<S>3117</S>' }
  ],
  'TISCH:50:4': [
    { verse: 4, text: 'Χαίρετε<S>5463</S> ἐν<S>1722</S> κυρίῳ<S>2962</S> πάντοτε·<S>3842</S> πάλιν<S>3825</S> ἐρῶ,<S>2046</S> χαίρετε.<S>5463</S>' },
    { verse: 5, text: 'τὸ<S>3588</S> ἐπιεικὲς<S>1933</S> ὑμῶν<S>5210</S> γνωσθήτω<S>1097</S> πᾶσιν<S>3956</S> ἀνθρώποις.<S>444</S> ὁ<S>3588</S> κύριος<S>2962</S> ἐγγύς.<S>1451</S>' },
    { verse: 6, text: 'μηδὲν<S>3367</S> μεριμνᾶτε,<S>3309</S> ἀλλ’<S>235</S> ἐν<S>1722</S> παντὶ<S>3956</S> τῇ<S>3588</S> προσευχῇ<S>4335</S> καὶ<S>2532</S> τῇ<S>3588</S> δεήσει<S>1162</S> μετὰ<S>3326</S> εὐχαριστίας<S>2169</S> τὰ<S>3588</S> αἰτήματα<S>155</S> ὑμῶν<S>5210</S> γνωριζέσθω<S>1107</S> πρὸς<S>4314</S> τὸν<S>3588</S> θεόν.<S>2316</S>' },
    { verse: 7, text: 'καὶ<S>2532</S> ἡ<S>3588</S> εἰρήνη<S>1515</S> τοῦ<S>3588</S> θεοῦ<S>2316</S> ἡ<S>3588</S> ὑπερέχουσα<S>5242</S> πάντα<S>3956</S> νοῦν<S>3563</S> φρουρήσει<S>5432</S> τὰς<S>3588</S> καρδίας<S>2588</S> ὑμῶν<S>5210</S> καὶ<S>2532</S> τὰ<S>3588</S> νοήματα<S>3540</S> ὑμῶν<S>5210</S> ἐν<S>1722</S> Χριστῷ<S>5547</S> Ἰησοῦ.<S>2424</S>' },
    { verse: 13, text: 'πάντα<S>3956</S> ἰσχύω<S>2480</S> ἐν<S>1722</S> τῷ<S>3588</S> ἐνδυναμοῦντί<S>1743</S> με.<S>1473</S>' }
  ]
};

export function getStarterChapter(translation, book, chapter) {
  const resolved = translation === 'HEB' ? (Number(book) <= 39 ? 'WLC' : 'DHNT') : translation;
  return STARTER_CHAPTERS[`${resolved}:${book}:${chapter}`] || null;
}
