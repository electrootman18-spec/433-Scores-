import {
  ExpectedLineupConfig,
  GoalApiSquadPlayer,
  LineupFontId,
  LineupFormationId,
  LineupPitchThemeId,
  LineupPlayerSlot,
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';

export function isLineupTemplate(template?: ThemeTemplateId | string): boolean {
  return (
    template === 'expected-lineup' ||
    template === 'official-lineup-blue' ||
    template === 'lineup-ucl-navy'
  );
}

export function extractLineupKickoffTime(
  lineup: ExpectedLineupConfig,
  fallbackMatchTime?: string
): string {
  const direct = (lineup.kickoffTime || '').trim();
  if (direct) return direct;
  const meta = lineup.matchMeta || '';
  const match = meta.match(/\b([0-2]?\d:[0-5]\d)\b/);
  if (match) return match[1];
  const fromMatch = (fallbackMatchTime || '').trim();
  if (fromMatch && /\d{1,2}:\d{2}/.test(fromMatch)) {
    const m2 = fromMatch.match(/([0-2]?\d:[0-5]\d)/);
    if (m2) return m2[1];
  }
  return '20:00';
}

export function getDefaultLineupHeadline(
  isOfficial: boolean,
  lang: 'ar' | 'fr' = 'ar'
): string {
  if (lang === 'fr') {
    return isOfficial ? 'COMPOSITION OFFICIELLE' : 'COMPOSITION PROBABLE';
  }
  return isOfficial ? 'التشكيلة الرسمية' : 'التشكيلة المتوقعة';
}

export function isGenericLineupHeadline(headline?: string): boolean {
  const trimmed = (headline || '').trim();
  if (!trimmed) return true;
  const upper = trimmed.toUpperCase();
  const genericSet = new Set([
    'التشكيلة المتوقعة',
    'التشكيلة الرسمية',
    'التشكيلة الأساسية',
    'تشكيلة الفريق',
    'COMPOSITION PROBABLE',
    'COMPOSITION OFFICIELLE',
    'COMPOSITION',
    'POSSIBLE LINE-UP',
    'OFFICIAL LINE-UP',
    'STARTING XI',
  ]);
  return genericSet.has(trimmed) || genericSet.has(upper);
}

export function isLineupOfficial(
  lineup?: ExpectedLineupConfig | null
): boolean {
  if (!lineup) return false;
  if (typeof lineup.isOfficial === 'boolean') {
    return lineup.isOfficial;
  }
  const source = (lineup.sourceLabel || '').trim();
  if (source) {
    const sourceLower = source.toLowerCase();
    if (
      source.includes('الرسمية') ||
      source.includes('المؤكدة') ||
      sourceLower.includes('officielle') ||
      sourceLower.includes('confirmée') ||
      sourceLower.includes('official')
    ) {
      return true;
    }
    if (
      source.includes('المتوقعة') ||
      source.includes('السابقة') ||
      source.includes('قائمة الفريق') ||
      sourceLower.includes('probable') ||
      sourceLower.includes('dernier') ||
      sourceLower.includes('effectif')
    ) {
      return false;
    }
  }
  const headline = (lineup.headline || '').trim();
  const headlineUpper = headline.toUpperCase();
  if (
    headline.includes('الرسمية') ||
    headlineUpper.includes('OFFICIELLE') ||
    headlineUpper.includes('OFFICIAL')
  ) {
    return true;
  }
  return false;
}

export function formatOfficialLineupBannerText(
  lineup: ExpectedLineupConfig,
  lang: 'ar' | 'fr' = 'ar'
): string {
  const headline = (lineup.headline || '').trim();
  const team = (lineup.teamName || '').trim();
  const isFr = lang === 'fr';
  const defaultHeadline = getDefaultLineupHeadline(
    isLineupOfficial(lineup),
    lang
  );
  const genericAr = [
    'التشكيلة المتوقعة',
    'التشكيلة الرسمية',
    'التشكيلة الأساسية',
    'تشكيلة الفريق',
  ];
  const genericFr = [
    'COMPOSITION PROBABLE',
    'COMPOSITION OFFICIELLE',
    'COMPOSITION',
    'POSSIBLE LINE-UP',
    'OFFICIAL LINE-UP',
  ];

  if (isFr) {
    const base = headline || defaultHeadline;
    if (team && genericFr.includes(base.toUpperCase())) {
      return `${base} · ${team}`;
    }
    return base;
  }

  const base = headline || defaultHeadline;
  if (team && genericAr.includes(base)) {
    // Natural Arabic grammar: "المنتخب المغربي" -> "للمنتخب المغربي", "برشلونة" -> "لـ برشلونة"
    const attached = team.startsWith('ال') ? `ل${team.slice(1)}` : `لـ ${team}`;
    return `${base} ${attached}`;
  }
  return base;
}

export interface BluePitchMetrics {
  topY: number;
  botY: number;
  topLeftX: number;
  topRightX: number;
  botLeftX: number;
  botRightX: number;
}

export function getBluePitchMetrics(
  logicalW: number,
  logicalH: number,
  aspect: '1:1' | '4:5' | '9:16'
): BluePitchMetrics {
  const isStory = aspect === '9:16';
  const isSquare = aspect === '1:1';
  const topY = isStory ? logicalH * 0.218 : isSquare ? logicalH * 0.242 : logicalH * 0.226;
  const botY = isStory ? logicalH * 0.942 : isSquare ? logicalH * 0.962 : logicalH * 0.958;
  const topInset = isSquare ? 0.118 : 0.112;
  const botOutset = isSquare ? 0.025 : 0.036;
  return {
    topY,
    botY,
    topLeftX: logicalW * topInset,
    topRightX: logicalW * (1 - topInset),
    botLeftX: -logicalW * botOutset,
    botRightX: logicalW * (1 + botOutset),
  };
}

/**
 * Projects normalized pitch coordinates (u: 0..1 left-right, v: 0..1 top-bottom)
 * onto the 3D perspective trapezoidal blue pitch.
 */
export function projectBluePitchPoint(
  u: number,
  v: number,
  m: BluePitchMetrics
): { x: number; y: number; scale: number } {
  const vc = Math.max(0, Math.min(1, v));
  const t = Math.pow(vc, 1.13);
  const y = m.topY + t * (m.botY - m.topY);
  const leftX = m.topLeftX + t * (m.botLeftX - m.topLeftX);
  const rightX = m.topRightX + t * (m.botRightX - m.topRightX);
  const x = leftX + u * (rightX - leftX);
  const scale = 0.87 + t * 0.19;
  return { x, y, scale };
}

/**
 * Converts formation slot coords (x: 0..100, y: 0..100) into normalized (u, v)
 * tuned specifically for the 3D perspective blue pitch so all 11 jerseys & yellow
 * nameplates align cleanly with penalty boxes and halfway line without overlap.
 */
export function mapSlotCoordsToBluePitchUV(coords: { x: number; y: number }): {
  u: number;
  v: number;
} {
  const u = Math.max(0.11, Math.min(0.89, 0.5 + ((coords.x - 50) / 100) * 1.04));
  const normY = Math.max(0, Math.min(1, (coords.y - 11) / 80));
  const v = Math.max(0.075, Math.min(0.91, 0.025 + Math.pow(normY, 0.92) * 0.9));
  return { u, v };
}

export interface UclNavyPitchMetrics {
  topY: number;
  botEdgeY: number;
  botCurveSag: number;
  topLeftX: number;
  topRightX: number;
  botLeftX: number;
  botRightX: number;
}

export function getUclNavyPitchMetrics(
  logicalW: number,
  logicalH: number,
  aspect: '1:1' | '4:5' | '9:16'
): UclNavyPitchMetrics {
  const isStory = aspect === '9:16';
  const isSquare = aspect === '1:1';
  const topY = isStory ? logicalH * 0.272 : isSquare ? logicalH * 0.298 : logicalH * 0.286;
  const botEdgeY = isStory ? logicalH * 0.882 : isSquare ? logicalH * 0.882 : logicalH * 0.884;
  const botCurveSag = isStory ? logicalH * 0.036 : isSquare ? logicalH * 0.044 : logicalH * 0.044;
  const topInset = isSquare ? 0.162 : 0.158;
  const botOutset = isSquare ? 0.055 : 0.068;
  return {
    topY,
    botEdgeY,
    botCurveSag,
    topLeftX: logicalW * topInset,
    topRightX: logicalW * (1 - topInset),
    botLeftX: -logicalW * botOutset,
    botRightX: logicalW * (1 + botOutset),
  };
}

/**
 * Projects normalized pitch coordinates (u: 0..1 left-right, v: 0..1 top-bottom)
 * onto the 3D perspective midnight-navy stadium pitch with a smooth curved bottom arc.
 */
export function projectUclNavyPitchPoint(
  u: number,
  v: number,
  m: UclNavyPitchMetrics
): { x: number; y: number; scale: number } {
  const vc = Math.max(0, Math.min(1, v));
  const t = Math.pow(vc, 1.04);
  const baseY = m.topY + t * (m.botEdgeY - m.topY);
  const archBow = 4 * u * (1 - u);
  const sag = Math.pow(vc, 2.35) * archBow * m.botCurveSag;
  const y = baseY + sag;
  const leftX = m.topLeftX + t * (m.botLeftX - m.topLeftX);
  const rightX = m.topRightX + t * (m.botRightX - m.topRightX);
  const x = leftX + u * (rightX - leftX);
  const scale = 0.9 + t * 0.12;
  return { x, y, scale };
}

/**
 * Maps formation slot coords (x: 0..100, y: 0..100) into normalized (u, v)
 * tuned for the UCL Night Stadium pitch so all 11 open-top player busts & gold names
 * sit cleanly across forward, midfield, defense, and GK zones with zero overlap.
 */
export function mapSlotCoordsToUclNavyUV(coords: { x: number; y: number }): {
  u: number;
  v: number;
} {
  const u = Math.max(0.11, Math.min(0.89, 0.5 + ((coords.x - 50) / 100) * 1.1));
  const normY = Math.max(0, Math.min(1, (coords.y - 14) / 75));
  const v = Math.max(0.02, Math.min(0.925, 0.02 + normY * 0.905));
  return { u, v };
}

export function inferLineupFlagId(teamName?: string): import('../types/poster').TeamFlagId | null {
  const s = (teamName || '').trim().toLowerCase();
  if (!s) return null;
  if (s.includes('المغرب') || s.includes('المغربي') || s.includes('morocco') || s.includes('maroc')) {
    return 'morocco';
  }
  if (s.includes('النيجر') || s.includes('niger')) {
    return 'niger';
  }
  if (s.includes('الجزائر') || s.includes('algeria') || s.includes('algérie') || s.includes('algerie')) {
    return 'algeria';
  }
  if (s.includes('مصر') || s.includes('egypt') || s.includes('égypte') || s.includes('egypte')) {
    return 'egypt';
  }
  if (s.includes('تونس') || s.includes('tunisia') || s.includes('tunisie')) {
    return 'tunisia';
  }
  if (s.includes('السنغال') || s.includes('senegal') || s.includes('sénégal')) {
    return 'senegal';
  }
  if (s.includes('نيجيريا') || s.includes('nigeria') || s.includes('nigéria')) {
    return 'nigeria';
  }
  if (s.includes('ساحل العاج') || s.includes('كوت ديفوار') || s.includes('ivory') || s.includes('ivoire')) {
    return 'ivory-coast';
  }
  if (s.includes('الكاميرون') || s.includes('cameroon') || s.includes('cameroun')) {
    return 'cameroon';
  }
  if (s.includes('فرنسا') || s.includes('france')) {
    return 'france';
  }
  if (s.includes('إسبانيا') || s.includes('اسبانيا') || s.includes('spain') || s.includes('espagne')) {
    return 'spain';
  }
  if (s.includes('توجو') || s.includes('توغو') || s.includes('togo')) {
    return 'togo';
  }
  return null;
}

export function deriveJerseyTrimColor(kitHex: string, customTrim?: string): string {
  if (customTrim && /^#[0-9a-fA-F]{6}$/.test(customTrim.trim())) {
    return customTrim.trim();
  }
  const clean = kitHex.replace('#', '').toLowerCase();
  if (clean === 'dc2626' || clean === 'd6151c' || clean === 'c8102e' || clean === 'b91c1c') {
    return '#0A6E38'; // Classic crimson + emerald collar/cuffs
  }
  if (clean === 'ffffff') return '#1E3A8A';
  if (clean === '0b63f6' || clean === '1d4ed8') return '#072A7A';
  if (clean === '16a34a') return '#FFFFFF';
  if (clean === 'facc15') return '#111827';
  if (clean === '111827') return '#FACC15';
  return '#0F172A';
}

export interface FormationSlotCoord {
  x: number; // 0..100 (% from left inside pitch)
  y: number; // 0..100 (% from top inside pitch; GK is near bottom ~88)
  positionCode: string;
}

export interface LineupFormationDefinition {
  id: LineupFormationId;
  label: string;
  slots: FormationSlotCoord[]; // Always 11 items (index 0 = GK)
}

export const LINEUP_FORMATIONS: Record<LineupFormationId, LineupFormationDefinition> = {
  '4-3-3': {
    id: '4-3-3',
    label: '4-3-3',
    slots: [
      { x: 50, y: 88, positionCode: 'GK' },
      { x: 16, y: 69, positionCode: 'LB' },
      { x: 38, y: 71, positionCode: 'CB' },
      { x: 62, y: 71, positionCode: 'CB' },
      { x: 84, y: 69, positionCode: 'RB' },
      { x: 25, y: 44, positionCode: 'CM' },
      { x: 50, y: 50, positionCode: 'CDM' },
      { x: 75, y: 44, positionCode: 'CM' },
      { x: 19, y: 20, positionCode: 'LW' },
      { x: 50, y: 15, positionCode: 'ST' },
      { x: 81, y: 20, positionCode: 'RW' },
    ],
  },
  '4-2-3-1': {
    id: '4-2-3-1',
    label: '4-2-3-1',
    slots: [
      { x: 50, y: 89, positionCode: 'GK' },
      { x: 15, y: 71, positionCode: 'LB' },
      { x: 38, y: 73, positionCode: 'CB' },
      { x: 62, y: 73, positionCode: 'CB' },
      { x: 85, y: 71, positionCode: 'RB' },
      { x: 36, y: 53, positionCode: 'CDM' },
      { x: 64, y: 53, positionCode: 'CDM' },
      { x: 18, y: 34, positionCode: 'LW' },
      { x: 50, y: 34, positionCode: 'CAM' },
      { x: 82, y: 34, positionCode: 'RW' },
      { x: 50, y: 14, positionCode: 'ST' },
    ],
  },
  '4-4-2': {
    id: '4-4-2',
    label: '4-4-2',
    slots: [
      { x: 50, y: 88, positionCode: 'GK' },
      { x: 15, y: 69, positionCode: 'LB' },
      { x: 38, y: 71, positionCode: 'CB' },
      { x: 62, y: 71, positionCode: 'CB' },
      { x: 85, y: 69, positionCode: 'RB' },
      { x: 15, y: 44, positionCode: 'LM' },
      { x: 38, y: 47, positionCode: 'CM' },
      { x: 62, y: 47, positionCode: 'CM' },
      { x: 85, y: 44, positionCode: 'RM' },
      { x: 36, y: 18, positionCode: 'ST' },
      { x: 64, y: 18, positionCode: 'ST' },
    ],
  },
  '3-5-2': {
    id: '3-5-2',
    label: '3-5-2',
    slots: [
      { x: 50, y: 89, positionCode: 'GK' },
      { x: 25, y: 71, positionCode: 'CB' },
      { x: 50, y: 73, positionCode: 'CB' },
      { x: 75, y: 71, positionCode: 'CB' },
      { x: 13, y: 47, positionCode: 'LWB' },
      { x: 33, y: 50, positionCode: 'CM' },
      { x: 50, y: 39, positionCode: 'CAM' },
      { x: 67, y: 50, positionCode: 'CM' },
      { x: 87, y: 47, positionCode: 'RWB' },
      { x: 36, y: 17, positionCode: 'ST' },
      { x: 64, y: 17, positionCode: 'ST' },
    ],
  },
  '3-4-3': {
    id: '3-4-3',
    label: '3-4-3',
    slots: [
      { x: 50, y: 88, positionCode: 'GK' },
      { x: 24, y: 70, positionCode: 'CB' },
      { x: 50, y: 72, positionCode: 'CB' },
      { x: 76, y: 70, positionCode: 'CB' },
      { x: 15, y: 46, positionCode: 'LM' },
      { x: 38, y: 49, positionCode: 'CM' },
      { x: 62, y: 49, positionCode: 'CM' },
      { x: 85, y: 46, positionCode: 'RM' },
      { x: 20, y: 20, positionCode: 'LW' },
      { x: 50, y: 15, positionCode: 'ST' },
      { x: 80, y: 20, positionCode: 'RW' },
    ],
  },
  '5-3-2': {
    id: '5-3-2',
    label: '5-3-2',
    slots: [
      { x: 50, y: 89, positionCode: 'GK' },
      { x: 12, y: 65, positionCode: 'LWB' },
      { x: 31, y: 72, positionCode: 'CB' },
      { x: 50, y: 74, positionCode: 'CB' },
      { x: 69, y: 72, positionCode: 'CB' },
      { x: 88, y: 65, positionCode: 'RWB' },
      { x: 27, y: 45, positionCode: 'CM' },
      { x: 50, y: 48, positionCode: 'CM' },
      { x: 73, y: 45, positionCode: 'CM' },
      { x: 36, y: 18, positionCode: 'ST' },
      { x: 64, y: 18, positionCode: 'ST' },
    ],
  },
  '4-1-4-1': {
    id: '4-1-4-1',
    label: '4-1-4-1',
    slots: [
      { x: 50, y: 89, positionCode: 'GK' },
      { x: 15, y: 72, positionCode: 'LB' },
      { x: 38, y: 74, positionCode: 'CB' },
      { x: 62, y: 74, positionCode: 'CB' },
      { x: 85, y: 72, positionCode: 'RB' },
      { x: 50, y: 56, positionCode: 'CDM' },
      { x: 15, y: 37, positionCode: 'LM' },
      { x: 38, y: 39, positionCode: 'CM' },
      { x: 62, y: 39, positionCode: 'CM' },
      { x: 85, y: 37, positionCode: 'RM' },
      { x: 50, y: 15, positionCode: 'ST' },
    ],
  },
  '4-3-1-2': {
    id: '4-3-1-2',
    label: '4-3-1-2',
    slots: [
      { x: 50, y: 89, positionCode: 'GK' },
      { x: 15, y: 71, positionCode: 'LB' },
      { x: 38, y: 73, positionCode: 'CB' },
      { x: 62, y: 73, positionCode: 'CB' },
      { x: 85, y: 71, positionCode: 'RB' },
      { x: 26, y: 52, positionCode: 'CM' },
      { x: 50, y: 55, positionCode: 'CDM' },
      { x: 74, y: 52, positionCode: 'CM' },
      { x: 50, y: 34, positionCode: 'CAM' },
      { x: 35, y: 16, positionCode: 'ST' },
      { x: 65, y: 16, positionCode: 'ST' },
    ],
  },
};

export const FORMATION_LIST: LineupFormationId[] = [
  '4-3-3',
  '4-2-3-1',
  '4-4-2',
  '3-5-2',
  '3-4-3',
  '5-3-2',
  '4-1-4-1',
  '4-3-1-2',
];

export interface LineupFontDefinition {
  id: LineupFontId;
  nameAr: string;
  nameFr: string;
  sampleAr: string;
  cssFamily: string;
  canvasFamily: string;
  googleFamilyName: string;
}

export const LINEUP_FONTS: LineupFontDefinition[] = [
  {
    id: 'cairo',
    nameAr: 'القاهرة',
    nameFr: 'Cairo',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"Cairo", sans-serif',
    canvasFamily: '"Cairo", sans-serif',
    googleFamilyName: 'Cairo',
  },
  {
    id: 'changa',
    nameAr: 'تشانغا رياضي',
    nameFr: 'Changa Sport',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"Changa", "Cairo", sans-serif',
    canvasFamily: '"Changa", "Cairo", sans-serif',
    googleFamilyName: 'Changa',
  },
  {
    id: 'tajawal',
    nameAr: 'تجوال عصري',
    nameFr: 'Tajawal',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"Tajawal", "Cairo", sans-serif',
    canvasFamily: '"Tajawal", "Cairo", sans-serif',
    googleFamilyName: 'Tajawal',
  },
  {
    id: 'almarai',
    nameAr: 'المراعي قوي',
    nameFr: 'Almarai Bold',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"Almarai", "Cairo", sans-serif',
    canvasFamily: '"Almarai", "Cairo", sans-serif',
    googleFamilyName: 'Almarai',
  },
  {
    id: 'ibm-plex',
    nameAr: 'آي بي إم',
    nameFr: 'IBM Plex',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"IBM Plex Sans Arabic", "Cairo", sans-serif',
    canvasFamily: '"IBM Plex Sans Arabic", "Cairo", sans-serif',
    googleFamilyName: 'IBM Plex Sans Arabic',
  },
  {
    id: 'readex',
    nameAr: 'ريدكس أنيق',
    nameFr: 'Readex Pro',
    sampleAr: 'التشكيلة المتوقعة',
    cssFamily: '"Readex Pro", "Cairo", sans-serif',
    canvasFamily: '"Readex Pro", "Cairo", sans-serif',
    googleFamilyName: 'Readex Pro',
  },
];

export function getLineupFontDef(fontId?: LineupFontId): LineupFontDefinition {
  return LINEUP_FONTS.find((f) => f.id === fontId) || LINEUP_FONTS[0];
}

export interface LineupPitchTheme {
  id: LineupPitchThemeId;
  labelAr: string;
  labelFr: string;
  swatch: string;
  outerBgTop: string;
  outerBgMid: string;
  outerBgBottom: string;
  pitchDark: string;
  pitchLight: string;
  pitchBorder: string;
  pitchLine: string;
  accent: string;
  accentText: string;
  namePlateBg: string;
  namePlateBorder: string;
  namePlateText: string;
  ringColor: string;
}

export const LINEUP_PITCH_THEMES: Record<LineupPitchThemeId, LineupPitchTheme> = {
  'emerald-classic': {
    id: 'emerald-classic',
    labelAr: 'أخضر كلاسيكي',
    labelFr: 'Gazon Classique',
    swatch: '#15803D',
    outerBgTop: '#051A10',
    outerBgMid: '#072416',
    outerBgBottom: '#03110B',
    pitchDark: '#0D562A',
    pitchLight: '#126834',
    pitchBorder: 'rgba(255, 255, 255, 0.34)',
    pitchLine: 'rgba(255, 255, 255, 0.28)',
    accent: '#FACC15',
    accentText: '#090A0D',
    namePlateBg: 'rgba(4, 15, 10, 0.90)',
    namePlateBorder: 'rgba(250, 204, 21, 0.55)',
    namePlateText: '#FFFFFF',
    ringColor: '#FACC15',
  },
  'midnight-pitch': {
    id: 'midnight-pitch',
    labelAr: 'ليلي زمردي',
    labelFr: 'Nuit Émeraude',
    swatch: '#047857',
    outerBgTop: '#030E12',
    outerBgMid: '#061B21',
    outerBgBottom: '#02080B',
    pitchDark: '#06322B',
    pitchLight: '#094138',
    pitchBorder: 'rgba(52, 211, 153, 0.42)',
    pitchLine: 'rgba(110, 231, 183, 0.24)',
    accent: '#34D399',
    accentText: '#02140F',
    namePlateBg: 'rgba(3, 14, 18, 0.92)',
    namePlateBorder: 'rgba(52, 211, 153, 0.55)',
    namePlateText: '#F8FAFC',
    ringColor: '#34D399',
  },
  'obsidian-gold': {
    id: 'obsidian-gold',
    labelAr: 'أسود وذهبي',
    labelFr: 'Noir & Or',
    swatch: '#EAB308',
    outerBgTop: '#09090B',
    outerBgMid: '#121110',
    outerBgBottom: '#050506',
    pitchDark: '#141416',
    pitchLight: '#1B1A1E',
    pitchBorder: 'rgba(250, 204, 21, 0.44)',
    pitchLine: 'rgba(250, 204, 21, 0.22)',
    accent: '#FACC15',
    accentText: '#09090B',
    namePlateBg: 'rgba(9, 9, 11, 0.92)',
    namePlateBorder: 'rgba(250, 204, 21, 0.65)',
    namePlateText: '#FFFFFF',
    ringColor: '#FACC15',
  },
  'royal-navy': {
    id: 'royal-navy',
    labelAr: 'كحلي ملكي',
    labelFr: 'Bleu Royal',
    swatch: '#0284C7',
    outerBgTop: '#031029',
    outerBgMid: '#061C47',
    outerBgBottom: '#020918',
    pitchDark: '#0A2959',
    pitchLight: '#0E346E',
    pitchBorder: 'rgba(56, 189, 248, 0.42)',
    pitchLine: 'rgba(125, 211, 252, 0.24)',
    accent: '#38BDF8',
    accentText: '#021324',
    namePlateBg: 'rgba(3, 12, 30, 0.92)',
    namePlateBorder: 'rgba(56, 189, 248, 0.58)',
    namePlateText: '#FFFFFF',
    ringColor: '#38BDF8',
  },
};

export const PITCH_THEME_LIST: LineupPitchTheme[] = [
  LINEUP_PITCH_THEMES['emerald-classic'],
  LINEUP_PITCH_THEMES['midnight-pitch'],
  LINEUP_PITCH_THEMES['obsidian-gold'],
  LINEUP_PITCH_THEMES['royal-navy'],
];

export const JERSEY_COLOR_PRESETS = [
  '#DC2626', // Red
  '#FFFFFF', // White
  '#1D4ED8', // Royal Blue
  '#16A34A', // Green
  '#FACC15', // Yellow
  '#111827', // Black
  '#7C3AED', // Purple
  '#0EA5E9', // Sky Blue
  '#EA580C', // Orange
];

export function normalizeFormationId(raw?: string): LineupFormationId {
  if (!raw) return '4-3-3';
  const cleaned = raw.replace(/\s+/g, '').replace(/[^0-9-]/g, '');
  if (cleaned in LINEUP_FORMATIONS) {
    return cleaned as LineupFormationId;
  }
  if (cleaned.startsWith('4-2-3')) return '4-2-3-1';
  if (cleaned.startsWith('4-4')) return '4-4-2';
  if (cleaned.startsWith('3-5')) return '3-5-2';
  if (cleaned.startsWith('3-4')) return '3-4-3';
  if (cleaned.startsWith('5-3') || cleaned.startsWith('5-4')) return '5-3-2';
  if (cleaned.startsWith('4-1-4')) return '4-1-4-1';
  if (cleaned.startsWith('4-3-1')) return '4-3-1-2';
  return '4-3-3';
}

export const DEFAULT_SAMPLE_LINEUP_RATINGS: string[] = [
  '7.4',
  '7.1',
  '7.6',
  '7.3',
  '8.2',
  '7.5',
  '7.8',
  '7.4',
  '7.9',
  '7.7',
  '8.6',
];

export function parsePlayerRating(raw?: string): number | null {
  if (!raw) return null;
  const normalized = String(raw)
    .trim()
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,]/g, '.')
    .replace(/[^0-9.]/g, '');
  if (!normalized) return null;
  const val = Number.parseFloat(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.max(0, Math.min(10, val));
}

export function formatPlayerRating(raw?: string): string {
  const num = parsePlayerRating(raw);
  if (num === null) return '';
  if (num >= 10) return '10';
  return num.toFixed(1);
}

export function getTopLineupRating(players: LineupPlayerSlot[]): number | null {
  let top: number | null = null;
  for (const p of players) {
    const val = parsePlayerRating(p.rating);
    if (val !== null && (top === null || val > top)) {
      top = val;
    }
  }
  return top;
}

export function getPlayerRatingBadgeStyle(
  raw?: string,
  topRating?: number | null
): {
  label: string;
  bg: string;
  text: string;
  border: string;
  isStar: boolean;
} | null {
  const val = parsePlayerRating(raw);
  if (val === null) return null;
  const label = formatPlayerRating(raw);
  const isStar =
    topRating !== null &&
    topRating !== undefined &&
    val >= 7.5 &&
    Math.abs(val - topRating) < 0.001;

  if (isStar || val >= 9.0) {
    return {
      label,
      bg: '#1D8CF8',
      text: '#FFFFFF',
      border: '#FACC15',
      isStar: true,
    };
  }
  if (val >= 7.0) {
    return {
      label,
      bg: '#16A34A',
      text: '#FFFFFF',
      border: '#090A0D',
      isStar: false,
    };
  }
  if (val >= 6.0) {
    return {
      label,
      bg: '#F59E0B',
      text: '#090A0D',
      border: '#090A0D',
      isStar: false,
    };
  }
  return {
    label,
    bg: '#DC2626',
    text: '#FFFFFF',
    border: '#090A0D',
    isStar: false,
  };
}

export function applyFormationToPlayers(
  players: LineupPlayerSlot[],
  formation: LineupFormationId
): LineupPlayerSlot[] {
  const def = LINEUP_FORMATIONS[formation] || LINEUP_FORMATIONS['4-3-3'];
  return def.slots.map((slot, idx) => {
    const existing = players[idx];
    return {
      id: existing?.id || `slot-${idx + 1}`,
      name: existing?.name ?? `لاعب ${idx + 1}`,
      number: existing?.number ?? String(idx + 1),
      positionCode: slot.positionCode,
      photoUrl: existing?.photoUrl,
      isCaptain: existing?.isCaptain,
      rating: existing?.rating,
      x: undefined,
      y: undefined,
    };
  });
}

export function createDefaultExpectedLineup(lang: 'ar' | 'fr' = 'ar'): ExpectedLineupConfig {
  const isFr = lang === 'fr';
  const defaultPlayers: Array<{ name: string; nameFr: string; number: string; isCaptain?: boolean }> = [
    { name: 'ياسين بونو', nameFr: 'Y. Bounou', number: '1' },
    { name: 'يحيى عطية الله', nameFr: 'Y. Attiat-Allah', number: '25' },
    { name: 'نايف أكرد', nameFr: 'N. Aguerd', number: '5' },
    { name: 'نصير مزراوي', nameFr: 'N. Mazraoui', number: '3' },
    { name: 'أشرف حكيمي', nameFr: 'A. Hakimi', number: '2', isCaptain: true },
    { name: 'بلال الخنوس', nameFr: 'B. El Khannouss', number: '23' },
    { name: 'سفيان أمرابط', nameFr: 'S. Amrabat', number: '4' },
    { name: 'عز الدين أوناحي', nameFr: 'A. Ounahi', number: '8' },
    { name: 'عبد الصمد الزلزولي', nameFr: 'A. Ezzalzouli', number: '16' },
    { name: 'يوسف النصيري', nameFr: 'Y. En-Nesyri', number: '19' },
    { name: 'براهيم دياز', nameFr: 'B. Díaz', number: '10' },
  ];

  const formation: LineupFormationId = '4-3-3';
  const slots = LINEUP_FORMATIONS[formation].slots;

  return {
    headline: getDefaultLineupHeadline(false, lang),
    subHeadline: isFr ? 'Match International' : 'مباراة اليوم',
    teamName: isFr ? 'Maroc' : 'المنتخب المغربي',
    teamNameEn: 'Morocco',
    coachName: isFr ? 'Walid Regragui' : 'وليد الركراكي',
    formation,
    fontFamily: 'cairo',
    pitchTheme: 'emerald-classic',
    jerseyColor: '#DC2626',
    gkJerseyColor: '#FACC15',
    showNumbers: true,
    showPositions: false,
    showCoach: true,
    isOfficial: false,
    players: slots.map((slot, idx) => ({
      id: `lineup-p-${idx + 1}`,
      name: isFr ? defaultPlayers[idx].nameFr : defaultPlayers[idx].name,
      number: defaultPlayers[idx].number,
      positionCode: slot.positionCode,
      isCaptain: defaultPlayers[idx].isCaptain,
    })),
  };
}

export function resolveExpectedLineup(config: PosterConfig): ExpectedLineupConfig {
  const lang = config.lang || 'ar';
  const rawDefault = createDefaultExpectedLineup(lang);
  const base =
    config.expectedLineup ||
    (config.template === 'official-lineup-blue'
      ? {
          ...rawDefault,
          headline: getDefaultLineupHeadline(false, lang),
          isOfficial: false,
          opponentName: lang === 'fr' ? 'Niger' : 'النيجر',
          kickoffTime: '20:00',
          jerseyColor: '#D6151C',
          jerseyTrimColor: '#0A6E38',
          gkJerseyColor: '#0B63F6',
          playerDisplayMode: 'photos' as const,
        }
      : config.template === 'lineup-ucl-navy'
      ? {
          ...rawDefault,
          headline: getDefaultLineupHeadline(false, lang),
          isOfficial: false,
          opponentName: lang === 'fr' ? 'Adversaire' : 'المنافس',
          kickoffTime: '20:00',
          jerseyColor: '#B91C1C',
          jerseyTrimColor: '#1D4ED8',
          gkJerseyColor: '#16A34A',
          playerDisplayMode: 'photos' as const,
        }
      : rawDefault);
  const formation = base.formation in LINEUP_FORMATIONS ? base.formation : '4-3-3';
  const def = LINEUP_FORMATIONS[formation];
  const normalizedPlayers: LineupPlayerSlot[] = def.slots.map((slot, idx) => {
    const p = base.players[idx];
    return {
      id: p?.id || `lineup-p-${idx + 1}`,
      name: p?.name ?? '',
      number: p?.number ?? String(idx + 1),
      positionCode: p?.positionCode || slot.positionCode,
      photoUrl: p?.photoUrl,
      isCaptain: Boolean(p?.isCaptain),
      rating: p?.rating,
      x: typeof p?.x === 'number' ? p.x : undefined,
      y: typeof p?.y === 'number' ? p.y : undefined,
    };
  });

  return {
    ...base,
    showNumbers: base.showNumbers ?? true,
    showRatings: Boolean(base.showRatings),
    formation,
    players: normalizedPlayers,
  };
}

export function getSlotCoords(
  player: LineupPlayerSlot,
  index: number,
  formation: LineupFormationId
): { x: number; y: number } {
  const def = LINEUP_FORMATIONS[formation] || LINEUP_FORMATIONS['4-3-3'];
  const fallback = def.slots[index] || { x: 50, y: 50 };
  return {
    x: typeof player.x === 'number' ? Math.max(9, Math.min(91, player.x)) : fallback.x,
    y: typeof player.y === 'number' ? Math.max(9, Math.min(92, player.y)) : fallback.y,
  };
}

function classifyPositionBucket(pos?: string): 'GK' | 'DEF' | 'MID' | 'FWD' {
  const s = (pos || '').toLowerCase();
  if (s.includes('حارس') || s.includes('goal') || s === 'gk' || s.includes('gardien')) {
    return 'GK';
  }
  if (
    s.includes('مدافع') ||
    s.includes('دفاع') ||
    s.includes('def') ||
    s.includes('back') ||
    s === 'cb' ||
    s === 'rb' ||
    s === 'lb' ||
    s === 'rwb' ||
    s === 'lwb'
  ) {
    return 'DEF';
  }
  if (
    s.includes('مهاجم') ||
    s.includes('هجوم') ||
    s.includes('att') ||
    s.includes('forw') ||
    s.includes('strik') ||
    s.includes('wing') ||
    s === 'st' ||
    s === 'cf' ||
    s === 'rw' ||
    s === 'lw'
  ) {
    return 'FWD';
  }
  return 'MID';
}

export function buildLineupPlayersFromSquad(
  squad: GoalApiSquadPlayer[],
  formation: LineupFormationId = '4-3-3',
  lang: 'ar' | 'fr' = 'ar'
): LineupPlayerSlot[] {
  const def = LINEUP_FORMATIONS[formation] || LINEUP_FORMATIONS['4-3-3'];
  const usedIds = new Set<string>();

  const buckets: Record<'GK' | 'DEF' | 'MID' | 'FWD', GoalApiSquadPlayer[]> = {
    GK: [],
    DEF: [],
    MID: [],
    FWD: [],
  };

  for (const p of squad) {
    if (!p?.name?.trim()) continue;
    buckets[classifyPositionBucket(p.positionAr)].push(p);
  }

  // Prefer players with photos and jersey numbers first within each role
  const scorePlayer = (p: GoalApiSquadPlayer) =>
    (p.photo ? 2 : 0) + (p.number ? 1 : 0);
  (Object.keys(buckets) as Array<'GK' | 'DEF' | 'MID' | 'FWD'>).forEach((k) => {
    buckets[k].sort((a, b) => scorePlayer(b) - scorePlayer(a));
  });

  const pickFrom = (bucket: 'GK' | 'DEF' | 'MID' | 'FWD'): GoalApiSquadPlayer | undefined => {
    const found = buckets[bucket].find((p) => !usedIds.has(p.id));
    if (found) {
      usedIds.add(found.id);
      return found;
    }
    const fallback = squad.find((p) => p?.name?.trim() && !usedIds.has(p.id));
    if (fallback) {
      usedIds.add(fallback.id);
      return fallback;
    }
    return undefined;
  };

  const toProxyPhoto = (raw?: string) => {
    if (!raw) return undefined;
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      return `/api/image-proxy?url=${encodeURIComponent(raw)}`;
    }
    return raw;
  };

  return def.slots.map((slot, idx) => {
    const desiredBucket: 'GK' | 'DEF' | 'MID' | 'FWD' =
      idx === 0
        ? 'GK'
        : slot.positionCode.includes('B')
        ? 'DEF'
        : slot.positionCode === 'ST' ||
          slot.positionCode === 'RW' ||
          slot.positionCode === 'LW'
        ? 'FWD'
        : 'MID';
    const picked = pickFrom(desiredBucket);
    return {
      id: picked?.id || `lineup-p-${idx + 1}`,
      name: picked?.name || `${lang === 'fr' ? 'Joueur' : 'لاعب'} ${idx + 1}`,
      number: picked?.number || String(idx + 1),
      positionCode: slot.positionCode,
      photoUrl: toProxyPhoto(picked?.photo),
      isCaptain: false,
    };
  });
}
