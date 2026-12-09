import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  getCachedWikiTranslation,
  getWikiKeyForItem,
  getWikiResultForItem,
  KNOWN_COUNTRIES_LOWER,
  resolveBatchFromWikipedia,
  resolveBatchFromWikipediaDetailed,
  type WikiEntityKind,
  type WikiLookupItem,
} from './wikipediaTranslator.ts';
import {
  get365PlayerResult,
  getCached365PlayerTranslation,
  resolvePlayersFrom365Scores,
} from './scores365Translator.ts';

export interface TranslatableFixtureFields {
  homeTeam: string;
  awayTeam: string;
  leagueName: string;
  leagueCountry: string;
  round: string;
  venue?: string;
}

const MAX_CACHE_ENTRIES = 8000;
const GEMINI_CACHE_FILE = path.join(process.cwd(), 'server', '.gemini-ar-cache.json');
const translationCache = new Map<string, string>();
const inFlightTranslations = new Map<string, Promise<string>>();
let diskCacheLoaded = false;
let diskFlushTimer: ReturnType<typeof setTimeout> | null = null;

function ensureDiskCacheLoaded(): void {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  try {
    if (fs.existsSync(GEMINI_CACHE_FILE)) {
      const raw = fs.readFileSync(GEMINI_CACHE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, string>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            translationCache.set(k, v.trim());
          }
        }
      }
    }
  } catch {
    // Ignore corrupted cache file; it will be overwritten cleanly on next save
  }
}

function scheduleDiskCacheFlush(): void {
  if (diskFlushTimer) return;
  diskFlushTimer = setTimeout(() => {
    diskFlushTimer = null;
    try {
      const obj: Record<string, string> = {};
      for (const [k, v] of translationCache.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(GEMINI_CACHE_FILE, JSON.stringify(obj, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only or restricted environments
    }
  }, 800);
}

let cachedAiClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function setCacheEntry(key: string, value: string): void {
  if (!key || !value) return;
  ensureDiskCacheLoaded();
  if (translationCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey) translationCache.delete(oldestKey);
  }
  if (translationCache.get(key) === value) return;
  translationCache.set(key, value);
  scheduleDiskCacheFlush();
}

// Instant dictionary for national teams, countries, clubs, leagues, and stages
const EXACT_SPORTS_AR: Record<string, string> = {
  // Regions, Confederations & GoalAPI Country Codes
  world: 'دولي',
  intl: 'دولي',
  international: 'دولي',
  eurocups: 'بطولات أوروبا',
  europe: 'أوروبا',
  uefa: 'أوروبا',
  africa: 'إفريقيا',
  caf: 'إفريقيا',
  asia: 'آسيا',
  afc: 'آسيا',
  'south america': 'أمريكا الجنوبية',
  'south-america': 'أمريكا الجنوبية',
  conmebol: 'أمريكا الجنوبية',
  'north america': 'أمريكا الشمالية',
  'north-central-america': 'أمريكا الشمالية والوسطى',
  concacaf: 'أمريكا الشمالية والوسطى',
  'central america': 'أمريكا الوسطى',
  oceania: 'أوقيانوسيا',
  ofc: 'أوقيانوسيا',

  // Arab & Middle East National Teams / Countries
  algeria: 'الجزائر',
  morocco: 'المغرب',
  tunisia: 'تونس',
  egypt: 'مصر',
  libya: 'ليبيا',
  mauritania: 'موريتانيا',
  sudan: 'السودان',
  'south sudan': 'جنوب السودان',
  somalia: 'الصومال',
  djibouti: 'جيبوتي',
  comoros: 'جزر القمر',
  'saudi arabia': 'السعودية',
  ksa: 'السعودية',
  qatar: 'قطر',
  uae: 'الإمارات',
  'united arab emirates': 'الإمارات',
  kuwait: 'الكويت',
  bahrain: 'البحرين',
  oman: 'عمان',
  yemen: 'اليمن',
  iraq: 'العراق',
  jordan: 'الأردن',
  syria: 'سوريا',
  lebanon: 'لبنان',
  palestine: 'فلسطين',
  iran: 'إيران',
  'ir iran': 'إيران',
  turkey: 'تركيا',
  türkiye: 'تركيا',
  israel: 'إسرائيل',

  // African National Teams / Countries
  senegal: 'السنغال',
  nigeria: 'نيجيريا',
  cameroon: 'الكاميرون',
  'ivory coast': 'ساحل العاج',
  "cote d'ivoire": 'ساحل العاج',
  "côte d'ivoire": 'ساحل العاج',
  ghana: 'غانا',
  mali: 'مالي',
  'burkina faso': 'بوركينا فاسو',
  guinea: 'غينيا',
  'guinea-bissau': 'غينيا بيساو',
  'equatorial guinea': 'غينيا الاستوائية',
  'dr congo': 'الكونغو الديمقراطية',
  'congo dr': 'الكونغو الديمقراطية',
  congo: 'الكونغو',
  'south africa': 'جنوب إفريقيا',
  togo: 'توغو',
  niger: 'النيجر',
  benin: 'بنين',
  gabon: 'الغابون',
  angola: 'أنغولا',
  zambia: 'زامبيا',
  zimbabwe: 'زيمبابوي',
  mozambique: 'موزمبيق',
  'cape verde': 'الرأس الأخضر',
  'cabo verde': 'الرأس الأخضر',
  tanzania: 'تنزانيا',
  uganda: 'أوغندا',
  kenya: 'كينيا',
  ethiopia: 'إثيوبيا',
  madagascar: 'مدغشقر',
  namibia: 'ناميبيا',
  botswana: 'بوتسوانا',
  malawi: 'مالاوي',
  gambia: 'غامبيا',
  'the gambia': 'غامبيا',
  'sierra leone': 'سيراليون',
  liberia: 'ليبيريا',
  rwanda: 'رواندا',
  burundi: 'بوروندي',
  chad: 'تشاد',
  eritrea: 'إريتريا',
  lesotho: 'ليسوتو',
  eswatini: 'إسواتيني',
  mauritius: 'موريشيوس',
  seychelles: 'سيشل',
  'central african republic': 'إفريقيا الوسطى',
  'sao tome and principe': 'ساو تومي وبرينسيب',

  // European National Teams / Countries
  france: 'فرنسا',
  spain: 'إسبانيا',
  germany: 'ألمانيا',
  italy: 'إيطاليا',
  england: 'إنجلترا',
  'great britain': 'بريطانيا',
  portugal: 'البرتغال',
  netherlands: 'هولندا',
  holland: 'هولندا',
  belgium: 'بلجيكا',
  croatia: 'كرواتيا',
  switzerland: 'سويسرا',
  austria: 'النمسا',
  denmark: 'الدنمارك',
  sweden: 'السويد',
  norway: 'النرويج',
  finland: 'فنلندا',
  iceland: 'آيسلندا',
  poland: 'بولندا',
  ukraine: 'أوكرانيا',
  russia: 'روسيا',
  greece: 'اليونان',
  serbia: 'صربيا',
  'czech republic': 'التشيك',
  czechia: 'التشيك',
  slovakia: 'سلوفاكيا',
  slovenia: 'سلوفينيا',
  hungary: 'المجر',
  romania: 'رومانيا',
  bulgaria: 'بلغاريا',
  scotland: 'اسكتلندا',
  wales: 'ويلز',
  ireland: 'أيرلندا',
  'republic of ireland': 'أيرلندا',
  'northern ireland': 'أيرلندا الشمالية',
  bosnia: 'البوسنة والهرسك',
  'bosnia & herzegovina': 'البوسنة والهرسك',
  'bosnia and herzegovina': 'البوسنة والهرسك',
  montenegro: 'الجبل الأسود',
  albania: 'ألبانيا',
  'north macedonia': 'مقدونيا الشمالية',
  georgia: 'جورجيا',
  armenia: 'أرمينيا',
  azerbaijan: 'أذربيجان',
  kazakhstan: 'كازاخستان',
  belarus: 'بيلاروسيا',
  lithuania: 'ليتوانيا',
  latvia: 'لاتفيا',
  estonia: 'إستونيا',
  luxembourg: 'لوكسمبورغ',
  cyprus: 'قبرص',
  malta: 'مالطا',
  kosovo: 'كوسوفو',
  moldova: 'مولدوفا',
  andorra: 'أندورا',
  gibraltar: 'جبل طارق',
  'faroe islands': 'جزر فارو',
  liechtenstein: 'ليختنشتاين',
  'san marino': 'سان مارينو',

  // Americas National Teams / Countries
  brazil: 'البرازيل',
  argentina: 'الأرجنتين',
  uruguay: 'أوروغواي',
  colombia: 'كولومبيا',
  chile: 'تشيلي',
  ecuador: 'الإكوادور',
  bolivia: 'بوليفيا',
  peru: 'بيرو',
  paraguay: 'باراغواي',
  venezuela: 'فنزويلا',
  usa: 'أمريكا',
  'united states': 'الولايات المتحدة',
  mexico: 'المكسيك',
  canada: 'كندا',
  'costa rica': 'كوستاريكا',
  panama: 'بنما',
  honduras: 'هندوراس',
  jamaica: 'جامايكا',
  'dominican republic': 'جمهورية الدومينيكان',
  'puerto rico': 'بورتوريكو',
  'el salvador': 'السلفادور',
  guatemala: 'غواتيمالا',
  nicaragua: 'نيكاراغوا',
  haiti: 'هايتي',
  cuba: 'كوبا',
  bermuda: 'برمودا',
  guyana: 'غيانا',
  barbados: 'باربادوس',
  belize: 'بليز',
  grenada: 'غرينادا',
  bahamas: 'الباهاماس',
  aruba: 'أروبا',
  'trinidad and tobago': 'ترينيداد وتوباغو',
  curacao: 'كوراساو',
  curaçao: 'كوراساو',
  suriname: 'سورينام',
  'cayman islands': 'جزر كايمان',
  'antigua and barbuda': 'أنتيغوا وبربودا',
  'saint lucia': 'سانت لوسيا',
  'st. lucia': 'سانت لوسيا',
  'saint kitts and nevis': 'سانت كيتس ونيفيس',
  'st. kitts and nevis': 'سانت كيتس ونيفيس',

  // Asia & Oceania National Teams / Countries
  japan: 'اليابان',
  'south korea': 'كوريا الجنوبية',
  'korea republic': 'كوريا الجنوبية',
  'north korea': 'كوريا الشمالية',
  'korea dpr': 'كوريا الشمالية',
  china: 'الصين',
  'china pr': 'الصين',
  australia: 'أستراليا',
  'new zealand': 'نيوزيلندا',
  uzbekistan: 'أوزبكستان',
  tajikistan: 'طاجيكستان',
  kyrgyzstan: 'قيرغيزستان',
  turkmenistan: 'تركمانستان',
  vietnam: 'فيتنام',
  thailand: 'تايلاند',
  indonesia: 'إندونيسيا',
  malaysia: 'ماليزيا',
  singapore: 'سنغافورة',
  philippines: 'الفلبين',
  india: 'الهند',
  pakistan: 'باكستان',
  bangladesh: 'بنغلاديش',
  'hong kong': 'هونغ كونغ',
  'chinese taipei': 'تايبيه الصينية',
  taiwan: 'تايوان',
  myanmar: 'ميانمار',
  cambodia: 'كمبوديا',
  laos: 'لاوس',
  nepal: 'نيبال',
  maldives: 'المالديف',
  afghanistan: 'أفغانستان',
  tahiti: 'تاهيتي',
  fiji: 'فيجي',
  'solomon islands': 'جزر سليمان',
  'papua new guinea': 'بابوا غينيا الجديدة',
  'new caledonia': 'كاليدونيا الجديدة',

  // Major Clubs (Europe, Arab World, Americas, Asia)
  'real madrid': 'ريال مدريد',
  barcelona: 'برشلونة',
  'fc barcelona': 'برشلونة',
  'atletico madrid': 'أتلتيكو مدريد',
  'atlético madrid': 'أتلتيكو مدريد',
  sevilla: 'إشبيلية',
  'real sociedad': 'ريال سوسيداد',
  'athletic bilbao': 'أتلتيك بلباو',
  'athletic club': 'أتلتيك بلباو',
  villarreal: 'فياريال',
  valencia: 'فالنسيا',
  'real betis': 'ريال بيتيس',
  girona: 'جيرونا',
  'celta vigo': 'سيلتا فيغو',
  osasuna: 'أوساسونا',
  getafe: 'خيتافي',
  mallorca: 'مايوركا',
  'rayo vallecano': 'رايو فاليكانو',
  'las palmas': 'لاس بالماس',
  espanyol: 'إسبانيول',
  alaves: 'ألافيس',
  leganes: 'ليغانيس',
  valladolid: 'بلد الوليد',
  'manchester city': 'مانشستر سيتي',
  'manchester united': 'مانشستر يونايتد',
  'manchester utd': 'مانشستر يونايتد',
  'old trafford': 'أولد ترافورد',
  'emirates stadium': 'ملعب الإمارات',
  arsenal: 'أرسنال',
  liverpool: 'ليفربول',
  chelsea: 'تشيلسي',
  tottenham: 'توتنهام',
  'tottenham hotspur': 'توتنهام',
  'newcastle united': 'نيوكاسل يونايتد',
  newcastle: 'نيوكاسل',
  'aston villa': 'أستون فيلا',
  'west ham': 'وست هام',
  'west ham united': 'وست هام يونايتد',
  brighton: 'برايتون',
  everton: 'إيفرتون',
  fulham: 'فولهام',
  brentford: 'برينتفورد',
  'crystal palace': 'كريستال بالاس',
  bournemouth: 'بورنموث',
  wolves: 'وولفرهامبتون',
  wolverhampton: 'وولفرهامبتون',
  'nottingham forest': 'نوتينغهام فورست',
  'leicester city': 'ليستر سيتي',
  leicester: 'ليستر سيتي',
  southampton: 'ساوثهامبتون',
  ipswich: 'إيبسويتش تاون',
  'leeds united': 'ليدز يونايتد',
  inter: 'إنتر ميلان',
  'inter milan': 'إنتر ميلان',
  internazionale: 'إنتر ميلان',
  milan: 'ميلان',
  'ac milan': 'إيه سي ميلان',
  juventus: 'يوفنتوس',
  napoli: 'نابولي',
  roma: 'روما',
  'as roma': 'روما',
  lazio: 'لاتسيو',
  atalanta: 'أتالانتا',
  fiorentina: 'فيورنتينا',
  bologna: 'بولونيا',
  torino: 'تورينو',
  udinese: 'أودينيزي',
  verona: 'هيلاس فيرونا',
  'hellas verona': 'هيلاس فيرونا',
  monza: 'مونزا',
  empoli: 'إمبولي',
  lecce: 'ليتشي',
  genoa: 'جنوى',
  cagliari: 'كالياري',
  parma: 'بارما',
  como: 'كومو',
  venezia: 'فينيزيا',
  sassuolo: 'ساسولو',
  sampdoria: 'سامبدوريا',
  cremonese: 'كريمونيزي',
  spezia: 'سبيزيا',
  salernitana: 'ساليرنيتانا',
  'bayern munich': 'بايرن ميونخ',
  'fc bayern münchen': 'بايرن ميونخ',
  'borussia dortmund': 'بوروسيا دورتموند',
  'bayer leverkusen': 'باير ليفركوزن',
  'rb leipzig': 'لايبزيغ',
  stuttgart: 'شتوتغارت',
  'vfb stuttgart': 'شتوتغارت',
  'eintracht frankfurt': 'آينتراخت فرانكفورت',
  wolfsburg: 'فولفسبورغ',
  freiburg: 'فرايبورغ',
  hoffenheim: 'هوفنهايم',
  werder: 'فيردر بريمن',
  'werder bremen': 'فيردر بريمن',
  psg: 'باريس سان جيرمان',
  'paris saint germain': 'باريس سان جيرمان',
  'paris saint-germain': 'باريس سان جيرمان',
  marseille: 'مارسيليا',
  'olympique marseille': 'مارسيليا',
  lyon: 'ليون',
  'olympique lyon': 'ليون',
  monaco: 'موناكو',
  'as monaco': 'موناكو',
  lille: 'ليل',
  nice: 'نيس',
  lens: 'لانس',
  rennes: 'رين',
  strasbourg: 'ستراسبورغ',
  nantes: 'نانت',
  toulouse: 'تولوز',
  brest: 'بريست',
  benfica: 'بنفيكا',
  porto: 'بورتو',
  'fc porto': 'بورتو',
  sporting: 'سبورتينغ لشبونة',
  'sporting cp': 'سبورتينغ لشبونة',
  braga: 'سبورتينغ براغا',
  ajax: 'أياكس',
  psv: 'آيندهوفن',
  feyenoord: 'فينورد',
  galatasaray: 'غلطة سراي',
  fenerbahce: 'فنربخشة',
  fenerbahçe: 'فنربخشة',
  besiktas: 'بشكتاش',
  beşiktaş: 'بشكتاش',
  trabzonspor: 'طرابزون سبور',
  celtic: 'سيلتك',
  rangers: 'رينجرز',
  'al ahly': 'الأهلي',
  'al-ahly': 'الأهلي',
  zamalek: 'الزمالك',
  pyramids: 'بيراميدز',
  'al hilal': 'الهلال',
  'al-hilal': 'الهلال',
  'al nassr': 'النصر',
  'al-nassr': 'النصر',
  'al ittihad': 'الاتحاد',
  'al-ittihad': 'الاتحاد',
  'al ahli': 'الأهلي',
  'al-ahli': 'الأهلي',
  'al shabab': 'الشباب',
  'al-shabab': 'الشباب',
  'al ettifaq': 'الاتفاق',
  'al fateh': 'الفتح',
  'al taawoun': 'التعاون',
  'al qadsiah': 'القادسية',
  'al sadd': 'السد',
  'al duhail': 'الدحيل',
  'al rayyan': 'الريان',
  'al gharafa': 'الغرافة',
  'al ain': 'العين',
  'al jazira': 'الجزيرة',
  'al wasl': 'الوصل',
  'shabab al ahli': 'شباب الأهلي',
  'al wahda': 'الوحدة',
  wydad: 'الوداد الرياضي',
  'wydad ac': 'الوداد الرياضي',
  raja: 'الرجاء الرياضي',
  'raja casablanca': 'الرجاء الرياضي',
  'rs berkane': 'نهضة بركان',
  'far rabat': 'الجيش الملكي',
  esperance: 'الترجي التونسي',
  'esperance tunis': 'الترجي التونسي',
  'etoile du sahel': 'النجم الساحلي',
  'club africain': 'الإفريقي',
  'club brugge': 'كلوب بروج',
  'cs sfaxien': 'الصفاقسي',
  'usm alger': 'اتحاد العاصمة',
  'mc alger': 'مولودية الجزائر',
  'cr belouizdad': 'شباب بلوزداد',
  'js kabylie': 'شبيبة القبائل',
  'mamelodi sundowns': 'ماميلودي صن داونز',
  'inter miami': 'إنتر ميامي',
  'boca juniors': 'بوكا جونيورز',
  'river plate': 'ريفر بليت',
  flamengo: 'فلامنغو',
  palmeiras: 'بالميراس',
  'sao paulo': 'ساو باولو',
  'são paulo': 'ساو باولو',
  'atletico-mg': 'أتلتيكو مينيرو',
  'atletico mg': 'أتلتيكو مينيرو',
  'atletico mineiro': 'أتلتيكو مينيرو',
  botafogo: 'بوتافوغو',
  corinthians: 'كورينثيانز',
  santos: 'سانتوس',
  gremio: 'غريميو',
  internacional: 'إنترناسيونال',
  cruzeiro: 'كروزيرو',
  fluminense: 'فلومينينسي',
  'vasco da gama': 'فاسكو دا غاما',
  'atl. nacional': 'أتلتيكو ناسيونال',
  'atletico nacional': 'أتلتيكو ناسيونال',
  'once caldas': 'أونسي كالداس',
  millonarios: 'ميلوناريوس',
  'america de cali': 'أمريكا دي كالي',
  'independiente medellin': 'إنديبندينتي ميديلين',
  'junior': 'جونيور',
  'santa fe': 'سانتا في',
  'havadar sc': 'هوادار',
  havadar: 'هوادار',
  'mes kerman': 'مس كرمان',
  persepolis: 'برسبوليس',
  esteghlal: 'استقلال طهران',
  sepahan: 'سباهان',
  tractor: 'تراكتور سازي',
  'olimpo bahia blanca': 'أوليمبو باهيا بلانكا',
  kimberley: 'كيمبرلي',

  // Major Leagues & Competitions
  worldcup: 'دولي',
  friendlies: 'مباريات ودية',
  'international friendlies': 'مباريات ودية دولية',
  'club friendlies': 'مباريات ودية للأندية',
  'world cup': 'كأس العالم',
  'fifa world cup': 'كأس العالم',
  'fifa u-17 world cup': 'كأس العالم تحت 17 سنة',
  'fifa u17 world cup': 'كأس العالم تحت 17 سنة',
  'u-17 world cup': 'كأس العالم تحت 17 سنة',
  'u17 world cup': 'كأس العالم تحت 17 سنة',
  'world cup u-17': 'كأس العالم تحت 17 سنة',
  'world cup u17': 'كأس العالم تحت 17 سنة',
  'fifa club world cup': 'كأس العالم للأندية',
  'fifa club world cup play-in': 'ملحق كأس العالم للأندية',
  'uefa champions league': 'دوري أبطال أوروبا',
  'champions league': 'دوري أبطال أوروبا',
  'uefa europa league': 'الدوري الأوروبي',
  'europa league': 'الدوري الأوروبي',
  'uefa conference league': 'دوري المؤتمر الأوروبي',
  'uefa europa conference league': 'دوري المؤتمر الأوروبي',
  'uefa nations league': 'دوري الأمم الأوروبية',
  'uefa european championship': 'كأس أمم أوروبا (يورو)',
  'uefa super cup': 'كأس السوبر الأوروبي',
  'uefa u19 championship qualification': 'تصفيات أمم أوروبا تحت 19',
  'uefa u17 championship qualification': 'تصفيات أمم أوروبا تحت 17',
  'uefa u21 championship qualification': 'تصفيات أمم أوروبا تحت 21',
  'premier league': 'الدوري الإنجليزي الممتاز',
  'la liga': 'الدوري الإسباني',
  laliga: 'الدوري الإسباني',
  'laliga ea sports': 'الدوري الإسباني',
  'serie a': 'الدوري الإيطالي',
  bundesliga: 'الدوري الألماني',
  '1. bundesliga': 'الدوري الألماني',
  'ligue 1': 'الدوري الفرنسي',
  'saudi pro league': 'الدوري السعودي',
  'saudi professional league': 'الدوري السعودي',
  'roshn saudi league': 'الدوري السعودي',
  'egyptian premier league': 'الدوري المصري',
  'botola pro': 'الدوري المغربي',
  'botola pro 1': 'الدوري المغربي',
  'botola inwi': 'الدوري المغربي',
  botola: 'الدوري المغربي',
  'africa cup of nations': 'كأس أمم إفريقيا',
  'africa cup of nations qualification': 'تصفيات كأس أمم إفريقيا',
  'caf champions league': 'دوري أبطال إفريقيا',
  'caf confederation cup': 'كأس الكونفدرالية الإفريقية',
  'afc champions league': 'دوري أبطال آسيا',
  'afc champions league elite': 'دوري أبطال آسيا للنخبة',
  'asian cup': 'كأس آسيا',
  'copa america': 'كوبا أمريكا',
  'conmebol copa america': 'كوبا أمريكا',
  'copa libertadores': 'كوبا ليبرتادوريس',
  'conmebol libertadores': 'كوبا ليبرتادوريس',
  'copa sudamericana': 'كوبا سودأمريكانا',
  'conmebol sudamericana': 'كوبا سودأمريكانا',
  'atletico de madrid': 'أتلتيكو مدريد',
  'club atletico de madrid': 'أتلتيكو مدريد',
  'copa colombia': 'كأس كولومبيا',
  'copa del rey': 'كأس ملك إسبانيا',
  'fa cup': 'كأس الاتحاد الإنجليزي',
  'efl cup': 'كأس الرابطة الإنجليزية',
  'coppa italia': 'كأس إيطاليا',
  'dfb pokal': 'كأس ألمانيا',
  'coupe de france': 'كأس فرنسا',
  'azadegan league': 'دوري أزادغان الإيراني',
  'persian gulf pro league': 'دوري المحترفين الإيراني',
  'copa do brasil': 'كأس البرازيل',
  'copa do brasil u20': 'كأس البرازيل تحت 20',
  'torneo federal a': 'دوري فيدرال أ الأرجنتيني',

  // Common Rounds & Stages
  final: 'النهائي',
  finals: 'النهائي',
  'semi-finals': 'نصف النهائي',
  'semi finals': 'نصف النهائي',
  semifinals: 'نصف النهائي',
  'semi-final': 'نصف النهائي',
  'quarter-finals': 'ربع النهائي',
  'quarter finals': 'ربع النهائي',
  quarterfinals: 'ربع النهائي',
  'quarter-final': 'ربع النهائي',
  'round of 16': 'دور الـ 16',
  '8th finals': 'دور الـ 16',
  '8th-finals': 'دور الـ 16',
  'eighth finals': 'دور الـ 16',
  '1/8 finals': 'دور الـ 16',
  'round of 32': 'دور الـ 32',
  '16th finals': 'دور الـ 32',
  '16th-finals': 'دور الـ 32',
  '1/16 finals': 'دور الـ 32',
  'round of 64': 'دور الـ 64',
  '32nd finals': 'دور الـ 64',
  '1/32 finals': 'دور الـ 64',
  'group stage': 'دور المجموعات',
  'league stage': 'مرحلة الدوري',
  'league phase': 'مرحلة الدوري',
  'knockout stage': 'الأدوار الإقصائية',
  'knockout phase': 'الأدوار الإقصائية',
  'knockout round play-offs': 'ملحق الأدوار الإقصائية',
  'regular season': 'الموسم الاعتيادي',
  '1st phase': 'المرحلة الأولى',
  '2nd phase': 'المرحلة الثانية',
  '3rd phase': 'المرحلة الثالثة',
  '1st round': 'الدور الأول',
  '2nd round': 'الدور الثاني',
  '3rd round': 'الدور الثالث',
  '4th round': 'الدور الرابع',
  '5th round': 'الدور الخامس',
  '6th round': 'الدور السادس',
  'preliminary round': 'الدور التمهيدي',
  'qualifying round': 'الدور التمهيدي',
  qualification: 'التصفيات',
  playoffs: 'الملحق الفاصل',
  'play-offs': 'الملحق الفاصل',
  'third place': 'تحديد المركز الثالث',
  'third-place': 'تحديد المركز الثالث',
  '3rd place': 'تحديد المركز الثالث',
  '3rd-place': 'تحديد المركز الثالث',
  '3rd place final': 'تحديد المركز الثالث',
  'third place play-off': 'تحديد المركز الثالث',
  'match for third place': 'تحديد المركز الثالث',
  '1st leg': 'الذهاب',
  'first leg': 'الذهاب',
  '2nd leg': 'الإياب',
  'second leg': 'الإياب',
  'مباراة رسمية': 'مباراة رسمية',
  'بطولة كرة قدم': 'بطولة كرة قدم',
};

const FOOTBALL_WORDS_AR: Record<string, string> = {
  real: 'ريال',
  atletico: 'أتلتيكو',
  atl: 'أتلتيكو',
  athletic: 'أتلتيك',
  sporting: 'سبورتينغ',
  olympic: 'أولمبيك',
  olympique: 'أولمبيك',
  united: 'يونايتد',
  utd: 'يونايتد',
  city: 'سيتي',
  town: 'تاون',
  rovers: 'روفرز',
  wanderers: 'واندررز',
  rangers: 'رينجرز',
  albion: 'ألبيون',
  county: 'كاونتي',
  palace: 'بالاس',
  forest: 'فورست',
  villa: 'فيلا',
  deportivo: 'ديبورتيفو',
  dep: 'ديبورتيفو',
  nacional: 'ناسيونال',
  independiente: 'إنديبندينتي',
  estudiantes: 'إستوديانتس',
  racing: 'راسينغ',
  dynamo: 'دينامو',
  dinamo: 'دينامو',
  spartak: 'سبارتاك',
  lokomotiv: 'لوكوموتيف',
  slavia: 'سلافيا',
  viktoria: 'فيكتوريا',
  union: 'يونيون',
  inter: 'إنتر',
  youth: 'الشباب',
  reserves: 'الرديف',
  reserve: 'الرديف',
  club: 'نادي',
  league: 'دوري',
  liga: 'دوري',
  cup: 'كأس',
  copa: 'كأس',
  coppa: 'كأس',
  coupe: 'كأس',
  championship: 'بطولة',
  torneo: 'بطولة',
  qualification: 'تصفيات',
  qualifiers: 'تصفيات',
  premier: 'الممتاز',
  super: 'السوبر',
  division: 'الدرجة',
  primera: 'الدرجة الأولى',
  segunda: 'الدرجة الثانية',
  san: 'سان',
  saint: 'سانت',
  st: 'سانت',
  santa: 'سانتا',
  sao: 'ساو',
  new: 'نيو',
  north: 'شمال',
  south: 'جنوب',
  east: 'شرق',
  west: 'غرب',
  central: 'وسط',
  federal: 'فيدرال',
};

const IGNORE_CLUB_CODES = new Set([
  'fc', 'sc', 'cf', 'ac', 'cd', 'ud', 'sd', 'ad', 'ca', 'ec', 'se',
  'cr', 'fk', 'sk', 'nk', 'hnk', 'gnk', 'if', 'ik', 'bk', 'sv', 'tsv',
  'vfl', 'vfb', 'spvgg', 'us', 'ss', 'ssc', 'as', 'rc', 'ogc', 'osc',
  'club', 'clube',
]);

export function sanitizeArabicTeamName(name: string): string {
  let s = String(name || '').trim();
  if (!s) return s;
  s = s.replace(/\s+لكرة القدم$/u, '').trim();
  const stripped = s.replace(/^(?:ال)?نادي\s+/u, '').trim();
  return stripped.length >= 2 ? stripped : s;
}

function hasLatinLetters(str: string): boolean {
  return /[A-Za-z]/.test(str);
}

const EXACT_PLAYER_AR: Record<string, string> = {
  raphinha: 'رافينيا',
  rafinha: 'رافينيا',
  'raphael dias belloli': 'رافينيا',
  'raphael belloli': 'رافينيا',
  'r. belloli': 'رافينيا',
  'r. dias belloli': 'رافينيا',
  'رافاييل دياز بيلولي': 'رافينيا',
  'رافائيل دياز بيلولي': 'رافينيا',
  'رافينها': 'رافينيا',
};

function lookupExactPlayerArabic(raw: string): string | null {
  const key = raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!key) return null;
  return EXACT_PLAYER_AR[key] || null;
}

function transliterateWordToArabic(word: string): string {
  const normalized = word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

  if (!normalized) return '';
  if (/^\d+$/.test(normalized)) return normalized;

  if (EXACT_SPORTS_AR[normalized]) return EXACT_SPORTS_AR[normalized];
  if (FOOTBALL_WORDS_AR[normalized]) return FOOTBALL_WORDS_AR[normalized];

  // Handle Arab "Al-" / "El-" prefixes if stuck together
  if ((normalized.startsWith('al') || normalized.startsWith('el')) && normalized.length > 4) {
    const rest = normalized.slice(2);
    const restExact = EXACT_SPORTS_AR[rest];
    if (restExact) return restExact.startsWith('ال') ? restExact : `ال${restExact}`;
    return `ال${transliterateWordToArabic(rest)}`;
  }

  let out = '';
  let i = 0;
  const len = normalized.length;

  while (i < len) {
    const ch = normalized[i];
    const next2 = normalized.slice(i, i + 2);
    const next3 = normalized.slice(i, i + 3);
    const next4 = normalized.slice(i, i + 4);

    if (next4 === 'tion') {
      out += 'شن';
      i += 4;
      continue;
    }
    if (next4 === 'sion') {
      out += 'جن';
      i += 4;
      continue;
    }
    if (next3 === 'sch' || next3 === 'tch') {
      out += next3 === 'tch' ? 'تش' : 'ش';
      i += 3;
      continue;
    }
    if (next2 === 'sh') {
      out += 'ش';
      i += 2;
      continue;
    }
    if (next2 === 'ch') {
      out += 'تش';
      i += 2;
      continue;
    }
    if (next2 === 'th') {
      out += 'ث';
      i += 2;
      continue;
    }
    if (next2 === 'ph') {
      out += 'ف';
      i += 2;
      continue;
    }
    if (next2 === 'nh') {
      out += 'ني';
      i += 2;
      continue;
    }
    if (next2 === 'kh') {
      out += 'خ';
      i += 2;
      continue;
    }
    if (next2 === 'gh') {
      out += 'غ';
      i += 2;
      continue;
    }
    if (next2 === 'qu') {
      out += 'كو';
      i += 2;
      continue;
    }
    if (next2 === 'ck') {
      out += 'ك';
      i += 2;
      continue;
    }
    if (next2 === 'ng') {
      out += 'نغ';
      i += 2;
      continue;
    }
    if (next2 === 'oo' || next2 === 'ou') {
      out += 'و';
      i += 2;
      continue;
    }
    if (next2 === 'ee' || next2 === 'ea' || next2 === 'ie') {
      out += 'ي';
      i += 2;
      continue;
    }
    if (next2 === 'ai' || next2 === 'ay' || next2 === 'ey' || next2 === 'ei') {
      out += 'اي';
      i += 2;
      continue;
    }
    if (next2 === 'au' || next2 === 'aw') {
      out += 'أو';
      i += 2;
      continue;
    }
    if (next2 === 'oa') {
      out += 'وا';
      i += 2;
      continue;
    }

    // Deduplicate double consonants (e.g. tt, ll, ss)
    if (i + 1 < len && normalized[i + 1] === ch && !'aeiouy'.includes(ch)) {
      i += 1;
      continue;
    }

    switch (ch) {
      case 'a':
        out += i === 0 ? 'أ' : 'ا';
        break;
      case 'e':
        if (i === 0) out += 'إ';
        else if (i < len - 1 || len <= 3) out += 'ي';
        break;
      case 'i':
        out += i === 0 ? 'إي' : 'ي';
        break;
      case 'o':
        out += i === 0 ? 'أو' : 'و';
        break;
      case 'u':
        out += i === 0 ? 'أو' : 'و';
        break;
      case 'y':
        out += 'ي';
        break;
      case 'b':
        out += 'ب';
        break;
      case 'c': {
        const nxt = normalized[i + 1] || '';
        out += nxt === 'e' || nxt === 'i' || nxt === 'y' ? 'س' : 'ك';
        break;
      }
      case 'd':
        out += 'د';
        break;
      case 'f':
        out += 'ف';
        break;
      case 'g':
        out += 'غ';
        break;
      case 'h':
        out += 'هـ';
        break;
      case 'j':
        out += 'ج';
        break;
      case 'k':
        out += 'ك';
        break;
      case 'l':
        out += 'ل';
        break;
      case 'm':
        out += 'م';
        break;
      case 'n':
        out += 'ن';
        break;
      case 'p':
        out += 'ب';
        break;
      case 'q':
        out += 'ق';
        break;
      case 'r':
        out += 'ر';
        break;
      case 's':
        out += 'س';
        break;
      case 't':
        out += 'ت';
        break;
      case 'v':
        out += 'ف';
        break;
      case 'w':
        out += 'و';
        break;
      case 'x':
        out += 'كس';
        break;
      case 'z':
        out += 'ز';
        break;
      default:
        out += ch;
    }
    i += 1;
  }

  return out;
}

function fallbackTranslateNameToArabic(
  raw: string,
  isRound = false,
  kind: WikiEntityKind = 'other',
  countryHint?: string
): string {
  const direct = tryRuleBasedTranslate(raw, isRound, kind, countryHint);
  if (direct) return direct;

  const trimmed = raw.trim();

  // Strip age/women suffix first so the base gets translated then suffix appended
  const ageMatch = trimmed.match(/^(.+?)\s+U-?(1[5-9]|2[0-3])$/i);
  if (ageMatch) {
    const baseAr = fallbackTranslateNameToArabic(ageMatch[1].trim(), false);
    return `${baseAr} تحت ${ageMatch[2]}`;
  }

  const womenMatch = trimmed.match(/^(.+?)\s+(?:women|woman|\(w\)|w)$/i);
  if (womenMatch) {
    const baseAr = fallbackTranslateNameToArabic(womenMatch[1].trim(), false);
    return `${baseAr} سيدات`;
  }

  // Handle "Al-Something" / "Al Something"
  const alHyphenCleaned = trimmed
    .replace(/\b(?:Al|El)[-\s]+([A-Za-z]+)/gi, (_, rest) => `ال${transliterateWordToArabic(rest)}`);

  const tokens = alHyphenCleaned
    .replace(/[()]/g, ' ')
    .replace(/[-/]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const translatedTokens: string[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const tok = tokens[idx];
    if (!hasLatinLetters(tok)) {
      translatedTokens.push(tok);
      continue;
    }

    const cleanLower = tok.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanLower) continue;

    // Skip noisy club suffix/prefix abbreviations when other words exist
    if (IGNORE_CLUB_CODES.has(cleanLower) && tokens.length > 1) {
      continue;
    }

    // Handle single-letter league tiers like "Torneo Federal A" -> "أ"
    if (cleanLower.length === 1 && idx === tokens.length - 1 && tokens.length > 1) {
      const letterMap: Record<string, string> = { a: 'أ', b: 'ب', c: 'ج', d: 'د' };
      if (letterMap[cleanLower]) {
        translatedTokens.push(letterMap[cleanLower]);
        continue;
      }
    }

    const arTok = transliterateWordToArabic(tok);
    if (arTok) translatedTokens.push(arTok);
  }

  const joined = translatedTokens.join(' ').trim();
  const result = joined || trimmed;
  return kind === 'team' ? sanitizeArabicTeamName(result) : result;
}

interface CountryArForm {
  countryAr: string;
  adjMasc: string;
  adjFem: string;
}

const COUNTRY_AR_FORMS: Record<string, CountryArForm> = {
  // Arab & Middle East
  morocco: { countryAr: 'المغرب', adjMasc: 'المغربي', adjFem: 'المغربية' },
  spain: { countryAr: 'إسبانيا', adjMasc: 'الإسباني', adjFem: 'الإسبانية' },
  england: { countryAr: 'إنجلترا', adjMasc: 'الإنجليزي', adjFem: 'الإنجليزية' },
  france: { countryAr: 'فرنسا', adjMasc: 'الفرنسي', adjFem: 'الفرنسية' },
  germany: { countryAr: 'ألمانيا', adjMasc: 'الألماني', adjFem: 'الألمانية' },
  italy: { countryAr: 'إيطاليا', adjMasc: 'الإيطالي', adjFem: 'الإيطالية' },
  'saudi arabia': { countryAr: 'السعودية', adjMasc: 'السعودي', adjFem: 'السعودية' },
  ksa: { countryAr: 'السعودية', adjMasc: 'السعودي', adjFem: 'السعودية' },
  egypt: { countryAr: 'مصر', adjMasc: 'المصري', adjFem: 'المصرية' },
  algeria: { countryAr: 'الجزائر', adjMasc: 'الجزائري', adjFem: 'الجزائرية' },
  tunisia: { countryAr: 'تونس', adjMasc: 'التونسي', adjFem: 'التونسية' },
  libya: { countryAr: 'ليبيا', adjMasc: 'الليبي', adjFem: 'الليبية' },
  mauritania: { countryAr: 'موريتانيا', adjMasc: 'الموريتاني', adjFem: 'الموريتانية' },
  sudan: { countryAr: 'السودان', adjMasc: 'السوداني', adjFem: 'السودانية' },
  qatar: { countryAr: 'قطر', adjMasc: 'القطري', adjFem: 'القطرية' },
  uae: { countryAr: 'الإمارات', adjMasc: 'الإماراتي', adjFem: 'الإماراتية' },
  'united arab emirates': { countryAr: 'الإمارات', adjMasc: 'الإماراتي', adjFem: 'الإماراتية' },
  kuwait: { countryAr: 'الكويت', adjMasc: 'الكويتي', adjFem: 'الكويتية' },
  bahrain: { countryAr: 'البحرين', adjMasc: 'البحريني', adjFem: 'البحرينية' },
  oman: { countryAr: 'عمان', adjMasc: 'العماني', adjFem: 'العمانية' },
  yemen: { countryAr: 'اليمن', adjMasc: 'اليمني', adjFem: 'اليمنية' },
  iraq: { countryAr: 'العراق', adjMasc: 'العراقي', adjFem: 'العراقية' },
  jordan: { countryAr: 'الأردن', adjMasc: 'الأردني', adjFem: 'الأردنية' },
  syria: { countryAr: 'سوريا', adjMasc: 'السوري', adjFem: 'السورية' },
  lebanon: { countryAr: 'لبنان', adjMasc: 'اللبناني', adjFem: 'اللبنانية' },
  palestine: { countryAr: 'فلسطين', adjMasc: 'الفلسطيني', adjFem: 'الفلسطينية' },
  iran: { countryAr: 'إيران', adjMasc: 'الإيراني', adjFem: 'الإيرانية' },
  'ir iran': { countryAr: 'إيران', adjMasc: 'الإيراني', adjFem: 'الإيرانية' },
  turkey: { countryAr: 'تركيا', adjMasc: 'التركي', adjFem: 'التركية' },
  türkiye: { countryAr: 'تركيا', adjMasc: 'التركي', adjFem: 'التركية' },

  // Europe
  portugal: { countryAr: 'البرتغال', adjMasc: 'البرتغالي', adjFem: 'البرتغالية' },
  netherlands: { countryAr: 'هولندا', adjMasc: 'الهولندي', adjFem: 'الهولندية' },
  holland: { countryAr: 'هولندا', adjMasc: 'الهولندي', adjFem: 'الهولندية' },
  belgium: { countryAr: 'بلجيكا', adjMasc: 'البلجيكي', adjFem: 'البلجيكية' },
  scotland: { countryAr: 'اسكتلندا', adjMasc: 'الاسكتلندي', adjFem: 'الاسكتلندية' },
  wales: { countryAr: 'ويلز', adjMasc: 'الويلزي', adjFem: 'الويلزية' },
  ireland: { countryAr: 'أيرلندا', adjMasc: 'الأيرلندي', adjFem: 'الأيرلندية' },
  'republic of ireland': { countryAr: 'أيرلندا', adjMasc: 'الأيرلندي', adjFem: 'الأيرلندية' },
  'northern ireland': { countryAr: 'أيرلندا الشمالية', adjMasc: 'الأيرلندي الشمالي', adjFem: 'الأيرلندية الشمالية' },
  switzerland: { countryAr: 'سويسرا', adjMasc: 'السويسري', adjFem: 'السويسرية' },
  austria: { countryAr: 'النمسا', adjMasc: 'النمساوي', adjFem: 'النمساوية' },
  denmark: { countryAr: 'الدنمارك', adjMasc: 'الدنماركي', adjFem: 'الدنماركية' },
  sweden: { countryAr: 'السويد', adjMasc: 'السويدي', adjFem: 'السويدية' },
  norway: { countryAr: 'النرويج', adjMasc: 'النرويجي', adjFem: 'النرويجية' },
  finland: { countryAr: 'فنلندا', adjMasc: 'الفنلندي', adjFem: 'الفنلندية' },
  iceland: { countryAr: 'آيسلندا', adjMasc: 'الآيسلندي', adjFem: 'الآيسلندية' },
  poland: { countryAr: 'بولندا', adjMasc: 'البولندي', adjFem: 'البولندية' },
  ukraine: { countryAr: 'أوكرانيا', adjMasc: 'الأوكراني', adjFem: 'الأوكرانية' },
  russia: { countryAr: 'روسيا', adjMasc: 'الروسي', adjFem: 'الروسية' },
  greece: { countryAr: 'اليونان', adjMasc: 'اليوناني', adjFem: 'اليونانية' },
  croatia: { countryAr: 'كرواتيا', adjMasc: 'الكرواتي', adjFem: 'الكرواتية' },
  serbia: { countryAr: 'صربيا', adjMasc: 'الصربي', adjFem: 'الصربية' },
  'czech republic': { countryAr: 'التشيك', adjMasc: 'التشيكي', adjFem: 'التشيكية' },
  czechia: { countryAr: 'التشيك', adjMasc: 'التشيكي', adjFem: 'التشيكية' },
  slovakia: { countryAr: 'سلوفاكيا', adjMasc: 'السلوفاكي', adjFem: 'السلوفاكية' },
  slovenia: { countryAr: 'سلوفينيا', adjMasc: 'السلوفيني', adjFem: 'السلوفينية' },
  hungary: { countryAr: 'المجر', adjMasc: 'المجري', adjFem: 'المجرية' },
  romania: { countryAr: 'رومانيا', adjMasc: 'الروماني', adjFem: 'الرومانية' },
  bulgaria: { countryAr: 'بلغاريا', adjMasc: 'البلغاري', adjFem: 'البلغارية' },
  bosnia: { countryAr: 'البوسنة والهرسك', adjMasc: 'البوسني', adjFem: 'البوسنية' },
  'bosnia and herzegovina': { countryAr: 'البوسنة والهرسك', adjMasc: 'البوسني', adjFem: 'البوسنية' },
  'bosnia & herzegovina': { countryAr: 'البوسنة والهرسك', adjMasc: 'البوسني', adjFem: 'البوسنية' },
  montenegro: { countryAr: 'الجبل الأسود', adjMasc: 'المونتينيغري', adjFem: 'المونتينيغرية' },
  albania: { countryAr: 'ألبانيا', adjMasc: 'الألباني', adjFem: 'الألبانية' },
  'north macedonia': { countryAr: 'مقدونيا الشمالية', adjMasc: 'المقدوني', adjFem: 'المقدونية' },
  georgia: { countryAr: 'جورجيا', adjMasc: 'الجورجي', adjFem: 'الجورجية' },
  armenia: { countryAr: 'أرمينيا', adjMasc: 'الأرميني', adjFem: 'الأرمينية' },
  azerbaijan: { countryAr: 'أذربيجان', adjMasc: 'الأذربيجاني', adjFem: 'الأذربيجانية' },
  kazakhstan: { countryAr: 'كازاخستان', adjMasc: 'الكازاخستاني', adjFem: 'الكازاخستانية' },
  belarus: { countryAr: 'بيلاروسيا', adjMasc: 'البيلاروسي', adjFem: 'البيلاروسية' },
  lithuania: { countryAr: 'ليتوانيا', adjMasc: 'الليتواني', adjFem: 'الليتوانية' },
  latvia: { countryAr: 'لاتفيا', adjMasc: 'اللاتفي', adjFem: 'اللاتفية' },
  estonia: { countryAr: 'إستونيا', adjMasc: 'الإستوني', adjFem: 'الإستونية' },
  luxembourg: { countryAr: 'لوكسمبورغ', adjMasc: 'اللوكسمبورغي', adjFem: 'اللوكسمبورغية' },
  cyprus: { countryAr: 'قبرص', adjMasc: 'القبرصي', adjFem: 'القبرصية' },
  malta: { countryAr: 'مالطا', adjMasc: 'المالطي', adjFem: 'المالطية' },
  kosovo: { countryAr: 'كوسوفو', adjMasc: 'الكوسوفي', adjFem: 'الكوسوفية' },
  moldova: { countryAr: 'مولدوفا', adjMasc: 'المولدوفي', adjFem: 'المولدوفية' },
  andorra: { countryAr: 'أندورا', adjMasc: 'الأندوري', adjFem: 'الأندورية' },
  gibraltar: { countryAr: 'جبل طارق', adjMasc: 'الجبلي', adjFem: 'الجبلية' },
  'faroe islands': { countryAr: 'جزر فارو', adjMasc: 'الفاروي', adjFem: 'الفاروية' },
  'san marino': { countryAr: 'سان مارينو', adjMasc: 'السان ماريني', adjFem: 'السان مارينية' },

  // Africa
  senegal: { countryAr: 'السنغال', adjMasc: 'السنغالي', adjFem: 'السنغالية' },
  nigeria: { countryAr: 'نيجيريا', adjMasc: 'النيجيري', adjFem: 'النيجيرية' },
  cameroon: { countryAr: 'الكاميرون', adjMasc: 'الكاميروني', adjFem: 'الكاميرونية' },
  'ivory coast': { countryAr: 'ساحل العاج', adjMasc: 'الإيفواري', adjFem: 'الإيفوارية' },
  "cote d'ivoire": { countryAr: 'ساحل العاج', adjMasc: 'الإيفواري', adjFem: 'الإيفوارية' },
  "côte d'ivoire": { countryAr: 'ساحل العاج', adjMasc: 'الإيفواري', adjFem: 'الإيفوارية' },
  ghana: { countryAr: 'غانا', adjMasc: 'الغاني', adjFem: 'الغانية' },
  mali: { countryAr: 'مالي', adjMasc: 'المالي', adjFem: 'المالية' },
  'burkina faso': { countryAr: 'بوركينا فاسو', adjMasc: 'البوركينابي', adjFem: 'البوركينابية' },
  guinea: { countryAr: 'غينيا', adjMasc: 'الغيني', adjFem: 'الغينية' },
  'dr congo': { countryAr: 'الكونغو الديمقراطية', adjMasc: 'الكونغولي', adjFem: 'الكونغولية' },
  'congo dr': { countryAr: 'الكونغو الديمقراطية', adjMasc: 'الكونغولي', adjFem: 'الكونغولية' },
  congo: { countryAr: 'الكونغو', adjMasc: 'الكونغولي', adjFem: 'الكونغولية' },
  'south africa': { countryAr: 'جنوب إفريقيا', adjMasc: 'الجنوب إفريقي', adjFem: 'الجنوب إفريقية' },
  angola: { countryAr: 'أنغولا', adjMasc: 'الأنغولي', adjFem: 'الأنغولية' },
  zambia: { countryAr: 'زامبيا', adjMasc: 'الزامبي', adjFem: 'الزامبية' },
  zimbabwe: { countryAr: 'زيمبابوي', adjMasc: 'الزيمبابوي', adjFem: 'الزيمبابوية' },
  kenya: { countryAr: 'كينيا', adjMasc: 'الكيني', adjFem: 'الكينية' },
  tanzania: { countryAr: 'تنزانيا', adjMasc: 'التنزاني', adjFem: 'التنزانية' },
  uganda: { countryAr: 'أوغندا', adjMasc: 'الأوغندي', adjFem: 'الأوغندية' },
  ethiopia: { countryAr: 'إثيوبيا', adjMasc: 'الإثيوبي', adjFem: 'الإثيوبية' },
  rwanda: { countryAr: 'رواندا', adjMasc: 'الرواندي', adjFem: 'الرواندية' },

  // Americas
  brazil: { countryAr: 'البرازيل', adjMasc: 'البرازيلي', adjFem: 'البرازيلية' },
  argentina: { countryAr: 'الأرجنتين', adjMasc: 'الأرجنتيني', adjFem: 'الأرجنتينية' },
  uruguay: { countryAr: 'أوروغواي', adjMasc: 'الأوروغواياني', adjFem: 'الأوروغوايانية' },
  colombia: { countryAr: 'كولومبيا', adjMasc: 'الكولومبي', adjFem: 'الكولومبية' },
  chile: { countryAr: 'تشيلي', adjMasc: 'التشيلي', adjFem: 'التشيلية' },
  ecuador: { countryAr: 'الإكوادور', adjMasc: 'الإكوادوري', adjFem: 'الإكوادورية' },
  bolivia: { countryAr: 'بوليفيا', adjMasc: 'البوليفي', adjFem: 'البوليفية' },
  peru: { countryAr: 'بيرو', adjMasc: 'البيروفي', adjFem: 'البيروفية' },
  paraguay: { countryAr: 'باراغواي', adjMasc: 'الباراغواياني', adjFem: 'الباراغوايانية' },
  venezuela: { countryAr: 'فنزويلا', adjMasc: 'الفنزويلي', adjFem: 'الفنزويلية' },
  usa: { countryAr: 'أمريكا', adjMasc: 'الأمريكي', adjFem: 'الأمريكية' },
  'united states': { countryAr: 'الولايات المتحدة', adjMasc: 'الأمريكي', adjFem: 'الأمريكية' },
  mexico: { countryAr: 'المكسيك', adjMasc: 'المكسيكي', adjFem: 'المكسيكية' },
  canada: { countryAr: 'كندا', adjMasc: 'الكندي', adjFem: 'الكندية' },
  'costa rica': { countryAr: 'كوستاريكا', adjMasc: 'الكوستاريكي', adjFem: 'الكوستاريكية' },
  panama: { countryAr: 'بنما', adjMasc: 'البنمي', adjFem: 'البنمية' },
  honduras: { countryAr: 'هندوراس', adjMasc: 'الهندوراسي', adjFem: 'الهندوراسية' },
  jamaica: { countryAr: 'جامايكا', adjMasc: 'الجامايكي', adjFem: 'الجامايكية' },

  // Asia & Oceania
  japan: { countryAr: 'اليابان', adjMasc: 'الياباني', adjFem: 'اليابانية' },
  'south korea': { countryAr: 'كوريا الجنوبية', adjMasc: 'الكوري الجنوبي', adjFem: 'الكورية الجنوبية' },
  'korea republic': { countryAr: 'كوريا الجنوبية', adjMasc: 'الكوري الجنوبي', adjFem: 'الكورية الجنوبية' },
  china: { countryAr: 'الصين', adjMasc: 'الصيني', adjFem: 'الصينية' },
  'china pr': { countryAr: 'الصين', adjMasc: 'الصيني', adjFem: 'الصينية' },
  australia: { countryAr: 'أستراليا', adjMasc: 'الأسترالي', adjFem: 'الأسترالية' },
  'new zealand': { countryAr: 'نيوزيلندا', adjMasc: 'النيوزيلندي', adjFem: 'النيوزيلندية' },
  uzbekistan: { countryAr: 'أوزبكستان', adjMasc: 'الأوزبكي', adjFem: 'الأوزبكية' },
  vietnam: { countryAr: 'فيتنام', adjMasc: 'الفيتنامي', adjFem: 'الفيتنامية' },
  thailand: { countryAr: 'تايلاند', adjMasc: 'التايلاندي', adjFem: 'التايلاندية' },
  indonesia: { countryAr: 'إندونيسيا', adjMasc: 'الإندونيسي', adjFem: 'الإندونيسية' },
  malaysia: { countryAr: 'ماليزيا', adjMasc: 'الماليزي', adjFem: 'الماليزية' },
  singapore: { countryAr: 'سنغافورة', adjMasc: 'السنغافوري', adjFem: 'السنغافورية' },
  india: { countryAr: 'الهند', adjMasc: 'الهندي', adjFem: 'الهندية' },
  'hong kong': { countryAr: 'هونغ كونغ', adjMasc: 'الهونغ كونغي', adjFem: 'الهونغ كونغية' },
};

function translateLeagueByCountry(rawName: string, countryHint?: string): string | null {
  const trimmed = rawName.trim();
  const cLower = (countryHint || '').trim().toLowerCase();
  if (!trimmed || !cLower) return null;

  const form = COUNTRY_AR_FORMS[cLower];
  if (!form) return null;

  let working = trimmed.replace(/\s+/g, ' ').trim();

  // Extract trailing Qualifiers / Play-offs
  let prefix = '';
  const qualSuffix = working.match(/^(.+?)\s+(?:Qualification|Qualifiers|Qualifying)$/i);
  if (qualSuffix) {
    prefix = 'تصفيات ';
    working = qualSuffix[1].trim();
  }

  // Extract Women / Age modifiers
  let suffix = '';
  const womenSuffix = working.match(
    /^(.+?)\s+(?:Women(?:'s)?|Woman|Femenina|Féminine|Frauen|\(W\)|W)$/i
  );
  if (womenSuffix) {
    suffix = ' للسيدات';
    working = womenSuffix[1].trim();
  } else if (/\b(?:women(?:'s)?|femenina|féminine|frauen|damallsvenskan)\b/i.test(working)) {
    suffix = ' للسيدات';
    working = working
      .replace(/\b(?:women(?:'s)?|femenina|féminine|frauen)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const ageSuffix = working.match(/^(.+?)\s+U-?(1[5-9]|2[0-3])$/i);
  if (ageSuffix) {
    suffix = ` تحت ${ageSuffix[2]}${suffix}`;
    working = ageSuffix[1].trim();
  }

  const lower = working.toLowerCase();

  // Country-specific canonical competitions
  if (cLower === 'morocco') {
    if (/^(botola(\s+pro(\s+1)?)?|botola\s+inwi|gnf\s*1|pro\s+league|premier\s+league|division\s*1|first\s+division)$/i.test(lower)) {
      return `${prefix}الدوري المغربي${suffix}`;
    }
    if (/^(botola(\s+pro)?\s*2|gnf\s*2|division\s*2|second\s+division|ligue\s*2)$/i.test(lower)) {
      return `${prefix}الدوري المغربي الدرجة الثانية${suffix}`;
    }
    if (/^(cup|throne\s+cup|coupe\s+du\s+tr[oô]ne|morocco\s+cup)$/i.test(lower)) {
      return `${prefix}كأس العرش المغربي${suffix}`;
    }
  }

  if (cLower === 'spain') {
    if (/^(la\s*liga(\s+ea\s+sports)?|primera\s+divisi[oó]n)$/i.test(lower)) {
      return `${prefix}الدوري الإسباني${suffix}`;
    }
    if (/^(la\s*liga\s*2|laliga\s+hypermotion|segunda\s+divisi[oó]n)$/i.test(lower)) {
      return `${prefix}الدوري الإسباني الدرجة الثانية${suffix}`;
    }
    if (/^(primera\s+(?:divisi[oó]n\s+)?rfef|primera\s+federaci[oó]n)$/i.test(lower)) {
      return `${prefix}الدوري الإسباني الدرجة الثالثة${suffix}`;
    }
    if (/^(segunda\s+(?:divisi[oó]n\s+)?rfef|segunda\s+federaci[oó]n)$/i.test(lower)) {
      return `${prefix}الدوري الإسباني الدرجة الرابعة${suffix}`;
    }
    if (/^(tercera\s+(?:divisi[oó]n\s+)?rfef|tercera\s+federaci[oó]n)$/i.test(lower)) {
      return `${prefix}الدوري الإسباني الدرجة الخامسة${suffix}`;
    }
    if (/^copa\s+del\s+rey$/i.test(lower)) {
      return `${prefix}كأس ملك إسبانيا${suffix}`;
    }
    if (/^copa\s+federaci[oó]n$/i.test(lower)) {
      return `${prefix}كأس الاتحاد الإسباني${suffix}`;
    }
    if (/^liga\s*f$/i.test(lower)) {
      return `${prefix}الدوري الإسباني للسيدات`;
    }
  }

  if (cLower === 'england') {
    if (/^(premier\s+league|english\s+premier\s+league|super\s+league)$/i.test(lower)) {
      return suffix ? `${prefix}الدوري الإنجليزي${suffix}` : `${prefix}الدوري الإنجليزي الممتاز`;
    }
    if (/^championship$/i.test(lower)) {
      return `${prefix}دوري البطولة الإنجليزية${suffix}`;
    }
    if (/^league\s*one$/i.test(lower)) {
      return `${prefix}الدوري الإنجليزي الدرجة الأولى${suffix}`;
    }
    if (/^league\s*two$/i.test(lower)) {
      return `${prefix}الدوري الإنجليزي الدرجة الثانية${suffix}`;
    }
    if (/^national\s+league$/i.test(lower)) {
      return `${prefix}الدوري الإنجليزي الدرجة الثالثة${suffix}`;
    }
    if (/^(fa\s+cup|cup)$/i.test(lower)) {
      return `${prefix}كأس الاتحاد الإنجليزي${suffix}`;
    }
    if (/^(efl\s+cup|league\s+cup|carabao\s+cup)$/i.test(lower)) {
      return `${prefix}كأس الرابطة الإنجليزية${suffix}`;
    }
    if (/^community\s+shield$/i.test(lower)) {
      return `${prefix}درع الاتحاد الإنجليزي${suffix}`;
    }
    if (/^fa\s+youth\s+cup$/i.test(lower)) {
      return `${prefix}كأس الاتحاد الإنجليزي للشباب`;
    }
    if (/^(efl|fa)\s+trophy$/i.test(lower)) {
      return `${prefix}كأس دوري كرة القدم الإنجليزية${suffix}`;
    }
  }

  if (cLower === 'france') {
    if (/^(ligue\s*1(?:\s+mcdonald'?s|\s+uber\s+eats)?|premi[eè]re\s+ligue)$/i.test(lower)) {
      return `${prefix}الدوري الفرنسي${suffix}`;
    }
    if (/^ligue\s*2$/i.test(lower)) {
      return `${prefix}الدوري الفرنسي الدرجة الثانية${suffix}`;
    }
    if (/^national(?:\s*1)?$/i.test(lower)) {
      return `${prefix}الدوري الفرنسي الدرجة الثالثة${suffix}`;
    }
    if (/^(coupe\s+de\s+france|cup)$/i.test(lower)) {
      return `${prefix}كأس فرنسا${suffix}`;
    }
    if (/^(coupe\s+de\s+la\s+ligue|league\s+cup)$/i.test(lower)) {
      return `${prefix}كأس الرابطة الفرنسية${suffix}`;
    }
    if (/^troph[eé]e\s+des\s+champions$/i.test(lower)) {
      return `${prefix}كأس السوبر الفرنسي${suffix}`;
    }
  }

  if (cLower === 'germany') {
    if (/^(?:1\.\s*)?bundesliga$/i.test(lower)) {
      return `${prefix}الدوري الألماني${suffix}`;
    }
    if (/^2\.\s*bundesliga$/i.test(lower)) {
      return `${prefix}الدوري الألماني الدرجة الثانية${suffix}`;
    }
    if (/^3\.\s*liga$/i.test(lower)) {
      return `${prefix}الدوري الألماني الدرجة الثالثة${suffix}`;
    }
    if (/^regionalliga/i.test(lower)) {
      return `${prefix}الدوري الألماني الدرجة الرابعة${suffix}`;
    }
    if (/^(dfb\s*-?\s*pokal|cup)$/i.test(lower)) {
      return `${prefix}كأس ألمانيا${suffix}`;
    }
  }

  if (cLower === 'italy') {
    if (/^serie\s*a$/i.test(lower)) {
      return `${prefix}الدوري الإيطالي${suffix}`;
    }
    if (/^serie\s*b$/i.test(lower)) {
      return `${prefix}الدوري الإيطالي الدرجة الثانية${suffix}`;
    }
    if (/^serie\s*c$/i.test(lower)) {
      return `${prefix}الدوري الإيطالي الدرجة الثالثة${suffix}`;
    }
    if (/^serie\s*d$/i.test(lower)) {
      return `${prefix}الدوري الإيطالي الدرجة الرابعة${suffix}`;
    }
    if (/^(coppa\s+italia|cup)$/i.test(lower)) {
      return `${prefix}كأس إيطاليا${suffix}`;
    }
    if (/^campionato\s+primavera\s*(\d+)?$/i.test(lower)) {
      const tier = lower.match(/(\d+)$/)?.[1];
      return `${prefix}دوري الشباب الإيطالي${tier ? ` (${tier})` : ''}`;
    }
  }

  if (cLower === 'saudi arabia' || cLower === 'ksa') {
    if (/^(saudi\s+pro\s+league|roshn\s+saudi\s+league|saudi\s+professional\s+league|saudi\s+league|pro\s+league|premier\s+league)$/i.test(lower)) {
      return `${prefix}الدوري السعودي${suffix}`;
    }
    if (/^(division\s*1|first\s+division(\s+league)?|yelo\s+league|ms\s+league)$/i.test(lower)) {
      return `${prefix}الدوري السعودي الدرجة الأولى${suffix}`;
    }
    if (/^(king'?s?\s+cup|kings?\s+cup|cup)$/i.test(lower)) {
      return `${prefix}كأس خادم الحرمين الشريفين${suffix}`;
    }
  }

  if (cLower === 'egypt') {
    if (/^(premier\s+league|egyptian\s+premier\s+league|pro\s+league)$/i.test(lower)) {
      return `${prefix}الدوري المصري${suffix}`;
    }
    if (/^(second\s+division|division\s*2)$/i.test(lower)) {
      return `${prefix}الدوري المصري الدرجة الثانية${suffix}`;
    }
    if (/^(egypt\s+cup|cup)$/i.test(lower)) {
      return `${prefix}كأس مصر${suffix}`;
    }
  }

  if (cLower === 'algeria' && /^(cup|coupe\s+d'alg[eé]rie)$/i.test(lower)) {
    return `${prefix}كأس الجزائر${suffix}`;
  }
  if (cLower === 'tunisia' && /^(cup|coupe\s+de\s+tunisie)$/i.test(lower)) {
    return `${prefix}كأس تونس${suffix}`;
  }
  if (cLower === 'qatar' && /^(emir\s+cup|amir\s+cup)$/i.test(lower)) {
    return `${prefix}كأس أمير قطر${suffix}`;
  }
  if ((cLower === 'uae' || cLower === 'united arab emirates') && /^(president'?s?\s+cup|presidents\s+cup)$/i.test(lower)) {
    return `${prefix}كأس رئيس الدولة الإماراتي${suffix}`;
  }

  // Generic country-aware tier & cup templates for ALL countries
  if (
    /^(premier\s+league|pro\s+league|super\s+league|superliga|superligaen|ligue\s*1|ligue\s+professionnelle\s*1|liga\s*1|division\s*1|first\s+division(\s+a)?|jupiler\s+pro\s+league|eredivisie|primeira\s+liga|liga\s+portugal|s[uü]per\s+lig|stars\s+league|adnoc\s+pro\s+league|premiership|eliteserien|allsvenskan|veikkausliiga|ekstraklasa|hnl|prva\s+hnl|prva\s+liga|super\s+liga|liga\s*i|parva\s+liga|nb\s*i|fortuna\s+liga|chance\s+liga|nik[eé]\s+liga|j1\s+league|k\s+league\s*1|a-league(\s+men)?|mls|liga\s+mx|persian\s+gulf\s+pro\s+league|indian\s+super\s+league|primera\s+divisi[oó]n|primera\s+a|liga\s+profesional|divisi[oó]n\s+profesional|brasileir[aã]o\s+s[eé]rie\s*a|serie\s*a(?:\s+betano)?|canadian\s+premier\s+league|damallsvenskan|campionato)$/i.test(
      lower
    ) ||
    lower === `${cLower} premier league` ||
    lower === `${cLower} pro league` ||
    lower === `${cLower} super league`
  ) {
    return `${prefix}الدوري ${form.adjMasc}${suffix}`;
  }

  if (
    /^(division\s*2|second\s+division|ligue\s*2|ligue\s+professionnelle\s*2|liga\s*2|serie\s*b|segunda\s+divisi[oó]n|segunda\s+liga|liga\s+portugal\s*2|2\.\s*liga|2\.\s*division|1\.\s*lig|1\.\s*division|first\s+division\s+b|challenger\s+pro\s+league|challenge\s+league|eerste\s+divisie|superettan|j2\s+league|k\s+league\s*2|azadegan\s+league|primera\s+b|primera\s+nacional|nacional\s+b|championship)$/i.test(
      lower
    )
  ) {
    return `${prefix}الدوري ${form.adjMasc} الدرجة الثانية${suffix}`;
  }

  if (/^(division\s*3|third\s+division|liga\s*3|ligue\s*3|3\.\s*liga|serie\s*c|1\.\s*snl)$/i.test(lower)) {
    return `${prefix}الدوري ${form.adjMasc} الدرجة الثالثة${suffix}`;
  }

  if (/^(division\s*4|fourth\s+division|serie\s*d)$/i.test(lower)) {
    return `${prefix}الدوري ${form.adjMasc} الدرجة الرابعة${suffix}`;
  }

  if (/^(super\s*cup|supercup|supercopa|supercoppa|supercoupe|superta[çc]a)$/i.test(lower) || lower.endsWith(' super cup')) {
    return `${prefix}كأس السوبر ${form.adjMasc}${suffix}`;
  }

  if (/^(league\s+cup|coupe\s+de\s+la\s+ligue|ta[çc]a\s+da\s+liga)$/i.test(lower)) {
    return `${prefix}كأس الرابطة ${form.adjFem}${suffix}`;
  }

  if (/^(fa\s+cup|federation\s+cup)$/i.test(lower)) {
    return `${prefix}كأس الاتحاد ${form.adjMasc}${suffix}`;
  }

  if (/^(cup|national\s+cup)$/i.test(lower) || lower === `${cLower} cup`) {
    return `${prefix}كأس ${form.countryAr}${suffix}`;
  }

  return null;
}

export type { WikiEntityKind, WikiLookupItem } from './wikipediaTranslator.ts';

function tryRuleBasedTranslate(
  raw: string,
  isRound = false,
  kind: WikiEntityKind = 'other',
  countryHint?: string,
  teamHint?: string
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;

  // Bare round numbers like "3" or "4" -> "الجولة 3"
  if (isRound && /^\d{1,2}$/.test(trimmed)) {
    return `الجولة ${trimmed}`;
  }

  // Canonical Arabic sports broadcast names for famous players (overrides Wikipedia full birth names & raw transliteration)
  if (kind === 'player' || kind === 'other') {
    const exactPlayer = lookupExactPlayerArabic(trimmed);
    if (exactPlayer) return exactPlayer;
  }

  if (!hasLatinLetters(trimmed)) return trimmed;

  // Players resolve full names first from 365Scores Arabic cache, then Wikipedia cache
  if (kind === 'player') {
    const cached365 = getCached365PlayerTranslation(trimmed, teamHint);
    if (cached365) return cached365;
    const cachedPlayer = getCachedWikiTranslation(trimmed, 'player', countryHint, teamHint);
    return cachedPlayer && cachedPlayer.includes(' ') ? cachedPlayer : null;
  }

  const lower = trimmed.toLowerCase();
  const cLower = (countryHint || '').trim().toLowerCase();

  // Country-aware league rules ALWAYS run first (overrides stale generic cache hits)
  if (kind === 'league') {
    const byCountry = translateLeagueByCountry(trimmed, countryHint);
    if (byCountry) return byCountry;
  }

  const isAmbiguousGenericLeague =
    kind === 'league' &&
    Boolean(cLower) &&
    !['england', 'world', 'international', 'intl', 'europe', 'eurocups'].includes(cLower) &&
    /^(premier league|super cup|super league|pro league|league cup|coupe de la ligue|cup|ligue 1|ligue 2|serie a|serie b|primera division|segunda division|championship|division 1|division 2)$/i.test(
      lower
    );

  if (!isAmbiguousGenericLeague && EXACT_SPORTS_AR[lower]) {
    const exactAr = EXACT_SPORTS_AR[lower];
    // ONLY prepend "منتخب " when the exact key is a country/national-team name (never a club!)
    if (
      kind === 'team' &&
      KNOWN_COUNTRIES_LOWER.has(lower) &&
      !exactAr.startsWith('منتخب ')
    ) {
      const wikiNational = getCachedWikiTranslation(trimmed, 'team');
      if (wikiNational) return sanitizeArabicTeamName(wikiNational);
      return `منتخب ${exactAr}`;
    }
    return kind === 'team' ? sanitizeArabicTeamName(exactAr) : exactAr;
  }

  // Check persistent Wikipedia cache (after deterministic country-aware rules)
  const wikiHit = getCachedWikiTranslation(trimmed, kind, countryHint, teamHint);
  if (wikiHit) return kind === 'team' ? sanitizeArabicTeamName(wikiHit) : wikiHit;

  // League "Qualification" / "Qualifiers" / "Play-offs" wrapper e.g. "African Nations Championship Qualification"
  if (kind === 'league') {
    const qualMatch = trimmed.match(/^(.+?)\s+(?:Qualification|Qualifiers|Qualifying)$/i);
    if (qualMatch) {
      const baseLeague = qualMatch[1].trim();
      const baseAr =
        translateLeagueByCountry(baseLeague, countryHint) ??
        EXACT_SPORTS_AR[baseLeague.toLowerCase()] ??
        getCachedWikiTranslation(baseLeague, 'league', countryHint);
      if (baseAr) {
        return `تصفيات ${baseAr}`;
      }
    }
  }

  // Round / Matchday / Week patterns (including "Regular Season - 13" or "Round 12")
  const roundMatch = trimmed.match(/^(?:round|matchday|matchweek|gameweek|week|jornada)\s*[-:#]?\s*(\d+)$/i);
  if (roundMatch) {
    return `الجولة ${roundMatch[1]}`;
  }

  const seasonRoundMatch = trimmed.match(/^regular\s+season\s*[-–—:]\s*(\d+)$/i);
  if (seasonRoundMatch) {
    return `الجولة ${seasonRoundMatch[1]}`;
  }

  const ordRoundMatch = trimmed.match(/^(\d+)(?:st|nd|rd|th)\s+round$/i);
  if (ordRoundMatch) {
    return `الدور ${ordRoundMatch[1]}`;
  }

  const ordFinalsMatch = trimmed.match(/^(\d+)(?:st|nd|rd|th)[-\s]+finals?$/i);
  if (ordFinalsMatch) {
    const ordMap: Record<string, string> = {
      '2': 'نصف النهائي',
      '4': 'ربع النهائي',
      '8': 'دور الـ 16',
      '16': 'دور الـ 32',
      '32': 'دور الـ 64',
    };
    if (ordMap[ordFinalsMatch[1]]) return ordMap[ordFinalsMatch[1]];
  }

  const fracMatch = trimmed.match(/^1\/(2|4|8|16|32)\s*-?\s*(?:finals?|round)$/i);
  if (fracMatch) {
    const map: Record<string, string> = {
      '2': 'نصف النهائي',
      '4': 'ربع النهائي',
      '8': 'دور الـ 16',
      '16': 'دور الـ 32',
      '32': 'دور الـ 64',
    };
    if (map[fracMatch[1]]) return map[fracMatch[1]];
  }

  const groupMatch = trimmed.match(/^group\s+([A-Z0-9]+)$/i);
  if (groupMatch) {
    return `المجموعة ${groupMatch[1].toUpperCase()}`;
  }

  // Age-group or Women national/club suffixes e.g. "China U19", "Brazil U20", "Spain W", "USA Women"
  const ageMatch = trimmed.match(/^(.+?)\s+U-?(1[5-9]|2[0-3])$/i);
  if (ageMatch) {
    const baseRaw = ageMatch[1].trim();
    const baseAr =
      getCachedWikiTranslation(baseRaw, 'team') ??
      getCachedWikiTranslation(baseRaw, 'country') ??
      EXACT_SPORTS_AR[baseRaw.toLowerCase()] ??
      translationCache.get(baseRaw);
    if (baseAr) {
      return `${baseAr} تحت ${ageMatch[2]}`;
    }
  }

  const womenMatch = trimmed.match(/^(.+?)\s+(?:women|woman|\(w\)|w)$/i);
  if (womenMatch) {
    const baseRaw = womenMatch[1].trim();
    const baseAr =
      getCachedWikiTranslation(baseRaw, 'team') ??
      getCachedWikiTranslation(baseRaw, 'country') ??
      EXACT_SPORTS_AR[baseRaw.toLowerCase()] ??
      translationCache.get(baseRaw);
    if (baseAr) {
      return `${baseAr} سيدات`;
    }
  }

  ensureDiskCacheLoaded();
  const cached = translationCache.get(trimmed);
  if (cached) return cached;

  return null;
}

interface GeminiTranslationModel {
  model: string;
  thinkingLevel: ThinkingLevel;
}

const GEMINI_TRANSLATION_MODELS: GeminiTranslationModel[] = [
  { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
  { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
];

const modelCooldownUntil = new Map<string, number>();
const modelFailureStreak = new Map<string, number>();
let geminiQueueChain: Promise<unknown> = Promise.resolve();

function hasAvailableGeminiModel(): boolean {
  const now = Date.now();
  return GEMINI_TRANSLATION_MODELS.some(
    ({ model }) => (modelCooldownUntil.get(model) ?? 0) <= now
  );
}

function classifyGeminiError(
  errMessage: string,
  priorStreak: number
): { kind: 'quota' | 'overload' | 'timeout' | 'other'; cooldownMs: number } {
  const lower = errMessage.toLowerCase();

  if (errMessage === 'GEMINI_TRANSLATE_TIMEOUT') {
    const backoff = Math.min(10 * 60_000, 60_000 * Math.pow(2, priorStreak));
    return { kind: 'timeout', cooldownMs: backoff };
  }

  const isQuota =
    errMessage.includes('RESOURCE_EXHAUSTED') ||
    errMessage.includes('"code":429') ||
    /\b429\b/.test(errMessage) ||
    lower.includes('quota');

  if (isQuota) {
    let delayMs = 15 * 60_000;
    const retryDelayMatch = errMessage.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
    if (retryDelayMatch) {
      const sec = Number.parseFloat(retryDelayMatch[1]);
      if (Number.isFinite(sec) && sec > 0) {
        delayMs = Math.ceil(sec * 1000);
      }
    } else if (/requests per day|GenerateRequestsPerDay/i.test(errMessage)) {
      delayMs = 60 * 60_000;
    }

    // Clamp cooldown between 60s and 12h so daily free-tier exhaustion never spams retries
    return {
      kind: 'quota',
      cooldownMs: Math.min(Math.max(delayMs, 60_000), 12 * 60 * 60_000),
    };
  }

  const isOverload =
    errMessage.includes('UNAVAILABLE') ||
    errMessage.includes('"code":503') ||
    /\b503\b/.test(errMessage) ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable');

  if (isOverload) {
    // Progressive backoff for temporary demand spikes: 2m -> 4m -> 8m -> 15m -> 30m
    const backoff = Math.min(30 * 60_000, 2 * 60_000 * Math.pow(2, priorStreak));
    return { kind: 'overload', cooldownMs: backoff };
  }

  const backoff = Math.min(15 * 60_000, 2 * 60_000 * Math.pow(2, priorStreak));
  return { kind: 'other', cooldownMs: backoff };
}

async function runGeminiBatchCall(terms: string[]): Promise<Record<string, string>> {
  ensureDiskCacheLoaded();
  const ai = getAiClient();
  const uncachedTerms = terms.filter((t) => t && !translationCache.has(t));
  if (!ai || uncachedTerms.length === 0 || !hasAvailableGeminiModel()) return {};

  const prompt = [
    'ترجم جميع أسماء المنتخبات والأندية والبطولات والدول والأدوار الكروية التالية إلى العربية الفصحى المعتمدة في القنوات الرياضية العربية (مثل ويكيبيديا العربية و beIN SPORTS).',
    'قواعد مهمة:',
    '- استخدم الأسماء العربية المتداولة للأندية والمنتخبات بدون كلمة "نادي" أو "النادي" في البداية، أرجع اسم الفريق فقط (مثال: "Raja Casablanca" -> "الرجاء الرياضي"، "FC Barcelona" -> "برشلونة"، "Al-Ahly" -> "الأهلي"، "Atl. Nacional" -> "أتلتيكو ناسيونال").',
    '- للفئات السنية استخدم "تحت 19" أو "تحت 20" أو "تحت 23" بعد الاسم.',
    '- لفرق السيدات أضف "سيدات" بعد الاسم.',
    '- أرجع عنصراً واحداً لكل نص في المصفوفة المدخلة، مع إبقاء قيمة source مطابقة تماماً للنص الأصلي حرفياً.',
    '',
    'النصوص المطلوب ترجمتها (JSON):',
    JSON.stringify(uncachedTerms),
  ].join('\n');

  for (const candidate of GEMINI_TRANSLATION_MODELS) {
    const now = Date.now();
    if ((modelCooldownUntil.get(candidate.model) ?? 0) > now) {
      continue;
    }

    try {
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('GEMINI_TRANSLATE_TIMEOUT')), 7000);
      });

      const apiPromise = ai.models.generateContent({
        model: candidate.model,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          systemInstruction:
            'أنت محرر رياضي عربي محترف تترجم أسماء أندية ومنتخبات وبطولات كرة القدم إلى العربية بدقة واختصار بدون أي شروحات.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                source: {
                  type: Type.STRING,
                  description: 'Exact original English string from the input JSON array.',
                },
                arabic: {
                  type: Type.STRING,
                  description: 'Concise standard Arabic sports broadcast name.',
                },
              },
            },
          },
        },
      });

      const response = await Promise.race([apiPromise, timeoutPromise]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      const rawText = (response.text ?? '[]').trim();
      const parsed = JSON.parse(rawText);
      const result: Record<string, string> = {};

      if (Array.isArray(parsed)) {
        const lowerLookup = new Map<string, string>();
        for (const t of uncachedTerms) {
          lowerLookup.set(t.toLowerCase(), t);
        }

        for (const entry of parsed) {
          if (
            entry &&
            typeof entry === 'object' &&
            typeof entry.source === 'string' &&
            typeof entry.arabic === 'string'
          ) {
            const rawSrc = entry.source.trim();
            const canonicalSrc = lowerLookup.get(rawSrc.toLowerCase()) ?? rawSrc;
            const ar = entry.arabic.trim();
            if (canonicalSrc && ar) {
              result[canonicalSrc] = ar;
              setCacheEntry(canonicalSrc, ar);
            }
          }
        }
      }

      // Reset backoff streak on successful response
      modelFailureStreak.set(candidate.model, 0);
      return result;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? '');
      const priorStreak = modelFailureStreak.get(candidate.model) ?? 0;
      const { cooldownMs } = classifyGeminiError(msg, priorStreak);
      modelFailureStreak.set(candidate.model, Math.min(priorStreak + 1, 6));
      modelCooldownUntil.set(candidate.model, Date.now() + cooldownMs);
      // Silently fail over to the next available model or dictionary/Wikipedia fallback
    }
  }

  return {};
}

function translateBatchWithGemini(terms: string[]): Promise<Record<string, string>> {
  if (!getAiClient() || terms.length === 0 || !hasAvailableGeminiModel()) {
    return Promise.resolve({});
  }
  const task = geminiQueueChain.then(() => runGeminiBatchCall(terms));
  geminiQueueChain = task.catch(() => ({}));
  return task;
}

export async function translateFixturesToArabic<T extends TranslatableFixtureFields>(
  fixtures: T[]
): Promise<
  Array<
    T & {
      homeTeamEn: string;
      awayTeamEn: string;
      leagueNameEn: string;
      leagueCountryEn: string;
    }
  >
> {
  if (fixtures.length === 0) return [];

  const wikiLookupQueue: WikiLookupItem[] = [];
  const seenWikiKeys = new Set<string>();

  const queueForWiki = (term: string, kind: WikiEntityKind, countryHint?: string) => {
    const cleaned = String(term || '').trim();
    if (!cleaned || !hasLatinLetters(cleaned)) return;
    if (tryRuleBasedTranslate(cleaned, false, kind, countryHint) !== null) return;
    const dedupKey = `${kind}:${(countryHint || '').toLowerCase()}:${cleaned.toLowerCase()}`;
    if (seenWikiKeys.has(dedupKey)) return;
    seenWikiKeys.add(dedupKey);
    wikiLookupQueue.push({ term: cleaned, kind, countryHint });
  };

  for (const fx of fixtures) {
    queueForWiki(fx.homeTeam, 'team', fx.leagueCountry);
    queueForWiki(fx.awayTeam, 'team', fx.leagueCountry);
    queueForWiki(fx.leagueName, 'league', fx.leagueCountry);
    queueForWiki(fx.leagueCountry, 'country');
    if (fx.venue) queueForWiki(fx.venue, 'venue', fx.leagueCountry);
  }

  // Layer 1: Resolve all teams, national teams, leagues, and countries from Wikipedia
  const wikiMap =
    wikiLookupQueue.length > 0
      ? await resolveBatchFromWikipedia(wikiLookupQueue, { maxSearchFallback: 24 })
      : new Map<string, string>();

  // Layer 2: Gemini batch fallback for remaining unresolved terms (prioritize major countries & cap batch size for fast busy-matchday loading)
  const priorityCountryRe =
    /^(world|international|europe|uefa|eurocups|africa|caf|asia|afc|england|spain|italy|germany|france|morocco|saudi arabia|egypt|algeria|tunisia|qatar|uae|united arab emirates|portugal|netherlands|turkey|belgium|brazil|argentina)$/i;
  const priorityUnknownSet = new Set<string>();
  const otherUnknownSet = new Set<string>();
  for (const fx of fixtures) {
    const isPriority = priorityCountryRe.test(String(fx.leagueCountry || '').trim());
    const targetSet = isPriority ? priorityUnknownSet : otherUnknownSet;
    const checks: Array<[string, boolean, WikiEntityKind, string?]> = [
      [fx.leagueName, false, 'league', fx.leagueCountry],
      [fx.homeTeam, false, 'team', fx.leagueCountry],
      [fx.awayTeam, false, 'team', fx.leagueCountry],
      [fx.leagueCountry, false, 'country', undefined],
      [fx.round, true, 'other', undefined],
      ...(fx.venue ? [[fx.venue, false, 'venue', fx.leagueCountry] as [string, boolean, WikiEntityKind, string?]] : []),
    ];
    for (const [val, isRound, kind, countryHint] of checks) {
      const cleaned = String(val || '').trim();
      if (!cleaned) continue;
      if (!isRound && getWikiResultForItem(wikiMap, cleaned, kind, countryHint)) continue;
      if (tryRuleBasedTranslate(cleaned, isRound, kind, countryHint) === null) {
        targetSet.add(cleaned);
      }
    }
  }

  const combinedUnknown = [
    ...Array.from(priorityUnknownSet),
    ...Array.from(otherUnknownSet).filter((t) => !priorityUnknownSet.has(t)),
  ];
  const unknownTerms = combinedUnknown.slice(0, 150);

  if (unknownTerms.length > 0 && getAiClient() && hasAvailableGeminiModel()) {
    const termsToFetch: string[] = [];
    const pendingPromises: Promise<unknown>[] = [];

    for (const term of unknownTerms) {
      const existingPromise = inFlightTranslations.get(term);
      if (existingPromise) {
        pendingPromises.push(existingPromise);
      } else {
        termsToFetch.push(term);
      }
    }

    if (termsToFetch.length > 0) {
      const batchPromise = translateBatchWithGemini(termsToFetch);
      for (const term of termsToFetch) {
        inFlightTranslations.set(
          term,
          batchPromise.then((map) => map[term] || term).finally(() => {
            inFlightTranslations.delete(term);
          })
        );
      }
      pendingPromises.push(batchPromise);
    }

    await Promise.allSettled(pendingPromises);
  }

  const resolveField = (
    raw: string,
    isRound = false,
    kind: WikiEntityKind = 'other',
    countryHint?: string
  ): string => {
    const cleaned = String(raw || '').trim();
    if (!cleaned) return cleaned;
    const rule = tryRuleBasedTranslate(cleaned, isRound, kind, countryHint);
    if (rule) return kind === 'team' ? sanitizeArabicTeamName(rule) : rule;
    if (!isRound) {
      const wikiAr = getWikiResultForItem(wikiMap, cleaned, kind, countryHint);
      if (wikiAr) return kind === 'team' ? sanitizeArabicTeamName(wikiAr) : wikiAr;
    }
    const fb = fallbackTranslateNameToArabic(cleaned, isRound, kind, countryHint);
    return kind === 'team' ? sanitizeArabicTeamName(fb) : fb;
  };

  return fixtures.map((fx) => ({
    ...fx,
    homeTeamEn: fx.homeTeam,
    awayTeamEn: fx.awayTeam,
    leagueNameEn: fx.leagueName,
    leagueCountryEn: fx.leagueCountry,
    homeTeam: resolveField(fx.homeTeam, false, 'team', fx.leagueCountry),
    awayTeam: resolveField(fx.awayTeam, false, 'team', fx.leagueCountry),
    leagueName: resolveField(fx.leagueName, false, 'league', fx.leagueCountry),
    leagueCountry: resolveField(fx.leagueCountry, false, 'country'),
    round: resolveField(fx.round, true, 'other'),
    ...(fx.venue
      ? { venue: resolveField(fx.venue, false, 'venue', fx.leagueCountry) }
      : {}),
  }));
}

export interface TranslatableLeagueFields {
  name: string;
  country: string;
}

export async function translateLeaguesToArabic<T extends TranslatableLeagueFields>(
  leagues: T[]
): Promise<
  Array<
    T & {
      nameEn: string;
      countryEn: string;
    }
  >
> {
  if (leagues.length === 0) return [];

  const wikiLookupQueue: WikiLookupItem[] = [];
  const seenKeys = new Set<string>();

  for (const lg of leagues) {
    const nameCleaned = String(lg.name || '').trim();
    const countryCleaned = String(lg.country || '').trim();

    if (countryCleaned && hasLatinLetters(countryCleaned)) {
      if (tryRuleBasedTranslate(countryCleaned, false, 'country') === null) {
        const k = `country:${countryCleaned.toLowerCase()}`;
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          wikiLookupQueue.push({ term: countryCleaned, kind: 'country' });
        }
      }
    }

    if (nameCleaned && hasLatinLetters(nameCleaned)) {
      if (tryRuleBasedTranslate(nameCleaned, false, 'league', countryCleaned) === null) {
        const k = `league:${countryCleaned.toLowerCase()}:${nameCleaned.toLowerCase()}`;
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          wikiLookupQueue.push({ term: nameCleaned, kind: 'league', countryHint: countryCleaned });
        }
      }
    }
  }

  // Resolve ALL leagues & countries via Wikipedia batch API (disk-cached afterwards!)
  const wikiMap =
    wikiLookupQueue.length > 0
      ? await resolveBatchFromWikipedia(wikiLookupQueue, { maxSearchFallback: 30 })
      : new Map<string, string>();

  // Optional Gemini fallback for remaining unresolved terms
  const unknownTermsSet = new Set<string>();
  for (const lg of leagues) {
    const nameCleaned = String(lg.name || '').trim();
    const countryCleaned = String(lg.country || '').trim();
    if (
      countryCleaned &&
      !getWikiResultForItem(wikiMap, countryCleaned, 'country') &&
      tryRuleBasedTranslate(countryCleaned, false, 'country') === null
    ) {
      unknownTermsSet.add(countryCleaned);
    }
    if (
      nameCleaned &&
      !getWikiResultForItem(wikiMap, nameCleaned, 'league', countryCleaned) &&
      tryRuleBasedTranslate(nameCleaned, false, 'league', countryCleaned) === null
    ) {
      unknownTermsSet.add(nameCleaned);
    }
  }

  const unknownTerms = Array.from(unknownTermsSet).slice(0, 150);
  if (unknownTerms.length > 0 && getAiClient() && hasAvailableGeminiModel()) {
    await translateBatchWithGemini(unknownTerms);
  }

  return leagues.map((lg) => {
    const nameCleaned = String(lg.name || '').trim();
    const countryCleaned = String(lg.country || '').trim();

    const resolvedCountry = countryCleaned
      ? tryRuleBasedTranslate(countryCleaned, false, 'country') ||
        getWikiResultForItem(wikiMap, countryCleaned, 'country') ||
        fallbackTranslateNameToArabic(countryCleaned, false, 'country')
      : '';

    const resolvedName = nameCleaned
      ? tryRuleBasedTranslate(nameCleaned, false, 'league', countryCleaned) ||
        getWikiResultForItem(wikiMap, nameCleaned, 'league', countryCleaned) ||
        fallbackTranslateNameToArabic(nameCleaned, false, 'league', countryCleaned)
      : '';

    return {
      ...lg,
      nameEn: nameCleaned,
      countryEn: countryCleaned,
      name: resolvedName,
      country: resolvedCountry,
    };
  });
}

export function translateTermSync(raw: string, isRound = false): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  return fallbackTranslateNameToArabic(cleaned, isRound);
}

export async function translateTermsMap(
  terms: Array<string | WikiLookupItem>,
  maxGeminiTerms = 150
): Promise<Map<string, string>> {
  const normalizedItems: WikiLookupItem[] = [];
  const seenKeys = new Set<string>();

  for (const entry of terms) {
    const item: WikiLookupItem =
      typeof entry === 'string'
        ? { term: entry.trim(), kind: 'other' }
        : {
            ...entry,
            term: entry.term.trim(),
            teamHint: entry.teamHint?.trim() || undefined,
            countryHint: entry.countryHint?.trim() || undefined,
          };
    if (!item.term) continue;
    const key = `${item.kind}:${(item.countryHint || '').toLowerCase()}:${(item.teamHint || '').toLowerCase()}:${item.term}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    normalizedItems.push(item);
  }

  // Layer 1 (Players): Resolve full Arabic player names directly from 365Scores Arabic (langId=27)
  const playerItemsFor365: WikiLookupItem[] = [];
  for (const item of normalizedItems) {
    if (item.kind !== 'player' || !hasLatinLetters(item.term)) continue;
    if (lookupExactPlayerArabic(item.term)) continue;
    if (getCached365PlayerTranslation(item.term, item.teamHint) === null) {
      playerItemsFor365.push(item);
    }
  }
  const scores365Map =
    playerItemsFor365.length > 0
      ? await resolvePlayersFrom365Scores(playerItemsFor365, {
          maxTeamLookups: 14,
          maxIndividualSearches: 36,
        })
      : new Map<string, string>();

  // Layer 2: Wikipedia + Wikidata full-name lookup for remaining unresolved players & all teams/leagues/venues
  const wikiQueue: WikiLookupItem[] = [];
  let hasPlayers = false;
  for (const item of normalizedItems) {
    if (!hasLatinLetters(item.term)) continue;
    if (item.kind === 'player') {
      if (lookupExactPlayerArabic(item.term)) continue;
      if (get365PlayerResult(scores365Map, item.term, item.teamHint)) continue;
      hasPlayers = true;
    }
    if (tryRuleBasedTranslate(item.term, false, item.kind, item.countryHint, item.teamHint) === null) {
      wikiQueue.push(item);
    }
  }

  const wikiDetailed =
    wikiQueue.length > 0
      ? await resolveBatchFromWikipediaDetailed(wikiQueue, {
          maxSearchFallback: hasPlayers ? 50 : 24,
        })
      : { arMap: new Map<string, string>(), enFullMap: new Map<string, string>() };
  const wikiMap = wikiDetailed.arMap;
  const enFullMap = wikiDetailed.enFullMap;

  const getEffectiveFallbackSource = (item: WikiLookupItem): string => {
    if (item.kind === 'player') {
      const k = getWikiKeyForItem(item.term, item.kind, item.countryHint, item.teamHint);
      const enFull = enFullMap.get(k);
      if (enFull) return enFull;
    }
    return item.term;
  };

  const unknown: string[] = [];
  for (const item of normalizedItems) {
    if (item.kind === 'player' && get365PlayerResult(scores365Map, item.term, item.teamHint)) continue;
    if (getWikiResultForItem(wikiMap, item.term, item.kind, item.countryHint, item.teamHint)) continue;
    if (tryRuleBasedTranslate(item.term, false, item.kind, item.countryHint, item.teamHint) === null) {
      unknown.push(getEffectiveFallbackSource(item));
    }
  }

  const toTranslate = Array.from(new Set(unknown)).slice(0, maxGeminiTerms);
  if (toTranslate.length > 0 && getAiClient() && hasAvailableGeminiModel()) {
    await translateBatchWithGemini(toTranslate);
  }

  const out = new Map<string, string>();
  for (const item of normalizedItems) {
    const exactPlayerHit =
      item.kind === 'player' || item.kind === 'other'
        ? lookupExactPlayerArabic(item.term)
        : null;
    const hit365 =
      !exactPlayerHit && item.kind === 'player'
        ? get365PlayerResult(scores365Map, item.term, item.teamHint)
        : null;
    const ruleHit =
      exactPlayerHit || hit365
        ? null
        : tryRuleBasedTranslate(item.term, false, item.kind, item.countryHint, item.teamHint);
    let finalVal: string;
    if (exactPlayerHit) {
      finalVal = exactPlayerHit;
    } else if (hit365) {
      finalVal = hit365;
    } else if (ruleHit) {
      finalVal = item.kind === 'team' ? sanitizeArabicTeamName(ruleHit) : ruleHit;
    } else {
      const wikiHit = getWikiResultForItem(wikiMap, item.term, item.kind, item.countryHint, item.teamHint);
      const effectiveSource = getEffectiveFallbackSource(item);
      const resolved =
        wikiHit ||
        translationCache.get(effectiveSource) ||
        fallbackTranslateNameToArabic(effectiveSource, false, item.kind, item.countryHint);
      finalVal = item.kind === 'team' ? sanitizeArabicTeamName(resolved) : resolved;
    }
    if (item.teamHint) {
      out.set(`${item.teamHint}::${item.term}`, finalVal);
    }
    if (!out.has(item.term) || item.teamHint) {
      out.set(item.term, finalVal);
    }
  }
  return out;
}

function normalizeArSearchText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

let reverseExactArIndex: Array<{ arNorm: string; en: string }> | null = null;

function getReverseExactArIndex(): Array<{ arNorm: string; en: string }> {
  if (reverseExactArIndex) return reverseExactArIndex;
  const entries: Array<{ arNorm: string; en: string }> = [];
  for (const [enKey, arVal] of Object.entries(EXACT_SPORTS_AR)) {
    const arNorm = normalizeArSearchText(arVal);
    if (arNorm) {
      entries.push({ arNorm, en: enKey });
      if (arNorm.startsWith('نادي ')) {
        entries.push({ arNorm: arNorm.slice(5).trim(), en: enKey });
      }
      if (arNorm.startsWith('النادي ')) {
        entries.push({ arNorm: arNorm.slice(7).trim(), en: enKey });
      }
      if (arNorm.startsWith('منتخب ')) {
        entries.push({ arNorm: arNorm.slice(6).trim(), en: enKey });
      }
    }
  }
  reverseExactArIndex = entries;
  return entries;
}

export function lookupExactEnglishForArabic(query: string): string | null {
  const qFullNorm = normalizeArSearchText(query);
  if (!qFullNorm || qFullNorm.length < 2) return null;
  const qNorm = qFullNorm
    .replace(/^(نادي|منتخب|بطوله|دوري|كاس)\s+/, '')
    .trim();

  const index = getReverseExactArIndex();
  for (const item of index) {
    if (item.arNorm === qFullNorm) {
      return item.en;
    }
  }
  if (qNorm && qNorm !== qFullNorm && qNorm.length >= 3) {
    for (const item of index) {
      if (item.arNorm === qNorm) {
        return item.en;
      }
    }
  }
  return null;
}

export function findEnglishTermsForArabicQuery(query: string): string[] {
  const qNorm = normalizeArSearchText(query)
    .replace(/^(نادي|منتخب|بطوله|دوري|كاس)\s+/, '')
    .trim();
  const qFullNorm = normalizeArSearchText(query);
  if (!qFullNorm || qFullNorm.length < 2) return [];

  const matches = new Set<string>();
  const index = getReverseExactArIndex();
  for (const item of index) {
    if (
      item.arNorm === qFullNorm ||
      item.arNorm === qNorm ||
      item.arNorm.includes(qFullNorm) ||
      (qNorm.length >= 3 && item.arNorm.includes(qNorm)) ||
      (item.arNorm.length >= 3 && qFullNorm.includes(item.arNorm))
    ) {
      matches.add(item.en);
      if (matches.size >= 24) break;
    }
  }
  return Array.from(matches);
}

export function lookupExactArabicSports(term: string, kind: 'team' | 'country' | 'league' = 'team'): string | null {
  const key = String(term || '').trim().toLowerCase();
  if (!key) return null;
  const direct = EXACT_SPORTS_AR[key];
  if (direct) {
    return kind === 'team' ? sanitizeArabicTeamName(direct) : direct;
  }
  if (kind === 'team') {
    const rule = tryRuleBasedTranslate(term, false, 'team');
    if (rule) return sanitizeArabicTeamName(rule);
  }
  if (kind === 'league') {
    const rule = tryRuleBasedTranslate(term, false, 'league');
    if (rule) return rule;
  }
  return null;
}




