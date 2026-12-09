import { getGoalCacheEntry, setGoalCacheEntry } from './goalApiCache.ts';
import type { NormalizedTopScorer } from './goalApiNormalizers.ts';

export interface ScorerMatchInput {
  id: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  kickoffIso?: string;
  homeTeam: string;
  homeTeamId?: string;
  homeLogo?: string;
  homeScore?: number | null;
  awayTeam: string;
  awayTeamId?: string;
  awayLogo?: string;
  awayScore?: number | null;
}

export interface RawGoalEventRecord {
  scorerName: string;
  scorerId?: string;
  assistName?: string;
  assistId?: string;
  teamSide: 'home' | 'away';
  isPenalty: boolean;
  isOwnGoal: boolean;
}

export interface ScorersCalculationMeta {
  analyzedMatches: number;
  totalScoringMatches: number;
  isComplete: boolean;
  source: 'calculated' | 'official';
}

const FINISHED_EVENTS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for finished matches with extracted goals
const FINISHED_EMPTY_EVENTS_CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours if API returned 0 events for a scoring match (allows backfill)
const LIVE_EVENTS_CACHE_TTL_MS = 90 * 1000; // 90 seconds for live matches

function cleanPlayerDisplayName(raw: string): {
  name: string;
  hasOwnGoalTag: boolean;
  hasPenaltyTag: boolean;
} {
  let s = raw.trim();
  const hasOwnGoalTag = /\((?:og|o\.g\.|own\s*goal|csc)\)/i.test(s) || /\bown\s*goal\b/i.test(s);
  const hasPenaltyTag = /\((?:pen\.?|p|pk|penalty)\)/i.test(s);
  s = s
    .replace(/\((?:og|o\.g\.|own\s*goal|csc|pen\.?|p|pk|penalty)\)/gi, '')
    .replace(/\bown\s*goal\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { name: s, hasOwnGoalTag, hasPenaltyTag };
}

function isUsablePlayerName(name: string): boolean {
  const s = name.trim().toLowerCase();
  if (!s || s.length < 2) return false;
  if (s === 'لاعب' || s === 'player' || s === 'unknown' || s === 'n/a' || s === 'null' || s === 'undefined') {
    return false;
  }
  return true;
}

export function normalizePlayerLookupKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-'’`´.]/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06ff\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractNameString(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const n = o.name ?? o.playerName ?? o.fullName ?? o.shortName ?? '';
    return typeof n === 'string' ? n.trim() : '';
  }
  return '';
}

function extractIdString(v: unknown): string {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const id = o.id ?? o.playerId ?? o.playerKey ?? '';
    if (typeof id === 'string' && id.trim()) return id.trim();
    if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  }
  return '';
}

function extractMinuteNumber(ev: Record<string, unknown>): number | null {
  const raw = ev.minute ?? ev.time ?? ev.elapsed ?? ev.gameTime;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const m = raw.match(/\d+/);
    if (m) return Number(m[0]);
  }
  return null;
}

function isPreParsedGoalEventArray(raw: unknown): raw is RawGoalEventRecord[] {
  if (!Array.isArray(raw)) return false;
  if (raw.length === 0) return true;
  const first = raw[0];
  return Boolean(
    first &&
      typeof first === 'object' &&
      typeof (first as RawGoalEventRecord).scorerName === 'string' &&
      ((first as RawGoalEventRecord).teamSide === 'home' ||
        (first as RawGoalEventRecord).teamSide === 'away') &&
      typeof (first as RawGoalEventRecord).isOwnGoal === 'boolean' &&
      typeof (first as RawGoalEventRecord).isPenalty === 'boolean'
  );
}

function extractEventList(rawBody: unknown): Record<string, unknown>[] {
  if (!rawBody) return [];
  const root =
    typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : rawBody;

  let list: unknown[] = [];
  if (Array.isArray(root)) {
    list = root;
  } else if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;
    if (Array.isArray(obj.events)) list = obj.events;
    else if (Array.isArray(obj.goalscorers)) list = obj.goalscorers;
    else if (Array.isArray(obj.goals)) list = obj.goals;
  }

  return list.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
}

/**
 * Extracts valid open-play & penalty goals (with optional assists) from GoalAPI match events,
 * pre-parsed supplement goal arrays, or embedded match goalscorers arrays, strictly excluding
 * own goals (flagged as isOwnGoal=true), missed/disallowed penalties, and penalty shootouts.
 */
export function extractGoalEventsFromPayload(
  rawEventsBody: unknown,
  match: ScorerMatchInput,
  rawFixtureObj?: Record<string, unknown> | null
): RawGoalEventRecord[] {
  if (isPreParsedGoalEventArray(rawEventsBody) && rawEventsBody.length > 0) {
    return rawEventsBody;
  }

  const items: Record<string, unknown>[] = [];
  const fromEvents = extractEventList(rawEventsBody);
  if (fromEvents.length > 0) {
    items.push(...fromEvents);
  } else if (rawFixtureObj) {
    const fromFixture = extractEventList(rawFixtureObj);
    if (fromFixture.length > 0) items.push(...fromFixture);
  }

  const goals: RawGoalEventRecord[] = [];
  const seenEventKeys = new Set<string>();
  const homeId = (match.homeTeamId || '').trim();
  const awayId = (match.awayTeamId || '').trim();
  const homeNameLow = match.homeTeam.toLowerCase().trim();
  const awayNameLow = match.awayTeam.toLowerCase().trim();

  for (const ev of items) {
    const rawType = String(ev.type || ev.eventType || ev.event || '').toLowerCase().trim();
    const rawInfo = String(
      ev.info || ev.detail || ev.subType || ev.description || ev.comment || ''
    )
      .toLowerCase()
      .trim();
    const rawPeriod = String(ev.period || ev.matchPeriod || ev.stage || '').toLowerCase().trim();
    const minuteNum = extractMinuteNumber(ev);

    // Exclude cards, substitutions, VAR, missed/disallowed goals, and post-match penalty shootouts
    if (
      rawType.includes('card') ||
      rawType.includes('sub') ||
      rawType.includes('var') ||
      rawType.includes('miss') ||
      rawType.includes('disallow') ||
      rawType.includes('cancel') ||
      rawInfo.includes('missed') ||
      rawInfo.includes('cancelled') ||
      rawInfo.includes('canceled') ||
      rawInfo.includes('disallowed') ||
      rawType.includes('shootout') ||
      rawInfo.includes('shootout') ||
      rawPeriod.includes('shootout') ||
      rawPeriod === 'penalties' ||
      rawPeriod === 'penalty_shootout' ||
      rawPeriod === 'pso' ||
      (minuteNum !== null && minuteNum > 120)
    ) {
      continue;
    }

    const homeScorerRaw = extractNameString(ev.homeScorer ?? ev.home_scorer);
    const awayScorerRaw = extractNameString(ev.awayScorer ?? ev.away_scorer);
    const hasHomeScorer = Boolean(homeScorerRaw);
    const hasAwayScorer = Boolean(awayScorerRaw);

    const isGoalEvent =
      rawType.includes('goal') ||
      rawType === 'score' ||
      rawType === 'penalty' ||
      hasHomeScorer ||
      hasAwayScorer;

    if (!isGoalEvent) continue;

    // Resolve team side
    let teamSide: 'home' | 'away' = 'home';
    if (hasAwayScorer && !hasHomeScorer) {
      teamSide = 'away';
    } else if (hasHomeScorer && !hasAwayScorer) {
      teamSide = 'home';
    } else if (typeof ev.isHome === 'boolean') {
      teamSide = ev.isHome ? 'home' : 'away';
    } else if (typeof ev.isAway === 'boolean') {
      teamSide = ev.isAway ? 'away' : 'home';
    } else {
      const sideStr = String(ev.teamSide || ev.side || ev.team || '').toLowerCase().trim();
      const evTeamId = extractIdString(ev.teamId ?? ev.team_id ?? ev.team);
      const evTeamName = extractNameString(ev.teamName ?? ev.team_name ?? ev.team).toLowerCase();

      if (sideStr === 'away' || sideStr === 'a' || sideStr === '2') {
        teamSide = 'away';
      } else if (sideStr === 'home' || sideStr === 'h' || sideStr === '1') {
        teamSide = 'home';
      } else if (awayId && evTeamId && evTeamId === awayId) {
        teamSide = 'away';
      } else if (homeId && evTeamId && evTeamId === homeId) {
        teamSide = 'home';
      } else if (awayNameLow && evTeamName && evTeamName === awayNameLow) {
        teamSide = 'away';
      } else if (homeNameLow && evTeamName && evTeamName === homeNameLow) {
        teamSide = 'home';
      }
    }

    const rawScorerName =
      homeScorerRaw ||
      awayScorerRaw ||
      extractNameString(ev.playerName ?? ev.player_name ?? ev.scorer ?? ev.player);
    const cleanedScorer = cleanPlayerDisplayName(rawScorerName);
    if (!isUsablePlayerName(cleanedScorer.name)) continue;

    const isOwnGoal =
      Boolean(ev.isOwnGoal || ev.ownGoal || ev.own_goal) ||
      rawType.includes('own') ||
      rawInfo.includes('own goal') ||
      rawInfo === 'own' ||
      cleanedScorer.hasOwnGoalTag;

    const isPenalty =
      !isOwnGoal &&
      (Boolean(ev.isPenalty || ev.penalty) ||
        rawType.includes('pen') ||
        rawInfo.includes('pen') ||
        cleanedScorer.hasPenaltyTag);

    const scorerId =
      extractIdString(
        teamSide === 'home'
          ? ev.homeScorerId ?? ev.home_scorer_id ?? ev.playerId ?? ev.player_id ?? ev.scorerId ?? ev.player
          : ev.awayScorerId ?? ev.away_scorer_id ?? ev.playerId ?? ev.player_id ?? ev.scorerId ?? ev.player
      ) || undefined;

    const rawAssistName = extractNameString(
      teamSide === 'home'
        ? ev.homeAssist ?? ev.home_assist ?? ev.assistName ?? ev.assist_name ?? ev.assist
        : ev.awayAssist ?? ev.away_assist ?? ev.assistName ?? ev.assist_name ?? ev.assist
    );
    const cleanedAssist = cleanPlayerDisplayName(rawAssistName);
    const assistName =
      !isOwnGoal && isUsablePlayerName(cleanedAssist.name) ? cleanedAssist.name : undefined;
    const assistId =
      !isOwnGoal
        ? extractIdString(
            teamSide === 'home'
              ? ev.homeAssistId ?? ev.home_assist_id ?? ev.assistId ?? ev.assist_id ?? ev.assist
              : ev.awayAssistId ?? ev.away_assist_id ?? ev.assistId ?? ev.assist_id ?? ev.assist
          ) || undefined
        : undefined;

    // Deduplicate identical repeated event entries inside the same match payload
    const evIdStr = extractIdString(ev.id ?? ev.eventId);
    if (evIdStr) {
      const dedupKey = `id:${evIdStr}`;
      if (seenEventKeys.has(dedupKey)) continue;
      seenEventKeys.add(dedupKey);
    } else if (minuteNum !== null) {
      const extraMin = String(ev.extraMinute ?? ev.addedTime ?? '');
      const dedupKey = `${teamSide}:${minuteNum}+${extraMin}:${normalizePlayerLookupKey(cleanedScorer.name)}:${isPenalty ? 'p' : 'g'}:${isOwnGoal ? 'og' : ''}`;
      if (seenEventKeys.has(dedupKey)) continue;
      seenEventKeys.add(dedupKey);
    }

    goals.push({
      scorerName: cleanedScorer.name,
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

export function getFixtureGoalEventsCacheKey(fixtureId: string): string {
  return `fixture_goal_events_v2_${fixtureId}`;
}

export function cacheFixtureGoalEventsFromRaw(
  fixtureId: string,
  rawEventsBody: unknown,
  match: ScorerMatchInput,
  rawFixtureObj?: Record<string, unknown> | null
): RawGoalEventRecord[] {
  const goals = extractGoalEventsFromPayload(rawEventsBody, match, rawFixtureObj);
  if ((match.status === 'FINISHED' || match.status === 'LIVE') && goals.length > 0) {
    setGoalCacheEntry(getFixtureGoalEventsCacheKey(fixtureId), goals);
  }
  return goals;
}

const NAME_PARTICLES = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'del',
  'di',
  'du',
  'la',
  'le',
  'el',
  'al',
  'van',
  'von',
  'ben',
  'bin',
  'ibn',
  'jr',
  'junior',
  'sr',
  'filho',
  'neto',
]);

function significantNameTokens(norm: string): string[] {
  const all = norm.split(' ').filter(Boolean);
  const filtered = all.filter((w) => w.length >= 2 && !NAME_PARTICLES.has(w));
  return filtered.length > 0 ? filtered : all;
}

/**
 * Checks if two normalized player names on the SAME team represent the same player:
 * - Exact match
 * - Single-name vs full name ("Fermin" <-> "Fermín López", "Mbappe" <-> "Kylian Mbappé")
 * - Initial + compound surname ("R. Fernandez Jaen" <-> "Roberto Fernández", "P. Aubameyang" <-> "Pierre-Emerick Aubameyang")
 * - Multi-token subset ("Lamine Yamal" <-> "Lamine Yamal Nasraoui")
 * - Reversed order with initial ("H. Son" <-> "Son Heung Min")
 */
export function namesLikelySamePlayer(aNorm: string, bNorm: string): boolean {
  if (!aNorm || !bNorm) return false;
  if (aNorm === bNorm) return true;

  const pa = aNorm.split(' ').filter(Boolean);
  const pb = bNorm.split(' ').filter(Boolean);
  if (pa.length === 0 || pb.length === 0) return false;

  // Single-token alias vs multi-token full name (e.g. "fermin" <-> "fermin lopez", "raphinha" <-> "raphinha")
  if (pa.length === 1 && pb.length >= 2) {
    const tok = pa[0];
    if (tok.length >= 4 && (pb[0] === tok || pb[pb.length - 1] === tok)) return true;
    return false;
  }
  if (pb.length === 1 && pa.length >= 2) {
    const tok = pb[0];
    if (tok.length >= 4 && (pa[0] === tok || pa[pa.length - 1] === tok)) return true;
    return false;
  }

  // Both have >= 2 tokens
  const sigA = significantNameTokens(aNorm);
  const sigB = significantNameTokens(bNorm);
  const lastA = pa[pa.length - 1];
  const lastB = pb[pb.length - 1];

  // Classic initial + matching last name ("K. Mbappe" <-> "Kylian Mbappe")
  if (lastA === lastB && lastA.length >= 3) {
    if (pa[0][0] === pb[0][0] && (pa[0].length === 1 || pb[0].length === 1)) {
      return true;
    }
    if (pa[0] === pb[0]) return true;
  }

  // Initial + shared significant surname token across compound surnames ("R. Fernandez Jaen" <-> "Roberto Fernandez")
  const aStartsInitial = pa[0].length === 1;
  const bStartsInitial = pb[0].length === 1;
  if (aStartsInitial || bStartsInitial) {
    const initialChar = aStartsInitial ? pa[0][0] : pb[0][0];
    const otherTokens = aStartsInitial ? pb : pa;
    const initRest = (aStartsInitial ? pa.slice(1) : pb.slice(1)).filter(
      (w) => w.length >= 4 && !NAME_PARTICLES.has(w)
    );
    const otherSig = otherTokens.filter((w) => w.length >= 4 && !NAME_PARTICLES.has(w));
    const sharesSurname = initRest.some((w) => otherSig.includes(w));
    const initialMatchesFirst = otherTokens[0]?.[0] === initialChar;
    const initialMatchesAnyNonShared = otherTokens.some(
      (w) => w[0] === initialChar && !initRest.includes(w)
    );
    if (sharesSurname && (initialMatchesFirst || initialMatchesAnyNonShared)) {
      return true;
    }
  }

  // Multi-token subset match (all significant tokens of shorter >= 2-token name exist in longer name)
  if (sigA.length >= 2 && sigB.length >= 2) {
    const shorter = sigA.length <= sigB.length ? sigA : sigB;
    const longerSet = new Set(sigA.length <= sigB.length ? sigB : sigA);
    if (shorter.every((t) => longerSet.has(t))) {
      return true;
    }
  }

  return false;
}

function isBetterDisplayName(incoming: string, current: string): boolean {
  const incClean = incoming.trim();
  const curClean = current.trim();
  if (!incClean) return false;
  if (!curClean) return true;
  const incHasInitial = /^[a-z]\.?\s/i.test(incClean);
  const curHasInitial = /^[a-z]\.?\s/i.test(curClean);
  if (curHasInitial && !incHasInitial) return true;
  if (!curHasInitial && incHasInitial) return false;
  return incClean.length > curClean.length;
}

function dedupeScoringMatches(seasonMatches: ScorerMatchInput[]): ScorerMatchInput[] {
  const seenIds = new Set<string>();
  const seenTeamDate = new Set<string>();
  const result: ScorerMatchInput[] = [];

  const sorted = [...seasonMatches]
    .filter((m) => {
      if (m.status !== 'FINISHED' && m.status !== 'LIVE') return false;
      const hs = typeof m.homeScore === 'number' && Number.isFinite(m.homeScore) ? m.homeScore : 0;
      const as = typeof m.awayScore === 'number' && Number.isFinite(m.awayScore) ? m.awayScore : 0;
      return hs + as > 0;
    })
    .sort((a, b) => {
      // Prefer GoalAPI native IDs over s365-* if a duplicate slips in; otherwise newest first
      const ta = Date.parse(a.kickoffIso || '') || 0;
      const tb = Date.parse(b.kickoffIso || '') || 0;
      if (tb !== ta) return tb - ta;
      const aSupp = a.id.startsWith('s365-') ? 1 : 0;
      const bSupp = b.id.startsWith('s365-') ? 1 : 0;
      return aSupp - bSupp;
    });

  for (const m of sorted) {
    if (seenIds.has(m.id)) continue;
    const dayKey = (m.kickoffIso || '').slice(0, 10);
    const hKey = (m.homeTeamId || '').trim() || normalizePlayerLookupKey(m.homeTeam);
    const aKey = (m.awayTeamId || '').trim() || normalizePlayerLookupKey(m.awayTeam);
    const matchFp = dayKey ? `${hKey}::${aKey}::${dayKey}` : '';
    if (matchFp && seenTeamDate.has(matchFp)) continue;

    seenIds.add(m.id);
    if (matchFp) seenTeamDate.add(matchFp);
    result.push(m);
  }

  return result;
}

/**
 * Aggregates competition Top Scorers strictly from match goal events across all
 * current-season scoring matches (both GoalAPI native matches and 365Scores supplemented matches),
 * persisting finished match events to disk so every match is fetched at most once.
 */
export async function computeCompetitionTopScorers(options: {
  seasonMatches: ScorerMatchInput[];
  rawFixtureById?: Map<string, Record<string, unknown>>;
  fetchMatchEvents: (matchId: string) => Promise<unknown | null>;
  maxFetchBatch?: number;
  maxSupplementFetchBatch?: number;
  limit?: number;
}): Promise<{ topScorers: NormalizedTopScorer[]; meta: ScorersCalculationMeta }> {
  const {
    seasonMatches,
    rawFixtureById,
    fetchMatchEvents,
    maxFetchBatch = 32,
    maxSupplementFetchBatch = 80,
    limit = 30,
  } = options;

  const scoringMatches = dedupeScoringMatches(seasonMatches);

  if (scoringMatches.length === 0) {
    return {
      topScorers: [],
      meta: {
        analyzedMatches: 0,
        totalScoringMatches: 0,
        isComplete: true,
        source: 'calculated',
      },
    };
  }

  const eventsByMatchId = new Map<string, RawGoalEventRecord[]>();
  const uncachedGoalApi: ScorerMatchInput[] = [];
  const uncachedSupplement: ScorerMatchInput[] = [];

  for (const m of scoringMatches) {
    // 1. Check embedded goal events on raw fixture payload (0 API calls)
    const rawObj = rawFixtureById?.get(m.id);
    if (rawObj) {
      const embedded = extractGoalEventsFromPayload(null, m, rawObj);
      if (embedded.length > 0) {
        eventsByMatchId.set(m.id, embedded);
        if (m.status === 'FINISHED') {
          setGoalCacheEntry(getFixtureGoalEventsCacheKey(m.id), embedded);
        }
        continue;
      }
    }

    // 2. Check persistent disk cache (30d TTL for FINISHED with events, 3h for empty FINISHED, 90s for LIVE)
    const cacheKey = getFixtureGoalEventsCacheKey(m.id);
    const baseTtl = m.status === 'FINISHED' ? FINISHED_EVENTS_CACHE_TTL_MS : LIVE_EVENTS_CACHE_TTL_MS;
    const cached = getGoalCacheEntry<RawGoalEventRecord[]>(cacheKey, baseTtl);
    if (cached.fresh) {
      if (cached.fresh.length > 0) {
        eventsByMatchId.set(m.id, cached.fresh);
        continue;
      }
      // If cached as empty for a scoring match, respect only the shorter 3h backfill TTL
      const emptyAge = cached.fetchedAt ? Date.now() - cached.fetchedAt : Infinity;
      if (emptyAge <= FINISHED_EMPTY_EVENTS_CACHE_TTL_MS) {
        eventsByMatchId.set(m.id, cached.fresh);
        continue;
      }
    }

    if (m.id.startsWith('s365-')) {
      uncachedSupplement.push(m);
    } else {
      uncachedGoalApi.push(m);
    }
  }

  // 3a. Fetch uncached 365Scores supplemented matches in parallel (fast, zero GoalAPI quota!)
  const suppToFetch = uncachedSupplement.slice(0, Math.max(0, maxSupplementFetchBatch));
  const SUPP_CONCURRENCY = 8;
  for (let i = 0; i < suppToFetch.length; i += SUPP_CONCURRENCY) {
    const batch = suppToFetch.slice(i, i + SUPP_CONCURRENCY);
    await Promise.all(
      batch.map(async (m) => {
        try {
          const rawEvents = await fetchMatchEvents(m.id);
          if (rawEvents === null || rawEvents === undefined) {
            // Network/API failure: NEVER cache 0 goals!
            return;
          }
          const parsed = extractGoalEventsFromPayload(rawEvents, m, rawFixtureById?.get(m.id));
          eventsByMatchId.set(m.id, parsed);
          setGoalCacheEntry(getFixtureGoalEventsCacheKey(m.id), parsed);
        } catch {
          // Leave uncached so next pass can retry
        }
      })
    );
  }

  // 3b. Fetch uncached GoalAPI scoring matches in polite concurrent batches (stopping gracefully on rate-limit)
  const goalApiToFetch = uncachedGoalApi.slice(0, Math.max(0, maxFetchBatch));
  const CONCURRENCY = 4;
  let rateLimited = false;

  for (let i = 0; i < goalApiToFetch.length && !rateLimited; i += CONCURRENCY) {
    const batch = goalApiToFetch.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (m) => {
        if (rateLimited) return;
        try {
          const rawEvents = await fetchMatchEvents(m.id);
          if (rawEvents === null || rawEvents === undefined) {
            return;
          }
          const parsed = extractGoalEventsFromPayload(rawEvents, m, rawFixtureById?.get(m.id));
          eventsByMatchId.set(m.id, parsed);
          setGoalCacheEntry(getFixtureGoalEventsCacheKey(m.id), parsed);
        } catch (err) {
          const errName = err instanceof Error ? err.name : '';
          if (errName === 'GoalApiRateLimitError') {
            rateLimited = true;
          }
        }
      })
    );
  }

  // 4. Aggregate goals, penalties, assists, and scoring appearances per player
  interface PlayerAcc {
    key: string;
    playerId: string;
    allPlayerIds: Set<string>;
    playerName: string;
    normNames: Set<string>;
    teamKey: string;
    teamId: string;
    teamName: string;
    teamLogo: string;
    latestMatchTs: number;
    goals: number;
    assists: number;
    penalties: number;
    matchIds: Set<string>;
  }

  const players = new Map<string, PlayerAcc>();
  const playersByTeamAndId = new Map<string, PlayerAcc>();
  const globalPlayersById = new Map<string, PlayerAcc>();
  const playersByTeam = new Map<string, PlayerAcc[]>();

  const registerPlayerId = (acc: PlayerAcc, cleanId: string, teamKey: string) => {
    if (!cleanId) return;
    acc.allPlayerIds.add(cleanId);
    playersByTeamAndId.set(`${teamKey}::pid:${cleanId}`, acc);
    globalPlayersById.set(cleanId, acc);
    if (!acc.playerId || acc.playerId.includes('::')) {
      acc.playerId = cleanId;
    }
  };

  const updatePlayerDetails = (
    acc: PlayerAcc,
    rawName: string,
    normName: string,
    cleanId: string,
    teamKey: string,
    teamId: string,
    teamName: string,
    teamLogo: string,
    matchTs: number
  ) => {
    if (isBetterDisplayName(rawName, acc.playerName)) {
      acc.playerName = rawName;
    }
    acc.normNames.add(normName);
    if (cleanId) registerPlayerId(acc, cleanId, teamKey);
    // If player transferred mid-season within same league, keep their most recent club
    if (matchTs >= acc.latestMatchTs) {
      acc.latestMatchTs = matchTs;
      if (teamId) acc.teamId = teamId;
      if (teamName) acc.teamName = teamName;
      if (teamLogo) acc.teamLogo = teamLogo;
    } else if (!acc.teamLogo && teamLogo) {
      acc.teamLogo = teamLogo;
    }
  };

  const findOrCreatePlayer = (
    rawName: string,
    rawId: string | undefined,
    teamId: string,
    teamName: string,
    teamLogo: string,
    matchTs: number
  ): PlayerAcc => {
    const teamKey = teamId ? `id:${teamId}` : `name:${normalizePlayerLookupKey(teamName)}`;
    const normName = normalizePlayerLookupKey(rawName);
    const cleanId = (rawId || '').trim();

    // 1. Exact ID hit on same team
    if (cleanId) {
      const existingSameTeam = playersByTeamAndId.get(`${teamKey}::pid:${cleanId}`);
      if (existingSameTeam) {
        updatePlayerDetails(
          existingSameTeam,
          rawName,
          normName,
          cleanId,
          teamKey,
          teamId,
          teamName,
          teamLogo,
          matchTs
        );
        return existingSameTeam;
      }
    }

    // 2. Same team fuzzy name / alias match (merges GoalAPI "K. Mbappe" with 365Scores "Kylian Mbappe", "Fermin" with "Fermín López", etc.)
    const teamList = playersByTeam.get(teamKey) || [];
    for (const candidate of teamList) {
      const idMatch = Boolean(cleanId && candidate.allPlayerIds.has(cleanId));
      let nameMatch = false;
      if (!idMatch) {
        for (const existingNorm of candidate.normNames) {
          if (namesLikelySamePlayer(existingNorm, normName)) {
            nameMatch = true;
            break;
          }
        }
      }
      if (idMatch || nameMatch) {
        updatePlayerDetails(
          candidate,
          rawName,
          normName,
          cleanId,
          teamKey,
          teamId,
          teamName,
          teamLogo,
          matchTs
        );
        return candidate;
      }
    }

    // 3. Cross-team exact ID match (handles mid-season intra-league transfers with same real player ID)
    if (cleanId) {
      const transferred = globalPlayersById.get(cleanId);
      if (transferred) {
        updatePlayerDetails(
          transferred,
          rawName,
          normName,
          cleanId,
          teamKey,
          teamId,
          teamName,
          teamLogo,
          matchTs
        );
        if (!teamList.includes(transferred)) {
          teamList.push(transferred);
          playersByTeam.set(teamKey, teamList);
        }
        return transferred;
      }
    }

    const key = cleanId ? `${teamKey}::pid:${cleanId}` : `${teamKey}::name:${normName}`;
    const created: PlayerAcc = {
      key,
      playerId: cleanId || key,
      allPlayerIds: new Set<string>(cleanId ? [cleanId] : []),
      playerName: rawName,
      normNames: new Set<string>([normName]),
      teamKey,
      teamId,
      teamName,
      teamLogo,
      latestMatchTs: matchTs,
      goals: 0,
      assists: 0,
      penalties: 0,
      matchIds: new Set<string>(),
    };
    players.set(key, created);
    if (cleanId) {
      registerPlayerId(created, cleanId, teamKey);
    }
    teamList.push(created);
    playersByTeam.set(teamKey, teamList);
    return created;
  };

  for (const m of scoringMatches) {
    const goals = eventsByMatchId.get(m.id);
    if (!goals || goals.length === 0) continue;
    const matchTs = Date.parse(m.kickoffIso || '') || 0;

    for (const ev of goals) {
      // Never credit own goals to Top Scorers!
      if (ev.isOwnGoal) continue;

      const isHome = ev.teamSide === 'home';
      const teamId = (isHome ? m.homeTeamId : m.awayTeamId) || '';
      const teamName = isHome ? m.homeTeam : m.awayTeam;
      const teamLogo = (isHome ? m.homeLogo : m.awayLogo) || '';

      const scorer = findOrCreatePlayer(
        ev.scorerName,
        ev.scorerId,
        teamId,
        teamName,
        teamLogo,
        matchTs
      );
      scorer.goals += 1;
      if (ev.isPenalty) scorer.penalties += 1;
      scorer.matchIds.add(m.id);

      if (ev.assistName) {
        const assistNorm = normalizePlayerLookupKey(ev.assistName);
        let isSelfAssist = false;
        for (const sn of scorer.normNames) {
          if (namesLikelySamePlayer(assistNorm, sn)) {
            isSelfAssist = true;
            break;
          }
        }
        if (!isSelfAssist) {
          const assister = findOrCreatePlayer(
            ev.assistName,
            ev.assistId,
            teamId,
            teamName,
            teamLogo,
            matchTs
          );
          assister.assists += 1;
          assister.matchIds.add(m.id);
        }
      }
    }
  }

  // Filter strictly to players with >= 1 goal, sorted by official Golden Boot tiebreakers:
  // 1. Goals DESC -> 2. Assists DESC -> 3. Fewer Penalty Goals ASC -> 4. Name ASC
  const ranked = Array.from(players.values())
    .filter((p) => p.goals > 0)
    .sort((a, b) => {
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (b.assists !== a.assists) return b.assists - a.assists;
      if (a.penalties !== b.penalties) return a.penalties - b.penalties;
      return a.playerName.localeCompare(b.playerName);
    })
    .slice(0, limit)
    .map(
      (p, idx): NormalizedTopScorer => ({
        rank: idx + 1,
        playerId: p.playerId,
        playerName: p.playerName,
        playerPhoto: '',
        teamId: p.teamId,
        teamName: p.teamName,
        teamLogo: p.teamLogo,
        goals: p.goals,
        assists: p.assists,
        penalties: p.penalties > 0 ? p.penalties : undefined,
        appearances: p.matchIds.size,
      })
    );

  const analyzedMatches = eventsByMatchId.size;
  return {
    topScorers: ranked,
    meta: {
      analyzedMatches,
      totalScoringMatches: scoringMatches.length,
      isComplete: analyzedMatches >= scoringMatches.length,
      source: 'calculated',
    },
  };
}
