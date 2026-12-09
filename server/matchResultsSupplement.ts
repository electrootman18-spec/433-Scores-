import { getGoalCacheEntry, setGoalCacheEntry } from './goalApiCache.ts';
import type { NormalizedTopScorer } from './goalApiNormalizers.ts';

const SUPPLEMENT_BASE = 'https://webws.365scores.com';
const SUPPLEMENT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
};

const COMP_ID_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface SupplementMatchBase {
  id: string;
  leagueId: string;
  leagueName: string;
  leagueCountry: string;
  leagueLogo: string;
  round: string;
  stageName?: string;
  groupName?: string;
  season?: string;
  kickoffIso: string;
  kickoffTime: string;
  matchDateFormatted: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  statusLabelAr: string;
  minute?: number | null;
  homeTeam: string;
  homeTeamId?: string;
  homeLogo: string;
  homeScore?: number | null;
  homeHalftimeScore?: number | null;
  awayTeam: string;
  awayTeamId?: string;
  awayLogo: string;
  awayScore?: number | null;
  awayHalftimeScore?: number | null;
  venue?: string;
  referee?: string;
}

interface Raw365Competitor {
  id: number;
  name?: string;
  longName?: string;
  symbolicName?: string;
  score?: number;
  imageVersion?: number;
}

interface Raw365Game {
  id: number;
  competitionId?: number;
  seasonNum?: number;
  stageNum?: number;
  roundNum?: number;
  groupNum?: number;
  groupName?: string;
  stageName?: string;
  statusGroup?: number;
  statusText?: string;
  shortStatusText?: string;
  gameTime?: number;
  startTime?: string;
  venue?: { id?: number; name?: string };
  homeCompetitor?: Raw365Competitor;
  awayCompetitor?: Raw365Competitor;
}

interface Raw365Competition {
  id: number;
  countryId?: number;
  sportId?: number;
  name?: string;
  currentSeasonNum?: number;
  isInternational?: boolean;
  popularityRank?: number;
}

interface Raw365Country {
  id: number;
  name?: string;
  isInternational?: boolean;
}

interface SupplementGameRecord {
  supplementId: string;
  seasonNum?: number;
  roundNum: number | null;
  roundLabel: string;
  stageName?: string;
  groupName?: string;
  kickoffIso: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  statusLabelAr: string;
  minute: number | null;
  isAwarded: boolean;
  homeCompId: number;
  homeName: string;
  homeLongName: string;
  homeLogo: string;
  homeScore: number | null;
  awayCompId: number;
  awayName: string;
  awayLongName: string;
  awayLogo: string;
  awayScore: number | null;
}

async function fetchJsonSafe<T>(url: string, timeoutMs = 6500): Promise<T | null> {
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: SUPPLEMENT_HEADERS,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function normalizeAscii(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`´]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const COUNTRY_SYNONYMS: Record<string, string[]> = {
  england: ['england', 'uk', 'united kingdom', 'great britain'],
  spain: ['spain', 'espana'],
  italy: ['italy', 'italia'],
  germany: ['germany', 'deutschland'],
  france: ['france'],
  morocco: ['morocco', 'maroc'],
  egypt: ['egypt'],
  'saudi arabia': ['saudi arabia', 'saudi', 'ksa'],
  tunisia: ['tunisia'],
  algeria: ['algeria'],
  qatar: ['qatar'],
  uae: ['uae', 'united arab emirates'],
  usa: ['usa', 'united states', 'united states of america'],
  netherlands: ['netherlands', 'holland'],
  portugal: ['portugal'],
  turkey: ['turkey', 'turkiye'],
  brazil: ['brazil', 'brasil'],
  argentina: ['argentina'],
  belgium: ['belgium'],
  scotland: ['scotland'],
  europe: ['europe', 'international', 'world', 'intl', 'uefa'],
  africa: ['africa', 'international', 'world', 'intl', 'caf'],
  asia: ['asia', 'international', 'world', 'intl', 'afc'],
  'south america': ['south america', 'international', 'world', 'intl', 'conmebol'],
  world: ['world', 'worldcup', 'world cup', 'international', 'intl', 'fifa'],
  worldcup: ['world', 'worldcup', 'world cup', 'international', 'intl', 'fifa'],
  'world cup': ['world', 'worldcup', 'world cup', 'international', 'intl', 'fifa'],
  fifa: ['world', 'worldcup', 'world cup', 'international', 'intl', 'fifa'],
  intl: ['world', 'worldcup', 'world cup', 'international', 'intl', 'europe', 'africa', 'asia'],
};

const INTERNATIONAL_COUNTRY_TOKENS = new Set([
  'international',
  'intl',
  'world',
  'worldcup',
  'world cup',
  'fifa',
  'europe',
  'africa',
  'asia',
  'south america',
  'north america',
  'oceania',
  'uefa',
  'caf',
  'afc',
  'concacaf',
  'conmebol',
  'ofc',
]);

function countriesCompatible(goalCountry: string, candCountry: string, isInternational?: boolean): boolean {
  const g = normalizeAscii(goalCountry);
  const c = normalizeAscii(candCountry);
  if (!g || INTERNATIONAL_COUNTRY_TOKENS.has(g)) {
    if (isInternational) return true;
    if (!c) return true;
    return g === c || (COUNTRY_SYNONYMS[g] || []).includes(c) || INTERNATIONAL_COUNTRY_TOKENS.has(c);
  }
  if (!c) return false;
  if (g === c) return true;
  const gSyns = COUNTRY_SYNONYMS[g] || [g];
  const cSyns = COUNTRY_SYNONYMS[c] || [c];
  return gSyns.some((s) => cSyns.includes(s));
}

function isYouthOrWomenLeague(name: string): boolean {
  return /\b(women|woman|feminine|femenina|frauen|femminile|u-?\s*1[5-9]|u-?\s*2[0-3]|under\s*1[5-9]|under\s*2[0-3]|youth|reserve|reserves|junior|amateur|futsal|beach)\b/i.test(
    name
  );
}

function normalizeCompetitionTitle(input: string): string {
  return normalizeAscii(input)
    .replace(/\blaliga\b/g, 'la liga')
    .replace(/\bunder\s+(1[5-9]|2[0-3])\b/g, 'u$1')
    .replace(/\bu\s+(1[5-9]|2[0-3])\b/g, 'u$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripFederationTokens(normTitle: string): string {
  return normTitle
    .replace(/\b(fifa|uefa|caf|afc|concacaf|conmebol|ofc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function scoreLeagueCandidate(
  goalNameEn: string,
  goalCountryEn: string,
  cand: Raw365Competition,
  countryName: string
): number {
  if (cand.sportId !== 1) return -1;
  const cNameRaw = cand.name || '';
  if (!cNameRaw) return -1;

  // Never mix women/youth competitions with men's senior competitions
  if (isYouthOrWomenLeague(goalNameEn) !== isYouthOrWomenLeague(cNameRaw)) {
    return -1;
  }

  const gNorm = normalizeCompetitionTitle(goalNameEn);
  const cNorm = normalizeCompetitionTitle(cNameRaw);
  const gCompact = gNorm.replace(/\s+/g, '');
  const cCompact = cNorm.replace(/\s+/g, '');
  const gNoFed = stripFederationTokens(gNorm);
  const cNoFed = stripFederationTokens(cNorm);

  const countryOk = countriesCompatible(goalCountryEn, countryName, cand.isInternational);
  if (!countryOk) return -1;

  let score = 0;
  if (
    gNorm === cNorm ||
    gCompact === cCompact ||
    (gNoFed && cNoFed && gNoFed === cNoFed)
  ) {
    score += 100;
  } else if (
    cNorm.includes(gNorm) ||
    gNorm.includes(cNorm) ||
    (gNoFed && cNoFed && (cNoFed.includes(gNoFed) || gNoFed.includes(cNoFed)))
  ) {
    score += 75;
  } else {
    const gTokens = new Set((gNoFed || gNorm).split(' ').filter((w) => w.length >= 2));
    const cTokens = new Set((cNoFed || cNorm).split(' ').filter((w) => w.length >= 2));
    let shared = 0;
    for (const t of gTokens) {
      if (cTokens.has(t)) shared++;
    }
    const overlap = shared / Math.max(1, Math.max(gTokens.size, cTokens.size));
    if (overlap < 0.5) return -1;
    score += Math.round(overlap * 70);
  }

  // Exact numeric tier/age match (e.g. "Botola 2" vs "Botola Pro", "Ligue 1" vs "Ligue 2", "U17" vs "U20")
  const gNums = gNorm.match(/\d+/g) || [];
  const cNums = cNorm.match(/\d+/g) || [];
  if (gNums.join(',') !== cNums.join(',')) {
    score -= 40;
  }

  // Handle "Saudi Pro League" <-> "Saudi League" etc. when country matches
  if (score === 0 && normalizeAscii(goalCountryEn) === normalizeAscii(countryName)) {
    const gStripped = gNorm.replace(/\b(pro|professional|inwi|roshn|enowi)\b/g, '').replace(/\s+/g, ' ').trim();
    const cStripped = cNorm.replace(/\b(pro|professional|inwi|roshn|enowi)\b/g, '').replace(/\s+/g, ' ').trim();
    if (gStripped && cStripped && (gStripped === cStripped || cStripped.includes(gStripped) || gStripped.includes(cStripped))) {
      score += 75;
    }
  }

  if (normalizeAscii(goalCountryEn) === normalizeAscii(countryName)) {
    score += 20;
  }

  return score;
}

const KNOWN_365_COMP_IDS: Record<string, number> = {
  // FIFA U17 World Cup
  cmr77dw4s00frrx06072phd0g: 5582,
};

async function resolve365CompetitionId(
  goalLeagueId: string,
  leagueNameEn: string,
  countryEn: string
): Promise<number | null> {
  if (KNOWN_365_COMP_IDS[goalLeagueId]) {
    return KNOWN_365_COMP_IDS[goalLeagueId];
  }

  const cleanName = leagueNameEn.trim();
  if (!cleanName || /^[\u0600-\u06FF\s]+$/.test(cleanName)) {
    return null;
  }

  const cacheKey = `supplement_365_comp_v4_${encodeURIComponent(goalLeagueId)}`;
  const cached = getGoalCacheEntry<{ compId: number | null }>(cacheKey, COMP_ID_CACHE_TTL_MS);
  if (cached.fresh) {
    return cached.fresh.compId;
  }

  const queries: string[] = [];
  const pushQuery = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (!queries.some((existing) => normalizeAscii(existing) === normalizeAscii(trimmed))) {
      queries.push(trimmed);
    }
  };

  pushQuery(cleanName);

  // Strip federation prefixes (e.g. "FIFA U17 World Cup" -> "U17 World Cup")
  const noFedClean = cleanName
    .replace(/\b(FIFA|UEFA|CAF|AFC|CONCACAF|CONMEBOL|OFC)\b/gi, ' ')
    .replace(/\bU[-\s]+(1[5-9]|2[0-3])\b/gi, 'U$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (noFedClean && noFedClean.length >= 4) {
    pushQuery(noFedClean);
  }

  // 365Scores search works much better on youth token ("U17") or base tournament ("World Cup")
  const youthMatch = noFedClean.match(/\b(U(?:1[5-9]|2[0-3]))\b/i);
  if (youthMatch) {
    pushQuery(youthMatch[1].toUpperCase());
    const withoutYouth = noFedClean.replace(/\bU(?:1[5-9]|2[0-3])\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (withoutYouth.length >= 4) {
      pushQuery(withoutYouth);
    }
  }

  const words = noFedClean.split(/\s+/).filter(Boolean);
  if (
    words.length >= 2 &&
    words[0].length >= 4 &&
    !/^(the|cup|pro|top|new|all|world|fifa|uefa|caf|afc)$/i.test(words[0])
  ) {
    pushQuery(words[0]);
  }
  const cNorm = normalizeAscii(countryEn);
  if (countryEn && cNorm && !INTERNATIONAL_COUNTRY_TOKENS.has(cNorm)) {
    pushQuery(countryEn);
    const firstCountryWord = countryEn.trim().split(/\s+/)[0];
    if (firstCountryWord && firstCountryWord.length >= 4) {
      pushQuery(firstCountryWord);
    }
  }

  let bestId: number | null = null;
  let bestScore = -1;

  for (const q of queries) {
    const data = await fetchJsonSafe<{
      competitions?: Raw365Competition[];
      countries?: Raw365Country[];
    }>(`${SUPPLEMENT_BASE}/web/search/?appTypeId=5&langId=1&query=${encodeURIComponent(q)}`);

    if (!data || !Array.isArray(data.competitions) || data.competitions.length === 0) {
      continue;
    }

    const countryById = new Map<number, string>();
    for (const c of data.countries || []) {
      if (typeof c.id === 'number' && c.name) {
        countryById.set(c.id, c.name);
      }
    }

    for (const comp of data.competitions) {
      const cName = typeof comp.countryId === 'number' ? countryById.get(comp.countryId) || '' : '';
      const s = scoreLeagueCandidate(cleanName, countryEn, comp, cName);
      if (s > bestScore) {
        bestScore = s;
        bestId = comp.id;
      }
    }

    if (bestScore >= 95) break;
  }

  const resolved = bestScore >= 60 ? bestId : null;
  setGoalCacheEntry(cacheKey, { compId: resolved });
  return resolved;
}

function build365TeamLogo(comp?: Raw365Competitor): string {
  if (!comp || !comp.id) return '';
  const ver = comp.imageVersion || 1;
  return `https://imagecache.365scores.com/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,dpr_2,d_Competitors:default1.png/v${ver}/Competitors/${comp.id}`;
}

function map365Game(g: Raw365Game): SupplementGameRecord | null {
  if (!g || !g.id || !g.homeCompetitor || !g.awayCompetitor || !g.startTime) return null;
  const homeName = (g.homeCompetitor.name || '').trim();
  const awayName = (g.awayCompetitor.name || '').trim();
  if (!homeName || !awayName) return null;

  const statusText = String(g.statusText || g.shortStatusText || '').trim();
  const statusGroup = g.statusGroup ?? 2;
  const rawHomeScore =
    typeof g.homeCompetitor.score === 'number' && g.homeCompetitor.score >= 0
      ? Math.round(g.homeCompetitor.score)
      : null;
  const rawAwayScore =
    typeof g.awayCompetitor.score === 'number' && g.awayCompetitor.score >= 0
      ? Math.round(g.awayCompetitor.score)
      : null;

  const isPostponedOrCancelled =
    /\b(postponed|cancelled|canceled|abandoned|suspended|interrupted|delayed|walkover\s*cancelled)\b/i.test(
      statusText
    );
  const isAwarded = /\b(awarded|forfeit|walkover|technical)\b/i.test(statusText);

  let status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED' = 'SCHEDULED';
  let statusLabelAr = 'لم تبدأ';
  let minute: number | null = null;

  if (isPostponedOrCancelled) {
    status = 'POSTPONED';
    statusLabelAr = 'مؤجلة';
  } else if (statusGroup === 4) {
    if (rawHomeScore !== null && rawAwayScore !== null) {
      status = 'FINISHED';
      statusLabelAr = 'انتهت';
    } else {
      status = 'POSTPONED';
      statusLabelAr = 'مؤجلة';
    }
  } else if (statusGroup === 3) {
    status = 'LIVE';
    minute = typeof g.gameTime === 'number' && g.gameTime > 0 ? Math.round(g.gameTime) : null;
    statusLabelAr = /half/i.test(statusText) ? 'استراحة' : minute ? `${minute}'` : 'مباشر';
  } else {
    status = 'SCHEDULED';
    statusLabelAr = 'لم تبدأ';
  }

  const roundNum = typeof g.roundNum === 'number' && g.roundNum > 0 ? g.roundNum : null;
  const rawStageName = (g.stageName || '').trim();
  const isKnockoutStage = /\b(round of \d+|last \d+|quarter|semi|final|3rd place|third place|play-?off|knockout)\b/i.test(
    rawStageName
  );
  const roundLabel =
    isKnockoutStage && rawStageName
      ? rawStageName
      : roundNum
      ? String(roundNum)
      : rawStageName || 'مباراة رسمية';

  const rawGroupName = (g.groupName || '').trim();
  const isInternalBracketCode =
    !rawGroupName ||
    isKnockoutStage ||
    /^(R\d+|QF\d*|SF\d*|F\d*|3RD|PO\d*)$/i.test(rawGroupName);

  return {
    supplementId: `s365-${g.id}`,
    seasonNum: g.seasonNum,
    roundNum,
    roundLabel,
    stageName: rawStageName || undefined,
    groupName: isInternalBracketCode ? undefined : rawGroupName,
    kickoffIso: g.startTime,
    status,
    statusLabelAr,
    minute,
    isAwarded,
    homeCompId: g.homeCompetitor.id,
    homeName,
    homeLongName: (g.homeCompetitor.longName || homeName).trim(),
    homeLogo: build365TeamLogo(g.homeCompetitor),
    homeScore: status === 'POSTPONED' || status === 'SCHEDULED' ? null : rawHomeScore,
    awayCompId: g.awayCompetitor.id,
    awayName,
    awayLongName: (g.awayCompetitor.longName || awayName).trim(),
    awayLogo: build365TeamLogo(g.awayCompetitor),
    awayScore: status === 'POSTPONED' || status === 'SCHEDULED' ? null : rawAwayScore,
  };
}

/**
 * Fetches ALL real match results (and upcoming fixtures) for the current season of a league
 * from 365Scores' match endpoints ONLY (never calls any standings endpoint).
 */
export async function fetchCompleteCurrentSeasonSupplement(params: {
  goalLeagueId: string;
  leagueNameEn: string;
  countryEn: string;
  maxPages?: number;
}): Promise<SupplementGameRecord[]> {
  const compId = await resolve365CompetitionId(
    params.goalLeagueId,
    params.leagueNameEn,
    params.countryEn
  );
  if (!compId) return [];

  const maxPages = params.maxPages ?? 14;
  const collected = new Map<number, SupplementGameRecord>();
  let currentSeasonNum: number | null = null;

  // 1. Walk results pages backwards until the entire current season (from Round 1) is collected
  let nextUrl: string | null =
    `${SUPPLEMENT_BASE}/web/games/results/?appTypeId=5&langId=1&competitions=${compId}`;

  interface ResultsPagePayload {
    competitions?: Raw365Competition[];
    games?: Raw365Game[];
    paging?: { previousPage?: string; nextPage?: string };
  }

  for (let page = 0; page < maxPages && nextUrl; page++) {
    const payload: ResultsPagePayload | null = await fetchJsonSafe<ResultsPagePayload>(nextUrl);

    if (!payload) break;
    if (currentSeasonNum === null && Array.isArray(payload.competitions) && payload.competitions.length > 0) {
      const targetComp = payload.competitions.find((c) => c.id === compId) || payload.competitions[0];
      const sn = targetComp?.currentSeasonNum;
      if (typeof sn === 'number' && sn > 0) {
        currentSeasonNum = sn;
      }
    }

    const games = Array.isArray(payload.games) ? payload.games : [];
    if (games.length === 0) break;

    let addedCurrentSeason = 0;
    for (const g of games) {
      if (typeof g.competitionId === 'number' && g.competitionId !== compId) {
        continue;
      }
      if (currentSeasonNum !== null && typeof g.seasonNum === 'number' && g.seasonNum !== currentSeasonNum) {
        continue;
      }
      const mapped = map365Game(g);
      if (mapped && !collected.has(g.id)) {
        collected.set(g.id, mapped);
        addedCurrentSeason++;
      }
    }

    // Stop once a full page contains zero games from the current season
    if (addedCurrentSeason === 0) break;
    const prevPath: string | undefined = payload.paging?.previousPage;
    nextUrl = prevPath ? (prevPath.startsWith('http') ? prevPath : `${SUPPLEMENT_BASE}${prevPath}`) : null;
  }

  // 2. Paginate ALL upcoming/live fixtures for the current season of this competition (e.g. full Round of 32 across multiple days)
  let nextFixtureUrl: string | null =
    `${SUPPLEMENT_BASE}/web/games/fixtures/?appTypeId=5&langId=1&competitions=${compId}`;
  const maxFixturePages = 5;

  for (let page = 0; page < maxFixturePages && nextFixtureUrl; page++) {
    const fixturesPayload: ResultsPagePayload | null = await fetchJsonSafe<ResultsPagePayload>(nextFixtureUrl);
    if (!fixturesPayload) break;

    if (
      currentSeasonNum === null &&
      Array.isArray(fixturesPayload.competitions) &&
      fixturesPayload.competitions.length > 0
    ) {
      const targetComp =
        fixturesPayload.competitions.find((c) => c.id === compId) || fixturesPayload.competitions[0];
      const sn = targetComp?.currentSeasonNum;
      if (typeof sn === 'number' && sn > 0) {
        currentSeasonNum = sn;
      }
    }

    const games = Array.isArray(fixturesPayload.games) ? fixturesPayload.games : [];
    if (games.length === 0) break;

    let addedUpcoming = 0;
    for (const g of games) {
      if (typeof g.competitionId === 'number' && g.competitionId !== compId) {
        continue;
      }
      if (currentSeasonNum !== null && typeof g.seasonNum === 'number' && g.seasonNum !== currentSeasonNum) {
        continue;
      }
      const mapped = map365Game(g);
      if (mapped && !collected.has(g.id)) {
        collected.set(g.id, mapped);
        addedUpcoming++;
      }
    }

    if (addedUpcoming === 0) break;
    const nxtPath: string | undefined = fixturesPayload.paging?.nextPage;
    nextFixtureUrl = nxtPath ? (nxtPath.startsWith('http') ? nxtPath : `${SUPPLEMENT_BASE}${nxtPath}`) : null;
  }

  return Array.from(collected.values());
}

/**
 * Fetches ONLY current-season upcoming/live fixtures for a known 365Scores competition ID
 * (cached for 5 minutes) so daily fixtures routes can supplement missing tournament rounds quickly.
 */
export async function fetch365CompetitionFixturesOnly(params: {
  compId: number;
  maxPages?: number;
}): Promise<SupplementGameRecord[]> {
  const { compId, maxPages = 4 } = params;
  const cacheKey = `supplement_365_comp_fixtures_v1_${compId}`;
  const cached = getGoalCacheEntry<SupplementGameRecord[]>(cacheKey, 5 * 60 * 1000);
  if (cached.fresh) {
    return cached.fresh;
  }

  interface FixturesPagePayload {
    competitions?: Raw365Competition[];
    games?: Raw365Game[];
    paging?: { nextPage?: string };
  }

  const collected = new Map<number, SupplementGameRecord>();
  let currentSeasonNum: number | null = null;
  let nextUrl: string | null =
    `${SUPPLEMENT_BASE}/web/games/fixtures/?appTypeId=5&langId=1&competitions=${compId}`;

  for (let page = 0; page < maxPages && nextUrl; page++) {
    const payload: FixturesPagePayload | null = await fetchJsonSafe<FixturesPagePayload>(nextUrl, 5000);
    if (!payload) break;

    if (currentSeasonNum === null && Array.isArray(payload.competitions) && payload.competitions.length > 0) {
      const targetComp = payload.competitions.find((c) => c.id === compId) || payload.competitions[0];
      const sn = targetComp?.currentSeasonNum;
      if (typeof sn === 'number' && sn > 0) {
        currentSeasonNum = sn;
      }
    }

    const games = Array.isArray(payload.games) ? payload.games : [];
    if (games.length === 0) break;

    let added = 0;
    for (const g of games) {
      if (typeof g.competitionId === 'number' && g.competitionId !== compId) continue;
      if (currentSeasonNum !== null && typeof g.seasonNum === 'number' && g.seasonNum !== currentSeasonNum) {
        continue;
      }
      const mapped = map365Game(g);
      if (mapped && !collected.has(g.id)) {
        collected.set(g.id, mapped);
        added++;
      }
    }

    if (added === 0) break;
    const nxtPath: string | undefined = payload.paging?.nextPage;
    nextUrl = nxtPath ? (nxtPath.startsWith('http') ? nxtPath : `${SUPPLEMENT_BASE}${nxtPath}`) : null;
  }

  const result = Array.from(collected.values());
  if (result.length > 0) {
    setGoalCacheEntry(cacheKey, result);
  }
  return result;
}

export interface SupplementSingleGameDetail {
  game: SupplementGameRecord;
  competitionId?: number;
  competitionName: string;
  competitionLogo: string;
  venueName?: string;
}

export async function fetch365SingleGameDetail(
  supplementOrNumericId: string
): Promise<SupplementSingleGameDetail | null> {
  const numericId = supplementOrNumericId.replace(/^s365-/i, '').trim();
  if (!/^\d+$/.test(numericId)) return null;

  interface SingleGamePayload {
    game?: Raw365Game & {
      competitionDisplayName?: string;
      venue?: { id?: number; name?: string };
    };
  }

  const payload = await fetchJsonSafe<SingleGamePayload>(
    `${SUPPLEMENT_BASE}/web/game/?appTypeId=5&langId=1&gameId=${numericId}`,
    7000
  );
  const rawGame = payload?.game;
  if (!rawGame) return null;

  const mapped = map365Game(rawGame);
  if (!mapped) return null;

  const compId = typeof rawGame.competitionId === 'number' ? rawGame.competitionId : undefined;
  const rawDisplay = (rawGame.competitionDisplayName || '').trim();
  // Clean prefix/suffix like "International, U17 World Cup - Round of 32" -> "U17 World Cup"
  const cleanCompName = rawDisplay
    .replace(/^International,\s*/i, '')
    .split(/\s*-\s*/)[0]
    .trim();

  const competitionLogo = compId
    ? `https://imagecache.365scores.com/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,dpr_2/v4/Competitions/${compId}`
    : '';

  return {
    game: mapped,
    competitionId: compId,
    competitionName: cleanCompName || 'International Cup',
    competitionLogo,
    venueName: rawGame.venue?.name?.trim() || undefined,
  };
}

const STOP_TEAM_WORDS = new Set([
  'fc',
  'sc',
  'ac',
  'cf',
  'as',
  'us',
  'rc',
  'rs',
  'rsb',
  'cr',
  'ir',
  'oc',
  'cod',
  'codm',
  'mas',
  'fus',
  'far',
  'wac',
  'rca',
  'irt',
  'husa',
  'kacm',
  'mat',
  'dhj',
  'uts',
  'club',
  'athletic',
  'athletique',
  'sportif',
  'sportive',
  'sporting',
  'riadh',
  'riadhi',
  'olympique',
  'olympic',
  'de',
  'du',
  'd',
  'el',
  'al',
  'la',
  'le',
  'les',
  'of',
  'the',
  'khemis',
  'renaissance',
  'difaa',
  'difa',
  'chabab',
  'union',
  'ittihad',
  'association',
]);

function canonicalizeTeamPhrase(raw: string): string {
  return normalizeAscii(raw)
    .replace(/\bwidad\b/g, 'wydad')
    .replace(/\bmoghreb\b/g, 'maghreb')
    .replace(/\bfes\b/g, 'fez')
    .replace(/\bjadidi\b/g, 'jadida')
    .replace(/\bdifa+\b/g, 'difaa')
    .replace(/\bberkan\b/g, 'berkane')
    .replace(/\bman\s+utd\b/g, 'manchester united')
    .replace(/\bman\s+city\b/g, 'manchester city')
    .replace(/\bwolves\b/g, 'wolverhampton')
    .replace(/\bspurs\b/g, 'tottenham')
    .replace(/\binter\s+milan\b/g, 'inter')
    .replace(/\bpsg\b/g, 'paris saint germain')
    .replace(/\bfar\s+rabat\b/g, 'far rabat')
    .replace(/\bcodm?\s+meknes\b/g, 'meknes');
}

function teamCoreTokens(raw: string): string[] {
  const canon = canonicalizeTeamPhrase(raw);
  const words = canon.split(' ').filter((w) => w.length >= 2);
  const filtered = words.filter((w) => !STOP_TEAM_WORDS.has(w));
  return filtered.length > 0 ? filtered : words;
}

function teamSimilarityScore(aName: string, bName: string, bLongName?: string): number {
  const aCanon = canonicalizeTeamPhrase(aName);
  const bCanon = canonicalizeTeamPhrase(bName);
  const bLongCanon = bLongName ? canonicalizeTeamPhrase(bLongName) : '';

  if (!aCanon || !bCanon) return 0;
  if (aCanon === bCanon || (bLongCanon && aCanon === bLongCanon)) return 100;
  if (
    aCanon.length >= 4 &&
    (bCanon.includes(aCanon) || aCanon.includes(bCanon) || (bLongCanon && bLongCanon.includes(aCanon)))
  ) {
    return 88;
  }

  const aTokens = teamCoreTokens(aName);
  const bTokens = Array.from(new Set([...teamCoreTokens(bName), ...(bLongName ? teamCoreTokens(bLongName) : [])]));
  if (aTokens.length === 0 || bTokens.length === 0) return 0;

  let matches = 0;
  for (const at of aTokens) {
    if (
      bTokens.some(
        (bt) =>
          bt === at ||
          (at.length >= 5 && bt.length >= 5 && (bt.startsWith(at.slice(0, 5)) || at.startsWith(bt.slice(0, 5))))
      )
    ) {
      matches++;
    }
  }
  if (matches === 0) return 0;

  // Distinguish teams from the same city (e.g. FAR Rabat vs FUS Rabat, Wydad AC vs Wydad Temara, Raja vs Wydad)
  const aAll = new Set(aCanon.split(' '));
  const bAll = new Set(`${bCanon} ${bLongCanon}`.split(' '));
  if (aAll.has('far') && bAll.has('fus')) return 0;
  if (aAll.has('fus') && bAll.has('far')) return 0;
  if (aAll.has('raja') && bAll.has('wydad')) return 0;
  if (aAll.has('wydad') && bAll.has('raja')) return 0;
  if (aAll.has('temara') !== bAll.has('temara') && (aAll.has('wydad') || bAll.has('wydad'))) return 0;
  if (aAll.has('tetouan') && bAll.has('fez')) return 0;
  if (aAll.has('fez') && bAll.has('tetouan')) return 0;

  const recall = matches / aTokens.length;
  const precision = matches / Math.min(bTokens.length, Math.max(aTokens.length, 2));
  return Math.round(((recall * 0.65 + precision * 0.35) * 85));
}

function parseNumericRound(round?: string): number | null {
  if (!round) return null;
  const m = round.match(/\d+/);
  return m ? Number(m[0]) : null;
}

function formatArabicDateAndTime(iso: string): { kickoffTime: string; matchDateFormatted: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { kickoffTime: '00:00', matchDateFormatted: iso.slice(0, 10) };
  }
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const matchDateFormatted = d.toLocaleDateString('ar-MA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { kickoffTime: `${hh}:${mm}`, matchDateFormatted };
}

/**
 * Merges real supplement matches with GoalAPI matches:
 * - Maps 365Scores team IDs 1-to-1 onto GoalAPI's canonical team IDs/names/logos (zero duplicate teams!)
 * - Upgrades overlapping matches if an official Awarded result or finished score supersedes a stale GoalAPI record
 * - Adds any missing real season matches that GoalAPI's database failed to ingest
 * - Preserves GoalAPI match IDs for all overlapping matches so Match Center (events/lineups/stats) works seamlessly
 */
export function mergeSupplementMatchesWithGoalApi<T extends SupplementMatchBase>(params: {
  goalMatches: T[];
  supplementGames: SupplementGameRecord[];
  leagueMeta: {
    id: string;
    name: string;
    country: string;
    logo: string;
  };
}): T[] {
  const { goalMatches, supplementGames, leagueMeta } = params;
  if (supplementGames.length === 0) return goalMatches;

  // Build GoalAPI canonical team directory (prefer newest matches for freshest team IDs & logos)
  interface GoalTeamRef {
    id: string;
    name: string;
    logo: string;
    latestTs: number;
  }
  const goalTeams = new Map<string, GoalTeamRef>();
  const registerGoalTeam = (id?: string, name?: string, logo?: string, ts = 0) => {
    const cleanName = (name || '').trim();
    if (!cleanName) return;
    const key = (id || '').trim() || `name:${normalizeAscii(cleanName)}`;
    const prev = goalTeams.get(key);
    if (!prev || ts >= prev.latestTs) {
      goalTeams.set(key, {
        id: (id || '').trim() || prev?.id || '',
        name: cleanName,
        logo: logo || prev?.logo || '',
        latestTs: Math.max(ts, prev?.latestTs || 0),
      });
    } else if (!prev.logo && logo) {
      prev.logo = logo;
    }
  };

  for (const gm of goalMatches) {
    const ts = Date.parse(gm.kickoffIso) || 0;
    registerGoalTeam(gm.homeTeamId, gm.homeTeam, gm.homeLogo, ts);
    registerGoalTeam(gm.awayTeamId, gm.awayTeam, gm.awayLogo, ts);
  }

  // Pass 1: Learn exact 365Scores competitorId -> GoalAPI team mapping from overlapping fixtures (±2 days)
  const compToGoalTeam = new Map<number, GoalTeamRef>();
  const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;

  for (const sg of supplementGames) {
    const sgTs = Date.parse(sg.kickoffIso);
    if (!Number.isFinite(sgTs)) continue;
    for (const gm of goalMatches) {
      const gmTs = Date.parse(gm.kickoffIso);
      if (!Number.isFinite(gmTs) || Math.abs(sgTs - gmTs) > TWO_DAYS_MS) continue;

      const hSim = teamSimilarityScore(gm.homeTeam, sg.homeName, sg.homeLongName);
      const aSim = teamSimilarityScore(gm.awayTeam, sg.awayName, sg.awayLongName);
      const sameScore =
        sg.homeScore !== null &&
        gm.homeScore !== null &&
        sg.homeScore === gm.homeScore &&
        sg.awayScore === gm.awayScore;

      if ((hSim >= 55 && aSim >= 55) || (sameScore && (hSim >= 75 || aSim >= 75))) {
        const hRef = goalTeams.get((gm.homeTeamId || '').trim() || `name:${normalizeAscii(gm.homeTeam)}`);
        const aRef = goalTeams.get((gm.awayTeamId || '').trim() || `name:${normalizeAscii(gm.awayTeam)}`);
        if (hRef && !compToGoalTeam.has(sg.homeCompId)) compToGoalTeam.set(sg.homeCompId, hRef);
        if (aRef && !compToGoalTeam.has(sg.awayCompId)) compToGoalTeam.set(sg.awayCompId, aRef);
      }
    }
  }

  // Pass 2: Map any remaining 365Scores competitors via fuzzy name + longName matching against GoalAPI teams
  const allGoalTeamRefs = Array.from(goalTeams.values());
  const usedGoalIds = new Set(Array.from(compToGoalTeam.values()).map((r) => r.id || r.name));
  const resolveTeamRef = (compId: number, name: string, longName: string, logo: string): GoalTeamRef => {
    const existing = compToGoalTeam.get(compId);
    if (existing) return existing;

    let bestRef: GoalTeamRef | null = null;
    let bestScore = 0;
    for (const ref of allGoalTeamRefs) {
      let score = teamSimilarityScore(ref.name, name, longName);
      // Slight preference for unassigned teams and teams active recently
      if (score >= 60 && !usedGoalIds.has(ref.id || ref.name)) score += 6;
      if (score > bestScore) {
        bestScore = score;
        bestRef = ref;
      }
    }

    if (bestRef && bestScore >= 60) {
      compToGoalTeam.set(compId, bestRef);
      usedGoalIds.add(bestRef.id || bestRef.name);
      return bestRef;
    }

    const fallback: GoalTeamRef = {
      id: `s365-team-${compId}`,
      name,
      logo,
      latestTs: 0,
    };
    compToGoalTeam.set(compId, fallback);
    return fallback;
  };

  for (const sg of supplementGames) {
    const hRef = resolveTeamRef(sg.homeCompId, sg.homeName, sg.homeLongName, sg.homeLogo);
    const aRef = resolveTeamRef(sg.awayCompId, sg.awayName, sg.awayLongName, sg.awayLogo);
    if (!hRef.logo && sg.homeLogo) hRef.logo = sg.homeLogo;
    if (!aRef.logo && sg.awayLogo) aRef.logo = sg.awayLogo;
  }

  // Pre-index finished/live supplement games by (homeKey, awayKey, roundNum) so postponed duplicates of rescheduled matches are skipped
  const activeSuppByRoundPair = new Set<string>();
  for (const sg of supplementGames) {
    if (sg.status === 'FINISHED' || sg.status === 'LIVE') {
      const hRef = compToGoalTeam.get(sg.homeCompId)!;
      const aRef = compToGoalTeam.get(sg.awayCompId)!;
      const hKey = hRef.id || canonicalizeTeamPhrase(hRef.name);
      const aKey = aRef.id || canonicalizeTeamPhrase(aRef.name);
      if (sg.roundNum !== null) {
        activeSuppByRoundPair.add(`${hKey}::${aKey}::${sg.roundNum}`);
      }
    }
  }

  // Pass 3: Merge into a cloned GoalAPI array, updating stale/awarded overlapping matches and appending missing ones
  const merged: T[] = goalMatches.map((m) => ({ ...m }));
  const THREE_HALF_DAYS_MS = 3.5 * 24 * 60 * 60 * 1000;
  const ONE_FORTY_DAYS_MS = 140 * 24 * 60 * 60 * 1000;

  const teamKeyOf = (id?: string, name?: string) => (id || '').trim() || canonicalizeTeamPhrase(name || '');

  for (const sg of supplementGames) {
    const hRef = compToGoalTeam.get(sg.homeCompId)!;
    const aRef = compToGoalTeam.get(sg.awayCompId)!;
    const hKey = teamKeyOf(hRef.id, hRef.name);
    const aKey = teamKeyOf(aRef.id, aRef.name);

    // Skip postponed placeholder if the exact same round fixture was already rescheduled & played
    if (sg.status === 'POSTPONED' && sg.roundNum !== null) {
      if (activeSuppByRoundPair.has(`${hKey}::${aKey}::${sg.roundNum}`)) {
        continue;
      }
    }

    const sgTs = Date.parse(sg.kickoffIso);

    // Find matching GoalAPI fixture
    let matchIdx = -1;
    for (let i = 0; i < merged.length; i++) {
      const gm = merged[i];
      const gmHomeKey = teamKeyOf(gm.homeTeamId, gm.homeTeam);
      const gmAwayKey = teamKeyOf(gm.awayTeamId, gm.awayTeam);
      if (gmHomeKey !== hKey || gmAwayKey !== aKey) continue;

      const gmTs = Date.parse(gm.kickoffIso);
      if (Number.isFinite(sgTs) && Number.isFinite(gmTs)) {
        const diffMs = Math.abs(sgTs - gmTs);
        if (diffMs <= THREE_HALF_DAYS_MS) {
          matchIdx = i;
          break;
        }
        const gmRound = parseNumericRound(gm.round);
        if (sg.roundNum !== null && gmRound !== null && sg.roundNum === gmRound && diffMs <= ONE_FORTY_DAYS_MS) {
          matchIdx = i;
          break;
        }
      }
    }

    if (matchIdx >= 0) {
      const existing = merged[matchIdx];
      // Upgrade if supplement has official Awarded disciplinary result, or finished/live score that GoalAPI missed
      const shouldReplaceScore =
        (sg.isAwarded && sg.status === 'FINISHED' && sg.homeScore !== null && sg.awayScore !== null) ||
        (sg.status === 'FINISHED' &&
          sg.homeScore !== null &&
          sg.awayScore !== null &&
          (existing.status !== 'FINISHED' || existing.homeScore === null || existing.awayScore === null)) ||
        (sg.status === 'LIVE' && existing.status === 'SCHEDULED');

      if (shouldReplaceScore) {
        merged[matchIdx] = {
          ...existing,
          status: sg.status,
          statusLabelAr: sg.statusLabelAr,
          minute: sg.minute,
          homeScore: sg.homeScore,
          awayScore: sg.awayScore,
          round: existing.round && existing.round !== 'مباراة رسمية' ? existing.round : sg.roundLabel,
        };
      }
      continue;
    }

    // Missing from GoalAPI — add as a full normalized match record!
    const { kickoffTime, matchDateFormatted } = formatArabicDateAndTime(sg.kickoffIso);
    const addedMatch = {
      id: sg.supplementId,
      leagueId: leagueMeta.id,
      leagueName: leagueMeta.name,
      leagueCountry: leagueMeta.country,
      leagueLogo: leagueMeta.logo,
      round: sg.roundLabel,
      stageName: sg.stageName,
      groupName: sg.groupName,
      season: undefined,
      kickoffIso: sg.kickoffIso,
      kickoffTime,
      matchDateFormatted,
      status: sg.status,
      statusLabelAr: sg.statusLabelAr,
      minute: sg.minute,
      homeTeam: hRef.name,
      homeTeamId: hRef.id || undefined,
      homeLogo: hRef.logo || sg.homeLogo,
      homeScore: sg.homeScore,
      homeHalftimeScore: null,
      awayTeam: aRef.name,
      awayTeamId: aRef.id || undefined,
      awayLogo: aRef.logo || sg.awayLogo,
      awayScore: sg.awayScore,
      awayHalftimeScore: null,
      venue: undefined,
      referee: undefined,
    } as T;

    merged.push(addedMatch);
  }

  return merged;
}

export interface SupplementGoalEvent {
  scorerName: string;
  scorerId?: string;
  assistName?: string;
  assistId?: string;
  teamSide: 'home' | 'away';
  isPenalty: boolean;
  isOwnGoal: boolean;
}

interface Raw365GameMember {
  id: number;
  athleteId?: number;
  competitorId?: number;
  name?: string;
  shortName?: string;
}

interface Raw365GameEvent {
  competitorId?: number;
  statusId?: number;
  stageId?: number;
  gameTime?: number;
  addedTime?: number;
  playerId?: number;
  extraPlayers?: number[];
  eventType?: {
    id?: number;
    name?: string;
    subTypeId?: number;
    subTypeName?: string;
  };
}

interface Raw365GameDetailPayload {
  game?: {
    id?: number;
    homeCompetitor?: { id?: number; score?: number };
    awayCompetitor?: { id?: number; score?: number };
    members?: Raw365GameMember[];
    events?: Raw365GameEvent[];
  };
}

/**
 * Fetches real goal events (open-play, penalties, own goals, and assists) for a 365Scores
 * supplemented match (`s365-<gameId>`), strictly excluding disallowed goals and penalty shootouts.
 * Returns `null` on network/API failure so callers never mistakenly cache 0 goals.
 */
export async function fetch365GameGoalEvents(
  supplementOrNumericId: string
): Promise<SupplementGoalEvent[] | null> {
  const numericId = supplementOrNumericId.replace(/^s365-/i, '').trim();
  if (!/^\d+$/.test(numericId)) return null;

  const payload = await fetchJsonSafe<Raw365GameDetailPayload>(
    `${SUPPLEMENT_BASE}/web/game/?appTypeId=5&langId=1&gameId=${numericId}`,
    7500
  );
  if (!payload || !payload.game) return null;

  const game = payload.game;
  const awayCompId = game.awayCompetitor?.id;
  const memberById = new Map<number, Raw365GameMember>();
  for (const m of game.members || []) {
    if (typeof m.id === 'number') {
      memberById.set(m.id, m);
    }
  }

  const rawEvents = Array.isArray(game.events) ? game.events : [];
  const goals: SupplementGoalEvent[] = [];

  for (const ev of rawEvents) {
    // 365Scores eventType.id === 1 is Goal (id === 11 is Goal Disallowed, etc.)
    if (ev.eventType?.id !== 1) continue;

    const eventName = String(ev.eventType?.name || '').toLowerCase();
    const subTypeName = String(ev.eventType?.subTypeName || '').toLowerCase();
    const subTypeId = ev.eventType?.subTypeId;

    // Exclude penalty shootouts, missed penalties, and disallowed/cancelled goals
    if (
      (typeof ev.gameTime === 'number' && ev.gameTime > 120) ||
      ev.stageId === 13 ||
      ev.statusId === 13 ||
      ev.stageId === 14 ||
      /shootout|disallowed|cancelled|canceled|missed/i.test(`${eventName} ${subTypeName}`)
    ) {
      continue;
    }

    const scorerMember = typeof ev.playerId === 'number' ? memberById.get(ev.playerId) : undefined;
    const scorerName = (scorerMember?.name || scorerMember?.shortName || '').trim();
    if (!scorerName || scorerName.length < 2) continue;

    const isOwnGoal = subTypeId === 2 || /own\s*goal/i.test(subTypeName);
    const isPenalty = !isOwnGoal && (subTypeId === 3 || /penalt/i.test(subTypeName));
    const teamSide: 'home' | 'away' =
      typeof awayCompId === 'number' && ev.competitorId === awayCompId ? 'away' : 'home';

    const scorerId = scorerMember?.athleteId
      ? `s365:${scorerMember.athleteId}`
      : scorerMember?.id
      ? `s365m:${scorerMember.id}`
      : undefined;

    let assistName: string | undefined;
    let assistId: string | undefined;
    if (!isOwnGoal && Array.isArray(ev.extraPlayers) && ev.extraPlayers.length > 0) {
      const assistMember = memberById.get(ev.extraPlayers[0]);
      const aName = (assistMember?.name || assistMember?.shortName || '').trim();
      if (aName && aName.length >= 2) {
        assistName = aName;
        assistId = assistMember?.athleteId
          ? `s365:${assistMember.athleteId}`
          : assistMember?.id
          ? `s365m:${assistMember.id}`
          : undefined;
      }
    }

    goals.push({
      scorerName,
      scorerId,
      assistName,
      assistId,
      teamSide,
      isPenalty,
      isOwnGoal,
    });
  }

  return goals;
}

interface Raw365StatsRow {
  position?: number;
  secondaryStatName?: string;
  entity?: {
    id?: number;
    name?: string;
    shortName?: string;
    competitorId?: number;
    imageVersion?: number;
  };
  stats?: Array<{ typeId?: number; value?: string | number }>;
}

interface Raw365StatsTable {
  id?: number;
  name?: string;
  rows?: Raw365StatsRow[];
  statsTypes?: Array<{ typeId?: number; name?: string }>;
}

interface Raw365StatsPayload {
  competitors?: Raw365Competitor[];
  stats?: {
    athletesStats?: {
      tables?: Raw365StatsTable[];
    };
  };
}

const STATS_CACHE_TTL_MS = 5 * 60 * 1000;

function parseNumericStatValue(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round(v);
  if (typeof v === 'string') {
    const cleaned = v.replace(/[^\d.-]/g, '').trim();
    const n = Number(cleaned);
    if (Number.isFinite(n)) return Math.round(n);
  }
  return 0;
}

function build365AthletePhoto(athleteId?: number, imageVersion?: number): string {
  if (!athleteId || !imageVersion) return '';
  return `https://imagecache.365scores.com/image/upload/f_png,w_256,h_256,c_limit,q_auto:eco,dpr_2/v${imageVersion}/Athletes/${athleteId}`;
}

/**
 * Fetches official current-season competition Top Scorers (with Goals, Assists, and Penalties)
 * from 365Scores stats, mapping each player's club cleanly to GoalAPI's canonical team IDs/names/logos.
 */
export async function fetch365CompetitionTopScorers(params: {
  goalLeagueId: string;
  leagueNameEn: string;
  countryEn: string;
  goalMatches?: SupplementMatchBase[];
  limit?: number;
}): Promise<NormalizedTopScorer[]> {
  const compId = await resolve365CompetitionId(
    params.goalLeagueId,
    params.leagueNameEn,
    params.countryEn
  );
  if (!compId) return [];

  const cacheKey = `supplement_365_stats_v1_${compId}`;
  const cached = getGoalCacheEntry<Raw365StatsPayload>(cacheKey, STATS_CACHE_TTL_MS);
  let payload = cached.fresh;
  if (!payload) {
    payload = await fetchJsonSafe<Raw365StatsPayload>(
      `${SUPPLEMENT_BASE}/web/stats/?appTypeId=5&langId=1&competitions=${compId}`,
      7000
    );
    if (payload && payload.stats?.athletesStats?.tables) {
      setGoalCacheEntry(cacheKey, payload);
    } else if (cached.stale) {
      payload = cached.stale;
    }
  }

  const tables = payload?.stats?.athletesStats?.tables;
  if (!Array.isArray(tables) || tables.length === 0) return [];

  const goalsTable =
    tables.find((t) => /^goals$/i.test((t.name || '').trim())) ||
    tables.find((t) => (t.statsTypes || []).some((st) => st.typeId === 1));
  if (!goalsTable || !Array.isArray(goalsTable.rows) || goalsTable.rows.length === 0) {
    return [];
  }

  const assistsTable =
    tables.find((t) => /^assists$/i.test((t.name || '').trim())) ||
    tables.find((t) => (t.statsTypes || []).some((st) => st.typeId === 2));
  const gaTable = tables.find((t) => /^goals\s*(?:and|\+)\s*assists$/i.test((t.name || '').trim()));
  const penTable = tables.find((t) => /^penalties\s*scored$/i.test((t.name || '').trim()));

  const assistsByAthleteId = new Map<number, number>();
  for (const r of assistsTable?.rows || []) {
    const aid = r.entity?.id;
    if (typeof aid !== 'number') continue;
    const st = (r.stats || []).find((x) => x.typeId === 2) || r.stats?.[0];
    assistsByAthleteId.set(aid, Math.max(0, parseNumericStatValue(st?.value)));
  }

  const gaByAthleteId = new Map<number, number>();
  for (const r of gaTable?.rows || []) {
    const aid = r.entity?.id;
    if (typeof aid !== 'number') continue;
    const val = parseNumericStatValue(r.stats?.[0]?.value);
    if (val > 0) gaByAthleteId.set(aid, val);
  }

  const penByAthleteId = new Map<number, number>();
  for (const r of penTable?.rows || []) {
    const aid = r.entity?.id;
    if (typeof aid !== 'number') continue;
    const val = parseNumericStatValue(r.stats?.[0]?.value);
    if (val > 0) penByAthleteId.set(aid, val);
  }

  // Build GoalAPI canonical team list so team IDs/names/logos align 1-to-1 with Standings & Team Center
  interface CanonicalTeam {
    id: string;
    name: string;
    logo: string;
  }
  const goalTeamMap = new Map<string, CanonicalTeam>();
  for (const gm of params.goalMatches || []) {
    if (gm.homeTeam) {
      const k = (gm.homeTeamId || '').trim() || `name:${normalizeAscii(gm.homeTeam)}`;
      if (!goalTeamMap.has(k)) {
        goalTeamMap.set(k, { id: (gm.homeTeamId || '').trim(), name: gm.homeTeam, logo: gm.homeLogo || '' });
      }
    }
    if (gm.awayTeam) {
      const k = (gm.awayTeamId || '').trim() || `name:${normalizeAscii(gm.awayTeam)}`;
      if (!goalTeamMap.has(k)) {
        goalTeamMap.set(k, { id: (gm.awayTeamId || '').trim(), name: gm.awayTeam, logo: gm.awayLogo || '' });
      }
    }
  }
  const canonicalTeams = Array.from(goalTeamMap.values());

  const compById = new Map<number, Raw365Competitor>();
  for (const c of payload?.competitors || []) {
    if (typeof c.id === 'number') compById.set(c.id, c);
  }

  const resolvedTeamCache = new Map<number, CanonicalTeam>();
  const resolveTeamForCompId = (competitorId?: number): CanonicalTeam => {
    if (typeof competitorId !== 'number') {
      return { id: '', name: '', logo: '' };
    }
    const hit = resolvedTeamCache.get(competitorId);
    if (hit) return hit;

    const comp = compById.get(competitorId);
    const compName = (comp?.name || '').trim();
    const compLongName = (comp?.longName || compName).trim();

    let bestTeam: CanonicalTeam | null = null;
    let bestScore = 0;
    if (compName) {
      for (const gt of canonicalTeams) {
        const s = teamSimilarityScore(gt.name, compName, compLongName);
        if (s > bestScore) {
          bestScore = s;
          bestTeam = gt;
        }
      }
    }

    const result: CanonicalTeam =
      bestTeam && bestScore >= 60
        ? {
            id: bestTeam.id,
            name: bestTeam.name,
            logo: bestTeam.logo || build365TeamLogo(comp),
          }
        : {
            id: '',
            name: compName,
            logo: build365TeamLogo(comp),
          };
    resolvedTeamCache.set(competitorId, result);
    return result;
  };

  const rows: NormalizedTopScorer[] = [];
  const seenAthleteIds = new Set<number>();

  for (const r of goalsTable.rows) {
    const aid = r.entity?.id;
    const playerName = (r.entity?.name || r.entity?.shortName || '').trim();
    if (!playerName || playerName.length < 2) continue;
    if (typeof aid === 'number') {
      if (seenAthleteIds.has(aid)) continue;
      seenAthleteIds.add(aid);
    }

    const goalsStat = (r.stats || []).find((x) => x.typeId === 1) || r.stats?.[0];
    const goals = parseNumericStatValue(goalsStat?.value);
    if (goals <= 0) continue;

    const penStat = (r.stats || []).find((x) => x.typeId === 10);
    let penalties = penStat ? parseNumericStatValue(penStat.value) : 0;
    if (penalties === 0 && typeof aid === 'number' && penByAthleteId.has(aid)) {
      penalties = penByAthleteId.get(aid) || 0;
    }
    if (penalties === 0 && typeof r.secondaryStatName === 'string') {
      const m = r.secondaryStatName.match(/penalt[^0-9]*(\d+)/i);
      if (m) penalties = parseNumericStatValue(m[1]);
    }
    if (penalties > goals) penalties = goals;

    let assists = 0;
    if (typeof aid === 'number') {
      if (assistsByAthleteId.has(aid)) {
        assists = assistsByAthleteId.get(aid) || 0;
      } else if (gaByAthleteId.has(aid)) {
        assists = Math.max(0, (gaByAthleteId.get(aid) || 0) - goals);
      }
    }

    const team = resolveTeamForCompId(r.entity?.competitorId);
    rows.push({
      rank: 0,
      playerId: typeof aid === 'number' ? `s365:${aid}` : `s365:${normalizeAscii(playerName)}`,
      playerName,
      playerPhoto: build365AthletePhoto(aid, r.entity?.imageVersion),
      teamId: team.id,
      teamName: team.name,
      teamLogo: team.logo,
      goals,
      assists,
      penalties: penalties > 0 ? penalties : undefined,
      appearances: 0,
    });
  }

  const limit = params.limit ?? 30;
  return rows
    .sort((a, b) => {
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (b.assists !== a.assists) return b.assists - a.assists;
      const pa = a.penalties ?? 0;
      const pb = b.penalties ?? 0;
      if (pa !== pb) return pa - pb;
      return a.playerName.localeCompare(b.playerName);
    })
    .slice(0, limit)
    .map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
}
