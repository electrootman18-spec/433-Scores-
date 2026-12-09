import { PosterConfig, TeamFlagId, TeamPreset, TemplateDefinition } from '../types/poster';

export const ORIGINAL_IMAGE_URL = '/assets/aistudio/20261117_023611_e0fe2001.png';
export const SERIE_A_ORIGINAL_IMAGE_URL =
  '/assets/aistudio/0402bd020220b402f9a2e6680764ced4_74d826b9.jpg';
export const STADIUM_BACKDROP_URL = '/src/assets/images/stadium_night_backdrop_1794908322047.jpg';
export const STUDIO_TEXTURE_URL = '/src/assets/images/broadcast_studio_texture_1794908321952.jpg';
export const LKOOORA_ONE_BADGE_URL = '/assets/aistudio/20261207_192442_45497cbc.png';
// Measured tight circular bounding box inside the 3264x3264 transparent RGBA asset
export const LKOOORA_ONE_BADGE_CROP = {
  origW: 3264,
  origH: 3264,
  sx: 847,
  sy: 870,
  sw: 1502,
  sh: 1503,
  widthPct: (3264 / 1502) * 100,
  heightPct: (3264 / 1503) * 100,
  leftPct: -(847 / 1502) * 100,
  topPct: -(870 / 1503) * 100,
} as const;

export const TEAM_PRESETS: TeamPreset[] = [
  // National Teams
  { id: 'algeria', nameAr: 'الجزائر', code: 'ALG', category: 'national' },
  { id: 'togo', nameAr: 'توجو', code: 'TOG', category: 'national' },
  { id: 'morocco', nameAr: 'المغرب', code: 'MAR', category: 'national' },
  { id: 'niger', nameAr: 'النيجر', code: 'NIG', category: 'national' },
  { id: 'egypt', nameAr: 'مصر', code: 'EGY', category: 'national' },
  { id: 'tunisia', nameAr: 'تونس', code: 'TUN', category: 'national' },
  { id: 'senegal', nameAr: 'السنغال', code: 'SEN', category: 'national' },
  { id: 'nigeria', nameAr: 'نيجيريا', code: 'NGA', category: 'national' },
  { id: 'ivory-coast', nameAr: 'ساحل العاج', code: 'CIV', category: 'national' },
  { id: 'cameroon', nameAr: 'الكاميرون', code: 'CMR', category: 'national' },
  { id: 'france', nameAr: 'فرنسا', code: 'FRA', category: 'national' },
  { id: 'spain', nameAr: 'إسبانيا', code: 'ESP', category: 'national' },
  // Serie A Clubs
  { id: 'juventus', nameAr: 'يوفنتوس', code: 'JUV', category: 'club' },
  { id: 'milan', nameAr: 'ميلان', code: 'MIL', category: 'club' },
  { id: 'inter', nameAr: 'انتر ميلان', code: 'INT', category: 'club' },
  { id: 'napoli', nameAr: 'نابولي', code: 'NAP', category: 'club' },
  { id: 'roma', nameAr: 'روما', code: 'ROM', category: 'club' },
  { id: 'lazio', nameAr: 'لاتسيو', code: 'LAZ', category: 'club' },
  { id: 'atalanta', nameAr: 'أتالانتا', code: 'ATA', category: 'club' },
  { id: 'fiorentina', nameAr: 'فيورنتينا', code: 'FIO', category: 'club' },
  { id: 'torino', nameAr: 'تورينو', code: 'TOR', category: 'club' },
  { id: 'bologna', nameAr: 'بولونيا', code: 'BOL', category: 'club' },
  { id: 'udinese', nameAr: 'أودينيزي', code: 'UDI', category: 'club' },
  { id: 'sassuolo', nameAr: 'ساسولو', code: 'SAS', category: 'club' },
  { id: 'sampdoria', nameAr: 'سامبدوريا', code: 'SAM', category: 'club' },
  { id: 'verona', nameAr: 'هيلاس فيرونا', code: 'VER', category: 'club' },
  { id: 'monza', nameAr: 'مونزا', code: 'MON', category: 'club' },
  { id: 'empoli', nameAr: 'إمبولي', code: 'EMP', category: 'club' },
  { id: 'spezia', nameAr: 'سبيزيا', code: 'SPE', category: 'club' },
  { id: 'lecce', nameAr: 'ليتشي', code: 'LEC', category: 'club' },
  { id: 'cremonese', nameAr: 'كريمونيزي', code: 'CRE', category: 'club' },
  { id: 'salernitana', nameAr: 'ساليرنيتانا', code: 'SAL', category: 'club' },
];

export const TEMPLATE_DEFINITIONS: TemplateDefinition[] = [
  {
    id: 'afcon-emerald',
    nameAr: 'مباراة اليوم',
    subtitleAr: 'خلفية سوداء بفاصلين أبيضين، عنوان ذهبي علوي، صورتا نجمي الفريقين، أعلام دائرية، تاريخ أصفر فاقع، توقيت المغرب ومكة، وشارة beIN والمعلق',
    paletteSwatches: ['#000000', '#F5C400', '#E2F400'],
    defaultAccent: '#F5C400',
  },
  {
    id: 'matchday-hero',
    nameAr: 'تصميم المواجهة الملكي',
    subtitleAr: 'شريط عنوان علوي، خلفية كحلية عميقة، شعارات بحلقات سماوية، ومساحة لصورة اللاعب',
    paletteSwatches: ['#04102F', '#06B6D4', '#FACC15'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'serie-a-fixtures',
    nameAr: 'جدول المباريات',
    subtitleAr: 'لوحة جدول جولة كاملة بأزرق الدوري الإيطالي وشعارات الأندية',
    paletteSwatches: ['#042A54', '#0B5FA5', '#38BDF8'],
    defaultAccent: '#38BDF8',
  },
  {
    id: 'weekend-schedule-gold',
    nameAr: 'جدول الكبسولات الذهبي',
    subtitleAr: 'صفوف بيضاء أنيقة مع توقيت ذهبي مركزي وتصنيف حسب التاريخ',
    paletteSwatches: ['#070709', '#B91C1C', '#FACC15'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'purple-gold-matchday',
    nameAr: 'البنفسجي والذهبي',
    subtitleAr: 'خلفية بنفسجية داكنة بشريط ذهبي، أعلام دائرية بإطار أبيض، شريط تاريخ أخضر، وصورة اللاعب يميناً',
    paletteSwatches: ['#180429', '#FACC15', '#109E38'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'team-results-pro',
    nameAr: 'نتائج الفريق الاحترافي',
    subtitleAr: 'خلفية سوداء نقية بجدول نتائج الفريق وشعارات البطولات وشارات الفوز والخسارة مع مساحة مخصصة للاعب',
    paletteSwatches: ['#000000', '#00D61D', '#EF1414'],
    defaultAccent: '#00D61D',
  },
  {
    id: 'emerald-dual-time',
    nameAr: 'غرينتش ومكة',
    subtitleAr: 'خلفية سوداء نقية، شريط عنوان أصفر، وبطاقات زمردية بتوقيت غرينتش ومكة وأعلام مستطيلة',
    paletteSwatches: ['#000000', '#01281B', '#F4C40F'],
    defaultAccent: '#F4C40F',
  },
  {
    id: 'league-standings',
    nameAr: 'جدول الترتيب',
    subtitleAr: 'جدول الترتيب الرسمي للبطولة بنظام النقاط وفارق الأهداف والشعارات',
    paletteSwatches: ['#051126', '#0F294A', '#FACC15'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'standings-yellow-overlay',
    nameAr: 'الترتيب الأصفر والأسود',
    subtitleAr: 'جدول ترتيب بصفوف سوداء، شريط عنوان وشعار أصفر، المراكز الثلاثة بالأخضر، نقاط ليمونية مائلة، وشريط نتيجة المباراة',
    paletteSwatches: ['#000000', '#F4EB3B', '#00BC5E'],
    defaultAccent: '#F4EB3B',
  },
  {
    id: 'top-scorers-gold-cards',
    nameAr: 'الهدافين الذهبي',
    subtitleAr: 'خلفية سوداء فاخرة ببطاقات بإطار ذهبي ومربع أهداف ذهبي كبير وصور اللاعبين البارزة',
    paletteSwatches: ['#040404', '#161513', '#F4BE2C'],
    defaultAccent: '#F4BE2C',
  },
  {
    id: 'league-top-scorers',
    nameAr: 'جدول الهدافين',
    subtitleAr: 'لوحة ترتيب هدافي البطولة بصور اللاعبين، شعارات الأندية، الأهداف وصناعة الأهداف',
    paletteSwatches: ['#071226', '#112240', '#FACC15'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'expected-lineup',
    nameAr: 'التشكيلة المتوقعة',
    subtitleAr: 'ملعب تكتيكي احترافي مع تعديل أسماء وصور اللاعبين، اختيار الخطة، ونوع الخط العربي',
    paletteSwatches: ['#072416', '#126834', '#FACC15'],
    defaultAccent: '#FACC15',
  },
  {
    id: 'official-lineup-blue',
    nameAr: 'تشكيلة الملعب الأزرق',
    subtitleAr: 'ملعب ثلاثي الأبعاد أزرق ملكي، شريط عنوان أصفر، بطاقة توقيت وشعارات، وقمصان واقعية بالأرقام والأسماء',
    paletteSwatches: ['#021036', '#003EA8', '#FDE008'],
    defaultAccent: '#FDE008',
  },
  {
    id: 'lineup-ucl-navy',
    nameAr: 'تشكيلة الملعب الليلي',
    subtitleAr: 'ملعب ليلي كحلي ثلاثي الأبعاد بقوس سفلي وأضواء المدرجات، عنوان ذهبي بارز، وصور اللاعبين بقوس أبيض وأسماء ذهبية',
    paletteSwatches: ['#081B5E', '#0A1530', '#E8C568'],
    defaultAccent: '#E8C568',
  },
  {
    id: 'fulltime-result-frame',
    nameAr: 'نتيجة المباراة',
    subtitleAr: 'صورة احتفال كاملة للخلفية مع إطار أبيض سفلي، نتيجة مائلة بلون ليموني، أعلام دائرية، ومسجلو الأهداف بالدقائق',
    paletteSwatches: ['#080A0D', '#DCF41A', '#FFFFFF'],
    defaultAccent: '#DCF41A',
  },
  {
    id: 'scores-gold-strip',
    nameAr: 'شريط النتائج الذهبي',
    subtitleAr: 'تصميم شفاف فائق النظافة بأعلام وشعارات دائرية ومربعات نتائج ذهبية بأرقام كحلية بارزة، مثالي للنتائج السريعة والمونتاج',
    paletteSwatches: ['#FFFFFF', '#FFB800', '#081B5B'],
    defaultAccent: '#FFB800',
  },
  {
    id: 'standings-orange-pills',
    nameAr: 'الترتيب البرتقالي بالكبسولات',
    subtitleAr: 'خلفية برتقالية زاهية مع خلايا بيضاء مستديرة مرتّبة للترتيب والشعار واسم الفريق واللعب وفارق الأهداف والنقاط',
    paletteSwatches: ['#F45B00', '#FFFFFF', '#09090B'],
    defaultAccent: '#F45B00',
  },
  {
    id: 'neon-matchday-frame',
    nameAr: 'مباراة اليوم بالإطار النيوني',
    subtitleAr: 'خلفية سوداء بإطار نيون أخضر متوهج، شريط عنوان أصفر، شعارات الفريقين والبطولة، توقيت ذهبي، واسم الملعب والقناة',
    paletteSwatches: ['#000000', '#B5FF00', '#F5C400'],
    defaultAccent: '#B5FF00',
  },
  {
    id: 'knockout-bracket',
    nameAr: 'مباريات خروج المغلوب',
    subtitleAr: 'شجرة الأدوار الإقصائية الكاملة (دور الـ 32 أو الـ 16 حتى النهائي وتحديد المركز الثالث) بخلفية ملعب أزرق ملكي وكأس ذهبية',
    paletteSwatches: ['#154284', '#FFFFFF', '#EAB308'],
    defaultAccent: '#EAB308',
  },
  {
    id: 'gold-vs-matchcard',
    nameAr: 'بطاقة المواجهة بالإطار الذهبي',
    subtitleAr: 'خلفية سوداء بإطار ذهبي، شريط بطولة خمري، مربعات شعارات زرقاء داكنة مع شارة VS الذهبية، وشريط أبيض وأحمر للفرق والتوقيت والملعب',
    paletteSwatches: ['#000000', '#F5B800', '#ED0000'],
    defaultAccent: '#F5B800',
  },
  {
    id: 'cyan-split-matchday',
    nameAr: 'ثنائي المواجهات السماوي',
    subtitleAr: 'تصميم مقسوم لمباراتين بخلفية كحلية مخططة، شريط فاصل سماوي مضيء، شعارات دائرية بيضاء، توقيت ذهبي، شريط تاريخ بنفسجي، وصورة لاعب لكل مباراة',
    paletteSwatches: ['#061336', '#00F0FF', '#F6C800'],
    defaultAccent: '#00F0FF',
  },
];

export const DESIGN_SHORT_HINTS: Record<string, { ar: string; fr: string }> = {
  'afcon-emerald': { ar: 'مباريات اليوم', fr: 'Matchs du jour' },
  'matchday-hero': { ar: 'المواجهة', fr: 'Affiche Duel' },
  'serie-a-fixtures': { ar: 'جدول المباريات', fr: 'Programme' },
  'weekend-schedule-gold': { ar: 'جدول الكبسولات', fr: 'Capsules Or' },
  'purple-gold-matchday': { ar: 'البنفسجي والذهبي', fr: 'Violet & Or' },
  'team-results-pro': { ar: 'نتائج الفريق', fr: 'Résultats Équipe' },
  'emerald-dual-time': { ar: 'غرينتش ومكة', fr: 'GMT & Mecque' },
  'league-standings': { ar: 'الترتيب', fr: 'Classement' },
  'standings-yellow-overlay': { ar: 'الترتيب الأصفر', fr: 'Classement Jaune' },
  'top-scorers-gold-cards': { ar: 'الهدافين الذهبي', fr: 'Buteurs Or' },
  'league-top-scorers': { ar: 'جدول الهدافين', fr: 'Table Buteurs' },
  'expected-lineup': { ar: 'التشكيلة المتوقعة', fr: 'Compo Probable' },
  'official-lineup-blue': { ar: 'الملعب الأزرق', fr: 'Terrain Bleu' },
  'lineup-ucl-navy': { ar: 'الملعب الليلي', fr: 'Stade Nuit' },
  'fulltime-result-frame': { ar: 'نتيجة المباراة', fr: 'Score Final' },
  'scores-gold-strip': { ar: 'النتائج الذهبية', fr: 'Scores Or' },
  'standings-orange-pills': { ar: 'الترتيب البرتقالي', fr: 'Classement Orange' },
  'neon-matchday-frame': { ar: 'مباراة اليوم', fr: 'Match du Jour' },
  'knockout-bracket': { ar: 'خروج المغلوب', fr: 'Tableau Final' },
  'gold-vs-matchcard': { ar: 'بطاقة المواجهة', fr: 'Carte Duel Or' },
  'cyan-split-matchday': { ar: 'ثنائي المواجهات', fr: 'Duel Split Cyan' },
};

export function getDesignNumber(id: string): number {
  const idx = TEMPLATE_DEFINITIONS.findIndex((t) => t.id === id);
  return idx >= 0 ? idx + 1 : 1;
}

export function getDesignShortHint(id: string, lang: 'ar' | 'fr' = 'ar'): string {
  const entry = DESIGN_SHORT_HINTS[id];
  if (!entry) return '';
  return lang === 'fr' ? entry.fr : entry.ar;
}

export const DEFAULT_POSTER_CONFIG: PosterConfig = {
  template: 'afcon-emerald',
  aspect: '1:1',
  portraitStyle: 'blended',
  brandName: '',
  kickerTitle: 'مباريات اليوم',
  tournamentTitle: 'تصفيات كأس أمم أفريقيا',
  leagueBadgeText: 'AFCON',
  roundHeading: 'الجولة الرابعة',
  dateHeading: 'الثلاثاء 17 نونبر 2026',
  timezoneNote: '',
  socialHandle: '',
  showFlags: true,
  showWatermark: false,
  showStadiumBackdrop: true,
  showBroadcastBadge: false,
  showCommentatorBadge: false,
  matches: [
    {
      id: 'match-1',
      roundLabel: 'الجولة الرابعة',
      homeTeam: 'الجزائر',
      homeFlag: 'algeria',
      awayTeam: 'توجو',
      awayFlag: 'togo',
      kickoffTime: '16:00',
      matchDate: 'الثلاثاء 17 نونبر 2026',
      broadcaster: 'beIN SPORTS',
      channelNumber: '2',
      commentatorName: 'حفيظ الدراجي',
      portraitSource: 'none',
    },
    {
      id: 'match-2',
      roundLabel: 'الجولة الرابعة',
      homeTeam: 'المغرب',
      homeFlag: 'morocco',
      awayTeam: 'النيجر',
      awayFlag: 'niger',
      kickoffTime: '20:00',
      matchDate: 'الثلاثاء 17 نونبر 2026',
      broadcaster: 'beIN SPORTS',
      channelNumber: '1',
      commentatorName: 'جواد بده',
      portraitSource: 'none',
    },
  ],
};

const SERIE_A_PAIRS: Array<[string, TeamFlagId, string, TeamFlagId, string]> = [
  ['هيلاس فيرونا', 'verona', 'نابولي', 'napoli', '08:30'],
  ['يوفنتوس', 'juventus', 'ساسولو', 'sassuolo', '08:30'],
  ['ميلان', 'milan', 'أودينيزي', 'udinese', '08:30'],
  ['مونزا', 'monza', 'تورينو', 'torino', '08:30'],
  ['سامبدوريا', 'sampdoria', 'أتلاتنا', 'atalanta', '08:30'],
  ['لاتسيو', 'lazio', 'بولونيا', 'bologna', '08:30'],
  ['فيورنتينا', 'fiorentina', 'كريمونيزي', 'cremonese', '08:30'],
  ['سبيزيا', 'spezia', 'إمبولي', 'empoli', '08:30'],
  ['ليتشي', 'lecce', 'انتر ميلان', 'inter', '08:30'],
  ['ساليرنيتانا', 'salernitana', 'روما', 'roma', '08:30'],
];

export const SERIE_A_PRESET_CONFIG: PosterConfig = {
  template: 'serie-a-fixtures',
  aspect: '4:5',
  portraitStyle: 'blended',
  brandName: 'سهيل',
  kickerTitle: 'جدول الجولة',
  tournamentTitle: 'الدوري الإيطالي',
  leagueBadgeText: 'SERIE A',
  roundHeading: 'الجولة : 1',
  dateHeading: 'الأحد 14 أغسطس',
  timezoneNote: '',
  socialHandle: 'H_U_51',
  showFlags: true,
  showWatermark: true,
  showStadiumBackdrop: true,
  showBroadcastBadge: false,
  showCommentatorBadge: false,
  matches: SERIE_A_PAIRS.map(([homeTeam, homeFlag, awayTeam, awayFlag, kickoffTime], i) => ({
    id: `serie-a-${i + 1}`,
    roundLabel: 'الجولة : 1',
    homeTeam,
    homeFlag,
    awayTeam,
    awayFlag,
    kickoffTime,
    matchDate: 'الأحد 14 أغسطس',
    broadcaster: 'AD SPORTS',
    channelNumber: '1',
    commentatorName: 'فارس عوض',
    portraitSource: 'none',
  })),
};

export interface DesignImprovementItem {
  title: string;
  problem: string;
  solution: string;
}

export const DESIGN_IMPROVEMENTS: DesignImprovementItem[] = [
  {
    title: 'تصحيح الهوية الكتابية والشعارات',
    problem: 'ظهور خطأ إملائي في اسم القناة (ben Sports) وكتابة عنوان البطولة داخل صندوق أصفر حاد غير متناسب.',
    solution: 'تصحيح الشارة إلى beIN SPORTS بشارة بث نظيفة، واستبدال الصندوق الأصفر برأس تحريري متزن وتدرج هرمي واضح.',
  },
  {
    title: 'توحيد الأعلام وتخفيف الضوضاء البصرية',
    problem: 'إحاطة الأعلام الدائرية بحدود سماوية فاقعة تتنافر مع الخلفية الحمراء الداكنة وشارة VS الصغيرة غير الواضحة.',
    solution: 'بناء أعلام متجهية عالية الدقة بإطارات معدنية رفيعة وإضاءة محيطية ناعمة مع مؤشر مواجهة متوازن.',
  },
  {
    title: 'تنظيم الشبكة والتوقيتات الزمنية',
    problem: 'تبعثر التوقيت والتاريخ في كبسولات خضراء متباعدة مع صعوبة قراءة اسم المعلق بجانب صور المعلقين.',
    solution: 'اعتماد أرقام جدولية واضحة للتوقيت (16:00 / 20:00) وربط القناة والمعلق والتاريخ في كتلة معلومات متراصة.',
  },
  {
    title: 'إعادة تصميم جداول الدوريات وإضافة شعارات الأندية',
    problem: 'غياب شعارات الأندية في جدول الدوري الأصلي وازدحام الكبسولات البيضاء بظلال زرقاء متوهجة.',
    solution: 'بناء جدول بث هندسي مع شعارات متجهية مميزة لجميع أندية الدوري الإيطالي وشريط توقيت مركزي واضح.',
  },
];
