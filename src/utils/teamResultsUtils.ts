import { MatchItem, PosterConfig } from '../types/poster';

export type TeamResultOutcome = 'W' | 'D' | 'L' | 'UPCOMING';

export interface FocusTeamInfo {
  id?: string;
  name: string;
  logo?: string;
}

export interface ResolvedMatchOutcome {
  outcome: TeamResultOutcome;
  focusSide: 'home' | 'away' | null;
  focusScore: number | null;
  opponentScore: number | null;
}

export interface TeamResultsSummary {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  form: Array<'W' | 'D' | 'L'>;
}

function normalizeTeamKey(name?: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveFocusTeam(config: PosterConfig): FocusTeamInfo {
  if (config.focusTeam && config.focusTeam.name.trim()) {
    return {
      id: config.focusTeam.id,
      name: config.focusTeam.name.trim(),
      logo: config.focusTeam.logo || config.leagueLogo,
    };
  }

  const counts = new Map<
    string,
    { id?: string; name: string; logo?: string; count: number }
  >();

  for (const m of config.matches) {
    const homeKey = m.homeTeamId ? `id:${m.homeTeamId}` : `n:${normalizeTeamKey(m.homeTeam)}`;
    if (normalizeTeamKey(m.homeTeam)) {
      const prev = counts.get(homeKey);
      counts.set(homeKey, {
        id: m.homeTeamId || prev?.id,
        name: prev?.name || m.homeTeam,
        logo: prev?.logo || m.homeCustomLogo,
        count: (prev?.count || 0) + 1,
      });
    }

    const awayKey = m.awayTeamId ? `id:${m.awayTeamId}` : `n:${normalizeTeamKey(m.awayTeam)}`;
    if (normalizeTeamKey(m.awayTeam)) {
      const prev = counts.get(awayKey);
      counts.set(awayKey, {
        id: m.awayTeamId || prev?.id,
        name: prev?.name || m.awayTeam,
        logo: prev?.logo || m.awayCustomLogo,
        count: (prev?.count || 0) + 1,
      });
    }
  }

  let best: { id?: string; name: string; logo?: string; count: number } | null = null;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) {
      best = entry;
    }
  }

  if (best && best.count >= 2) {
    return {
      id: best.id,
      name: best.name,
      logo: best.logo || config.leagueLogo,
    };
  }

  const first = config.matches[0];
  return {
    id: first?.homeTeamId,
    name: first?.homeTeam || config.tournamentTitle || '',
    logo: config.leagueLogo || first?.homeCustomLogo,
  };
}

export function resolveMatchOutcome(
  match: MatchItem,
  focusTeam: FocusTeamInfo
): ResolvedMatchOutcome {
  const focusNorm = normalizeTeamKey(focusTeam.name);
  const homeNorm = normalizeTeamKey(match.homeTeam);
  const awayNorm = normalizeTeamKey(match.awayTeam);
  const homeEnNorm = normalizeTeamKey(match.homeTeamEn);
  const awayEnNorm = normalizeTeamKey(match.awayTeamEn);

  let focusSide: 'home' | 'away' | null = null;

  if (focusTeam.id) {
    if (match.homeTeamId && match.homeTeamId === focusTeam.id) focusSide = 'home';
    else if (match.awayTeamId && match.awayTeamId === focusTeam.id) focusSide = 'away';
  }

  if (!focusSide && focusNorm) {
    if (homeNorm === focusNorm || (homeEnNorm && homeEnNorm === focusNorm)) {
      focusSide = 'home';
    } else if (awayNorm === focusNorm || (awayEnNorm && awayEnNorm === focusNorm)) {
      focusSide = 'away';
    } else if (
      homeNorm.includes(focusNorm) ||
      (focusNorm.length >= 4 && focusNorm.includes(homeNorm) && homeNorm.length >= 4)
    ) {
      focusSide = 'home';
    } else if (
      awayNorm.includes(focusNorm) ||
      (focusNorm.length >= 4 && focusNorm.includes(awayNorm) && awayNorm.length >= 4)
    ) {
      focusSide = 'away';
    }
  }

  if (!focusSide) {
    focusSide = 'home';
  }

  const hasScore =
    typeof match.homeScore === 'number' && typeof match.awayScore === 'number';
  if (!hasScore) {
    return {
      outcome: 'UPCOMING',
      focusSide,
      focusScore: null,
      opponentScore: null,
    };
  }

  const hs = match.homeScore as number;
  const as = match.awayScore as number;
  const focusScore = focusSide === 'home' ? hs : as;
  const opponentScore = focusSide === 'home' ? as : hs;

  let outcome: TeamResultOutcome = 'D';
  if (focusScore > opponentScore) outcome = 'W';
  else if (focusScore < opponentScore) outcome = 'L';

  return {
    outcome,
    focusSide,
    focusScore,
    opponentScore,
  };
}

export function computeTeamResultsSummary(
  matches: MatchItem[],
  focusTeam: FocusTeamInfo
): TeamResultsSummary {
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  const form: Array<'W' | 'D' | 'L'> = [];

  for (const m of matches) {
    const res = resolveMatchOutcome(m, focusTeam);
    if (res.outcome === 'UPCOMING') continue;
    if (res.outcome === 'W') wins += 1;
    else if (res.outcome === 'D') draws += 1;
    else if (res.outcome === 'L') losses += 1;
    goalsFor += res.focusScore ?? 0;
    goalsAgainst += res.opponentScore ?? 0;
    form.push(res.outcome);
  }

  return {
    played: wins + draws + losses,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    form,
  };
}

const MONTH_NAME_MAP: Array<[RegExp, number]> = [
  [/(?:^|[\s,.-])(jan(?:uary|vier|\.)?|يناير|جانفي|كانون\s*الثاني)(?=$|[\s,.-])/i, 1],
  [/(?:^|[\s,.-])(feb(?:ruary)?|f[eé]vr?(?:ier|\.)?|فبراير|فيفري|شباط)(?=$|[\s,.-])/i, 2],
  [/(?:^|[\s,.-])(mar(?:ch|s|\.)?|مارس|آذار|اذار)(?=$|[\s,.-])/i, 3],
  [/(?:^|[\s,.-])(apr(?:il|\.)?|avr(?:il|\.)?|أبريل|ابريل|إبريل|أفريل|افريل|نيسان)(?=$|[\s,.-])/i, 4],
  [/(?:^|[\s,.-])(may|mai|ماي|مايو|أيار|ايار)(?=$|[\s,.-])/i, 5],
  [/(?:^|[\s,.-])(jun(?:e|\.)?|juin|يونيو|جوان|حزيران)(?=$|[\s,.-])/i, 6],
  [/(?:^|[\s,.-])(jul(?:y|\.)?|juil(?:let|\.)?|يوليو|يوليوز|جويلية|تموز)(?=$|[\s,.-])/i, 7],
  [/(?:^|[\s,.-])(aug(?:ust|\.)?|ao[uû]t|أغسطس|اغسطس|غشت|أوت|اوت|آب|اب)(?=$|[\s,.-])/i, 8],
  [/(?:^|[\s,.-])(sep(?:t(?:ember|embre)?)?\.?|سبتمبر|شتنبر|أيلول|ايلول)(?=$|[\s,.-])/i, 9],
  [/(?:^|[\s,.-])(oct(?:ober|obre|\.)?|أكتوبر|اكتوبر|تشرين\s*الأول|تشرين\s*الاول)(?=$|[\s,.-])/i, 10],
  [/(?:^|[\s,.-])(nov(?:ember|embre|\.)?|نوفمبر|نونبر|تشرين\s*الثاني)(?=$|[\s,.-])/i, 11],
  [/(?:^|[\s,.-])(dec(?:ember|\.)?|d[eé]c(?:embre|\.)?|ديسمبر|دجنبر|كانون\s*الأول|كانون\s*الاول)(?=$|[\s,.-])/i, 12],
];

function toAsciiDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function formatDayMonthYearShort(day: number, month: number, year: number): string {
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const yy = String(Math.abs(year) % 100).padStart(2, '0');
  return `${dd}/${mm}/${yy}`;
}

function parseNumericDateText(raw: string): string | null {
  const s = toAsciiDigits(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoLike = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (isoLike) {
    const year = Number(isoLike[1]);
    const month = Number(isoLike[2]);
    const day = Number(isoLike[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return formatDayMonthYearShort(day, month, year);
    }
  }

  // DD/MM/YY or DD/MM/YYYY (also supports - or .)
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = dmy[3] ? Number(dmy[3]) : new Date().getFullYear();
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return formatDayMonthYearShort(day, month, year);
    }
  }

  return null;
}

function parseLocalizedDateText(raw: string): string | null {
  const s = toAsciiDigits(raw).trim();
  if (!s) return null;

  const numeric = parseNumericDateText(s);
  if (numeric) return numeric;

  let month: number | null = null;
  for (const [re, mNum] of MONTH_NAME_MAP) {
    if (re.test(s)) {
      month = mNum;
      break;
    }
  }
  if (!month) return null;

  const yearMatch = s.match(/\b(20\d{2})\b/);
  const year = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const withoutYear = yearMatch ? s.replace(yearMatch[0], ' ') : s;
  const dayMatch = withoutYear.match(/\b([1-9]|[12]\d|3[01])\b/);
  if (!dayMatch) return null;

  return formatDayMonthYearShort(Number(dayMatch[1]), month, year);
}

/**
 * Formats a match's date into a compact `DD/MM/YY` string (e.g. `14/12/26`)
 * for upcoming fixtures in the Team Results Pro poster template.
 */
export function formatShortMatchDate(
  match: Pick<MatchItem, 'kickoffIso' | 'matchDate'>,
  fallbackDateText?: string
): string {
  // 1. Respect explicit numeric date in match.matchDate (e.g., user typed "14/12/26")
  const explicitNumeric = parseNumericDateText(match.matchDate || '');
  if (explicitNumeric) return explicitNumeric;

  // 2. Use exact kickoffIso when available
  if (match.kickoffIso) {
    const dt = new Date(match.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      return formatDayMonthYearShort(dt.getDate(), dt.getMonth() + 1, dt.getFullYear());
    }
  }

  // 3. Parse localized Arabic / French / English text date in matchDate or fallbackDateText
  const fromMatchText = parseLocalizedDateText(match.matchDate || '');
  if (fromMatchText) return fromMatchText;

  const fromFallback = parseLocalizedDateText(fallbackDateText || '');
  if (fromFallback) return fromFallback;

  const raw = toAsciiDigits((match.matchDate || '').trim());
  if (raw && raw.length <= 10) return raw;

  const now = new Date();
  return formatDayMonthYearShort(now.getDate(), now.getMonth() + 1, now.getFullYear());
}

