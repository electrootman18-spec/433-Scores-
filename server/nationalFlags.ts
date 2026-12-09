const CIRCLE_FLAGS_BASE = 'https://hatscripts.github.io/circle-flags/flags';

// Comprehensive FIFA national teams & territories -> circle-flags ISO codes
const NATIONAL_TEAM_TO_ISO: Record<string, string> = {
  // Arab & Middle East
  morocco: 'ma',
  maroc: 'ma',
  المغرب: 'ma',
  algeria: 'dz',
  algerie: 'dz',
  الجزائر: 'dz',
  tunisia: 'tn',
  tunisie: 'tn',
  تونس: 'tn',
  egypt: 'eg',
  egypte: 'eg',
  مصر: 'eg',
  libya: 'ly',
  libye: 'ly',
  ليبيا: 'ly',
  mauritania: 'mr',
  mauritanie: 'mr',
  موريتانيا: 'mr',
  sudan: 'sd',
  soudan: 'sd',
  السودان: 'sd',
  'south sudan': 'ss',
  'جنوب السودان': 'ss',
  somalia: 'so',
  الصومال: 'so',
  djibouti: 'dj',
  جيبوتي: 'dj',
  comoros: 'km',
  'جزر القمر': 'km',
  'saudi arabia': 'sa',
  'arabie saoudite': 'sa',
  ksa: 'sa',
  السعودية: 'sa',
  qatar: 'qa',
  قطر: 'qa',
  uae: 'ae',
  'united arab emirates': 'ae',
  'emirats arabes unis': 'ae',
  الإمارات: 'ae',
  الامارات: 'ae',
  kuwait: 'kw',
  koweit: 'kw',
  الكويت: 'kw',
  bahrain: 'bh',
  bahrein: 'bh',
  البحرين: 'bh',
  oman: 'om',
  عمان: 'om',
  yemen: 'ye',
  اليمن: 'ye',
  iraq: 'iq',
  irak: 'iq',
  العراق: 'iq',
  jordan: 'jo',
  jordanie: 'jo',
  الأردن: 'jo',
  الاردن: 'jo',
  syria: 'sy',
  syrie: 'sy',
  سوريا: 'sy',
  lebanon: 'lb',
  liban: 'lb',
  لبنان: 'lb',
  palestine: 'ps',
  فلسطين: 'ps',
  iran: 'ir',
  'ir iran': 'ir',
  ايران: 'ir',
  إيران: 'ir',
  turkey: 'tr',
  turkiye: 'tr',
  türkiye: 'tr',
  turquie: 'tr',
  تركيا: 'tr',
  israel: 'il',
  إسرائيل: 'il',

  // Africa (CAF)
  senegal: 'sn',
  السنغال: 'sn',
  nigeria: 'ng',
  نيجيريا: 'ng',
  cameroon: 'cm',
  cameroun: 'cm',
  الكاميرون: 'cm',
  'ivory coast': 'ci',
  "cote d'ivoire": 'ci',
  "côte d'ivoire": 'ci',
  'cote divoire': 'ci',
  'ساحل العاج': 'ci',
  'كوت ديفوار': 'ci',
  ghana: 'gh',
  غانا: 'gh',
  mali: 'ml',
  مالي: 'ml',
  'burkina faso': 'bf',
  'بوركينا فاسو': 'bf',
  guinea: 'gn',
  guinee: 'gn',
  غينيا: 'gn',
  'guinea bissau': 'gw',
  'guinea-bissau': 'gw',
  'غينيا بيساو': 'gw',
  'equatorial guinea': 'gq',
  'غينيا الاستوائية': 'gq',
  'dr congo': 'cd',
  'congo dr': 'cd',
  'democratic republic of congo': 'cd',
  'democratic republic of the congo': 'cd',
  'rd congo': 'cd',
  'الكونغو الديمقراطية': 'cd',
  congo: 'cg',
  'congo republic': 'cg',
  الكونغو: 'cg',
  'south africa': 'za',
  'afrique du sud': 'za',
  'جنوب أفريقيا': 'za',
  'جنوب إفريقيا': 'za',
  togo: 'tg',
  توغو: 'tg',
  niger: 'ne',
  النيجر: 'ne',
  benin: 'bj',
  bénin: 'bj',
  بنين: 'bj',
  gabon: 'ga',
  الغابون: 'ga',
  angola: 'ao',
  أنغولا: 'ao',
  zambia: 'zm',
  zambie: 'zm',
  زامبيا: 'zm',
  zimbabwe: 'zw',
  زيمبابوي: 'zw',
  mozambique: 'mz',
  موزمبيق: 'mz',
  'cape verde': 'cv',
  'cabo verde': 'cv',
  'cap vert': 'cv',
  'الرأس الأخضر': 'cv',
  tanzania: 'tz',
  tanzanie: 'tz',
  تنزانيا: 'tz',
  uganda: 'ug',
  ouganda: 'ug',
  أوغندا: 'ug',
  kenya: 'ke',
  كينيا: 'ke',
  ethiopia: 'et',
  ethiopie: 'et',
  إثيوبيا: 'et',
  اثيوبيا: 'et',
  madagascar: 'mg',
  مدغشقر: 'mg',
  namibia: 'na',
  namibie: 'na',
  ناميبيا: 'na',
  botswana: 'bw',
  بوتسوانا: 'bw',
  malawi: 'mw',
  مالاوي: 'mw',
  gambia: 'gm',
  'the gambia': 'gm',
  غامبيا: 'gm',
  'sierra leone': 'sl',
  سيراليون: 'sl',
  liberia: 'lr',
  ليبيريا: 'lr',
  rwanda: 'rw',
  رواندا: 'rw',
  burundi: 'bi',
  بوروندي: 'bi',
  chad: 'td',
  tchad: 'td',
  تشاد: 'td',
  eritrea: 'er',
  إريتريا: 'er',
  lesotho: 'ls',
  ليسوتو: 'ls',
  eswatini: 'sz',
  swaziland: 'sz',
  إسواتيني: 'sz',
  mauritius: 'mu',
  موريشيوس: 'mu',
  seychelles: 'sc',
  سيشل: 'sc',
  'central african republic': 'cf',
  'central african rep': 'cf',
  'إفريقيا الوسطى': 'cf',
  'أفريقيا الوسطى': 'cf',
  'sao tome and principe': 'st',
  'sao tome & principe': 'st',
  'ساو تومي وبرينسيب': 'st',

  // Europe (UEFA)
  france: 'fr',
  فرنسا: 'fr',
  spain: 'es',
  espagne: 'es',
  espana: 'es',
  إسبانيا: 'es',
  اسبانيا: 'es',
  germany: 'de',
  allemagne: 'de',
  ألمانيا: 'de',
  المانيا: 'de',
  italy: 'it',
  italie: 'it',
  إيطاليا: 'it',
  ايطاليا: 'it',
  england: 'gb-eng',
  angleterre: 'gb-eng',
  إنجلترا: 'gb-eng',
  انجلترا: 'gb-eng',
  scotland: 'gb-sct',
  ecosse: 'gb-sct',
  اسكتلندا: 'gb-sct',
  wales: 'gb-wls',
  'pays de galles': 'gb-wls',
  ويلز: 'gb-wls',
  'northern ireland': 'gb-nir',
  'irlande du nord': 'gb-nir',
  'أيرلندا الشمالية': 'gb-nir',
  'great britain': 'gb',
  'united kingdom': 'gb',
  بريطانيا: 'gb',
  portugal: 'pt',
  البرتغال: 'pt',
  netherlands: 'nl',
  holland: 'nl',
  'pays bas': 'nl',
  'pays-bas': 'nl',
  هولندا: 'nl',
  belgium: 'be',
  belgique: 'be',
  بلجيكا: 'be',
  croatia: 'hr',
  croatie: 'hr',
  كرواتيا: 'hr',
  switzerland: 'ch',
  suisse: 'ch',
  سويسرا: 'ch',
  austria: 'at',
  autriche: 'at',
  النمسا: 'at',
  denmark: 'dk',
  danemark: 'dk',
  الدنمارك: 'dk',
  sweden: 'se',
  suede: 'se',
  السويد: 'se',
  norway: 'no',
  norvege: 'no',
  النرويج: 'no',
  finland: 'fi',
  finlande: 'fi',
  فنلندا: 'fi',
  iceland: 'is',
  islande: 'is',
  آيسلندا: 'is',
  ايسلندا: 'is',
  poland: 'pl',
  pologne: 'pl',
  بولندا: 'pl',
  ukraine: 'ua',
  أوكرانيا: 'ua',
  اوكرانيا: 'ua',
  russia: 'ru',
  russie: 'ru',
  روسيا: 'ru',
  greece: 'gr',
  grece: 'gr',
  اليونان: 'gr',
  serbia: 'rs',
  serbie: 'rs',
  صربيا: 'rs',
  'czech republic': 'cz',
  czechia: 'cz',
  'republique tcheque': 'cz',
  التشيك: 'cz',
  slovakia: 'sk',
  slovaquie: 'sk',
  سلوفاكيا: 'sk',
  slovenia: 'si',
  slovenie: 'si',
  سلوفينيا: 'si',
  hungary: 'hu',
  hongrie: 'hu',
  المجر: 'hu',
  romania: 'ro',
  roumanie: 'ro',
  رومانيا: 'ro',
  bulgaria: 'bg',
  bulgarie: 'bg',
  بلغاريا: 'bg',
  ireland: 'ie',
  'republic of ireland': 'ie',
  'rep of ireland': 'ie',
  'rep. of ireland': 'ie',
  irlande: 'ie',
  أيرلندا: 'ie',
  ايرلندا: 'ie',
  bosnia: 'ba',
  'bosnia & herzegovina': 'ba',
  'bosnia and herzegovina': 'ba',
  'bosnia-herzegovina': 'ba',
  'bosnie herzegovine': 'ba',
  'البوسنة والهرسك': 'ba',
  montenegro: 'me',
  'الجبل الأسود': 'me',
  albania: 'al',
  albanie: 'al',
  ألبانيا: 'al',
  'north macedonia': 'mk',
  'fyr macedonia': 'mk',
  macedonia: 'mk',
  'مقدونيا الشمالية': 'mk',
  georgia: 'ge',
  georgie: 'ge',
  جورجيا: 'ge',
  armenia: 'am',
  armenie: 'am',
  أرمينيا: 'am',
  azerbaijan: 'az',
  azerbaidjan: 'az',
  أذربيجان: 'az',
  kazakhstan: 'kz',
  كازاخستان: 'kz',
  belarus: 'by',
  bielorussie: 'by',
  بيلاروسيا: 'by',
  lithuania: 'lt',
  lituanie: 'lt',
  ليتوانيا: 'lt',
  latvia: 'lv',
  lettonie: 'lv',
  لاتفيا: 'lv',
  estonia: 'ee',
  estonie: 'ee',
  إستونيا: 'ee',
  luxembourg: 'lu',
  لوكسمبورغ: 'lu',
  cyprus: 'cy',
  chypre: 'cy',
  قبرص: 'cy',
  malta: 'mt',
  malte: 'mt',
  مالطا: 'mt',
  kosovo: 'xk',
  كوسوفو: 'xk',
  moldova: 'md',
  moldavie: 'md',
  مولدوفا: 'md',
  andorra: 'ad',
  andorre: 'ad',
  أندورا: 'ad',
  gibraltar: 'gi',
  'جبل طارق': 'gi',
  'faroe islands': 'fo',
  'iles feroe': 'fo',
  'جزر فارو': 'fo',
  liechtenstein: 'li',
  ليختنشتاين: 'li',
  'san marino': 'sm',
  'saint marin': 'sm',
  'سان مارينو': 'sm',

  // Americas (CONMEBOL & CONCACAF)
  brazil: 'br',
  brasil: 'br',
  bresil: 'br',
  البرازيل: 'br',
  argentina: 'ar',
  argentine: 'ar',
  الأرجنتين: 'ar',
  الارجنتين: 'ar',
  uruguay: 'uy',
  أوروغواي: 'uy',
  colombia: 'co',
  colombie: 'co',
  كولومبيا: 'co',
  chile: 'cl',
  chili: 'cl',
  تشيلي: 'cl',
  peru: 'pe',
  perou: 'pe',
  بيرو: 'pe',
  ecuador: 'ec',
  equateur: 'ec',
  الإكوادور: 'ec',
  الاكوادور: 'ec',
  paraguay: 'py',
  باراغواي: 'py',
  bolivia: 'bo',
  bolivie: 'bo',
  بوليفيا: 'bo',
  venezuela: 've',
  فنزويلا: 've',
  usa: 'us',
  'united states': 'us',
  'u s a': 'us',
  'etats unis': 'us',
  'أمريكا': 'us',
  'الولايات المتحدة': 'us',
  canada: 'ca',
  كندا: 'ca',
  mexico: 'mx',
  mexique: 'mx',
  المكسيك: 'mx',
  'costa rica': 'cr',
  كوستاريكا: 'cr',
  panama: 'pa',
  بنما: 'pa',
  honduras: 'hn',
  هندوراس: 'hn',
  'el salvador': 'sv',
  السلفادور: 'sv',
  guatemala: 'gt',
  غواتيمالا: 'gt',
  nicaragua: 'ni',
  نيكاراغوا: 'ni',
  jamaica: 'jm',
  jamaique: 'jm',
  جامايكا: 'jm',
  'trinidad and tobago': 'tt',
  'trinidad & tobago': 'tt',
  'ترينيداد وتوباغو': 'tt',
  haiti: 'ht',
  هايتي: 'ht',
  cuba: 'cu',
  كوبا: 'cu',
  'dominican republic': 'do',
  'dominican rep': 'do',
  'جمهورية الدومينيكان': 'do',
  curacao: 'cw',
  curaçao: 'cw',
  كوراساو: 'cw',
  suriname: 'sr',
  سورينام: 'sr',
  guyana: 'gy',
  غيانا: 'gy',
  'french guiana': 'gf',
  belize: 'bz',
  bermuda: 'bm',
  barbados: 'bb',
  grenada: 'gd',
  'saint lucia': 'lc',
  'st lucia': 'lc',
  'st. lucia': 'lc',
  'saint vincent and the grenadines': 'vc',
  'st vincent and the grenadines': 'vc',
  'st. vincent & grenadines': 'vc',
  'st kitts and nevis': 'kn',
  'saint kitts and nevis': 'kn',
  'st. kitts & nevis': 'kn',
  'antigua and barbuda': 'ag',
  'antigua & barbuda': 'ag',
  dominica: 'dm',
  bahamas: 'bs',
  aruba: 'aw',
  'puerto rico': 'pr',
  'cayman islands': 'ky',
  'turks and caicos islands': 'tc',
  'turks & caicos': 'tc',
  'british virgin islands': 'vg',
  'us virgin islands': 'vi',
  montserrat: 'ms',
  anguilla: 'ai',
  martinique: 'mq',
  guadeloupe: 'gp',

  // Asia & Oceania (AFC & OFC)
  japan: 'jp',
  japon: 'jp',
  اليابان: 'jp',
  'south korea': 'kr',
  'korea republic': 'kr',
  'republic of korea': 'kr',
  'korea, republic of': 'kr',
  korea: 'kr',
  'coree du sud': 'kr',
  'كوريا الجنوبية': 'kr',
  كوريا: 'kr',
  'north korea': 'kp',
  'korea dpr': 'kp',
  'dpr korea': 'kp',
  'korea, dpr': 'kp',
  dprk: 'kp',
  'كوريا الشمالية': 'kp',
  china: 'cn',
  'china pr': 'cn',
  'china p.r.': 'cn',
  chine: 'cn',
  الصين: 'cn',
  australia: 'au',
  australie: 'au',
  أستراليا: 'au',
  استراليا: 'au',
  'new zealand': 'nz',
  'nouvelle zelande': 'nz',
  نيوزيلندا: 'nz',
  uzbekistan: 'uz',
  ouzbekistan: 'uz',
  أوزبكستان: 'uz',
  thailand: 'th',
  thailande: 'th',
  تايلاند: 'th',
  vietnam: 'vn',
  فيتنام: 'vn',
  indonesia: 'id',
  indonesie: 'id',
  إندونيسيا: 'id',
  malaysia: 'my',
  malaisie: 'my',
  ماليزيا: 'my',
  singapore: 'sg',
  singapour: 'sg',
  سنغافورة: 'sg',
  philippines: 'ph',
  الفلبين: 'ph',
  india: 'in',
  inde: 'in',
  الهند: 'in',
  pakistan: 'pk',
  باكستان: 'pk',
  bangladesh: 'bd',
  بنغلاديش: 'bd',
  'sri lanka': 'lk',
  afghanistan: 'af',
  أفغانستان: 'af',
  tajikistan: 'tj',
  طاجيكستان: 'tj',
  turkmenistan: 'tm',
  تركمانستان: 'tm',
  kyrgyzstan: 'kg',
  'kyrgyz republic': 'kg',
  قيرغيزستان: 'kg',
  'hong kong': 'hk',
  'hong kong, china': 'hk',
  'هونغ كونغ': 'hk',
  taiwan: 'tw',
  'chinese taipei': 'tw',
  تايوان: 'tw',
  macau: 'mo',
  mongolia: 'mn',
  منغوليا: 'mn',
  cambodia: 'kh',
  كمبوديا: 'kh',
  laos: 'la',
  لاوس: 'la',
  myanmar: 'mm',
  ميانمار: 'mm',
  nepal: 'np',
  نيبال: 'np',
  bhutan: 'bt',
  بوتان: 'bt',
  maldives: 'mv',
  المالديف: 'mv',
  'timor leste': 'tl',
  'timor-leste': 'tl',
  brunei: 'bn',
  'brunei darussalam': 'bn',
  fiji: 'fj',
  فيجي: 'fj',
  فجي: 'fj',
  tahiti: 'pf',
  تاهيتي: 'pf',
  'new caledonia': 'nc',
  'nouvelle caledonie': 'nc',
  'كاليدونيا الجديدة': 'nc',
  'papua new guinea': 'pg',
  'بابوا غينيا الجديدة': 'pg',
  'solomon islands': 'sb',
  'جزر سليمان': 'sb',
  vanuatu: 'vu',
  فانواتو: 'vu',
  samoa: 'ws',
  ساموا: 'ws',
  'american samoa': 'as',
  tonga: 'to',
  تونغا: 'to',
  'cook islands': 'ck',
  guam: 'gu',
  غوام: 'gu',

  // Additional FIFA / local / native spelling aliases
  'united states of america': 'us',
  'u.s.a.': 'us',
  'u.s.': 'us',
  usmnt: 'us',
  uswnt: 'us',
  'islamic republic of iran': 'ir',
  'iran, islamic republic of': 'ir',
  'cape verde islands': 'cv',
  'congo brazzaville': 'cg',
  'republic of the congo': 'cg',
  'republic of congo': 'cg',
  'd.r. congo': 'cd',
  'congo kinshasa': 'cd',
  'hong kong china': 'hk',
  taipei: 'tw',
  burma: 'mm',
  macao: 'mo',
  czech: 'cz',
  tschechien: 'cz',
  deutschland: 'de',
  nederland: 'nl',
  belgie: 'be',
  osterreich: 'at',
  schweiz: 'ch',
  sverige: 'se',
  danmark: 'dk',
  norge: 'no',
  suomi: 'fi',
  polska: 'pl',
  hrvatska: 'hr',
  srbija: 'rs',
  magyarorszag: 'hu',
  'إسكتلندا': 'gb-sct',
  'إيرلندا': 'ie',
  'ايرلندا الشمالية': 'gb-nir',
  'إيرلندا الشمالية': 'gb-nir',
  'تيمور الشرقية': 'tl',
  بروناي: 'bn',
  سريلانكا: 'lk',
  بورتوريكو: 'pr',
  برمودا: 'bm',
  بربادوس: 'bb',
  غرينادا: 'gd',
  بليز: 'bz',
  ملاوي: 'mw',
};

const CLUB_MARKER_REGEX =
  /^(?:fc|cf|sc|ac|as|ud|cd|sd|rc|rcd|us|ss|sl|nk|fk|sk|bk|if|ik|sv|vfl|vfb|tsv|fsv|tsg|rb|ca|cs|cr|ec|se|ogc|osc|rsc|krc|kvc|club|clube|real|sporting|olympique|olympic|racing|dinamo|dynamo|spartak|lokomotiv|cska|inter|athletic|atletico|deportivo|municipal|stade|union|maghreb|al-|el\s)\s*|\s+(?:fc|cf|sc|ac|afc|ssc|club|clube|united|city|rovers|wanderers|athletic|albion|town|county|villa|hotspur|calcio|sparta|stade|sport|sports|bank)$/i;

const INTL_LEAGUE_COUNTRY_TOKENS = new Set([
  '',
  'intl',
  'international',
  'world',
  'worldcup',
  'world cup',
  'world-cup',
  'fifa',
  'uefa',
  'caf',
  'afc',
  'concacaf',
  'conmebol',
  'ofc',
  'uafa',
  'europe',
  'eurocups',
  'africa',
  'asia',
  'america',
  'americas',
  'south america',
  'south-america',
  'north america',
  'north-america',
  'n/c america',
  'north & central america',
  'south & central america',
  'central america',
  'central-america',
  'oceania',
  'arab',
  'arab world',
  'middle east',
  'global',
  'العالم',
  'عالمي',
  'دولي',
  'عربي',
  'أوروبا',
  'اوروبا',
  'أفريقيا',
  'افريقيا',
  'إفريقيا',
  'آسيا',
  'اسيا',
  'أمريكا الجنوبية',
  'أمريكا الشمالية',
  'أمريكا الوسطى',
  'أوقيانوسيا',
]);

const CLUB_COMPETITION_NAME_REGEX =
  /\b(champions\s*league|europa\s*league|conference\s*league|club\s*world\s*cup|libertadores|sudamericana|leagues\s*cup|confederation\s*cup|champions\s*cup|intercontinental\s*cup|super\s*cup|premier\s*league|la\s*liga|serie\s*[ab]|bundesliga|ligue\s*[12]|botola|eredivisie|primeira\s*liga|super\s*lig|first\s*league|second\s*league|division\s*[12]|primera\s*divis|segunda\s*divis|ekstraklasa|allsvenskan|eliteserien|mls|usl|npl|k\s*league|j[123]\s*league|super\s*league|pro\s*league|stars\s*league)\b|(دوري\s*أبطال|الدوري\s*الأوروبي|دوري\s*المؤتمر|كأس\s*العالم\s*للأندية|الكونفدرالية|البطولة\s*الاحترافية|دوري\s*روشن)/i;

const NATIONAL_TOURNAMENT_OVERRIDE_REGEX =
  /\b(world\s*cup|afcon|africa\s*cup|cup\s*of\s*nations|euro\b|european\s*championship|copa\s*am[eé]rica|asian\s*cup|gold\s*cup|nations\s*league|arab\s*cup|gulf\s*cup|friendly|friendlies|olympic|olympics|cosafa|cecafa|cafa|waff|unaf|aff\b|ea[f]f|asean|sudamericano|finalissima|confederations\s*cup|toulon|maurice\s*revello|shebelieves|algarve\s*cup|kirin|international|qualif(?:ier|iers|ication)|concacaf|conmebol|u-?(?:1[5-9]|2[0-3])\b|under[-/\s]*(?:1[5-9]|2[0-3])\b)\b|(كأس\s*العالم|أمم\s*(?:أفريقيا|إفريقيا|أوروبا|آسيا)|كأس\s*أمم|كأس\s*آسيا|كوبا\s*أمريكا|كأس\s*العرب|كأس\s*الخليج|دوري\s*الأمم|ودية\s*دولية|وديات|تصفيات|أولمبياد|تحت\s*(?:17|19|20|21|23)|أقل\s*من\s*(?:17|19|20|21|23))/i;

export function isDomesticOrClubCompetition(
  leagueCountryEn?: string,
  leagueNameEn?: string
): boolean {
  const c = String(leagueCountryEn || '').trim().toLowerCase();
  const n = String(leagueNameEn || '').trim();
  if (n && CLUB_COMPETITION_NAME_REGEX.test(n)) {
    return true;
  }
  if (n && NATIONAL_TOURNAMENT_OVERRIDE_REGEX.test(n)) {
    return false;
  }
  if (c && !INTL_LEAGUE_COUNTRY_TOKENS.has(c)) {
    return true;
  }
  return false;
}

function stripNationalAgeAndGender(rawName: string): string {
  let s = String(rawName || '').trim();
  if (!s) return '';

  // Remove parenthetical tags like "(U17)", "(W)", "(Olympic)", "(تحت 17)"
  s = s.replace(/\([^)]*\)/g, ' ');

  // Remove Arabic national/age/gender phrases
  s = s
    .replace(/\bمنتخب\s+/g, ' ')
    .replace(/\s+الأولمبي\b/g, ' ')
    .replace(/\s+الاولمبي\b/g, ' ')
    .replace(/\s+للشباب\b/g, ' ')
    .replace(/\s+للشبان\b/g, ' ')
    .replace(/\s+للناشئين\b/g, ' ')
    .replace(/\s+الناشئين\b/g, ' ')
    .replace(/\s+الأشبال\b/g, ' ')
    .replace(/\s+الرديف\b/g, ' ')
    .replace(/\s+المحليين\b/g, ' ')
    .replace(/\s+المحلي\b/g, ' ')
    .replace(/\s+(?:ال)?سيدات\b/g, ' ')
    .replace(/\s+نسائي\b/g, ' ')
    .replace(/\s+(?:تحت|أقل\s+من|اقل\s+من|دون)\s+\d+(?:\s*(?:سنة|عام|عاما|عاماً))?\b/g, ' ');

  // Remove Latin age-group, gender, federation & squad tags
  s = s
    .replace(/\b(?:men'?s?|women'?s?)?\s*national\s+(?:football|soccer)\s+team\b/gi, ' ')
    .replace(/\b(?:men'?s?|women'?s?)?\s*national\s+team\b/gi, ' ')
    .replace(/\bfootball\s+(?:federation|association)\b/gi, ' ')
    .replace(/\b(?:football|soccer)\s+team\b/gi, ' ')
    .replace(/\bunder[-/\s]*\d{1,2}\b/gi, ' ')
    .replace(/\bsub[-/\s]*\d{1,2}\b/gi, ' ')
    .replace(/\b(?:u|m)[-/\s]?\d{1,2}w?\b/gi, ' ')
    .replace(/\b(?:women'?s?|womens|men'?s?|mens|ladies|femenin[oa]|féminine|femminile|frauen|dames|vrouwen|kvinner|dam)\b/gi, ' ')
    .replace(/\bolympics?\b/gi, ' ')
    .replace(/\bfutsal\b/gi, ' ')
    .replace(/\bbeach soccer\b/gi, ' ')
    .replace(/\b(?:local|chan|youth|juniors?|amateurs?)\b/gi, ' ')
    .replace(/\bselection\b/gi, ' ')
    .replace(/\s+(?:w|b|ii|xi|a')\s*$/gi, ' ');

  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`´ʼ]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveNationalTeamIso(
  nameEn?: string,
  nameAr?: string,
  context?: { leagueCountryEn?: string; leagueNameEn?: string }
): string | null {
  if (
    context &&
    isDomesticOrClubCompetition(context.leagueCountryEn, context.leagueNameEn)
  ) {
    return null;
  }

  const cleanEn = String(nameEn || '').trim();
  const cleanAr = String(nameAr || '').trim();

  // If the English name clearly marks a club (e.g. "Bahrain SC", "Mexico FC", "Hong Kong FC"),
  // never fall through to the Arabic name to misclassify it as a national team!
  if (cleanEn && CLUB_MARKER_REGEX.test(cleanEn)) {
    return null;
  }

  const tryMatchCandidate = (raw: string): string | null => {
    if (!raw || CLUB_MARKER_REGEX.test(raw)) return null;
    const base = stripNationalAgeAndGender(raw);
    if (!base) return null;
    const altBase = base.replace(/['.]/g, '').replace(/\s+/g, ' ').trim();
    const dashSpaceBase = altBase.replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
    return (
      NATIONAL_TEAM_TO_ISO[base] ||
      NATIONAL_TEAM_TO_ISO[altBase] ||
      NATIONAL_TEAM_TO_ISO[dashSpaceBase] ||
      null
    );
  };

  if (cleanEn) {
    const fromEn = tryMatchCandidate(cleanEn);
    if (fromEn) return fromEn;
  }

  // Fallback to Arabic when no English name was provided, or when the context/name is clearly national
  const canCheckArabic =
    Boolean(cleanAr) &&
    (!cleanEn ||
      /[\u0600-\u06FF]/.test(cleanEn) ||
      cleanAr.includes('منتخب') ||
      Boolean(
        context?.leagueNameEn &&
          NATIONAL_TOURNAMENT_OVERRIDE_REGEX.test(context.leagueNameEn)
      ));

  if (canCheckArabic) {
    const fromAr = tryMatchCandidate(cleanAr);
    if (fromAr) return fromAr;
  }

  return null;
}

export function resolveCircularNationalFlagUrl(
  nameEn?: string,
  nameAr?: string,
  context?: { leagueCountryEn?: string; leagueNameEn?: string }
): string | null {
  const iso = resolveNationalTeamIso(nameEn, nameAr, context);
  if (!iso) return null;
  return `${CIRCLE_FLAGS_BASE}/${iso}.svg`;
}

export function resolveNationalFlagFromUrl(url?: string): string | null {
  if (!url) return null;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    decoded = url;
  }
  const ntSlugMatch = decoded.match(
    /\/([a-z0-9-]+?)(?:-womens?)?-national-team(?:--[^/.]+)?(?:\.[a-f0-9]+)?\.png/i
  );
  if (ntSlugMatch) {
    const slug = ntSlugMatch[1].replace(/-/g, ' ');
    return resolveCircularNationalFlagUrl(slug);
  }
  return null;
}

export function applyCircularNationalFlagsToFixtures<
  T extends {
    homeTeam?: string;
    homeTeamEn?: string;
    homeLogo: string;
    awayTeam?: string;
    awayTeamEn?: string;
    awayLogo: string;
    leagueCountry?: string;
    leagueCountryEn?: string;
    leagueName?: string;
    leagueNameEn?: string;
  }
>(fixtures: T[]): T[] {
  for (const f of fixtures) {
    const ctx = {
      leagueCountryEn: f.leagueCountryEn || f.leagueCountry,
      leagueNameEn: f.leagueNameEn || f.leagueName,
    };
    const homeFlagUrl =
      resolveCircularNationalFlagUrl(f.homeTeamEn, f.homeTeam, ctx) ||
      resolveNationalFlagFromUrl(f.homeLogo);
    if (homeFlagUrl) {
      f.homeLogo = homeFlagUrl;
    }
    const awayFlagUrl =
      resolveCircularNationalFlagUrl(f.awayTeamEn, f.awayTeam, ctx) ||
      resolveNationalFlagFromUrl(f.awayLogo);
    if (awayFlagUrl) {
      f.awayLogo = awayFlagUrl;
    }
  }
  return fixtures;
}

export function applyCircularNationalFlagsToStandings<
  T extends {
    teamName?: string;
    teamNameEn?: string;
    teamLogo: string;
  }
>(rows: T[], leagueCountryEn?: string, leagueNameEn?: string): T[] {
  if (isDomesticOrClubCompetition(leagueCountryEn, leagueNameEn)) {
    return rows;
  }
  const ctx = { leagueCountryEn, leagueNameEn };
  for (const r of rows) {
    const flagUrl =
      resolveCircularNationalFlagUrl(r.teamNameEn, r.teamName, ctx) ||
      resolveNationalFlagFromUrl(r.teamLogo);
    if (flagUrl) {
      r.teamLogo = flagUrl;
    }
  }
  return rows;
}

export function applyCircularNationalFlagsToTopScorers<
  T extends {
    teamName?: string;
    teamNameEn?: string;
    teamLogo: string;
  }
>(scorers: T[], leagueCountryEn?: string, leagueNameEn?: string): T[] {
  if (isDomesticOrClubCompetition(leagueCountryEn, leagueNameEn)) {
    return scorers;
  }
  const ctx = { leagueCountryEn, leagueNameEn };
  for (const s of scorers) {
    const flagUrl =
      resolveCircularNationalFlagUrl(s.teamNameEn, s.teamName, ctx) ||
      resolveNationalFlagFromUrl(s.teamLogo);
    if (flagUrl) {
      s.teamLogo = flagUrl;
    }
  }
  return scorers;
}
