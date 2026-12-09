// Arabic stadium / venue dictionary + smart transliteration fallback
// Used across broadcast poster previews and 4K PNG exports.

const VENUE_EXACT_MAP: Record<string, string> = {
  // Spain - La Liga
  'santiago bernabeu': 'ملعب سانتياغو برنابيو',
  'estadio santiago bernabeu': 'ملعب سانتياغو برنابيو',
  'camp nou': 'ملعب كامب نو',
  'spotify camp nou': 'ملعب كامب نو',
  'estadi olimpic lluis companys': 'ملعب مونتجويك الأولمبي',
  'estadi olimpic de montjuic': 'ملعب مونتجويك الأولمبي',
  'montjuic': 'ملعب مونتجويك الأولمبي',
  'civitas metropolitano': 'ملعب ميتروبوليتانو',
  'riyadh air metropolitano': 'ملعب ميتروبوليتانو',
  'wanda metropolitano': 'ملعب ميتروبوليتانو',
  'estadio metropolitano': 'ملعب ميتروبوليتانو',
  'estadio riyadh air metropolitano': 'ملعب ميتروبوليتانو',
  'san mames': 'ملعب سان ماميس',
  'san mames barria': 'ملعب سان ماميس',
  'estadio de san mames': 'ملعب سان ماميس',
  'mestalla': 'ملعب ميستايا',
  'estadio de mestalla': 'ملعب ميستايا',
  'ramon sanchez pizjuan': 'ملعب رامون سانشيز بيزخوان',
  'estadio ramon sanchez pizjuan': 'ملعب رامون سانشيز بيزخوان',
  'benito villamarin': 'ملعب بينيتو فيامارين',
  'estadio benito villamarin': 'ملعب بينيتو فيامارين',
  'la cartuja': 'ملعب لا كارتوخا',
  'estadio de la cartuja': 'ملعب لا كارتوخا',
  'reale arena': 'ملعب أنويتا',
  'anoeta': 'ملعب أنويتا',
  'estadio de anoeta': 'ملعب أنويتا',
  'estadio de la ceramica': 'ملعب لا سيراميكا',
  'el madrigal': 'ملعب لا سيراميكا',
  'balaidos': 'ملعب بالايدوس',
  'abanca balaidos': 'ملعب بالايدوس',
  'estadio de balaidos': 'ملعب بالايدوس',
  'el sadar': 'ملعب إل سادار',
  'estadio el sadar': 'ملعب إل سادار',
  'coliseum': 'ملعب كوليسيوم',
  'coliseum alfonso perez': 'ملعب كوليسيوم',
  'estadio de vallecas': 'ملعب فاييكاس',
  'campo de futbol de vallecas': 'ملعب فاييكاس',
  'mendizorrotza': 'ملعب مينديزوروتزا',
  'estadio de mendizorrotza': 'ملعب مينديزوروتزا',
  'rcde stadium': 'ملعب كورنيا إل برات',
  'stage front stadium': 'ملعب كورنيا إل برات',
  'estadi montilivi': 'ملعب مونتيليفي',
  'montilivi': 'ملعب مونتيليفي',
  'son moix': 'ملعب سون مويكس',
  'estadi mallorca son moix': 'ملعب سون مويكس',
  'visit mallorca estadi': 'ملعب سون مويكس',
  'estadio de gran canaria': 'ملعب غران كاناريا',
  'estadio jose zorrilla': 'ملعب خوسيه زوريا',
  'butarque': 'ملعب بوتاركي',
  'estadio municipal de butarque': 'ملعب بوتاركي',
  'riazor': 'ملعب ريازور',
  'estadio abanca riazor': 'ملعب ريازور',
  'la rosaleda': 'ملعب لا روساليدا',
  'estadio la rosaleda': 'ملعب لا روساليدا',
  'ciutat de valencia': 'ملعب سيوتات دي فالنسيا',
  'estadio martinez valero': 'ملعب مارتينيز فاليرو',
  'el sardinero': 'ملعب إل ساردينيرو',

  // England - Premier League
  'anfield': 'ملعب أنفيلد',
  'old trafford': 'ملعب أولد ترافورد',
  'etihad stadium': 'ملعب الاتحاد',
  'city of manchester stadium': 'ملعب الاتحاد',
  'emirates stadium': 'ملعب الإمارات',
  'stamford bridge': 'ملعب ستامفورد بريدج',
  'tottenham hotspur stadium': 'ملعب توتنهام هوتسبير',
  'st james park': 'ملعب سانت جيمس بارك',
  'st. james park': 'ملعب سانت جيمس بارك',
  'st. james\' park': 'ملعب سانت جيمس بارك',
  'villa park': 'ملعب فيلا بارك',
  'wembley stadium': 'ملعب ويمبلي',
  'wembley': 'ملعب ويمبلي',
  'london stadium': 'ملعب لندن الأولمبي',
  'goodison park': 'ملعب غوديسون بارك',
  'hill dickinson stadium': 'ملعب إيفرتون الجديد',
  'bramley moore dock': 'ملعب إيفرتون الجديد',
  'craven cottage': 'ملعب كرافن كوتيج',
  'selhurst park': 'ملعب سيلهرست بارك',
  'amex stadium': 'ملعب أميكس',
  'american express stadium': 'ملعب أميكس',
  'falmer stadium': 'ملعب أميكس',
  'gtech community stadium': 'ملعب جي تك كوميونيتي',
  'brentford community stadium': 'ملعب برينتفورد',
  'molineux stadium': 'ملعب مولينيو',
  'molineux': 'ملعب مولينيو',
  'city ground': 'ملعب سيتي غراوند',
  'the city ground': 'ملعب سيتي غراوند',
  'vitality stadium': 'ملعب فيتاليتي',
  'king power stadium': 'ملعب كينغ باور',
  'st marys stadium': 'ملعب سانت ماري',
  'st. mary\'s stadium': 'ملعب سانت ماري',
  'portman road': 'ملعب بورتمان رود',
  'elland road': 'ملعب إيلاند رود',
  'turf moor': 'ملعب تيرف مور',
  'stadium of light': 'ملعب النور',

  // Italy - Serie A
  'san siro': 'ملعب سان سيرو',
  'stadio giuseppe meazza': 'ملعب سان سيرو',
  'giuseppe meazza': 'ملعب سان سيرو',
  'allianz stadium': 'ملعب أليانز ستاديوم',
  'juventus stadium': 'ملعب أليانز ستاديوم',
  'stadio olimpico': 'ملعب الأولمبيكو',
  'stadio diego armando maradona': 'ملعب دييغو أرماندو مارادونا',
  'diego armando maradona': 'ملعب دييغو أرماندو مارادونا',
  'gewiss stadium': 'ملعب جيويس',
  'stadio artemio franchi': 'ملعب أرتيميو فرانكي',
  'artemio franchi': 'ملعب أرتيميو فرانكي',
  'stadio renato dall ara': 'ملعب ريناتو دالارا',
  'renato dall ara': 'ملعب ريناتو دالارا',
  'stadio olimpico grande torino': 'ملعب تورينو الأولمبي',
  'stadio luigi ferraris': 'ملعب لويجي فيراريس',
  'bluenergy stadium': 'ملعب فريولي',
  'stadio friuli': 'ملعب فريولي',
  'stadio marcantonio bentegodi': 'ملعب بينتيغودي',
  'stadio ennio tardini': 'ملعب إينيو تارديني',
  'unipol domus': 'ملعب يونيبول دوموس',
  'stadio via del mare': 'ملعب فيا ديل ماري',
  'stadio giuseppe sinigaglia': 'ملعب سينيغاليا',

  // Germany - Bundesliga
  'allianz arena': 'ملعب أليانز أرينا',
  'signal iduna park': 'ملعب سيغنال إيدونا بارك',
  'westfalenstadion': 'ملعب سيغنال إيدونا بارك',
  'bayarena': 'ملعب باي أرينا',
  'red bull arena': 'ملعب ريد بول أرينا',
  'deutsche bank park': 'ملعب دويتشه بنك بارك',
  'mhparena': 'ملعب إم إتش بي أرينا',
  'mercedes benz arena': 'ملعب شتوتغارت',
  'borussia park': 'ملعب بوروسيا بارك',
  'stadion im borussia park': 'ملعب بوروسيا بارك',
  'europa park stadion': 'ملعب أوروبا بارك',
  'volkswagen arena': 'ملعب فولكسفاغن أرينا',
  'weserstadion': 'ملعب فيسير شتاديون',
  'prezero arena': 'ملعب بريزيرو أرينا',
  'mewa arena': 'ملعب ميوا أرينا',
  'stadion an der alten forsterei': 'ملعب ألتن فورستراي',
  'olympiastadion': 'الملعب الأولمبي ببرلين',
  'olympiastadion berlin': 'الملعب الأولمبي ببرلين',
  'volksparkstadion': 'ملعب فولكسبارك شتاديون',
  'rheinenergiestadion': 'ملعب راين إينيرجي',

  // France - Ligue 1
  'parc des princes': 'ملعب حديقة الأمراء',
  'stade velodrome': 'ملعب فيلودروم',
  'orange velodrome': 'ملعب فيلودروم',
  'groupama stadium': 'ملعب غروباما',
  'stade pierre mauroy': 'ملعب بيير موروا',
  'decathlon arena': 'ملعب بيير موروا',
  'stade louis ii': 'ملعب لويس الثاني',
  'allianz riviera': 'ملعب أليانز ريفييرا',
  'roazhon park': 'ملعب روازون بارك',
  'stade bollaert delelis': 'ملعب بولارت ديليليس',
  'stade de la beaujoire': 'ملعب لا بوجوار',
  'stade de la meinau': 'ملعب لا مينو',
  'stadium de toulouse': 'ملعب تولوز',
  'stade de france': 'ملعب فرنسا',
  'stade francis le ble': 'ملعب فرانسيس لو بليه',
  'stade geoffroy guichard': 'ملعب جوفروي غيشار',
  'stade auguste delaune': 'ملعب أوغست ديلاون',

  // Portugal, Netherlands, Turkey, Scotland, Belgium, etc.
  'estadio da luz': 'ملعب النور',
  'estadio do sport lisboa e benfica': 'ملعب النور',
  'estadio do dragao': 'ملعب التنين',
  'estadio jose alvalade': 'ملعب خوسيه ألفالادي',
  'estadio municipal de braga': 'ملعب براغا البلدي',
  'johan cruijff arena': 'ملعب يوهان كرويف أرينا',
  'johan cruyff arena': 'ملعب يوهان كرويف أرينا',
  'philips stadion': 'ملعب فيليبس',
  'de kuip': 'ملعب دي كويب',
  'rams park': 'ملعب رامس بارك',
  'ali sami yen': 'ملعب رامس بارك',
  'ulker stadium': 'ملعب شكري سراج أوغلو',
  'sukru saracoglu stadium': 'ملعب شكري سراج أوغلو',
  'tupras stadium': 'ملعب توبراش',
  'vodafone park': 'ملعب توبراش',
  'celtic park': 'ملعب سيلتيك بارك',
  'ibrox stadium': 'ملعب إيبروكس',
  'jan breydel stadium': 'ملعب يان بريدل',
  'puskas arena': 'ملعب بوشكاش أرينا',

  // Morocco - Botola Pro & National Venues
  'stade mohammed v': 'مركب محمد الخامس',
  'complexe mohammed v': 'مركب محمد الخامس',
  'complexe sportif mohammed v': 'مركب محمد الخامس',
  'mohammed v stadium': 'مركب محمد الخامس',
  'stade prince moulay abdellah': 'ملعب الأمير مولاي عبد الله',
  'prince moulay abdellah stadium': 'ملعب الأمير مولاي عبد الله',
  'complexe sportif prince moulay abdellah': 'ملعب الأمير مولاي عبد الله',
  'stade moulay el hassan': 'ملعب مولاي الحسن',
  'grand stade de marrakech': 'الملعب الكبير لمراكش',
  'stade de marrakech': 'الملعب الكبير لمراكش',
  'grand stade de tanger': 'ملعب ابن بطوطة بطنجة',
  'stade ibn batouta': 'ملعب ابن بطوطة بطنجة',
  'ibn batouta stadium': 'ملعب ابن بطوطة بطنجة',
  'grand stade d agadir': 'ملعب أدرار بأكادير',
  'stade adrar': 'ملعب أدرار بأكادير',
  'adrar stadium': 'ملعب أدرار بأكادير',
  'complexe sportif de fes': 'المركب الرياضي بفاس',
  'stade de fes': 'المركب الرياضي بفاس',
  'stade larbi zaouli': 'ملعب العربي الزاولي',
  'stade municipal de berkane': 'الملعب البلدي لبركان',
  'stade municipal de kenitra': 'الملعب البلدي بالقنيطرة',
  'stade el bachir': 'ملعب البشير بالمحمدية',
  'stade sania rmel': 'ملعب سانية الرمل بتطوان',
  'stade d honneur d oujda': 'الملعب الشرفي بوجدة',
  'stade ben ahmed el abdi': 'ملعب العبدي بالجديدة',
  'stade el massira': 'ملعب المسيرة بآسفي',
  'stade pere jego': 'ملعب الأب جيكو',
  'stade olympique de rabat': 'الملعب الأولمبي بالرباط',

  // Saudi Arabia
  'kingdom arena': 'ملعب المملكة أرينا',
  'al awwal park': 'ملعب الأول بارك',
  'mrsool park': 'ملعب الأول بارك',
  'king abdullah sports city': 'ملعب الجوهرة المشعة',
  'al inma stadium': 'ملعب الإنماء',
  'king fahd international stadium': 'استاد الملك فهد الدولي',
  'king fahd sports city': 'استاد الملك فهد الدولي',
  'prince faisal bin fahd stadium': 'ملعب الأمير فيصل بن فهد',
  'prince abdullah al faisal stadium': 'ملعب الأمير عبد الله الفيصل',
  'prince mohamed bin fahd stadium': 'ملعب الأمير محمد بن فهد',
  'al shabab club stadium': 'ملعب نادي الشباب',
  'damac club stadium': 'ملعب نادي ضمك',

  // Egypt, Algeria, Tunisia, Qatar, UAE
  'cairo international stadium': 'ستاد القاهرة الدولي',
  'borg el arab stadium': 'ستاد برج العرب',
  'al salam stadium': 'ستاد السلام',
  '30 june stadium': 'ستاد الدفاع الجوي',
  'air defense stadium': 'ستاد الدفاع الجوي',
  'alexandria stadium': 'ستاد الإسكندرية',
  'stade du 5 juillet 1962': 'ملعب 5 جويلية',
  'stade 5 juillet 1962': 'ملعب 5 جويلية',
  '5 july 1962 stadium': 'ملعب 5 جويلية',
  'nelson mandela stadium': 'ملعب نيلسون مانديلا',
  'stade nelson mandela': 'ملعب نيلسون مانديلا',
  'miloud hadefi stadium': 'ملعب ميلود هدفي',
  'hocine ait ahmed stadium': 'ملعب حسين آيت أحمد',
  'stade hammadi agrebi': 'ملعب حمادي العقربي برادس',
  'stade olympique de rades': 'ملعب حمادي العقربي برادس',
  'lusail stadium': 'استاد لوسيل',
  'lusail iconic stadium': 'استاد لوسيل',
  'al bayt stadium': 'استاد البيت',
  'khalifa international stadium': 'استاد خليفة الدولي',
  'education city stadium': 'استاد المدينة التعليمية',
  'ahmad bin ali stadium': 'استاد أحمد بن علي',
  'al janoub stadium': 'استاد الجنوب',
  'al thumama stadium': 'استاد الثمامة',
  'jassim bin hamad stadium': 'ملعب جاسم بن حمد',
  'hazza bin zayed stadium': 'استاد هزاع بن زايد',
  'mohammed bin zayed stadium': 'استاد محمد بن زايد',
  'zayed sports city stadium': 'استاد مدينة زايد الرياضية',

  // Americas & World Cup
  'estadio monumental': 'ملعب المونومنتال',
  'la bombonera': 'ملعب لا بومبونيرا',
  'estadio alberto j armando': 'ملعب لا بومبونيرا',
  'maracana': 'ملعب ماراكانا',
  'estadio do maracana': 'ملعب ماراكانا',
  'estadio azteca': 'ملعب أزتيكا',
  'metlife stadium': 'ملعب ميتلايف',
  'hard rock stadium': 'ملعب هارد روك',
  'sofi stadium': 'ملعب سوفي',
  'at t stadium': 'ملعب إيه تي آند تي',
  'mercedes benz stadium': 'ملعب مرسيدس بنز',
};

const WORD_ARABIC_MAP: Record<string, string> = {
  stadium: 'ملعب',
  stadion: 'ملعب',
  estadio: 'ملعب',
  estadi: 'ملعب',
  stadio: 'ملعب',
  stade: 'ملعب',
  arena: 'أرينا',
  park: 'بارك',
  field: 'فيلد',
  ground: 'غراوند',
  complex: 'مركب',
  complexe: 'مركب',
  sportif: 'الرياضي',
  sports: 'الرياضي',
  city: 'سيتي',
  national: 'الوطني',
  international: 'الدولي',
  olympic: 'الأولمبي',
  olimpico: 'الأولمبي',
  olimpic: 'الأولمبي',
  olympique: 'الأولمبي',
  municipal: 'البلدي',
  royal: 'الملكي',
  king: 'الملك',
  prince: 'الأمير',
  grand: 'الكبير',
  new: 'الجديد',
  saint: 'سانت',
  st: 'سانت',
  san: 'سان',
  santa: 'سانتا',
  club: 'نادي',
  football: 'كرة القدم',
  center: 'مركز',
  centre: 'مركز',
  de: '',
  del: '',
  da: '',
  do: '',
  di: '',
  du: '',
  des: '',
  la: 'لا',
  le: '',
  el: '',
  al: 'ال',
  the: '',
  of: '',
};

function normalizeVenueKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`´]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function transliterateWordToArabic(word: string): string {
  const lower = word.toLowerCase();
  if (!lower) return '';
  if (Object.prototype.hasOwnProperty.call(WORD_ARABIC_MAP, lower)) {
    return WORD_ARABIC_MAP[lower];
  }
  if (/^\d+$/.test(lower)) return lower;

  let s = lower;
  // Common multi-letter patterns
  const rules: Array<[RegExp, string]> = [
    [/tion\b/g, 'شن'],
    [/sion\b/g, 'جن'],
    [/ough/g, 'و'],
    [/sch/g, 'ش'],
    [/tch/g, 'تش'],
    [/ch/g, 'تش'],
    [/sh/g, 'ش'],
    [/ph/g, 'ف'],
    [/th/g, 'ث'],
    [/kh/g, 'خ'],
    [/gh/g, 'غ'],
    [/ck/g, 'ك'],
    [/qu/g, 'كو'],
    [/ll/g, 'ل'],
    [/ee|ea/g, 'ي'],
    [/oo/g, 'و'],
    [/ou/g, 'و'],
    [/ai|ay|ei|ey/g, 'اي'],
    [/au|aw/g, 'أو'],
    [/ce|ci|cy/g, 'س'],
    [/ge|gi/g, 'ج'],
    [/^a/g, 'أ'],
    [/^e/g, 'إ'],
    [/^i/g, 'إي'],
    [/^o/g, 'أو'],
    [/^u/g, 'أو'],
  ];
  for (const [re, rep] of rules) {
    s = s.replace(re, rep);
  }

  const charMap: Record<string, string> = {
    a: 'ا',
    b: 'ب',
    c: 'ك',
    d: 'د',
    e: 'ي',
    f: 'ف',
    g: 'غ',
    h: 'ه',
    i: 'ي',
    j: 'ج',
    k: 'ك',
    l: 'ل',
    m: 'م',
    n: 'ن',
    o: 'و',
    p: 'ب',
    q: 'ك',
    r: 'ر',
    s: 'س',
    t: 'ت',
    u: 'و',
    v: 'ف',
    w: 'و',
    x: 'كس',
    y: 'ي',
    z: 'ز',
  };

  let out = '';
  for (const ch of s) {
    out += charMap[ch] ?? ch;
  }
  return out.replace(/ا{2,}/g, 'ا').replace(/و{2,}/g, 'و').replace(/ي{2,}/g, 'ي');
}

export function formatVenueArabic(venue?: string, lang?: 'ar' | 'fr'): string {
  const cleaned = String(venue || '').trim();
  if (!cleaned) return '';
  if (lang === 'fr') return cleaned;

  // Already purely Arabic (no Latin letters)
  if (/[\u0600-\u06FF]/.test(cleaned) && !/[A-Za-z]/.test(cleaned)) {
    return cleaned;
  }

  // Strip city suffix if present like "Camp Nou, Barcelona" or "Anfield (Liverpool)"
  const primaryPart = cleaned
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .split(',')[0]
    .trim();

  const normalized = normalizeVenueKey(primaryPart);
  if (VENUE_EXACT_MAP[normalized]) {
    return VENUE_EXACT_MAP[normalized];
  }

  // Substring match against known stadiums (longest match wins)
  let bestKey = '';
  let bestVal = '';
  for (const [key, arName] of Object.entries(VENUE_EXACT_MAP)) {
    if (
      key.length >= 6 &&
      (normalized.includes(key) || key.includes(normalized)) &&
      key.length > bestKey.length
    ) {
      bestKey = key;
      bestVal = arName;
    }
  }
  if (bestVal) return bestVal;

  // Fallback transliteration: move stadium/arena/stade prefix to "ملعب ..."
  const tokens = normalized.split(' ').filter(Boolean);
  if (tokens.length === 0) return cleaned;

  const stadiumPrefixes = new Set([
    'stadium',
    'stadion',
    'estadio',
    'estadi',
    'stadio',
    'stade',
  ]);
  let hasStadiumWord = false;
  const filteredTokens: string[] = [];
  for (const tok of tokens) {
    if (stadiumPrefixes.has(tok)) {
      hasStadiumWord = true;
    } else {
      filteredTokens.push(tok);
    }
  }

  const arabicWords = filteredTokens
    .map((tok) => transliterateWordToArabic(tok))
    .filter(Boolean);

  if (arabicWords.length === 0) return cleaned;
  const joined = arabicWords.join(' ').replace(/\s+/g, ' ').trim();
  if (!joined) return cleaned;

  if (
    hasStadiumWord ||
    (!joined.startsWith('ملعب') &&
      !joined.startsWith('ستاد') &&
      !joined.startsWith('استاد') &&
      !joined.startsWith('مركب'))
  ) {
    return `ملعب ${joined}`;
  }
  return joined;
}

export function isNotStartedStatusLabel(label?: string): boolean {
  const cleaned = String(label || '').trim().toLowerCase();
  if (!cleaned) return true;
  return /^(لم تبدأ|لم تبدأ بعد|غير مبدوءة|مجدولة|لم تنطلق|قريباً|قريبا|not started|ns|scheduled|upcoming|tbd|à venir|non commenc[ée]e?)$/i.test(
    cleaned
  );
}
