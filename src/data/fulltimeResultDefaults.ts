import {
  FulltimeResultConfig,
  GoalApiMatchEvent,
  MatchItem,
  PosterConfig,
  ResultEventKind,
  ResultScorerItem,
  TeamFlagId,
} from '../types/poster';

export const DEFAULT_FULLTIME_RESULT_PHOTO =
  '/assets/aistudio/FB_IMG_1795358210465_b325253a.jpg';

export const DEFAULT_FULLTIME_COMPETITION_LOGO =
  'https://assets.football-logos.cc/logos/700x700/caf.c5ecdf63.png';

export function deriveCompetitionShortCode(
  leagueName?: string,
  leagueBadgeText?: string
): string {
  const badge = (leagueBadgeText || '').trim();
  if (badge && badge.length <= 12) return badge.toUpperCase();

  const raw = (leagueName || '').toLowerCase();
  if (!raw) return 'CAF';
  if (raw.includes('أمم أفريقيا') || raw.includes('afcon') || raw.includes('can ')) {
    return 'CAF';
  }
  if (raw.includes('أبطال أفريقيا') || raw.includes('caf') || raw.includes('الكونفدرالية')) {
    return 'CAF';
  }
  if (raw.includes('أبطال أوروبا') || raw.includes('champions league')) return 'UCL';
  if (raw.includes('الدوري الأوروبي') || raw.includes('europa league')) return 'UEL';
  if (raw.includes('كأس العالم') || raw.includes('world cup')) return 'WC';
  if (raw.includes('الإنجليزي') || raw.includes('premier league')) return 'EPL';
  if (raw.includes('الإسباني') || raw.includes('la liga') || raw.includes('laliga')) {
    return 'LIGA';
  }
  if (raw.includes('الإيطالي') || raw.includes('serie a')) return 'SERIE A';
  if (raw.includes('الألماني') || raw.includes('bundesliga')) return 'BL';
  if (raw.includes('الفرنسي') || raw.includes('ligue 1')) return 'L1';
  if (raw.includes('المغربي') || raw.includes('البطولة') || raw.includes('botola')) {
    return 'BOTOLA';
  }
  if (raw.includes('السعودي') || raw.includes('روشن') || raw.includes('saudi')) {
    return 'RSL';
  }
  return (leagueName || 'FT').trim().slice(0, 14);
}

export function createDefaultFulltimeResult(
  lang: 'ar' | 'fr' = 'ar'
): FulltimeResultConfig {
  const isFr = lang === 'fr';
  return {
    competitionLabel: 'CAF',
    competitionLogo: DEFAULT_FULLTIME_COMPETITION_LOGO,
    backgroundImageUrl: undefined,
    backgroundScale: 1,
    backgroundOffsetX: 0,
    backgroundOffsetY: 0,
    scrimIntensity: 84,
    homeTeamName: isFr ? 'Maroc' : 'المغرب',
    homeFlag: 'morocco',
    homeScore: '3',
    awayTeamName: isFr ? 'Niger' : 'النيجر',
    awayFlag: 'niger',
    awayScore: '1',
    homeScorers: [
      {
        id: 'fr-h-1',
        playerName: isFr ? 'Y. Zabiri' : 'ياسر الزابيري',
        minute: '4',
        kind: 'goal',
      },
      {
        id: 'fr-h-2',
        playerName: isFr ? 'A. Hakimi' : 'اشرف حكيمي',
        minute: '27',
        kind: 'goal',
      },
      {
        id: 'fr-h-3',
        playerName: isFr ? 'A. Hakimi' : 'اشرف حكيمي',
        minute: '45+3',
        kind: 'goal',
      },
    ],
    awayScorers: [
      {
        id: 'fr-a-1',
        playerName: isFr ? 'M. Abdourahmane' : 'محمد عبد الرحمن',
        minute: '41',
        kind: 'goal',
      },
      {
        id: 'fr-a-2',
        playerName: isFr ? 'Y. Oumarou' : 'يوسف عومارو',
        minute: '45',
        kind: 'missed_penalty',
      },
    ],
  };
}

export function createFulltimeResultFromMatch(
  match: MatchItem,
  config: Pick<
    PosterConfig,
    'tournamentTitle' | 'leagueBadgeText' | 'leagueLogo' | 'lang'
  >
): FulltimeResultConfig {
  const fallback = createDefaultFulltimeResult(config.lang || 'ar');
  const hasRealScores =
    typeof match.homeScore === 'number' && typeof match.awayScore === 'number';
  const matchPhoto =
    match.portraitSource === 'custom' && match.customPortraitUrl
      ? match.customPortraitUrl
      : undefined;

  return {
    competitionLabel: deriveCompetitionShortCode(
      match.leagueName || config.tournamentTitle,
      config.leagueBadgeText
    ),
    competitionLogo:
      match.leagueLogo || config.leagueLogo || DEFAULT_FULLTIME_COMPETITION_LOGO,
    backgroundImageUrl: matchPhoto,
    backgroundScale: 1,
    backgroundOffsetX: 0,
    backgroundOffsetY: 0,
    scrimIntensity: 84,
    homeTeamName: match.homeTeam || fallback.homeTeamName,
    homeFlag: match.homeFlag || ('neutral' as TeamFlagId),
    homeLogo: match.homeCustomLogo,
    homeScore: hasRealScores ? String(match.homeScore) : '0',
    awayTeamName: match.awayTeam || fallback.awayTeamName,
    awayFlag: match.awayFlag || ('neutral' as TeamFlagId),
    awayLogo: match.awayCustomLogo,
    awayScore: hasRealScores ? String(match.awayScore) : '0',
    homeScorers: [],
    awayScorers: [],
    sourceMatchId: match.sourceGoalId,
  };
}

export function resolveFulltimeResultConfig(
  config: PosterConfig
): FulltimeResultConfig {
  if (config.fulltimeResult) {
    const resolvedCompLogo =
      config.fulltimeResult.competitionLogo !== undefined
        ? config.fulltimeResult.competitionLogo
        : config.leagueLogo ||
          config.matches[0]?.leagueLogo ||
          DEFAULT_FULLTIME_COMPETITION_LOGO;
    return {
      ...config.fulltimeResult,
      competitionLogo: resolvedCompLogo,
      homeScorers: Array.isArray(config.fulltimeResult.homeScorers)
        ? config.fulltimeResult.homeScorers
        : [],
      awayScorers: Array.isArray(config.fulltimeResult.awayScorers)
        ? config.fulltimeResult.awayScorers
        : [],
    };
  }
  if (config.matches[0]) {
    return createFulltimeResultFromMatch(config.matches[0], config);
  }
  return createDefaultFulltimeResult(config.lang || 'ar');
}

export function mapMatchEventsToResultScorers(events: GoalApiMatchEvent[]): {
  homeScorers: ResultScorerItem[];
  awayScorers: ResultScorerItem[];
} {
  const homeScorers: ResultScorerItem[] = [];
  const awayScorers: ResultScorerItem[] = [];

  for (const ev of events || []) {
    let kind: ResultEventKind | null = null;
    if (ev.type === 'goal') kind = 'goal';
    else if (ev.type === 'penalty_goal') kind = 'penalty';
    else if (ev.type === 'own_goal') kind = 'own_goal';
    else if (ev.type === 'missed_penalty') kind = 'missed_penalty';

    if (!kind) continue;

    const cleanMinute = String(ev.minute || ev.minuteNum || '')
      .replace(/['"′″]/g, '')
      .trim();

    const item: ResultScorerItem = {
      id: ev.id || `ev-${ev.teamSide}-${cleanMinute}-${ev.playerName}`,
      playerName: (ev.playerName || '').trim() || '—',
      minute: cleanMinute,
      kind,
    };

    if (ev.teamSide === 'home') {
      homeScorers.push(item);
    } else {
      awayScorers.push(item);
    }
  }

  return { homeScorers, awayScorers };
}
