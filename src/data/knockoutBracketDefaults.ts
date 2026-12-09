import {
  GoalApiComputedKnockoutBracket,
  KnockoutBracketConfig,
  KnockoutBracketMode,
  KnockoutRoundKey,
  KnockoutTeamSlot,
  MatchItem,
} from '../types/poster';
import {
  formatPosterTeamName,
  resolveDualCardTeamVisual,
} from '../utils/dualTimeHelper';

export interface NationalFlagOption {
  iso: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
}

export function buildFlagProxyUrl(iso: string): string {
  const clean = iso.trim().toLowerCase();
  const rectUrl = `https://flagcdn.com/w320/${clean}.png`;
  return `/api/image-proxy?url=${encodeURIComponent(rectUrl)}&format=png`;
}

export const NATIONAL_FLAG_OPTIONS: NationalFlagOption[] = [
  // Arab & North Africa
  { iso: 'ma', nameAr: 'المغرب', nameFr: 'Maroc', nameEn: 'Morocco' },
  { iso: 'dz', nameAr: 'الجزائر', nameFr: 'Algérie', nameEn: 'Algeria' },
  { iso: 'tn', nameAr: 'تونس', nameFr: 'Tunisie', nameEn: 'Tunisia' },
  { iso: 'eg', nameAr: 'مصر', nameFr: 'Égypte', nameEn: 'Egypt' },
  { iso: 'sa', nameAr: 'السعودية', nameFr: 'Arabie Saoudite', nameEn: 'Saudi Arabia' },
  { iso: 'qa', nameAr: 'قطر', nameFr: 'Qatar', nameEn: 'Qatar' },
  { iso: 'ae', nameAr: 'الإمارات', nameFr: 'Émirats', nameEn: 'UAE' },
  { iso: 'iq', nameAr: 'العراق', nameFr: 'Irak', nameEn: 'Iraq' },
  { iso: 'jo', nameAr: 'الأردن', nameFr: 'Jordanie', nameEn: 'Jordan' },
  { iso: 'om', nameAr: 'عمان', nameFr: 'Oman', nameEn: 'Oman' },
  { iso: 'bh', nameAr: 'البحرين', nameFr: 'Bahreïn', nameEn: 'Bahrain' },
  { iso: 'kw', nameAr: 'الكويت', nameFr: 'Koweït', nameEn: 'Kuwait' },
  { iso: 'ps', nameAr: 'فلسطين', nameFr: 'Palestine', nameEn: 'Palestine' },
  { iso: 'ly', nameAr: 'ليبيا', nameFr: 'Libye', nameEn: 'Libya' },
  { iso: 'mr', nameAr: 'موريتانيا', nameFr: 'Mauritanie', nameEn: 'Mauritania' },
  { iso: 'sd', nameAr: 'السودان', nameFr: 'Soudan', nameEn: 'Sudan' },
  { iso: 'sy', nameAr: 'سوريا', nameFr: 'Syrie', nameEn: 'Syria' },
  { iso: 'lb', nameAr: 'لبنان', nameFr: 'Liban', nameEn: 'Lebanon' },

  // Europe
  { iso: 'de', nameAr: 'ألمانيا', nameFr: 'Allemagne', nameEn: 'Germany' },
  { iso: 'fr', nameAr: 'فرنسا', nameFr: 'France', nameEn: 'France' },
  { iso: 'es', nameAr: 'إسبانيا', nameFr: 'Espagne', nameEn: 'Spain' },
  { iso: 'pt', nameAr: 'البرتغال', nameFr: 'Portugal', nameEn: 'Portugal' },
  { iso: 'gb-eng', nameAr: 'إنجلترا', nameFr: 'Angleterre', nameEn: 'England' },
  { iso: 'it', nameAr: 'إيطاليا', nameFr: 'Italie', nameEn: 'Italy' },
  { iso: 'nl', nameAr: 'هولندا', nameFr: 'Pays-Bas', nameEn: 'Netherlands' },
  { iso: 'be', nameAr: 'بلجيكا', nameFr: 'Belgique', nameEn: 'Belgium' },
  { iso: 'hr', nameAr: 'كرواتيا', nameFr: 'Croatie', nameEn: 'Croatia' },
  { iso: 'ch', nameAr: 'سويسرا', nameFr: 'Suisse', nameEn: 'Switzerland' },
  { iso: 'at', nameAr: 'النمسا', nameFr: 'Autriche', nameEn: 'Austria' },
  { iso: 'se', nameAr: 'السويد', nameFr: 'Suède', nameEn: 'Sweden' },
  { iso: 'no', nameAr: 'النرويج', nameFr: 'Norvège', nameEn: 'Norway' },
  { iso: 'dk', nameAr: 'الدنمارك', nameFr: 'Danemark', nameEn: 'Denmark' },
  { iso: 'pl', nameAr: 'بولندا', nameFr: 'Pologne', nameEn: 'Poland' },
  { iso: 'tr', nameAr: 'تركيا', nameFr: 'Turquie', nameEn: 'Turkey' },
  { iso: 'ba', nameAr: 'البوسنة والهرسك', nameFr: 'Bosnie', nameEn: 'Bosnia' },
  { iso: 'rs', nameAr: 'صربيا', nameFr: 'Serbie', nameEn: 'Serbia' },
  { iso: 'ua', nameAr: 'أوكرانيا', nameFr: 'Ukraine', nameEn: 'Ukraine' },
  { iso: 'gb-sct', nameAr: 'اسكتلندا', nameFr: 'Écosse', nameEn: 'Scotland' },
  { iso: 'gb-wls', nameAr: 'ويلز', nameFr: 'Pays de Galles', nameEn: 'Wales' },
  { iso: 'cz', nameAr: 'التشيك', nameFr: 'Tchéquie', nameEn: 'Czechia' },
  { iso: 'hu', nameAr: 'المجر', nameFr: 'Hongrie', nameEn: 'Hungary' },
  { iso: 'ro', nameAr: 'رومانيا', nameFr: 'Roumanie', nameEn: 'Romania' },
  { iso: 'gr', nameAr: 'اليونان', nameFr: 'Grèce', nameEn: 'Greece' },
  { iso: 'ie', nameAr: 'أيرلندا', nameFr: 'Irlande', nameEn: 'Ireland' },

  // Africa
  { iso: 'sn', nameAr: 'السنغال', nameFr: 'Sénégal', nameEn: 'Senegal' },
  { iso: 'ci', nameAr: 'ساحل العاج', nameFr: "Côte d'Ivoire", nameEn: 'Ivory Coast' },
  { iso: 'ng', nameAr: 'نيجيريا', nameFr: 'Nigeria', nameEn: 'Nigeria' },
  { iso: 'cm', nameAr: 'الكاميرون', nameFr: 'Cameroun', nameEn: 'Cameroon' },
  { iso: 'gh', nameAr: 'غانا', nameFr: 'Ghana', nameEn: 'Ghana' },
  { iso: 'za', nameAr: 'جنوب إفريقيا', nameFr: 'Afrique du Sud', nameEn: 'South Africa' },
  { iso: 'cd', nameAr: 'الكونغو الديمقراطية', nameFr: 'RD Congo', nameEn: 'DR Congo' },
  { iso: 'cv', nameAr: 'الرأس الأخضر', nameFr: 'Cap-Vert', nameEn: 'Cape Verde' },
  { iso: 'ml', nameAr: 'مالي', nameFr: 'Mali', nameEn: 'Mali' },
  { iso: 'bf', nameAr: 'بوركينا فاسو', nameFr: 'Burkina Faso', nameEn: 'Burkina Faso' },
  { iso: 'gn', nameAr: 'غينيا', nameFr: 'Guinée', nameEn: 'Guinea' },
  { iso: 'ao', nameAr: 'أنغولا', nameFr: 'Angola', nameEn: 'Angola' },

  // Americas
  { iso: 'br', nameAr: 'البرازيل', nameFr: 'Brésil', nameEn: 'Brazil' },
  { iso: 'ar', nameAr: 'الأرجنتين', nameFr: 'Argentine', nameEn: 'Argentina' },
  { iso: 'uy', nameAr: 'أوروغواي', nameFr: 'Uruguay', nameEn: 'Uruguay' },
  { iso: 'co', nameAr: 'كولومبيا', nameFr: 'Colombie', nameEn: 'Colombia' },
  { iso: 'ec', nameAr: 'الإكوادور', nameFr: 'Équateur', nameEn: 'Ecuador' },
  { iso: 'py', nameAr: 'باراغواي', nameFr: 'Paraguay', nameEn: 'Paraguay' },
  { iso: 'cl', nameAr: 'تشيلي', nameFr: 'Chili', nameEn: 'Chile' },
  { iso: 'pe', nameAr: 'بيرو', nameFr: 'Pérou', nameEn: 'Peru' },
  { iso: 've', nameAr: 'فنزويلا', nameFr: 'Venezuela', nameEn: 'Venezuela' },
  { iso: 'us', nameAr: 'أمريكا', nameFr: 'États-Unis', nameEn: 'USA' },
  { iso: 'mx', nameAr: 'المكسيك', nameFr: 'Mexique', nameEn: 'Mexico' },
  { iso: 'ca', nameAr: 'كندا', nameFr: 'Canada', nameEn: 'Canada' },
  { iso: 'cr', nameAr: 'كوستاريكا', nameFr: 'Costa Rica', nameEn: 'Costa Rica' },
  { iso: 'pa', nameAr: 'بنما', nameFr: 'Panama', nameEn: 'Panama' },

  // Asia & Oceania
  { iso: 'jp', nameAr: 'اليابان', nameFr: 'Japon', nameEn: 'Japan' },
  { iso: 'kr', nameAr: 'كوريا الجنوبية', nameFr: 'Corée du Sud', nameEn: 'South Korea' },
  { iso: 'au', nameAr: 'أستراليا', nameFr: 'Australie', nameEn: 'Australia' },
  { iso: 'ir', nameAr: 'إيران', nameFr: 'Iran', nameEn: 'Iran' },
  { iso: 'uz', nameAr: 'أوزبكستان', nameFr: 'Ouzbékistan', nameEn: 'Uzbekistan' },
  { iso: 'nz', nameAr: 'نيوزيلندا', nameFr: 'Nouvelle-Zélande', nameEn: 'New Zealand' },
];

export function makeNationalSlot(iso: string, lang: 'ar' | 'fr' = 'ar'): KnockoutTeamSlot {
  const found = NATIONAL_FLAG_OPTIONS.find((n) => n.iso === iso.toLowerCase());
  return {
    name: found ? (lang === 'fr' ? found.nameFr : found.nameAr) : iso.toUpperCase(),
    flagIso: iso.toLowerCase(),
    logoUrl: buildFlagProxyUrl(iso),
    isRectFlag: true,
  };
}

// Default 32-team bracket matching the reference World Cup Knockout poster
const DEFAULT_R32_ISOS: string[] = [
  // Left wing (8 matchups = 16 teams)
  'de', 'py',
  'fr', 'se',
  'za', 'ca',
  'nl', 'ma',
  'pt', 'hr',
  'es', 'at',
  'us', 'ba',
  'be', 'sn',
  // Right wing (8 matchups = 16 teams)
  'br', 'jp',
  'ci', 'no',
  'mx', 'ec',
  'gb-eng', 'cd',
  'ar', 'cv',
  'au', 'eg',
  'ch', 'dz',
  'co', 'gh',
];

const DEFAULT_R16_ISOS: string[] = [
  // Left wing (4 matchups = 8 teams)
  'de', 'fr',
  'nl', 'ma',
  'pt', 'es',
  'us', 'be',
  // Right wing (4 matchups = 8 teams)
  'br', 'jp',
  'mx', 'gb-eng',
  'ar', 'eg',
  'ch', 'co',
];

export function createDefaultKnockoutBracket(
  mode: KnockoutBracketMode = '32',
  lang: 'ar' | 'fr' = 'ar'
): KnockoutBracketConfig {
  return {
    mode,
    finalTitle: lang === 'fr' ? 'FINAL' : 'FINAL',
    thirdPlaceTitle:
      lang === 'fr' ? 'THIRD PLACE PLAY-OFF' : 'THIRD PLACE PLAY-OFF',
    showThirdPlace: true,
    showTrophy: true,
    r32:
      mode === '32'
        ? DEFAULT_R32_ISOS.map((iso) => makeNationalSlot(iso, lang))
        : Array(32).fill(null),
    r16:
      mode === '16'
        ? DEFAULT_R16_ISOS.map((iso) => makeNationalSlot(iso, lang))
        : Array(16).fill(null),
    qf: Array(8).fill(null),
    sf: Array(4).fill(null),
    final: Array(2).fill(null),
    thirdPlace: Array(2).fill(null),
  };
}

export function resolveKnockoutBracket(
  raw?: KnockoutBracketConfig,
  lang: 'ar' | 'fr' = 'ar'
): KnockoutBracketConfig {
  if (!raw) return createDefaultKnockoutBracket('32', lang);
  const pad = (
    arr: Array<KnockoutTeamSlot | null> | undefined,
    len: number
  ): Array<KnockoutTeamSlot | null> => {
    const out = Array<KnockoutTeamSlot | null>(len).fill(null);
    if (Array.isArray(arr)) {
      for (let i = 0; i < Math.min(len, arr.length); i++) {
        out[i] = arr[i] || null;
      }
    }
    return out;
  };
  return {
    mode: raw.mode === '16' ? '16' : '32',
    finalTitle: raw.finalTitle ?? 'FINAL',
    thirdPlaceTitle: raw.thirdPlaceTitle ?? 'THIRD PLACE PLAY-OFF',
    showThirdPlace: raw.showThirdPlace ?? true,
    showTrophy: raw.showTrophy ?? true,
    customTrophyUrl: raw.customTrophyUrl,
    source: raw.source,
    sourceLeagueId: raw.sourceLeagueId,
    sourceLeagueName: raw.sourceLeagueName,
    knockoutMatchesCount: raw.knockoutMatchesCount,
    completedKnockoutTies: raw.completedKnockoutTies,
    r32: pad(raw.r32, 32),
    r16: pad(raw.r16, 16),
    qf: pad(raw.qf, 8),
    sf: pad(raw.sf, 4),
    final: pad(raw.final, 2),
    thirdPlace: pad(raw.thirdPlace, 2),
  };
}

/**
 * Converts a server-computed tournament knockout bracket into a Studio KnockoutBracketConfig
 * while preserving user custom trophy / titles if already configured.
 */
export function buildKnockoutConfigFromTournament(
  computed: GoalApiComputedKnockoutBracket,
  league?: { id?: string; name?: string },
  current?: KnockoutBracketConfig,
  lang: 'ar' | 'fr' = 'ar'
): KnockoutBracketConfig {
  const base = createDefaultKnockoutBracket(computed.mode, lang);
  const pad = (
    arr: Array<KnockoutTeamSlot | null> | undefined,
    len: number
  ): Array<KnockoutTeamSlot | null> => {
    const out = Array<KnockoutTeamSlot | null>(len).fill(null);
    if (Array.isArray(arr)) {
      for (let i = 0; i < Math.min(len, arr.length); i++) {
        const s = arr[i];
        out[i] = s ? { ...s } : null;
      }
    }
    return out;
  };

  return {
    ...base,
    mode: computed.mode,
    finalTitle: current?.finalTitle || base.finalTitle,
    thirdPlaceTitle: current?.thirdPlaceTitle || base.thirdPlaceTitle,
    showThirdPlace: computed.showThirdPlace,
    showTrophy: current?.showTrophy ?? true,
    customTrophyUrl: current?.customTrophyUrl,
    source: computed.source === 'empty' ? 'manual' : computed.source,
    sourceLeagueId: league?.id,
    sourceLeagueName: league?.name,
    knockoutMatchesCount: computed.knockoutMatchesCount,
    completedKnockoutTies: computed.completedKnockoutTies,
    r32: pad(computed.r32, 32),
    r16: pad(computed.r16, 16),
    qf: pad(computed.qf, 8),
    sf: pad(computed.sf, 4),
    final: pad(computed.final, 2),
    thirdPlace: pad(computed.thirdPlace, 2),
  };
}

/**
 * Populates a knockout bracket directly from selected Studio MatchItems.
 * Converts national circular flags into crisp rectangular flags while
 * keeping transparent club crests intact.
 */
export function populateKnockoutBracketFromMatches(
  matches: MatchItem[],
  current?: KnockoutBracketConfig,
  lang: 'ar' | 'fr' = 'ar'
): KnockoutBracketConfig {
  const preferredMode: KnockoutBracketMode =
    matches.length > 8 ? '32' : current?.mode || (matches.length <= 8 && matches.length > 0 ? '16' : '32');
  const base = createDefaultKnockoutBracket(preferredMode, lang);
  const targetRound: 'r32' | 'r16' = preferredMode === '32' ? 'r32' : 'r16';
  const maxPairs = preferredMode === '32' ? 16 : 8;

  // Start with blank slots for the opening round if matches were provided
  const openingSlots: Array<KnockoutTeamSlot | null> = Array(maxPairs * 2).fill(null);
  const nextSlots: Array<KnockoutTeamSlot | null> = Array(maxPairs).fill(null);

  matches.slice(0, maxPairs).forEach((m, pairIdx) => {
    const homeVis = resolveDualCardTeamVisual(m.homeFlag, m.homeCustomLogo);
    const awayVis = resolveDualCardTeamVisual(m.awayFlag, m.awayCustomLogo);

    const homeSlot: KnockoutTeamSlot = {
      name: formatPosterTeamName(m.homeTeam) || m.homeTeam,
      logoUrl: homeVis.url,
      isRectFlag: homeVis.isRectFlag,
    };
    const awaySlot: KnockoutTeamSlot = {
      name: formatPosterTeamName(m.awayTeam) || m.awayTeam,
      logoUrl: awayVis.url,
      isRectFlag: awayVis.isRectFlag,
    };

    openingSlots[pairIdx * 2] = homeSlot;
    openingSlots[pairIdx * 2 + 1] = awaySlot;

    // Auto-advance winner if match has finished with a decisive score
    if (
      typeof m.homeScore === 'number' &&
      typeof m.awayScore === 'number' &&
      m.homeScore !== m.awayScore
    ) {
      nextSlots[pairIdx] = m.homeScore > m.awayScore ? homeSlot : awaySlot;
    }
  });

  if (targetRound === 'r32') {
    return {
      ...base,
      finalTitle: current?.finalTitle ?? base.finalTitle,
      thirdPlaceTitle: current?.thirdPlaceTitle ?? base.thirdPlaceTitle,
      showThirdPlace: current?.showThirdPlace ?? base.showThirdPlace,
      showTrophy: current?.showTrophy ?? base.showTrophy,
      customTrophyUrl: current?.customTrophyUrl,
      r32: openingSlots,
      r16: nextSlots,
      qf: Array(8).fill(null),
      sf: Array(4).fill(null),
      final: Array(2).fill(null),
      thirdPlace: Array(2).fill(null),
    };
  }

  return {
    ...base,
    finalTitle: current?.finalTitle ?? base.finalTitle,
    thirdPlaceTitle: current?.thirdPlaceTitle ?? base.thirdPlaceTitle,
    showThirdPlace: current?.showThirdPlace ?? base.showThirdPlace,
    showTrophy: current?.showTrophy ?? base.showTrophy,
    customTrophyUrl: current?.customTrophyUrl,
    r32: Array(32).fill(null),
    r16: openingSlots,
    qf: nextSlots,
    sf: Array(4).fill(null),
    final: Array(2).fill(null),
    thirdPlace: Array(2).fill(null),
  };
}

/**
 * Advances a team slot into the next round (and places the SF loser into Third Place Play-Off).
 */
export function advanceKnockoutSlot(
  bracket: KnockoutBracketConfig,
  round: KnockoutRoundKey,
  index: number
): KnockoutBracketConfig {
  const b = resolveKnockoutBracket(bracket);
  const slot = b[round][index];
  if (!slot) return b;

  const pairIdx = Math.floor(index / 2);
  const opponentIdx = index % 2 === 0 ? index + 1 : index - 1;
  const opponent = b[round][opponentIdx];

  if (round === 'r32') {
    const nextR16 = [...b.r16];
    nextR16[pairIdx] = { ...slot };
    return { ...b, r16: nextR16 };
  }
  if (round === 'r16') {
    const nextQf = [...b.qf];
    nextQf[pairIdx] = { ...slot };
    return { ...b, qf: nextQf };
  }
  if (round === 'qf') {
    const nextSf = [...b.sf];
    nextSf[pairIdx] = { ...slot };
    return { ...b, sf: nextSf };
  }
  if (round === 'sf') {
    const nextFinal = [...b.final];
    nextFinal[pairIdx] = { ...slot };
    const nextThird = [...b.thirdPlace];
    if (opponent) {
      nextThird[pairIdx] = { ...opponent };
    }
    return { ...b, final: nextFinal, thirdPlace: nextThird };
  }
  return b;
}

export interface ResolvedKnockoutSlotVisual {
  url?: string;
  isRectFlag: boolean;
}

const CLIENT_CLUB_MARKER_RE =
  /^(?:fc|cf|sc|ac|as|ud|cd|sd|rc|rcd|us|ss|sl|nk|fk|sk|bk|if|ik|sv|vfl|vfb|tsv|fsv|tsg|rb|ca|cs|cr|ec|se|ogc|osc|rsc|krc|kvc|club|clube|real|sporting|olympique|olympic|racing|dinamo|dynamo|spartak|lokomotiv|cska|inter|athletic|atletico|deportivo|municipal|stade|union|maghreb|al-|el\s)\s*|\s+(?:fc|cf|sc|ac|afc|ssc|club|clube|united|city|rovers|wanderers|athletic|albion|town|county|villa|hotspur|calcio|sparta|stade|sport|sports|bank)$|(?:^|\s)(?:نادي|أهلي|الأهلي|الزمالك|الرجاء|الوداد|الهلال|النصر|الاتحاد|الشباب|الترجي|النجم|الصفاقسي|برشلونة|ريال\s+مدريد|بايرن|يوفنتوس|ليفربول|أرسنال|تشيلسي|مانشستر|إنتر|ميلان|باريس)/i;

const CLIENT_NATIONAL_NAME_TO_ISO: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  const add = (k: string, iso: string) => {
    const norm = k
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/['’‘`´ʼ.]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (norm) map[norm] = iso;
  };
  for (const opt of NATIONAL_FLAG_OPTIONS) {
    add(opt.nameAr, opt.iso);
    add(opt.nameFr, opt.iso);
    add(opt.nameEn, opt.iso);
  }
  const extras: Array<[string, string]> = [
    ['united states', 'us'],
    ['united states of america', 'us'],
    ['الولايات المتحدة', 'us'],
    ['korea republic', 'kr'],
    ['republic of korea', 'kr'],
    ['north korea', 'kp'],
    ['korea dpr', 'kp'],
    ['dpr korea', 'kp'],
    ['كوريا الشمالية', 'kp'],
    ['ivory coast', 'ci'],
    ['cote divoire', 'ci'],
    ['كوت ديفوار', 'ci'],
    ['جنوب أفريقيا', 'za'],
    ['czech republic', 'cz'],
    ['republic of ireland', 'ie'],
    ['northern ireland', 'gb-nir'],
    ['أيرلندا الشمالية', 'gb-nir'],
    ['إسبانيا', 'es'],
    ['اسبانيا', 'es'],
    ['ألمانيا', 'de'],
    ['المانيا', 'de'],
    ['إيطاليا', 'it'],
    ['ايطاليا', 'it'],
    ['إنجلترا', 'gb-eng'],
    ['انجلترا', 'gb-eng'],
    ['إسكتلندا', 'gb-sct'],
    ['الأرجنتين', 'ar'],
    ['الارجنتين', 'ar'],
    ['الاكوادور', 'ec'],
    ['الإمارات العربية المتحدة', 'ae'],
    ['united arab emirates', 'ae'],
    ['إيران', 'ir'],
    ['ايران', 'ir'],
    ['ir iran', 'ir'],
    ['أستراليا', 'au'],
    ['استراليا', 'au'],
    ['أوكرانيا', 'ua'],
    ['اوكرانيا', 'ua'],
    ['إندونيسيا', 'id'],
    ['اندونيسيا', 'id'],
    ['indonesia', 'id'],
    ['zambia', 'zm'],
    ['زامبيا', 'zm'],
    ['uganda', 'ug'],
    ['أوغندا', 'ug'],
    ['tanzania', 'tz'],
    ['تنزانيا', 'tz'],
    ['kenya', 'ke'],
    ['كينيا', 'ke'],
    ['gabon', 'ga'],
    ['الغابون', 'ga'],
    ['benin', 'bj'],
    ['بنين', 'bj'],
    ['togo', 'tg'],
    ['توغو', 'tg'],
    ['niger', 'ne'],
    ['النيجر', 'ne'],
    ['mozambique', 'mz'],
    ['موزمبيق', 'mz'],
    ['zimbabwe', 'zw'],
    ['زيمبابوي', 'zw'],
    ['namibia', 'na'],
    ['ناميبيا', 'na'],
    ['botswana', 'bw'],
    ['بوتسوانا', 'bw'],
    ['gambia', 'gm'],
    ['غامبيا', 'gm'],
    ['equatorial guinea', 'gq'],
    ['غينيا الاستوائية', 'gq'],
    ['comoros', 'km'],
    ['جزر القمر', 'km'],
    ['madagascar', 'mg'],
    ['مدغشقر', 'mg'],
    ['congo', 'cg'],
    ['الكونغو', 'cg'],
    ['cabo verde', 'cv'],
    ['honduras', 'hn'],
    ['هندوراس', 'hn'],
    ['el salvador', 'sv'],
    ['السلفادور', 'sv'],
    ['jamaica', 'jm'],
    ['جامايكا', 'jm'],
    ['haiti', 'ht'],
    ['هايتي', 'ht'],
    ['guatemala', 'gt'],
    ['غواتيمالا', 'gt'],
    ['bolivia', 'bo'],
    ['بوليفيا', 'bo'],
    ['fiji', 'fj'],
    ['فيجي', 'fj'],
    ['new caledonia', 'nc'],
    ['كاليدونيا الجديدة', 'nc'],
    ['china', 'cn'],
    ['china pr', 'cn'],
    ['الصين', 'cn'],
    ['tajikistan', 'tj'],
    ['طاجيكستان', 'tj'],
    ['thailand', 'th'],
    ['تايلاند', 'th'],
    ['vietnam', 'vn'],
    ['فيتنام', 'vn'],
    ['india', 'in'],
    ['الهند', 'in'],
    ['yemen', 'ye'],
    ['اليمن', 'ye'],
    ['slovakia', 'sk'],
    ['سلوفاكيا', 'sk'],
    ['slovenia', 'si'],
    ['سلوفينيا', 'si'],
    ['finland', 'fi'],
    ['فنلندا', 'fi'],
    ['iceland', 'is'],
    ['آيسلندا', 'is'],
    ['georgia', 'ge'],
    ['جورجيا', 'ge'],
    ['albania', 'al'],
    ['ألبانيا', 'al'],
    ['bulgaria', 'bg'],
    ['بلغاريا', 'bg'],
    ['russia', 'ru'],
    ['روسيا', 'ru'],
    ['north macedonia', 'mk'],
    ['مقدونيا الشمالية', 'mk'],
    ['montenegro', 'me'],
    ['الجبل الأسود', 'me'],
    ['kosovo', 'xk'],
    ['كوسوفو', 'xk'],
    ['bosnia and herzegovina', 'ba'],
    ['bosnia & herzegovina', 'ba'],
    ['bosnia-herzegovina', 'ba'],
  ];
  for (const [k, iso] of extras) add(k, iso);
  return map;
})();

function matchClientNationalIsoFromText(raw?: string): string {
  const s = (raw || '').trim();
  if (!s || CLIENT_CLUB_MARKER_RE.test(s)) return '';
  const cleaned = s
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bمنتخب\s+/g, ' ')
    .replace(/\s+(?:تحت|أقل\s+من|اقل\s+من|دون)\s+\d+(?:\s*(?:سنة|عام|عاما|عاماً))?\b/g, ' ')
    .replace(/\s+(?:الأولمبي|الاولمبي|للشباب|للناشئين|الأشبال|سيدات|السيدات)\b/g, ' ')
    .replace(/\b(?:men'?s?|women'?s?)?\s*national\s+(?:football|soccer)?\s*team\b/gi, ' ')
    .replace(/\b(?:under|sub|u|m)[-/\s]?\d{1,2}w?\b/gi, ' ')
    .replace(/\b(?:women'?s?|womens|men'?s?|mens|olympics?|youth)\b/gi, ' ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`´ʼ.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return (
    CLIENT_NATIONAL_NAME_TO_ISO[cleaned] ||
    CLIENT_NATIONAL_NAME_TO_ISO[cleaned.replace(/-/g, ' ')] ||
    ''
  );
}

/**
 * Resolves any knockout bracket slot into a crisp full-bleed rectangular flag
 * (for national teams) OR a server-normalized transparent PNG club crest
 * (`norm=crest&v=logo3`) so every team logo renders at uniform visual size.
 */
export function resolveKnockoutSlotVisual(
  slot: KnockoutTeamSlot | null | undefined
): ResolvedKnockoutSlotVisual {
  if (!slot) return { url: undefined, isRectFlag: false };

  let iso = (slot.flagIso || '').trim().toLowerCase();
  const rawUrl = (slot.logoUrl || '').trim();
  const isUserDataUpload = rawUrl.startsWith('data:');

  if (!iso && rawUrl && !isUserDataUpload) {
    let decoded = rawUrl;
    try {
      decoded = decodeURIComponent(rawUrl);
    } catch {
      decoded = rawUrl;
    }
    const circleMatch = decoded.match(
      /circle[-_]flags\/flags\/([a-z0-9-]+)\.(?:svg|png)/i
    );
    if (circleMatch) {
      iso = circleMatch[1].toLowerCase();
    } else {
      const flagcdnMatch = decoded.match(
        /flagcdn\.com\/(?:w\d+|h\d+)\/([a-z0-9-]+)\.(?:png|svg|webp)/i
      );
      if (flagcdnMatch) {
        iso = flagcdnMatch[1].toLowerCase();
      } else {
        const fedMatch = decoded.match(
          /\/([a-z0-9-]+?)(?:-womens?)?-national-team(?:--[^/.]+)?(?:\.[a-f0-9]+)?\.png/i
        );
        if (fedMatch) {
          iso = matchClientNationalIsoFromText(fedMatch[1].replace(/-/g, ' '));
        }
      }
    }
  }

  // Also upgrade national team slots identified by name (never overriding user custom data: uploads)
  if (!iso && !isUserDataUpload) {
    iso =
      matchClientNationalIsoFromText(slot.nameEn) ||
      matchClientNationalIsoFromText(slot.name);
  }

  if (iso && (iso.length === 2 || /^gb-(?:eng|sct|wls|nir)$/.test(iso))) {
    return {
      url: `/api/image-proxy?url=${encodeURIComponent(
        `https://flagcdn.com/w320/${iso}.png`
      )}&format=png`,
      isRectFlag: true,
    };
  }

  if (!rawUrl) return { url: undefined, isRectFlag: false };

  if (rawUrl.startsWith('data:') || rawUrl.startsWith('/assets/')) {
    return { url: rawUrl, isRectFlag: Boolean(slot.isRectFlag) };
  }

  if (slot.isRectFlag) {
    if (rawUrl.startsWith('https://') || rawUrl.startsWith('http://')) {
      return {
        url: `/api/image-proxy?url=${encodeURIComponent(rawUrl)}&format=png`,
        isRectFlag: true,
      };
    }
    return { url: rawUrl, isRectFlag: true };
  }

  let targetExternalUrl = rawUrl;
  if (rawUrl.startsWith('/api/image-proxy?')) {
    try {
      const qs = rawUrl.slice(rawUrl.indexOf('?') + 1);
      const params = new URLSearchParams(qs);
      const inner = params.get('url');
      if (inner) targetExternalUrl = inner;
    } catch {
      // Keep original URL if query parsing fails
    }
  }

  if (
    targetExternalUrl.startsWith('https://') ||
    targetExternalUrl.startsWith('http://')
  ) {
    return {
      url: `/api/image-proxy?url=${encodeURIComponent(
        targetExternalUrl
      )}&format=png&norm=crest&v=logo3`,
      isRectFlag: false,
    };
  }

  return { url: rawUrl, isRectFlag: false };
}

export interface BracketBoxRect {
  round: KnockoutRoundKey;
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  side: 'left' | 'right' | 'center';
}

export interface BracketLineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface KnockoutBracketLayout {
  boxes: BracketBoxRect[];
  lines: BracketLineSegment[];
  trophyRect: { x: number; y: number; w: number; h: number };
  finalLabelPos: { x: number; y: number; fontSize: number };
  thirdPlaceLabelPos: { x: number; y: number; fontSize: number };
  centerPitchY: number;
  centerPitchR: number;
}

/**
 * Shared deterministic pixel layout for both React live preview (BroadcastPoster)
 * and 4x Ultra HD Canvas 2D export (exportPosterPng), guaranteeing 100% pixel parity.
 */
export function computeKnockoutBracketLayout(
  logicalW: number,
  logicalH: number,
  mode: KnockoutBracketMode,
  showThirdPlace: boolean
): KnockoutBracketLayout {
  const isSquare = logicalH <= logicalW;
  const isStory = logicalH >= 900;

  const boxes: BracketBoxRect[] = [];
  const lines: BracketLineSegment[] = [];

  const sx = logicalW / 540;
  const topAnchor = isStory ? 158 : isSquare ? 70 : 94;
  const bottomAnchor = logicalH - (isStory ? 108 : isSquare ? 22 : 36);
  const availH = bottomAnchor - topAnchor;

  const trophyH = isStory ? 180 : isSquare ? 112 : 148;
  const trophyW = trophyH * 0.62;
  const trophyY = isStory ? 44 : isSquare ? 14 : 26;
  const trophyRect = {
    x: logicalW / 2 - trophyW / 2,
    y: trophyY,
    w: trophyW,
    h: trophyH,
  };

  if (mode === '32') {
    // Vertical geometry for 16 boxes (8 pairs) per wing
    const h0 = Math.max(16, Math.min(26, Math.floor(availH / 22.8)));
    const gIn = Math.max(3, Math.round(h0 * 0.16));
    const pairH = h0 * 2 + gIn;
    const leftover = Math.max(20, availH - 8 * pairH);
    const gSmall = leftover * 0.085;
    const gMed = leftover * 0.175;
    const gMid = leftover * 0.31;

    // Pair top Y positions (8 pairs)
    const pairTops: number[] = [];
    let curY = topAnchor;
    for (let p = 0; p < 8; p++) {
      pairTops.push(curY);
      curY += pairH;
      if (p === 0 || p === 2 || p === 4 || p === 6) curY += gSmall;
      else if (p === 1 || p === 5) curY += gMed;
      else if (p === 3) curY += gMid;
    }

    const r32W = Math.round(33 * sx);
    const r16W = Math.round(33 * sx);
    const qfW = Math.round(40 * sx);
    const sfW = Math.round(47 * sx);
    const r16H = h0;
    const qfH = Math.round(h0 * 1.22);
    const sfH = Math.round(h0 * 1.42);

    const xL0 = Math.round(22 * sx);
    const xL1 = Math.round(69 * sx);
    const xL2 = Math.round(115 * sx);
    const xL3 = Math.round(142 * sx);

    const buildWing = (isLeft: boolean) => {
      const colX = (xLeft: number, w: number) =>
        isLeft ? xLeft : logicalW - xLeft - w;
      const innerEdge = (box: BracketBoxRect) =>
        isLeft ? box.x + box.w : box.x;
      const outerEdge = (box: BracketBoxRect) =>
        isLeft ? box.x : box.x + box.w;
      const wingOffset32 = isLeft ? 0 : 16;
      const wingOffset16 = isLeft ? 0 : 8;
      const wingOffsetQf = isLeft ? 0 : 4;
      const wingOffsetSf = isLeft ? 0 : 2;
      const side: 'left' | 'right' = isLeft ? 'left' : 'right';

      // R32 boxes (16)
      const r32Boxes: BracketBoxRect[] = [];
      for (let p = 0; p < 8; p++) {
        const y0 = pairTops[p];
        const y1 = y0 + h0 + gIn;
        const b0: BracketBoxRect = {
          round: 'r32',
          index: wingOffset32 + p * 2,
          x: colX(xL0, r32W),
          y: y0,
          w: r32W,
          h: h0,
          side,
        };
        const b1: BracketBoxRect = {
          round: 'r32',
          index: wingOffset32 + p * 2 + 1,
          x: colX(xL0, r32W),
          y: y1,
          w: r32W,
          h: h0,
          side,
        };
        r32Boxes.push(b0, b1);
        boxes.push(b0, b1);
      }

      // R16 boxes (8 = 4 pairs)
      const r16Boxes: BracketBoxRect[] = [];
      for (let q = 0; q < 4; q++) {
        const pTop = r32Boxes[q * 4];
        const pBot = r32Boxes[q * 4 + 3];
        const midY = (pTop.y + pBot.y + pBot.h) / 2;
        const gap16 = Math.max(3, Math.round(r16H * 0.2));
        const y0 = midY - gap16 / 2 - r16H;
        const y1 = midY + gap16 / 2;
        const b0: BracketBoxRect = {
          round: 'r16',
          index: wingOffset16 + q * 2,
          x: colX(xL1, r16W),
          y: y0,
          w: r16W,
          h: r16H,
          side,
        };
        const b1: BracketBoxRect = {
          round: 'r16',
          index: wingOffset16 + q * 2 + 1,
          x: colX(xL1, r16W),
          y: y1,
          w: r16W,
          h: r16H,
          side,
        };
        r16Boxes.push(b0, b1);
        boxes.push(b0, b1);

        // Connectors: R32 pair (2q) -> R16 top, R32 pair (2q+1) -> R16 bottom
        for (let k = 0; k < 2; k++) {
          const srcA = r32Boxes[q * 4 + k * 2];
          const srcB = r32Boxes[q * 4 + k * 2 + 1];
          const dst = k === 0 ? b0 : b1;
          const xStart = innerEdge(srcA);
          const xEnd = outerEdge(dst);
          const xMid = (xStart + xEnd) / 2;
          const yA = srcA.y + srcA.h / 2;
          const yB = srcB.y + srcB.h / 2;
          const yD = dst.y + dst.h / 2;
          lines.push(
            { x1: xStart, y1: yA, x2: xMid, y2: yA },
            { x1: xStart, y1: yB, x2: xMid, y2: yB },
            { x1: xMid, y1: yA, x2: xMid, y2: yB },
            { x1: xMid, y1: yD, x2: xEnd, y2: yD }
          );
        }
      }

      // QF boxes (4 = 2 pairs)
      const qfBoxes: BracketBoxRect[] = [];
      for (let h = 0; h < 2; h++) {
        const srcTop = r16Boxes[h * 4];
        const srcBot = r16Boxes[h * 4 + 3];
        const midY = (srcTop.y + srcBot.y + srcBot.h) / 2;
        const gapQf = Math.max(4, Math.round(qfH * 0.22));
        const y0 = midY - gapQf / 2 - qfH;
        const y1 = midY + gapQf / 2;
        const b0: BracketBoxRect = {
          round: 'qf',
          index: wingOffsetQf + h * 2,
          x: colX(xL2, qfW),
          y: y0,
          w: qfW,
          h: qfH,
          side,
        };
        const b1: BracketBoxRect = {
          round: 'qf',
          index: wingOffsetQf + h * 2 + 1,
          x: colX(xL2, qfW),
          y: y1,
          w: qfW,
          h: qfH,
          side,
        };
        qfBoxes.push(b0, b1);
        boxes.push(b0, b1);

        // Connectors: R16 pair -> QF box
        for (let k = 0; k < 2; k++) {
          const srcA = r16Boxes[h * 4 + k * 2];
          const srcB = r16Boxes[h * 4 + k * 2 + 1];
          const dst = k === 0 ? b0 : b1;
          const xStart = innerEdge(srcA);
          const xEnd = outerEdge(dst);
          const xMid = (xStart + xEnd) / 2;
          const yA = srcA.y + srcA.h / 2;
          const yB = srcB.y + srcB.h / 2;
          const yD = dst.y + dst.h / 2;
          lines.push(
            { x1: xStart, y1: yA, x2: xMid, y2: yA },
            { x1: xStart, y1: yB, x2: xMid, y2: yB },
            { x1: xMid, y1: yA, x2: xMid, y2: yB },
            { x1: xMid, y1: yD, x2: xEnd, y2: yD }
          );
        }
      }

      // SF boxes (2 = 1 pair centered vertically between upper & lower QF pairs)
      const midWingY =
        (qfBoxes[0].y + qfBoxes[3].y + qfBoxes[3].h) / 2;
      const gapSf = Math.max(4, Math.round(sfH * 0.2));
      const sfTop: BracketBoxRect = {
        round: 'sf',
        index: wingOffsetSf,
        x: colX(xL3, sfW),
        y: midWingY - gapSf / 2 - sfH,
        w: sfW,
        h: sfH,
        side,
      };
      const sfBot: BracketBoxRect = {
        round: 'sf',
        index: wingOffsetSf + 1,
        x: colX(xL3, sfW),
        y: midWingY + gapSf / 2,
        w: sfW,
        h: sfH,
        side,
      };
      boxes.push(sfTop, sfBot);

      // Connectors: Upper QF pair -> drops vertically into top edge of SF top box;
      // Lower QF pair -> rises vertically into bottom edge of SF bottom box (exact reference geometry!)
      const stemX = sfTop.x + sfTop.w / 2;
      const qf0A = qfBoxes[0];
      const qf0B = qfBoxes[1];
      const qf0Edge = innerEdge(qf0A);
      const qf0Y1 = qf0A.y + qf0A.h / 2;
      const qf0Y2 = qf0B.y + qf0B.h / 2;
      lines.push(
        { x1: qf0Edge, y1: qf0Y1, x2: stemX, y2: qf0Y1 },
        { x1: qf0Edge, y1: qf0Y2, x2: stemX, y2: qf0Y2 },
        { x1: stemX, y1: qf0Y1, x2: stemX, y2: sfTop.y }
      );

      const qf1A = qfBoxes[2];
      const qf1B = qfBoxes[3];
      const qf1Edge = innerEdge(qf1A);
      const qf1Y1 = qf1A.y + qf1A.h / 2;
      const qf1Y2 = qf1B.y + qf1B.h / 2;
      lines.push(
        { x1: qf1Edge, y1: qf1Y1, x2: stemX, y2: qf1Y1 },
        { x1: qf1Edge, y1: qf1Y2, x2: stemX, y2: qf1Y2 },
        { x1: stemX, y1: sfBot.y + sfBot.h, x2: stemX, y2: qf1Y2 }
      );
    };

    buildWing(true);
    buildWing(false);
  } else {
    // 16-Team Knockout Mode (R16 -> QF -> SF -> FINAL)
    const h0 = Math.max(24, Math.min(36, Math.floor(availH / 12.2)));
    const gIn = Math.max(4, Math.round(h0 * 0.2));
    const pairH = h0 * 2 + gIn;
    const leftover = Math.max(28, availH - 4 * pairH);
    const gSmall = leftover * 0.22;
    const gMid = leftover * 0.56;

    const pairTops: number[] = [];
    let curY = topAnchor;
    for (let p = 0; p < 4; p++) {
      pairTops.push(curY);
      curY += pairH;
      if (p === 0 || p === 2) curY += gSmall;
      else if (p === 1) curY += gMid;
    }

    const r16W = Math.round(44 * sx);
    const qfW = Math.round(48 * sx);
    const sfW = Math.round(52 * sx);
    const qfH = Math.round(h0 * 1.1);
    const sfH = Math.round(h0 * 1.2);

    const xL0 = Math.round(24 * sx);
    const xL1 = Math.round(84 * sx);
    const xL2 = Math.round(134 * sx);

    const buildWing16 = (isLeft: boolean) => {
      const colX = (xLeft: number, w: number) =>
        isLeft ? xLeft : logicalW - xLeft - w;
      const innerEdge = (box: BracketBoxRect) =>
        isLeft ? box.x + box.w : box.x;
      const outerEdge = (box: BracketBoxRect) =>
        isLeft ? box.x : box.x + box.w;
      const side: 'left' | 'right' = isLeft ? 'left' : 'right';
      const off16 = isLeft ? 0 : 8;
      const offQf = isLeft ? 0 : 4;
      const offSf = isLeft ? 0 : 2;

      const r16Boxes: BracketBoxRect[] = [];
      for (let p = 0; p < 4; p++) {
        const b0: BracketBoxRect = {
          round: 'r16',
          index: off16 + p * 2,
          x: colX(xL0, r16W),
          y: pairTops[p],
          w: r16W,
          h: h0,
          side,
        };
        const b1: BracketBoxRect = {
          round: 'r16',
          index: off16 + p * 2 + 1,
          x: colX(xL0, r16W),
          y: pairTops[p] + h0 + gIn,
          w: r16W,
          h: h0,
          side,
        };
        r16Boxes.push(b0, b1);
        boxes.push(b0, b1);
      }

      const qfBoxes: BracketBoxRect[] = [];
      for (let h = 0; h < 2; h++) {
        const srcTop = r16Boxes[h * 4];
        const srcBot = r16Boxes[h * 4 + 3];
        const midY = (srcTop.y + srcBot.y + srcBot.h) / 2;
        const gapQ = Math.max(4, Math.round(qfH * 0.22));
        const b0: BracketBoxRect = {
          round: 'qf',
          index: offQf + h * 2,
          x: colX(xL1, qfW),
          y: midY - gapQ / 2 - qfH,
          w: qfW,
          h: qfH,
          side,
        };
        const b1: BracketBoxRect = {
          round: 'qf',
          index: offQf + h * 2 + 1,
          x: colX(xL1, qfW),
          y: midY + gapQ / 2,
          w: qfW,
          h: qfH,
          side,
        };
        qfBoxes.push(b0, b1);
        boxes.push(b0, b1);

        for (let k = 0; k < 2; k++) {
          const srcA = r16Boxes[h * 4 + k * 2];
          const srcB = r16Boxes[h * 4 + k * 2 + 1];
          const dst = k === 0 ? b0 : b1;
          const xStart = innerEdge(srcA);
          const xEnd = outerEdge(dst);
          const xMid = (xStart + xEnd) / 2;
          const yA = srcA.y + srcA.h / 2;
          const yB = srcB.y + srcB.h / 2;
          const yD = dst.y + dst.h / 2;
          lines.push(
            { x1: xStart, y1: yA, x2: xMid, y2: yA },
            { x1: xStart, y1: yB, x2: xMid, y2: yB },
            { x1: xMid, y1: yA, x2: xMid, y2: yB },
            { x1: xMid, y1: yD, x2: xEnd, y2: yD }
          );
        }
      }

      const midWingY = (qfBoxes[0].y + qfBoxes[3].y + qfBoxes[3].h) / 2;
      const gapS = Math.max(5, Math.round(sfH * 0.2));
      const sfTop: BracketBoxRect = {
        round: 'sf',
        index: offSf,
        x: colX(xL2, sfW),
        y: midWingY - gapS / 2 - sfH,
        w: sfW,
        h: sfH,
        side,
      };
      const sfBot: BracketBoxRect = {
        round: 'sf',
        index: offSf + 1,
        x: colX(xL2, sfW),
        y: midWingY + gapS / 2,
        w: sfW,
        h: sfH,
        side,
      };
      boxes.push(sfTop, sfBot);

      const stemX = sfTop.x + sfTop.w / 2;
      const qf0A = qfBoxes[0];
      const qf0B = qfBoxes[1];
      const qf0Edge = innerEdge(qf0A);
      lines.push(
        { x1: qf0Edge, y1: qf0A.y + qf0A.h / 2, x2: stemX, y2: qf0A.y + qf0A.h / 2 },
        { x1: qf0Edge, y1: qf0B.y + qf0B.h / 2, x2: stemX, y2: qf0B.y + qf0B.h / 2 },
        { x1: stemX, y1: qf0A.y + qf0A.h / 2, x2: stemX, y2: sfTop.y }
      );

      const qf1A = qfBoxes[2];
      const qf1B = qfBoxes[3];
      const qf1Edge = innerEdge(qf1A);
      lines.push(
        { x1: qf1Edge, y1: qf1A.y + qf1A.h / 2, x2: stemX, y2: qf1A.y + qf1A.h / 2 },
        { x1: qf1Edge, y1: qf1B.y + qf1B.h / 2, x2: stemX, y2: qf1B.y + qf1B.h / 2 },
        { x1: stemX, y1: sfBot.y + sfBot.h, x2: stemX, y2: qf1B.y + qf1B.h / 2 }
      );
    };

    buildWing16(true);
    buildWing16(false);
  }

  // Center FINAL boxes (2 side-by-side prominent white-framed rectangles)
  const finalW = Math.round((isSquare ? 52 : 58) * sx);
  const finalH = Math.round((isSquare ? 34 : 38) * sx);
  const finalGap = Math.round(9 * sx);
  const finalLabelY = trophyRect.y + trophyRect.h + (isSquare ? 20 : 28);
  const finalBoxY = finalLabelY + (isSquare ? 16 : 20);

  boxes.push(
    {
      round: 'final',
      index: 0,
      x: logicalW / 2 - finalGap / 2 - finalW,
      y: finalBoxY,
      w: finalW,
      h: finalH,
      side: 'center',
    },
    {
      round: 'final',
      index: 1,
      x: logicalW / 2 + finalGap / 2,
      y: finalBoxY,
      w: finalW,
      h: finalH,
      side: 'center',
    }
  );

  // Center THIRD PLACE PLAY-OFF boxes
  const tpW = Math.round((isSquare ? 44 : 50) * sx);
  const tpH = Math.round((isSquare ? 29 : 33) * sx);
  const tpGap = Math.round(8 * sx);
  const tpLabelY = isStory
    ? logicalH * 0.61
    : isSquare
    ? logicalH * 0.66
    : logicalH * 0.59;
  const tpBoxY = tpLabelY + (isSquare ? 12 : 14);

  if (showThirdPlace) {
    boxes.push(
      {
        round: 'thirdPlace',
        index: 0,
        x: logicalW / 2 - tpGap / 2 - tpW,
        y: tpBoxY,
        w: tpW,
        h: tpH,
        side: 'center',
      },
      {
        round: 'thirdPlace',
        index: 1,
        x: logicalW / 2 + tpGap / 2,
        y: tpBoxY,
        w: tpW,
        h: tpH,
        side: 'center',
      }
    );
  }

  return {
    boxes,
    lines,
    trophyRect,
    finalLabelPos: {
      x: logicalW / 2,
      y: finalLabelY,
      fontSize: isStory ? 30 : isSquare ? 22 : 26,
    },
    thirdPlaceLabelPos: {
      x: logicalW / 2,
      y: tpLabelY,
      fontSize: isStory ? 12.5 : isSquare ? 9.5 : 11,
    },
    centerPitchY: logicalH * 0.72,
    centerPitchR: Math.round(86 * sx),
  };
}

/**
 * Rich sculpted metallic-gold championship trophy SVG data URI used in both
 * React live preview and Canvas 2D 4x export for pixel-identical fidelity.
 */
const GOLDEN_TROPHY_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 290" fill="none">
  <defs>
    <linearGradient id="goldBody" x1="25%" y1="5%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#FFF2A6"/>
      <stop offset="18%" stop-color="#F6C84C"/>
      <stop offset="42%" stop-color="#D7941D"/>
      <stop offset="68%" stop-color="#9A5F09"/>
      <stop offset="86%" stop-color="#F2C144"/>
      <stop offset="100%" stop-color="#7B4805"/>
    </linearGradient>
    <linearGradient id="goldBright" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFBE0"/>
      <stop offset="35%" stop-color="#FAD360"/>
      <stop offset="70%" stop-color="#C88212"/>
      <stop offset="100%" stop-color="#6B3D04"/>
    </linearGradient>
    <radialGradient id="globeShine" cx="38%" cy="32%" r="60%">
      <stop offset="0%" stop-color="#FFFBE4"/>
      <stop offset="28%" stop-color="#F8CE56"/>
      <stop offset="62%" stop-color="#C68114"/>
      <stop offset="100%" stop-color="#6A3C04"/>
    </radialGradient>
    <linearGradient id="malachite" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#0C4A28"/>
      <stop offset="35%" stop-color="#1E8248"/>
      <stop offset="65%" stop-color="#135D33"/>
      <stop offset="100%" stop-color="#08351C"/>
    </linearGradient>
    <linearGradient id="baseGold" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#8A5207"/>
      <stop offset="28%" stop-color="#F8D264"/>
      <stop offset="52%" stop-color="#FFF0A8"/>
      <stop offset="76%" stop-color="#C98314"/>
      <stop offset="100%" stop-color="#6E3E05"/>
    </linearGradient>
    <filter id="softShadow" x="-15%" y="-10%" width="130%" height="125%">
      <feDropShadow dx="0" dy="8" stdDeviation="6" flood-color="#031229" flood-opacity="0.52"/>
    </filter>
  </defs>
  <g filter="url(#softShadow)">
    <!-- Sculpted Globe Crown -->
    <circle cx="90" cy="64" r="44" fill="url(#globeShine)"/>
    <!-- Subtle Relief Continent Bands on Globe -->
    <path d="M62 42 C74 34, 96 36, 114 48 C102 52, 86 52, 70 49 Z" fill="#8C5308" opacity="0.34"/>
    <path d="M54 68 C68 58, 92 60, 122 72 C110 80, 82 82, 58 75 Z" fill="#7D4906" opacity="0.32"/>
    <path d="M72 28 C82 24, 98 25, 108 32 C98 34, 84 35, 72 28 Z" fill="#FFF7C2" opacity="0.55"/>
    <ellipse cx="75" cy="48" rx="13" ry="8" transform="rotate(-24 75 48)" fill="#FFFBE0" opacity="0.45"/>

    <!-- Rising Sculpted Wings & Figures Holding the Globe -->
    <path d="M46 66 C42 96, 62 122, 68 156 C71 175, 65 204, 54 232 L126 232 C115 204, 109 175, 112 156 C118 122, 138 96, 134 66 C125 84, 114 96, 102 103 C97 106, 94 114, 92 126 C90 114, 87 106, 82 103 C70 96, 59 84, 46 66 Z" fill="url(#goldBody)"/>

    <!-- Inner Sculpted Flow Ridges -->
    <path d="M54 84 C64 112, 76 132, 78 164 C80 186, 74 208, 66 230 L82 230 C87 204, 90 176, 88 150 C86 124, 72 104, 54 84 Z" fill="url(#goldBright)" opacity="0.72"/>
    <path d="M126 84 C116 112, 104 132, 102 164 C100 186, 106 208, 114 230 L98 230 C93 204, 90 176, 92 150 C94 124, 108 104, 126 84 Z" fill="#7D4907" opacity="0.42"/>
    <path d="M64 124 C78 136, 96 142, 114 124 C106 144, 98 156, 90 162 C82 156, 74 144, 64 124 Z" fill="#FFF2A8" opacity="0.45"/>
    <path d="M76 168 C86 176, 96 176, 104 168 C100 190, 96 208, 90 226 C84 208, 80 190, 76 168 Z" fill="#FFF3B0" opacity="0.34"/>

    <!-- Upper Gold Collar -->
    <path d="M52 228 Q90 222 128 228 L132 240 Q90 234 48 240 Z" fill="url(#baseGold)"/>
    <!-- Malachite Green Ring 1 -->
    <path d="M47 240 Q90 234 133 240 L136 252 Q90 246 44 252 Z" fill="url(#malachite)"/>
    <!-- Middle Gold Band -->
    <path d="M44 252 Q90 246 136 252 L139 264 Q90 258 41 264 Z" fill="url(#baseGold)"/>
    <!-- Malachite Green Ring 2 -->
    <path d="M41 264 Q90 258 139 264 L142 275 Q90 269 38 275 Z" fill="url(#malachite)"/>
    <!-- Bottom Gold Pedestal Rim -->
    <path d="M38 275 Q90 269 142 275 L144 282 Q90 278 36 282 Z" fill="url(#baseGold)"/>
  </g>
</svg>`;

export const GOLDEN_TROPHY_DATA_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  GOLDEN_TROPHY_SVG
)}`;
