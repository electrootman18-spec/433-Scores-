const SCORES365_BASE = 'https://webws.365scores.com';
const SCORES365_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
  Origin: 'https://www.365scores.com',
  Referer: 'https://www.365scores.com/',
};

export interface Scores365LineupPlayer {
  id: string;
  athleteId: number;
  name: string;
  nameEn?: string;
  number: string;
  positionAr: string;
  photo: string;
  isCaptain: boolean;
  rating?: string;
}

export interface Scores365ExpectedLineupResult {
  gameId: number;
  isProbable: boolean;
  statusText: string;
  formation: string;
  coach: string;
  teamNameAr: string;
  opponentNameAr: string;
  starting: Scores365LineupPlayer[];
  substitutes: Scores365LineupPlayer[];
}

export interface Scores365LineupRatingsResult {
  source: '365scores';
  gameId: number;
  matchLabelAr: string;
  matchDate: string;
  teamNameAr: string;
  opponentNameAr: string;
  formation: string;
  coach: string;
  matchedRatings: Record<string, string>;
  matchedCount: number;
  starting: Scores365LineupPlayer[];
}

interface AllScoresGameSummary {
  id: number;
  hasLineups?: boolean;
  statusGroup?: number;
  startTime?: string;
  homeCompetitor?: { id?: number; name?: string; symbolicName?: string };
  awayCompetitor?: { id?: number; name?: string; symbolicName?: string };
}

const allScoresCache = new Map<string, { ts: number; games: AllScoresGameSummary[] }>();
const gameDetailCache = new Map<string, { ts: number; data: Record<string, unknown> }>();
const ALL_SCORES_TTL_MS = 5 * 60 * 1000;
const GAME_DETAIL_TTL_MS = 5 * 60 * 1000;

const TEAM_STOP_WORDS = new Set([
  'fc',
  'cf',
  'sc',
  'ac',
  'cd',
  'ca',
  'ud',
  'rc',
  'sl',
  'sv',
  'fk',
  'sk',
  'bk',
  'if',
  'afc',
  'cfc',
  'club',
  'de',
  'del',
  'la',
  'el',
  'al',
  'the',
  'sporting',
  'atletico',
  'athletic',
  'real',
  'united',
  'city',
]);

function normalizeLatinTeam(name?: string): string {
  if (!name) return '';
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicTeam(name?: string): string {
  if (!name) return '';
  return name
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FF0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function meaningfulTokens(norm: string): string[] {
  const raw = norm.split(' ').filter((t) => t.length >= 2);
  const filtered = raw.filter((t) => !TEAM_STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : raw;
}

function scoreTeamNameMatch(candidate: string, queryEn?: string, queryAr?: string): number {
  let best = 0;

  if (queryEn) {
    const a = normalizeLatinTeam(candidate);
    const b = normalizeLatinTeam(queryEn);
    if (a && b) {
      if (a === b) return 100;
      if (a.includes(b) || b.includes(a)) {
        const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
        best = Math.max(best, ratio >= 0.45 ? 84 : 68);
      } else {
        const ta = meaningfulTokens(a);
        const tb = meaningfulTokens(b);
        if (ta.length > 0 && tb.length > 0) {
          let hits = 0;
          for (const t of tb) {
            if (ta.some((x) => x === t || (x.length >= 4 && t.length >= 4 && (x.includes(t) || t.includes(x))))) {
              hits++;
            }
          }
          if (hits > 0) {
            const score = Math.round((hits / Math.max(ta.length, tb.length)) * 80);
            best = Math.max(best, score);
          }
        }
      }
    }
  }

  if (queryAr) {
    const a = normalizeArabicTeam(candidate);
    const b = normalizeArabicTeam(queryAr);
    if (a && b) {
      if (a === b) return 100;
      if (a.includes(b) || b.includes(a)) {
        best = Math.max(best, 82);
      } else {
        const ta = a.split(' ').filter((t) => t.length >= 2);
        const tb = b.split(' ').filter((t) => t.length >= 2);
        if (ta.length > 0 && tb.length > 0) {
          let hits = 0;
          for (const t of tb) {
            if (ta.some((x) => x === t || x.includes(t) || t.includes(x))) hits++;
          }
          if (hits > 0) {
            best = Math.max(best, Math.round((hits / Math.max(ta.length, tb.length)) * 78));
          }
        }
      }
    }
  }

  return best;
}

function format365Date(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

async function fetch365Json(pathAndQuery: string, timeoutMs = 8000): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${SCORES365_BASE}${pathAndQuery}`, {
      headers: SCORES365_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, unknown>;
    return json;
  } catch {
    return null;
  }
}

async function getAllScoresWindow(startDateStr: string, endDateStr: string, langId: 1 | 27): Promise<AllScoresGameSummary[]> {
  const key = `${langId}:${startDateStr}:${endDateStr}`;
  const cached = allScoresCache.get(key);
  if (cached && Date.now() - cached.ts < ALL_SCORES_TTL_MS) {
    return cached.games;
  }

  const json = await fetch365Json(
    `/web/games/allscores/?appTypeId=5&langId=${langId}&timezoneName=UTC&sports=1&startDate=${encodeURIComponent(startDateStr)}&endDate=${encodeURIComponent(endDateStr)}`,
    9000
  );
  const games = Array.isArray(json?.games) ? (json.games as AllScoresGameSummary[]) : [];
  if (games.length > 0) {
    allScoresCache.set(key, { ts: Date.now(), games });
    if (allScoresCache.size > 40) {
      const oldest = allScoresCache.keys().next().value;
      if (oldest) allScoresCache.delete(oldest);
    }
  }
  return games;
}

async function searchCompetitorUpcomingGames(teamQuery: string): Promise<AllScoresGameSummary[]> {
  const clean = teamQuery.trim();
  if (!clean) return [];
  const searchJson = await fetch365Json(
    `/web/search/?appTypeId=5&langId=1&query=${encodeURIComponent(clean)}`,
    6500
  );
  const competitors = Array.isArray(searchJson?.competitors)
    ? (searchJson.competitors as Array<Record<string, unknown>>)
    : [];
  const footballComps = competitors.filter((c) => Number(c.sportId) === 1 && Number(c.id) > 0);
  if (footballComps.length === 0) return [];

  let bestComp = footballComps[0];
  let bestScore = -1;
  for (const c of footballComps.slice(0, 6)) {
    const s = scoreTeamNameMatch(String(c.name || ''), clean, clean);
    if (s > bestScore) {
      bestScore = s;
      bestComp = c;
    }
  }
  const compId = Number(bestComp.id);
  if (!compId) return [];

  const fixturesJson = await fetch365Json(
    `/web/games/fixtures/?appTypeId=5&langId=1&timezoneName=UTC&competitors=${compId}`,
    7000
  );
  return Array.isArray(fixturesJson?.games) ? (fixturesJson.games as AllScoresGameSummary[]) : [];
}

function pickBestMatchingGame(
  games: AllScoresGameSummary[],
  teamNameEn?: string,
  teamNameAr?: string,
  opponentNameEn?: string,
  opponentNameAr?: string
): { game: AllScoresGameSummary; side: 'home' | 'away'; score: number } | null {
  let best: { game: AllScoresGameSummary; side: 'home' | 'away'; score: number } | null = null;
  const hasOpponent = Boolean((opponentNameEn || '').trim() || (opponentNameAr || '').trim());

  for (const g of games) {
    const homeName = String(g.homeCompetitor?.name || '');
    const awayName = String(g.awayCompetitor?.name || '');
    if (!homeName || !awayName) continue;

    // Option A: team is home, opponent is away
    const homeTeamScore = scoreTeamNameMatch(homeName, teamNameEn, teamNameAr);
    const awayOppScore = hasOpponent ? scoreTeamNameMatch(awayName, opponentNameEn, opponentNameAr) : 0;

    // Option B: team is away, opponent is home
    const awayTeamScore = scoreTeamNameMatch(awayName, teamNameEn, teamNameAr);
    const homeOppScore = hasOpponent ? scoreTeamNameMatch(homeName, opponentNameEn, opponentNameAr) : 0;

    const lineupsBonus = g.hasLineups ? 12 : 0;
    // Prefer upcoming / scheduled / live games (statusGroup 2 = scheduled, 3 = live, 4 = finished)
    const upcomingBonus = g.statusGroup === 2 ? 10 : g.statusGroup === 3 ? 6 : 0;

    if (homeTeamScore >= 52 && (!hasOpponent || awayOppScore >= 40)) {
      const total = homeTeamScore + awayOppScore + lineupsBonus + upcomingBonus;
      if (!best || total > best.score) {
        best = { game: g, side: 'home', score: total };
      }
    }

    if (awayTeamScore >= 52 && (!hasOpponent || homeOppScore >= 40)) {
      const total = awayTeamScore + homeOppScore + lineupsBonus + upcomingBonus;
      if (!best || total > best.score) {
        best = { game: g, side: 'away', score: total };
      }
    }
  }

  return best;
}

function map365PositionAr(posObj?: Record<string, unknown>): string {
  const id = Number(posObj?.id || 0);
  const name = String(posObj?.name || '').toLowerCase();
  const shortName = String(posObj?.shortName || '').toLowerCase();
  if (id === 1 || name.includes('حارس') || shortName.includes('goal')) return 'حارس مرمى';
  if (id === 2 || name.includes('دفاع') || shortName.includes('def')) return 'مدافع';
  if (id === 3 || name.includes('وسط') || shortName.includes('mid')) return 'لاعب وسط';
  if (id === 4 || name.includes('هجوم') || shortName.includes('att') || shortName.includes('forw')) {
    return 'مهاجم';
  }
  return String(posObj?.name || 'لاعب');
}

function build365AthletePhotoUrl(athleteId?: number, imageVersion?: number): string {
  const aid = Number(athleteId || 0);
  const ver = Number(imageVersion || 0);
  if (!aid || aid <= 0 || !ver || ver <= 0) return '';
  return `https://imagecache.365scores.com/image/upload/f_png,w_256,h_256,c_limit,q_auto:eco,dpr_2/v${ver}/Athletes/${aid}`;
}

export async function fetch365ScoresExpectedLineup(params: {
  teamNameEn?: string;
  teamNameAr?: string;
  opponentNameEn?: string;
  opponentNameAr?: string;
  matchDateIso?: string;
}): Promise<Scores365ExpectedLineupResult | null> {
  const { teamNameEn, teamNameAr, opponentNameEn, opponentNameAr, matchDateIso } = params;
  if (!teamNameEn?.trim() && !teamNameAr?.trim()) return null;

  // Determine target date window (-1 day to +1 day around matchDateIso, or today to +2 days)
  let baseDate = new Date();
  if (matchDateIso) {
    const parsed = Date.parse(matchDateIso);
    if (Number.isFinite(parsed)) {
      baseDate = new Date(parsed);
    }
  }
  const startDate = new Date(baseDate.getTime() - 24 * 3600 * 1000);
  const endDate = new Date(baseDate.getTime() + (matchDateIso ? 24 : 48) * 3600 * 1000);
  const startStr = format365Date(startDate);
  const endStr = format365Date(endDate);

  // 1. Try English allscores window first (best match with GoalAPI English names)
  let matched: { game: AllScoresGameSummary; side: 'home' | 'away'; score: number } | null = null;
  if (teamNameEn?.trim()) {
    const enGames = await getAllScoresWindow(startStr, endStr, 1);
    matched = pickBestMatchingGame(enGames, teamNameEn, teamNameAr, opponentNameEn, opponentNameAr);
  }

  // 2. Fallback: Arabic allscores window
  if (!matched && teamNameAr?.trim()) {
    const arGames = await getAllScoresWindow(startStr, endStr, 27);
    matched = pickBestMatchingGame(arGames, teamNameEn, teamNameAr, opponentNameEn, opponentNameAr);
  }

  // 3. Fallback: Search competitor directly on 365Scores for upcoming fixtures
  if (!matched) {
    const query = teamNameEn?.trim() || teamNameAr?.trim() || '';
    const compGames = await searchCompetitorUpcomingGames(query);
    if (compGames.length > 0) {
      matched = pickBestMatchingGame(compGames, teamNameEn, teamNameAr, opponentNameEn, opponentNameAr);
    }
  }

  if (!matched || !matched.game.id) return null;

  const gameId = matched.game.id;
  const detailKey = `game_ar_${gameId}`;
  let gamePayload: Record<string, unknown> | null = null;
  const cachedDetail = gameDetailCache.get(detailKey);
  if (cachedDetail && Date.now() - cachedDetail.ts < GAME_DETAIL_TTL_MS) {
    gamePayload = cachedDetail.data;
  } else {
    const fetched = await fetch365Json(
      `/web/game/?appTypeId=5&langId=27&timezoneName=UTC&gameId=${gameId}`,
      8500
    );
    if (fetched) {
      gamePayload = fetched;
      gameDetailCache.set(detailKey, { ts: Date.now(), data: fetched });
      if (gameDetailCache.size > 120) {
        const oldest = gameDetailCache.keys().next().value;
        if (oldest) gameDetailCache.delete(oldest);
      }
    }
  }

  if (!gamePayload) return null;
  const game = (gamePayload.game && typeof gamePayload.game === 'object'
    ? gamePayload.game
    : null) as Record<string, unknown> | null;
  if (!game) return null;

  const homeComp = (game.homeCompetitor || {}) as Record<string, unknown>;
  const awayComp = (game.awayCompetitor || {}) as Record<string, unknown>;
  const targetComp = matched.side === 'home' ? homeComp : awayComp;
  const oppComp = matched.side === 'home' ? awayComp : homeComp;

  const lineupsObj = (targetComp.lineups && typeof targetComp.lineups === 'object'
    ? targetComp.lineups
    : null) as Record<string, unknown> | null;
  if (!lineupsObj || !Array.isArray(lineupsObj.members)) return null;

  const membersList = Array.isArray(game.members)
    ? (game.members as Array<Record<string, unknown>>)
    : [];
  const membersMap = new Map<number, Record<string, unknown>>();
  for (const m of membersList) {
    const mid = Number(m.id || 0);
    if (mid > 0) membersMap.set(mid, m);
  }

  const rawLineupMembers = lineupsObj.members as Array<Record<string, unknown>>;

  // Sort starters strictly by tactical yardFormation (GK=1 -> DEF -> MID -> FWD=11)
  const rawStarters = rawLineupMembers
    .filter((lm) => Number(lm.status) === 1)
    .sort((a, b) => {
      const ya = (a.yardFormation || {}) as Record<string, unknown>;
      const yb = (b.yardFormation || {}) as Record<string, unknown>;
      const fpA = Number(ya.fieldPosition || 0);
      const fpB = Number(yb.fieldPosition || 0);
      if (fpA > 0 && fpB > 0 && fpA !== fpB) return fpA - fpB;
      const lineA = Number(ya.line || 0);
      const lineB = Number(yb.line || 0);
      if (lineA !== lineB) return lineA - lineB;
      const sideA = Number(ya.fieldSide || 50);
      const sideB = Number(yb.fieldSide || 50);
      return sideA - sideB;
    });

  if (rawStarters.length < 7) return null;

  const toPlayer = (lm: Record<string, unknown>, idx: number): Scores365LineupPlayer => {
    const memberId = Number(lm.id || 0);
    const m = membersMap.get(memberId) || {};
    const athleteId = Number(m.athleteId || 0);
    const imageVersion = Number(m.imageVersion || 0);
    const name = String(m.name || m.shortName || '').trim();
    const jersey =
      m.jerseyNumber !== undefined && m.jerseyNumber !== null && String(m.jerseyNumber) !== '-1'
        ? String(m.jerseyNumber)
        : '';
    const posObj = (lm.position && typeof lm.position === 'object'
      ? lm.position
      : undefined) as Record<string, unknown> | undefined;
    const rawRanking = typeof lm.ranking === 'number' ? lm.ranking : Number(lm.ranking);
    const rating =
      Number.isFinite(rawRanking) && rawRanking > 0 && rawRanking <= 10
        ? rawRanking >= 10
          ? '10'
          : rawRanking.toFixed(1)
        : undefined;

    return {
      id: String(athleteId || memberId || `365-p-${idx + 1}`),
      athleteId,
      name,
      number: jersey,
      positionAr: map365PositionAr(posObj),
      photo: build365AthletePhotoUrl(athleteId, imageVersion),
      isCaptain: Boolean(lm.isCaptain || m.isCaptain),
      rating,
    };
  };

  const starting = rawStarters.slice(0, 11).map(toPlayer).filter((p) => Boolean(p.name));
  if (starting.length < 7) return null;

  const substitutes = rawLineupMembers
    .filter((lm) => Number(lm.status) === 2)
    .map(toPlayer)
    .filter((p) => Boolean(p.name));

  // Coach is status === 4 ("Management")
  const coachLm = rawLineupMembers.find((lm) => Number(lm.status) === 4);
  const coachMember = coachLm ? membersMap.get(Number(coachLm.id || 0)) : undefined;
  const coach = String(coachMember?.name || '').trim();

  const statusText = String(lineupsObj.status || '').trim();
  const isProbable =
    typeof lineupsObj.isProbable === 'boolean'
      ? lineupsObj.isProbable
      : !/مؤكد|confirmed/i.test(statusText);

  return {
    gameId,
    isProbable,
    statusText,
    formation: String(lineupsObj.formation || '').trim(),
    coach,
    teamNameAr: String(targetComp.name || '').trim(),
    opponentNameAr: String(oppComp.name || '').trim(),
    starting,
    substitutes,
  };
}

function normalizePlayerNameMatchKey(raw?: string): string {
  if (!raw) return '';
  return String(raw)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchGameDetailCached(
  gameId: number,
  langId: 1 | 27
): Promise<Record<string, unknown> | null> {
  const detailKey = `game_${langId}_${gameId}`;
  const cached = gameDetailCache.get(detailKey);
  if (cached && Date.now() - cached.ts < GAME_DETAIL_TTL_MS) {
    return cached.data;
  }
  const fetched = await fetch365Json(
    `/web/game/?appTypeId=5&langId=${langId}&timezoneName=UTC&gameId=${gameId}`,
    8500
  );
  if (fetched) {
    gameDetailCache.set(detailKey, { ts: Date.now(), data: fetched });
    if (gameDetailCache.size > 140) {
      const oldest = gameDetailCache.keys().next().value;
      if (oldest) gameDetailCache.delete(oldest);
    }
  }
  return fetched;
}

async function searchCompetitorId365(
  teamNameEn?: string,
  teamNameAr?: string
): Promise<number | null> {
  const queries: Array<{ q: string; langId: 1 | 27 }> = [];
  if (teamNameEn?.trim()) queries.push({ q: teamNameEn.trim(), langId: 1 });
  if (teamNameAr?.trim()) queries.push({ q: teamNameAr.trim(), langId: 27 });

  for (const { q, langId } of queries) {
    const searchJson = await fetch365Json(
      `/web/search/?appTypeId=5&langId=${langId}&query=${encodeURIComponent(q)}`,
      6500
    );
    const competitors = Array.isArray(searchJson?.competitors)
      ? (searchJson.competitors as Array<Record<string, unknown>>)
      : [];
    const footballComps = competitors.filter(
      (c) => Number(c.sportId) === 1 && Number(c.id) > 0
    );
    if (footballComps.length === 0) continue;

    let bestComp = footballComps[0];
    let bestScore = -1;
    for (const c of footballComps.slice(0, 8)) {
      const s = scoreTeamNameMatch(
        String(c.name || ''),
        teamNameEn || (langId === 1 ? q : undefined),
        teamNameAr || (langId === 27 ? q : undefined)
      );
      if (s > bestScore) {
        bestScore = s;
        bestComp = c;
      }
    }
    const compId = Number(bestComp.id || 0);
    if (compId > 0) return compId;
  }
  return null;
}

function extractRatedLineupFromGame(
  gamePayloadAr: Record<string, unknown>,
  gamePayloadEn: Record<string, unknown> | null,
  side: 'home' | 'away',
  gameId: number
): {
  matchLabelAr: string;
  matchDate: string;
  teamNameAr: string;
  opponentNameAr: string;
  formation: string;
  coach: string;
  starting: Scores365LineupPlayer[];
  allRated: Scores365LineupPlayer[];
} | null {
  const game = (gamePayloadAr.game && typeof gamePayloadAr.game === 'object'
    ? gamePayloadAr.game
    : null) as Record<string, unknown> | null;
  if (!game) return null;

  const homeComp = (game.homeCompetitor || {}) as Record<string, unknown>;
  const awayComp = (game.awayCompetitor || {}) as Record<string, unknown>;
  const targetComp = side === 'home' ? homeComp : awayComp;
  const oppComp = side === 'home' ? awayComp : homeComp;

  const lineupsObj = (targetComp.lineups && typeof targetComp.lineups === 'object'
    ? targetComp.lineups
    : null) as Record<string, unknown> | null;
  if (!lineupsObj || !Array.isArray(lineupsObj.members)) return null;

  const membersList = Array.isArray(game.members)
    ? (game.members as Array<Record<string, unknown>>)
    : [];
  const membersMap = new Map<number, Record<string, unknown>>();
  for (const m of membersList) {
    const mid = Number(m.id || 0);
    if (mid > 0) membersMap.set(mid, m);
  }

  const enMembersMap = new Map<number, Record<string, unknown>>();
  const gameEn = (gamePayloadEn?.game && typeof gamePayloadEn.game === 'object'
    ? gamePayloadEn.game
    : null) as Record<string, unknown> | null;
  if (gameEn && Array.isArray(gameEn.members)) {
    for (const m of gameEn.members as Array<Record<string, unknown>>) {
      const mid = Number(m.id || 0);
      if (mid > 0) enMembersMap.set(mid, m);
    }
  }

  const rawLineupMembers = lineupsObj.members as Array<Record<string, unknown>>;

  const parseMember = (
    lm: Record<string, unknown>,
    idx: number
  ): Scores365LineupPlayer => {
    const memberId = Number(lm.id || 0);
    const m = membersMap.get(memberId) || {};
    const mEn = enMembersMap.get(memberId) || {};
    const athleteId = Number(m.athleteId || 0);
    const imageVersion = Number(m.imageVersion || 0);
    const name = String(m.name || m.shortName || mEn.name || '').trim();
    const nameEn = String(mEn.name || mEn.shortName || '').trim() || undefined;
    const jersey =
      m.jerseyNumber !== undefined &&
      m.jerseyNumber !== null &&
      String(m.jerseyNumber) !== '-1'
        ? String(m.jerseyNumber)
        : '';
    const posObj = (lm.position && typeof lm.position === 'object'
      ? lm.position
      : undefined) as Record<string, unknown> | undefined;
    const rawRanking =
      typeof lm.ranking === 'number' ? lm.ranking : Number(lm.ranking);
    const rating =
      Number.isFinite(rawRanking) && rawRanking > 0 && rawRanking <= 10
        ? rawRanking >= 10
          ? '10'
          : rawRanking.toFixed(1)
        : undefined;

    return {
      id: String(athleteId || memberId || `365-r-${gameId}-${idx + 1}`),
      athleteId,
      name,
      nameEn,
      number: jersey,
      positionAr: map365PositionAr(posObj),
      photo: build365AthletePhotoUrl(athleteId, imageVersion),
      isCaptain: Boolean(lm.isCaptain || m.isCaptain),
      rating,
    };
  };

  const rawStarters = rawLineupMembers
    .filter((lm) => Number(lm.status) === 1)
    .sort((a, b) => {
      const ya = (a.yardFormation || {}) as Record<string, unknown>;
      const yb = (b.yardFormation || {}) as Record<string, unknown>;
      const fpA = Number(ya.fieldPosition || 0);
      const fpB = Number(yb.fieldPosition || 0);
      if (fpA > 0 && fpB > 0 && fpA !== fpB) return fpA - fpB;
      const lineA = Number(ya.line || 0);
      const lineB = Number(yb.line || 0);
      if (lineA !== lineB) return lineA - lineB;
      return Number(ya.fieldSide || 50) - Number(yb.fieldSide || 50);
    });

  const starting = rawStarters
    .slice(0, 11)
    .map(parseMember)
    .filter((p) => Boolean(p.name));
  const subs = rawLineupMembers
    .filter((lm) => Number(lm.status) === 2)
    .map(parseMember)
    .filter((p) => Boolean(p.name));

  const allRated = [...starting, ...subs].filter((p) => Boolean(p.rating));
  if (allRated.length < 3) return null;

  const coachLm = rawLineupMembers.find((lm) => Number(lm.status) === 4);
  const coachMember = coachLm ? membersMap.get(Number(coachLm.id || 0)) : undefined;
  const coach = String(coachMember?.name || '').trim();

  const homeName = String(homeComp.name || '').trim();
  const awayName = String(awayComp.name || '').trim();
  const hs =
    typeof homeComp.score === 'number' && homeComp.score >= 0
      ? String(homeComp.score)
      : '';
  const as =
    typeof awayComp.score === 'number' && awayComp.score >= 0
      ? String(awayComp.score)
      : '';
  const matchLabelAr =
    hs && as ? `${homeName} ${hs} - ${as} ${awayName}` : `${homeName} - ${awayName}`;
  const matchDate = String(game.startTime || '').slice(0, 10);

  return {
    matchLabelAr,
    matchDate,
    teamNameAr: String(targetComp.name || '').trim(),
    opponentNameAr: String(oppComp.name || '').trim(),
    formation: String(lineupsObj.formation || '').trim(),
    coach,
    starting,
    allRated,
  };
}

export async function fetch365ScoresLineupRatings(params: {
  teamNameEn?: string;
  teamNameAr?: string;
  opponentNameEn?: string;
  opponentNameAr?: string;
  matchDateIso?: string;
  players?: Array<{ id: string; name: string; number?: string }>;
}): Promise<Scores365LineupRatingsResult | null> {
  const {
    teamNameEn,
    teamNameAr,
    opponentNameEn,
    opponentNameAr,
    matchDateIso,
    players = [],
  } = params;
  if (!teamNameEn?.trim() && !teamNameAr?.trim()) return null;

  const compId = await searchCompetitorId365(teamNameEn, teamNameAr);

  type CandidateGame = { game: AllScoresGameSummary; side: 'home' | 'away'; priority: number };
  const candidates: CandidateGame[] = [];
  const seenGameIds = new Set<number>();

  const pushCandidate = (
    g: AllScoresGameSummary,
    side: 'home' | 'away',
    priority: number
  ) => {
    if (!g?.id || seenGameIds.has(g.id)) return;
    seenGameIds.add(g.id);
    candidates.push({ game: g, side, priority });
  };

  // 1. Check competitor's live fixtures + recent finished results directly via compId
  if (compId) {
    const [resultsJson, fixturesJson] = await Promise.all([
      fetch365Json(
        `/web/games/results/?appTypeId=5&langId=1&timezoneName=UTC&competitors=${compId}`,
        7500
      ),
      fetch365Json(
        `/web/games/fixtures/?appTypeId=5&langId=1&timezoneName=UTC&competitors=${compId}`,
        6500
      ),
    ]);

    const resultGames = Array.isArray(resultsJson?.games)
      ? (resultsJson.games as AllScoresGameSummary[])
      : [];
    const fixtureGames = Array.isArray(fixturesJson?.games)
      ? (fixturesJson.games as AllScoresGameSummary[])
      : [];

    const hasOpp = Boolean(opponentNameEn?.trim() || opponentNameAr?.trim());

    // Live games first (statusGroup === 3)
    for (const g of fixtureGames) {
      if (g.statusGroup !== 3) continue;
      const side: 'home' | 'away' =
        Number(g.homeCompetitor?.id) === compId ? 'home' : 'away';
      const oppName =
        side === 'home'
          ? String(g.awayCompetitor?.name || '')
          : String(g.homeCompetitor?.name || '');
      const oppBonus = hasOpp
        ? scoreTeamNameMatch(oppName, opponentNameEn, opponentNameAr) >= 45
          ? 40
          : 0
        : 0;
      pushCandidate(g, side, 120 + oppBonus + (g.hasLineups ? 15 : 0));
    }

    // Recent finished games (newest first from 365Scores results endpoint)
    const sortedResults = [...resultGames].sort((a, b) => {
      const ta = Date.parse(String(a.startTime || '')) || 0;
      const tb = Date.parse(String(b.startTime || '')) || 0;
      return tb - ta;
    });

    for (let i = 0; i < Math.min(8, sortedResults.length); i++) {
      const g = sortedResults[i];
      const side: 'home' | 'away' =
        Number(g.homeCompetitor?.id) === compId ? 'home' : 'away';
      const oppName =
        side === 'home'
          ? String(g.awayCompetitor?.name || '')
          : String(g.homeCompetitor?.name || '');
      const oppMatch =
        hasOpp && scoreTeamNameMatch(oppName, opponentNameEn, opponentNameAr) >= 45;
      const dateMatch =
        Boolean(matchDateIso) &&
        String(g.startTime || '').slice(0, 10) === String(matchDateIso).slice(0, 10);
      const priority =
        (oppMatch ? 80 : 0) +
        (dateMatch ? 40 : 0) +
        (g.hasLineups ? 20 : 0) +
        (10 - i);
      pushCandidate(g, side, priority);
    }
  }

  // 2. Fallback: date window allscores if compId search missed
  if (candidates.length === 0) {
    const baseDate = matchDateIso && Number.isFinite(Date.parse(matchDateIso))
      ? new Date(Date.parse(matchDateIso))
      : new Date();
    const startStr = format365Date(new Date(baseDate.getTime() - 4 * 24 * 3600 * 1000));
    const endStr = format365Date(new Date(baseDate.getTime() + 24 * 3600 * 1000));
    const games = await getAllScoresWindow(
      startStr,
      endStr,
      teamNameEn?.trim() ? 1 : 27
    );
    const finishedOrLive = games.filter(
      (g) => g.statusGroup === 3 || g.statusGroup === 4
    );
    const best = pickBestMatchingGame(
      finishedOrLive,
      teamNameEn,
      teamNameAr,
      opponentNameEn,
      opponentNameAr
    );
    if (best) {
      pushCandidate(best.game, best.side, 100);
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.priority - a.priority);

  const needsEnglishNames = players.some((p) => /[A-Za-z]/.test(p.name || ''));

  let primaryRated: ReturnType<typeof extractRatedLineupFromGame> = null;
  let primaryGameId = 0;
  const fallbackPool: Scores365LineupPlayer[] = [];

  for (const cand of candidates.slice(0, 3)) {
    const [detailAr, detailEn] = await Promise.all([
      fetchGameDetailCached(cand.game.id, 27),
      needsEnglishNames ? fetchGameDetailCached(cand.game.id, 1) : Promise.resolve(null),
    ]);
    if (!detailAr) continue;

    const extracted = extractRatedLineupFromGame(
      detailAr,
      detailEn,
      cand.side,
      cand.game.id
    );
    if (!extracted) continue;

    if (!primaryRated) {
      primaryRated = extracted;
      primaryGameId = cand.game.id;
    } else {
      fallbackPool.push(...extracted.allRated);
    }
    // If we have a primary match + at least 1 backup match (or no client players to match), stop early
    if (primaryRated && (players.length === 0 || fallbackPool.length > 0)) {
      break;
    }
  }

  if (!primaryRated) return null;

  // Match client players against primary match rated players first, then backup recent match ratings
  const combinedPool = [...primaryRated.allRated, ...fallbackPool];
  const matchedRatings: Record<string, string> = {};

  const matchSlotToRating = (slot: {
    id: string;
    name: string;
    number?: string;
  }): string | undefined => {
    const slotKey = normalizePlayerNameMatchKey(slot.name);
    const slotTokens = slotKey.split(' ').filter((t) => t.length >= 2);
    const slotLast = slotTokens[slotTokens.length - 1] || '';
    const slotNum = String(slot.number || '').trim();

    // 1. Exact full-name match (Arabic or English)
    if (slotKey) {
      for (const rp of combinedPool) {
        if (!rp.rating) continue;
        const arKey = normalizePlayerNameMatchKey(rp.name);
        const enKey = normalizePlayerNameMatchKey(rp.nameEn);
        if (arKey === slotKey || (enKey && enKey === slotKey)) {
          return rp.rating;
        }
      }
    }

    // 2. Strong token / surname containment match
    if (slotTokens.length > 0) {
      let best: { rating: string; score: number } | null = null;
      for (let i = 0; i < combinedPool.length; i++) {
        const rp = combinedPool[i];
        if (!rp.rating) continue;
        const primaryBonus = i < primaryRated.allRated.length ? 3 : 0;
        const candidateKeys = [
          normalizePlayerNameMatchKey(rp.name),
          normalizePlayerNameMatchKey(rp.nameEn),
        ].filter(Boolean);

        for (const ck of candidateKeys) {
          const cTokens = ck.split(' ').filter((t) => t.length >= 2);
          const cLast = cTokens[cTokens.length - 1] || '';
          let score = 0;
          if (ck.includes(slotKey) || slotKey.includes(ck)) score += 10;
          if (slotLast && cLast && (slotLast === cLast || (slotLast.length >= 4 && cLast.length >= 4 && (slotLast.includes(cLast) || cLast.includes(slotLast))))) {
            score += 7;
          }
          const overlap = slotTokens.filter((st) =>
            cTokens.some(
              (ct) =>
                ct === st ||
                (st.length >= 4 && ct.length >= 4 && (ct.includes(st) || st.includes(ct)))
            )
          ).length;
          score += overlap * 3;
          if (score >= 6) {
            const total = score + primaryBonus;
            if (!best || total > best.score) {
              best = { rating: rp.rating, score: total };
            }
          }
        }
      }
      if (best) return best.rating;
    }

    // 3. Jersey number fallback (within primary match only, so we don't mix numbers across matches)
    if (slotNum) {
      const byNum = primaryRated.allRated.filter(
        (rp) => rp.rating && rp.number.trim() === slotNum
      );
      if (byNum.length === 1 && byNum[0].rating) {
        return byNum[0].rating;
      }
    }

    return undefined;
  };

  for (const slot of players) {
    const r = matchSlotToRating(slot);
    if (r) {
      matchedRatings[slot.id] = r;
    }
  }

  return {
    source: '365scores',
    gameId: primaryGameId,
    matchLabelAr: primaryRated.matchLabelAr,
    matchDate: primaryRated.matchDate,
    teamNameAr: primaryRated.teamNameAr,
    opponentNameAr: primaryRated.opponentNameAr,
    formation: primaryRated.formation,
    coach: primaryRated.coach,
    matchedRatings,
    matchedCount: Object.keys(matchedRatings).length,
    starting: primaryRated.starting,
  };
}
