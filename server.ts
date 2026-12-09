import 'dotenv/config';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import sharp from 'sharp';
import { createServer as createViteServer } from 'vite';
import {
  detectLogoNormalizationMode,
  normalizeLogoBuffer,
} from './server/logoNormalizer.ts';
import {
  translateFixturesToArabic,
  translateLeaguesToArabic,
  translateTermSync,
  translateTermsMap,
  type WikiLookupItem,
} from './server/arabicSportsTranslator.ts';
import {
  enrichFixturesWithTvChannels,
  type TvChannelItem,
} from './server/tvChannelsService.ts';
import {
  normalizeMatchEvents,
  normalizeMatchLineups,
  normalizeMatchStatistics,
  normalizeSquadPlayers,
  normalizeTeamStatistics,
  type NormalizedLineupPlayer,
  type NormalizedSquadPlayer,
} from './server/goalApiNormalizers.ts';
import {
  calculateCompetitionStandings,
  filterWithdrawnGhostFixtures,
  selectCurrentSeasonMatches,
} from './shared/standingsEngine.ts';
import {
  computeTournamentKnockoutBracket,
  type ComputedKnockoutTeamSlot,
} from './shared/knockoutBracketEngine.ts';
import {
  cacheFixtureGoalEventsFromRaw,
  computeCompetitionTopScorers,
  namesLikelySamePlayer,
  normalizePlayerLookupKey,
  type ScorerMatchInput,
} from './server/topScorersEngine.ts';
import {
  fetch365CompetitionFixturesOnly,
  fetch365CompetitionTopScorers,
  fetch365GameGoalEvents,
  fetch365SingleGameDetail,
  fetchCompleteCurrentSeasonSupplement,
  mergeSupplementMatchesWithGoalApi,
} from './server/matchResultsSupplement.ts';
import {
  browseFootballLogos,
  enrichLogosForTeamRows,
  enrichMissingLogosForFixtures,
  enrichMissingLogosForLeagues,
  findBestFootballLogoUrl,
  getFootballLogosMeta,
  resolveFootballLogoHires,
  type FootballLogoFilterType,
} from './server/footballLogosService.ts';
import {
  applyCircularNationalFlagsToFixtures,
  applyCircularNationalFlagsToStandings,
  applyCircularNationalFlagsToTopScorers,
  isDomesticOrClubCompetition,
  resolveCircularNationalFlagUrl,
  resolveNationalFlagFromUrl,
} from './server/nationalFlags.ts';
import {
  fetch365ScoresExpectedLineup,
  fetch365ScoresLineupRatings,
} from './server/scores365ExpectedLineup.ts';
import {
  getTeamPlayerPhotos,
  resolveLineupPlayerPhotos,
  searchPlayerPhotos,
} from './server/playerPhotosService.ts';
import {
  buildRateLimitArabicMessage,
  clearRateLimitCooldown,
  getGoalCacheEntry,
  getRateLimitRemainingSeconds,
  invalidateGoalCachePrefix,
  markRateLimited,
  runDeduplicated,
  setGoalCacheEntry,
} from './server/goalApiCache.ts';
import {
  changeStudioPassword,
  checkUnlockRateLimit,
  clearStudioSecurityAlerts,
  clearUnlockFailures,
  getStudioLockStatus,
  getStudioSecurityAlerts,
  issueStudioToken,
  recordUnlockFailureAndMaybeAlert,
  setupInitialStudioPassword,
  verifyStudioPassword,
} from './server/studioLockService.ts';

class GoalApiRateLimitError extends Error {
  retrySeconds: number;
  constructor(retrySeconds: number) {
    super(buildRateLimitArabicMessage(retrySeconds));
    this.name = 'GoalApiRateLimitError';
    this.retrySeconds = retrySeconds;
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const GOAL_API_BASE = (
  process.env.GOAL_API_BASE_URL || 'https://api.goal-api.com/v1'
).replace(/\/+$/, '');

interface NormalizedGoalMatch {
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
  tvChannels?: TvChannelItem[];
}

function mapStatus(
  rawStatus: unknown,
  minute?: number | null,
  minuteText?: string
): {
  status: NormalizedGoalMatch['status'];
  label: string;
} {
  const s = String(rawStatus || '').toUpperCase();
  if (
    s.includes('LIVE') ||
    s.includes('IN_PLAY') ||
    s === '1H' ||
    s === '2H' ||
    s === 'HT' ||
    s === 'HALF_TIME' ||
    s === 'ET'
  ) {
    if (s === 'HT' || s === 'HALF_TIME') return { status: 'LIVE', label: 'استراحة' };
    if (minuteText && /^\d+(\+\d+)?$/.test(minuteText.trim())) {
      return { status: 'LIVE', label: `مباشر ${minuteText.trim()}'` };
    }
    return {
      status: 'LIVE',
      label: typeof minute === 'number' && minute > 0 ? `مباشر ${minute}'` : 'مباشر الآن',
    };
  }
  if (
    s.includes('FINISH') ||
    s === 'FT' ||
    s === 'AET' ||
    s === 'AFTER_ET' ||
    s === 'PEN' ||
    s === 'AFTER_PEN' ||
    s === 'AWARDED'
  ) {
    return { status: 'FINISHED', label: 'انتهت' };
  }
  if (
    s.includes('POSTPON') ||
    s.includes('CANCEL') ||
    s.includes('SUSPENDED') ||
    s.includes('ABANDONED')
  ) {
    return { status: 'POSTPONED', label: 'مؤجلة' };
  }
  return { status: 'SCHEDULED', label: 'لم تبدأ' };
}

function toLatinDigits(value: string): string {
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function formatKickoffParts(isoValue: unknown): {
  kickoffTime: string;
  matchDateFormatted: string;
} {
  const str = String(isoValue || '');
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) {
    return { kickoffTime: '--:--', matchDateFormatted: '' };
  }
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  let formattedDate = '';
  try {
    formattedDate = toLatinDigits(
      new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d)
    );
  } catch {
    formattedDate = toLatinDigits(str.slice(0, 10));
  }
  return { kickoffTime: `${hh}:${mm}`, matchDateFormatted: formattedDate };
}

function extractTextField(...values: unknown[]): string {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      const obj = v as Record<string, unknown>;
      const nested = obj.name ?? obj.title ?? obj.label ?? obj.code ?? obj.stageName ?? obj.groupName;
      if (typeof nested === 'string' && nested.trim()) return nested.trim();
      if (typeof nested === 'number' && Number.isFinite(nested)) return String(nested);
    }
  }
  return '';
}

function normalizeFixtureRecord(item: Record<string, unknown>, idx: number): NormalizedGoalMatch {
  const homeObj = (item.homeTeam ||
    (item.teams as Record<string, unknown> | undefined)?.home ||
    item.home ||
    {}) as Record<string, unknown>;
  const awayObj = (item.awayTeam ||
    (item.teams as Record<string, unknown> | undefined)?.away ||
    item.away ||
    {}) as Record<string, unknown>;
  const leagueObj = (item.league || item.competition || {}) as Record<string, unknown>;
  const scoreObj = (item.score || item.goals || {}) as Record<string, unknown>;
  const fullTimeObj = (scoreObj.fullTime || scoreObj.current || scoreObj) as Record<
    string,
    unknown
  >;

  const rawDate =
    item.kickoffUtc ||
    item.utcDate ||
    item.startTime ||
    item.date ||
    (item.matchDate && item.matchTime
      ? `${item.matchDate}T${item.matchTime}:00Z`
      : item.matchDate) ||
    (item.match_date && item.match_time
      ? `${item.match_date}T${item.match_time}:00Z`
      : item.match_date) ||
    '';
  const { kickoffTime: parsedTime, matchDateFormatted } = formatKickoffParts(rawDate);
  const kickoffTime =
    parsedTime !== '--:--'
      ? parsedTime
      : typeof item.matchTime === 'string' && item.matchTime
      ? item.matchTime
      : typeof item.match_time === 'string' && item.match_time
      ? item.match_time
      : '--:--';

  const rawMinuteText = String(item.matchMinute || item.match_status || '').trim();
  const rawElapsed = item.matchElapsed ?? item.minute ?? item.elapsed ?? item.matchMinute;
  const minuteVal =
    typeof rawElapsed === 'number' && Number.isFinite(rawElapsed)
      ? rawElapsed
      : typeof rawElapsed === 'string' && /^\d+$/.test(rawElapsed.trim())
      ? Number(rawElapsed.trim())
      : null;

  const periodStr = String(item.matchPeriod || '').toUpperCase();
  const rawStatus = String(item.matchStatus || item.match_status || item.status || '').toUpperCase();
  const effectiveStatus =
    rawStatus ||
    (periodStr === 'FIRST_HALF' ||
    periodStr === 'SECOND_HALF' ||
    periodStr === 'EXTRA_TIME' ||
    periodStr === 'PENALTIES' ||
    periodStr === 'HALF_TIME'
      ? 'LIVE'
      : periodStr === 'FINISHED'
      ? 'FINISHED'
      : '');

  const { status, label } =
    periodStr === 'HALF_TIME' || periodStr === 'HALFTIME' || periodStr === 'HT'
      ? { status: 'LIVE' as const, label: 'استراحة' }
      : mapStatus(effectiveStatus, minuteVal, rawMinuteText);

  const parseScore = (v: unknown): number | null => {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
    return null;
  };

  const homeScore =
    parseScore(item.homeTeamScore) ??
    parseScore(item.match_hometeam_score) ??
    parseScore(item.homeScore) ??
    parseScore(fullTimeObj.home) ??
    parseScore(scoreObj.home);
  const awayScore =
    parseScore(item.awayTeamScore) ??
    parseScore(item.match_awayteam_score) ??
    parseScore(item.awayScore) ??
    parseScore(fullTimeObj.away) ??
    parseScore(scoreObj.away);
  const homeHalftimeScore = parseScore(
    item.homeTeamHalftimeScore ?? item.match_hometeam_halftime_score ?? item.homeHalftimeScore
  );
  const awayHalftimeScore = parseScore(
    item.awayTeamHalftimeScore ?? item.match_awayteam_halftime_score ?? item.awayHalftimeScore
  );

  const venueObj = (item.venue && typeof item.venue === 'object' ? item.venue : {}) as Record<string, unknown>;
  const venue = String(
    item.matchStadium ||
      item.stadiumName ||
      item.venueName ||
      venueObj.name ||
      (typeof item.venue === 'string' ? item.venue : '') ||
      ''
  ).trim();
  const referee = String(item.matchReferee || item.refereeName || item.referee || '').trim();

  return {
    id: String(item.id || item.match_id || item.fixtureId || `goalapi-${idx}`),
    leagueId: String(leagueObj.id || item.leagueId || item.league_id || 'league'),
    leagueName: String(
      leagueObj.name || item.leagueName || item.league_name || 'بطولة كرة قدم'
    ),
    leagueCountry: String(
      item.countryName ||
        item.country_name ||
        leagueObj.countryName ||
        (typeof leagueObj.country === 'string' ? leagueObj.country : '') ||
        (item.country && typeof item.country === 'object'
          ? (item.country as Record<string, unknown>).name || ''
          : typeof item.country === 'string'
          ? item.country
          : '') ||
        ''
    ),
    leagueLogo: String(item.leagueLogo || item.league_logo || leagueObj.logo || leagueObj.flag || ''),
    round:
      extractTextField(
        item.matchRound,
        item.match_round,
        item.roundName,
        item.round_name,
        item.leagueRound,
        item.league_round,
        item.stageName,
        item.stage_name,
        leagueObj.round,
        item.round
      ) || 'مباراة رسمية',
    stageName:
      extractTextField(
        item.stageName,
        item.stage_name,
        item.stage,
        item.matchStage,
        item.match_stage,
        item.tournamentStage,
        item.competitionStage,
        item.phase,
        item.phaseName,
        item.leagueRound,
        item.league_round,
        leagueObj.stageName,
        leagueObj.stage
      ) || undefined,
    groupName:
      extractTextField(
        item.group,
        item.groupName,
        item.group_name,
        item.matchGroup,
        item.match_group,
        item.leagueGroup,
        item.league_group,
        item.groupCode,
        item.groupLetter,
        item.pool,
        item.division,
        item.conference,
        leagueObj.group,
        leagueObj.groupName
      ) || undefined,
    season:
      extractTextField(
        item.season,
        item.seasonName,
        item.season_name,
        item.seasonId,
        item.season_id,
        item.leagueSeason,
        item.league_season,
        leagueObj.season
      ) || undefined,
    kickoffIso: String(rawDate),
    kickoffTime,
    matchDateFormatted,
    status,
    statusLabelAr: label,
    minute: minuteVal,
    homeTeam: String(item.homeTeamName || item.match_hometeam_name || homeObj.name || 'الفريق المضيف'),
    homeTeamId: String(item.homeTeamId || item.match_hometeam_id || homeObj.id || '') || undefined,
    homeLogo: String(
      item.teamHomeBadge || item.team_home_badge || homeObj.badge || homeObj.logo || homeObj.crest || ''
    ),
    homeScore,
    homeHalftimeScore,
    awayTeam: String(item.awayTeamName || item.match_awayteam_name || awayObj.name || 'الفريق الضيف'),
    awayTeamId: String(item.awayTeamId || item.match_awayteam_id || awayObj.id || '') || undefined,
    awayLogo: String(
      item.teamAwayBadge || item.team_away_badge || awayObj.badge || awayObj.logo || awayObj.crest || ''
    ),
    awayScore,
    awayHalftimeScore,
    venue: venue || undefined,
    referee: referee || undefined,
  };
}

interface NormalizedGoalLeague {
  id: string;
  name: string;
  nameEn?: string;
  country: string;
  countryEn?: string;
  logo: string;
  type: string;
  isActive: boolean;
}

function extractArrayFromPayload(rawBody: unknown): unknown[] {
  if (Array.isArray(rawBody)) return rawBody;
  if (rawBody && typeof rawBody === 'object') {
    const obj = rawBody as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data;
    if (obj.data && typeof obj.data === 'object') {
      const inner = obj.data as Record<string, unknown>;
      if (Array.isArray(inner.matches)) return inner.matches;
      if (Array.isArray(inner.fixtures)) return inner.fixtures;
      if (Array.isArray(inner.upcoming)) return inner.upcoming;
      if (Array.isArray(inner.items)) return inner.items;
      if (Array.isArray(inner.leagues)) return inner.leagues;
    }
    if (Array.isArray(obj.leagues)) return obj.leagues;
    if (Array.isArray(obj.competitions)) return obj.competitions;
    if (Array.isArray(obj.fixtures)) return obj.fixtures;
    if (Array.isArray(obj.upcoming)) return obj.upcoming;
    if (Array.isArray(obj.items)) return obj.items;
    if (Array.isArray(obj.matches)) return obj.matches;
    if (Array.isArray(obj.response)) return obj.response;
  }
  return [];
}

function extractPaginationTotal(rawBody: unknown): number | null {
  if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const obj = rawBody as Record<string, unknown>;
    const pagination = (obj.pagination || obj.meta || {}) as Record<string, unknown>;
    const rawTotal = pagination.total ?? pagination.totalCount ?? obj.total;
    if (typeof rawTotal === 'number' && Number.isFinite(rawTotal) && rawTotal > 0) {
      return Math.floor(rawTotal);
    }
    if (typeof rawTotal === 'string' && /^\d+$/.test(rawTotal.trim())) {
      const n = Number(rawTotal.trim());
      if (n > 0) return n;
    }
  }
  return null;
}

function hasMorePages(rawBody: unknown, currentCount: number, limit: number): boolean {
  if (rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const obj = rawBody as Record<string, unknown>;
    const pagination = (obj.pagination || obj.meta || {}) as Record<string, unknown>;
    if (typeof pagination.hasMore === 'boolean') return pagination.hasMore;
    if (typeof pagination.hasNextPage === 'boolean') return pagination.hasNextPage;
    if (typeof pagination.total === 'number' && typeof pagination.offset === 'number') {
      return pagination.offset + currentCount < pagination.total;
    }
  }
  return currentCount >= limit;
}

function normalizeLeagueRecord(item: Record<string, unknown>, idx: number): NormalizedGoalLeague {
  const countryObj =
    item.country && typeof item.country === 'object'
      ? (item.country as Record<string, unknown>)
      : {};
  const id = String(item.id || item.leagueId || item.competitionId || `league-${idx}`);
  const name = String(item.name || item.leagueName || item.title || 'بطولة كرة قدم');
  const country = String(
    item.countryName ||
      countryObj.name ||
      (typeof item.country === 'string' ? item.country : '') ||
      'دولي'
  );
  const logo = String(
    item.logo ||
      item.leagueLogo ||
      item.badge ||
      item.emblem ||
      countryObj.flag ||
      ''
  );
  const type = String(item.type || item.leagueType || 'League');
  const isActive =
    typeof item.isActive === 'boolean'
      ? item.isActive
      : typeof item.active === 'boolean'
      ? item.active
      : true;

  return { id, name, country, logo, type, isActive };
}

const LEAGUES_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const LEAGUE_STANDINGS_IDLE_TTL_MS = 10 * 60 * 1000;
const LEAGUE_STANDINGS_ACTIVE_TTL_MS = 60 * 1000;
const MAX_TRACKED_MATCH_STATES = 6000;

const lastKnownMatchState = new Map<string, { leagueId: string; sig: string }>();

/**
 * Tracks each match's latest known (status, homeScore, awayScore).
 * Whenever ANY endpoint observes a finished match, score edit, or status change
 * (e.g. LIVE -> FINISHED, score modification, or FINISHED -> POSTPONED/CANCELLED),
 * immediately invalidates cached standings for that league so stale tables are never served.
 */
const LEAGUE_CENTER_CACHE_VERSION = 'v20';

const ACTIVE_TOURNAMENT_DAILY_SUPPLEMENTS = [
  {
    goalLeagueId: 'cmr77dw4s00frrx06072phd0g',
    compId: 5582,
    leagueName: 'FIFA U17 World Cup',
    leagueCountry: 'Worldcup',
    leagueLogo:
      'https://imagecache.365scores.com/image/upload/f_png,w_128,h_128,c_limit,q_auto:eco,dpr_2/v4/Competitions/5582',
  },
] as const;

function observeMatchesAndInvalidateLeagues(
  matches: Array<{
    id: string;
    leagueId?: string;
    status: string;
    homeScore?: number | null;
    awayScore?: number | null;
  }>,
  options?: { recordOnly?: boolean }
): void {
  const dirtyLeagueIds = new Set<string>();
  for (const m of matches) {
    const mid = (m.id || '').trim();
    const lid = (m.leagueId || '').trim();
    if (!mid || !lid || lid === 'league') continue;
    const sig = `${m.status}|${m.homeScore ?? ''}|${m.awayScore ?? ''}`;
    const prev = lastKnownMatchState.get(mid);
    if (prev && prev.sig !== sig) {
      dirtyLeagueIds.add(lid);
      if (prev.leagueId && prev.leagueId !== lid) dirtyLeagueIds.add(prev.leagueId);
    }
    if (!prev && lastKnownMatchState.size >= MAX_TRACKED_MATCH_STATES) {
      const oldestKey = lastKnownMatchState.keys().next().value;
      if (oldestKey !== undefined) lastKnownMatchState.delete(oldestKey);
    }
    lastKnownMatchState.set(mid, { leagueId: lid, sig });
  }

  if (!options?.recordOnly && dirtyLeagueIds.size > 0) {
    for (const lid of dirtyLeagueIds) {
      invalidateGoalCachePrefix(`league_center_calc_${LEAGUE_CENTER_CACHE_VERSION}_${encodeURIComponent(lid)}_`);
    }
  }
}

function hasActiveLeagueMatchWindow(payload: Record<string, unknown>, nowMs = Date.now()): boolean {
  const meta = payload.standingsMeta as { liveMatchesCount?: number } | undefined;
  if (meta && typeof meta.liveMatchesCount === 'number' && meta.liveMatchesCount > 0) {
    return true;
  }
  const fixtures = Array.isArray(payload.fixtures)
    ? (payload.fixtures as Array<{ status?: string; kickoffIso?: string }>)
    : [];
  const windowStart = nowMs - 3.5 * 60 * 60 * 1000;
  const windowEnd = nowMs + 15 * 60 * 1000;
  for (const f of fixtures) {
    if (f.status === 'LIVE') return true;
    const ts = f.kickoffIso ? Date.parse(f.kickoffIso) : Number.NaN;
    if (Number.isFinite(ts) && ts >= windowStart && ts <= windowEnd) {
      return true;
    }
  }
  return false;
}

async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Lightweight Gzip response compression for JSON/text/JS/CSS responses >= 1 KB
  // Shrinks 766 KB daily fixtures JSON to ~55 KB (~14x faster transfer!)
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!acceptEncoding.includes('gzip') || req.method === 'HEAD') {
      next();
      return;
    }

    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.headersSent) return origJson(body);
      const jsonStr = JSON.stringify(body);
      const rawBuf = Buffer.from(jsonStr, 'utf8');
      if (rawBuf.length < 1024) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.send(rawBuf);
        return res;
      }
      zlib.gzip(rawBuf, { level: 4 }, (err, compressed) => {
        if (res.headersSent) return;
        if (err || !compressed) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.send(rawBuf);
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    }) as typeof res.json;

    next();
  });

  // Request high-entropy Client Hints so mobile browsers (e.g. Android Chrome) share the real phone model
  app.use((_req, res, next) => {
    res.setHeader(
      'Accept-CH',
      'Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version'
    );
    next();
  });

  // Studio Password Lock API (server-side scrypt/timingSafeEqual + HMAC Bearer session)
  app.get('/api/studio-lock/status', (req, res) => {
    const status = getStudioLockStatus(req.headers.authorization);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      configured: status.configured,
      envManaged: status.envManaged,
      unlocked: status.unlocked,
      ...(typeof status.alertCount === 'number'
        ? { alertCount: status.alertCount }
        : {}),
    });
  });

  app.post('/api/studio-lock/setup', (req, res) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      password?: unknown;
    };
    const result = setupInitialStudioPassword(body.password);
    res.setHeader('Cache-Control', 'no-store');
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      configured: true,
    });
  });

  app.post('/api/studio-lock/unlock', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const status = getStudioLockStatus();
    if (!status.configured) {
      res.status(409).json({
        ok: false,
        code: 'NOT_CONFIGURED',
        message: 'لم يتم تعيين كلمة سر للستوديو بعد.',
      });
      return;
    }

    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req.socket.remoteAddress ||
      'unknown';

    const rateCheck = checkUnlockRateLimit(clientIp);
    if (!rateCheck.allowed) {
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        retryAfterSeconds: rateCheck.retryAfterSeconds,
        message: `تم تجاوز 5 محاولات خاطئة. يرجى الانتظار ${rateCheck.retryAfterSeconds} ثانية ثم المحاولة مجدداً.`,
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      password?: unknown;
    };
    const candidate =
      typeof body.password === 'string' ? body.password.trim() : '';

    if (!candidate) {
      res.status(400).json({
        ok: false,
        code: 'MISSING_PASSWORD',
        message: 'يرجى إدخال كلمة السر.',
      });
      return;
    }

    if (!verifyStudioPassword(candidate)) {
      const failResult = await recordUnlockFailureAndMaybeAlert(
        clientIp,
        req.headers
      );
      if (failResult.locked) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMITED',
          retryAfterSeconds: failResult.retryAfterSeconds,
          message: `تم إدخال كلمة السر خطأ 5 مرات متتالية. تم تسجيل المحاولة وحظر الدخول مؤقتاً لمدة ${failResult.retryAfterSeconds} ثانية.`,
        });
        return;
      }
      res.status(401).json({
        ok: false,
        code: 'INVALID_PASSWORD',
        remainingAttempts: failResult.remainingAttempts,
        message: `كلمة السر غير صحيحة (المتبقي ${failResult.remainingAttempts} محاولات).`,
      });
      return;
    }

    clearUnlockFailures(clientIp);
    const token = issueStudioToken();
    res.json({
      ok: true,
      token,
    });
  });

  app.get('/api/studio-lock/alerts', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = getStudioSecurityAlerts(req.headers.authorization);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      count: result.alerts.length,
      alerts: result.alerts,
    });
  });

  app.delete('/api/studio-lock/alerts', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = clearStudioSecurityAlerts(req.headers.authorization);
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/studio-lock/change', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    const result = changeStudioPassword(
      req.headers.authorization,
      body.currentPassword,
      body.newPassword
    );
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.code,
        message: result.message,
      });
      return;
    }
    res.json({
      ok: true,
      token: result.token,
    });
  });

  // GoalAPI.com Proxy: Fetch ALL supported leagues & tournaments
  app.get('/api/goalapi/leagues', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message:
          'مفتاح GOAL_API_KEY غير مُضاف بعد. أضف مفتاح Goalapi.com في إعدادات الأسرار (Secrets) لجلب الدوريات والبطولات.',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = 'leagues_all_v2';
    const cached = getGoalCacheEntry<NormalizedGoalLeague[]>(cacheKey, LEAGUES_CACHE_TTL_MS);
    if (!forceRefresh && cached.fresh) {
      res.setHeader('Cache-Control', 'public, max-age=1800, stale-while-revalidate=86400');
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: true,
        count: cached.fresh.length,
        leagues: cached.fresh,
      });
      return;
    }

    const cooldownLeft = getRateLimitRemainingSeconds();
    if (cooldownLeft > 0) {
      if (cached.stale) {
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.json({
          ok: true,
          source: 'goal-api.com',
          cached: true,
          stale: true,
          count: cached.stale.length,
          leagues: cached.stale,
        });
        return;
      }
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMIT',
        status: 429,
        retryAfterSeconds: cooldownLeft,
        message: buildRateLimitArabicMessage(cooldownLeft),
      });
      return;
    }

    const fetchAndCacheLeagues = () =>
      runDeduplicated(cacheKey, async () => {
        const PAGE_LIMIT = 100;
        const MAX_PAGES = 25;
        const collected: Record<string, unknown>[] = [];
        let offset = 0;

        for (let page = 0; page < MAX_PAGES; page++) {
          const url = `${GOAL_API_BASE}/leagues?limit=${PAGE_LIMIT}&offset=${offset}`;
          const upstream = await fetch(url, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
          });

          if (upstream.status === 429) {
            const retrySec = markRateLimited(upstream.headers.get('retry-after'));
            if (collected.length > 0) break;
            throw new GoalApiRateLimitError(retrySec);
          }

          const contentType = upstream.headers.get('content-type') || '';
          const rawBody = contentType.includes('application/json')
            ? await upstream.json()
            : await upstream.text();

          if (!upstream.ok) {
            if (collected.length > 0) break;
            const errObj =
              typeof rawBody === 'object' && rawBody
                ? (rawBody as Record<string, unknown>)
                : null;
            const errDetail =
              errObj?.message ||
              (errObj?.error as Record<string, unknown> | undefined)?.message ||
              (typeof rawBody === 'string' ? rawBody.slice(0, 180) : '');
            const err = new Error(
              errDetail
                ? String(errDetail)
                : `تعذر جلب الدوريات من Goalapi.com (رمز ${upstream.status})`
            ) as Error & { status?: number };
            err.status = upstream.status;
            throw err;
          }

          clearRateLimitCooldown();
          const pageItems = extractArrayFromPayload(rawBody).filter(
            (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')
          );
          if (pageItems.length === 0) break;

          collected.push(...pageItems);

          if (!hasMorePages(rawBody, pageItems.length, PAGE_LIMIT)) {
            break;
          }
          offset += pageItems.length;
        }

        const dedupedMap = new Map<string, NormalizedGoalLeague>();
        collected.forEach((item, idx) => {
          const norm = normalizeLeagueRecord(item, idx);
          if (!dedupedMap.has(norm.id)) {
            dedupedMap.set(norm.id, norm);
          }
        });

        const result = await enrichMissingLogosForLeagues(
          await translateLeaguesToArabic(Array.from(dedupedMap.values()))
        );
        setGoalCacheEntry(cacheKey, result);
        return result;
      });

    // Stale-While-Revalidate: serve cached leagues immediately and refresh silently in background
    if (!forceRefresh && cached.stale) {
      void fetchAndCacheLeagues().catch(() => {});
      res.setHeader('Cache-Control', 'public, max-age=600, stale-while-revalidate=86400');
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: true,
        stale: true,
        count: cached.stale.length,
        leagues: cached.stale,
      });
      return;
    }

    try {
      const translatedLeagues = await fetchAndCacheLeagues();

      res.setHeader('Cache-Control', 'public, max-age=1800, stale-while-revalidate=86400');
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: false,
        count: translatedLeagues.length,
        leagues: translatedLeagues,
      });
    } catch (err) {
      if (cached.stale) {
        res.json({
          ok: true,
          source: 'goal-api.com',
          cached: true,
          stale: true,
          count: cached.stale.length,
          leagues: cached.stale,
        });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      const status = (err as { status?: number })?.status;
      if (status) {
        res.status(status).json({
          ok: false,
          code: 'UPSTREAM_ERROR',
          status,
          message: (err as Error).message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `تعذر الاتصال بخادم Goalapi.com: ${err.message}`
            : 'تعذر الاتصال بخادم Goalapi.com',
      });
    }
  });

  // GoalAPI.com Proxy: Fetch real matches (live, by date, or by leagueId)
  app.get('/api/goalapi/fixtures', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message:
          'مفتاح GOAL_API_KEY غير مُضاف بعد. أضف مفتاح Goalapi.com في إعدادات الأسرار (Secrets) لجلب المباريات الحقيقية.',
      });
      return;
    }

    const mode = String(req.query.mode || 'date');
    const todayIso = new Date().toISOString().slice(0, 10);
    const dateParam = String(req.query.date || todayIso);
    const leagueIdParam = String(req.query.leagueId || '').trim();

    const cacheKey =
      mode === 'live'
        ? 'fixtures_live_v8'
        : mode === 'league' && leagueIdParam
        ? `fixtures_league_v8_${leagueIdParam}`
        : `fixtures_date_v8_${dateParam}`;

    const freshTtlMs =
      mode === 'live'
        ? 45 * 1000
        : mode === 'date' && dateParam < todayIso
        ? 6 * 60 * 60 * 1000
        : 5 * 60 * 1000;

    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cached = getGoalCacheEntry<NormalizedGoalMatch[]>(cacheKey, freshTtlMs);
    if (!forceRefresh && cached.fresh) {
      if (mode !== 'live') {
        res.setHeader('Cache-Control', 'public, max-age=45, stale-while-revalidate=300');
      }
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: true,
        mode,
        date: dateParam,
        leagueId: leagueIdParam || undefined,
        count: cached.fresh.length,
        matches: cached.fresh,
      });
      return;
    }

    const cooldownLeft = getRateLimitRemainingSeconds();
    if (cooldownLeft > 0) {
      if (cached.stale) {
        res.json({
          ok: true,
          source: 'goal-api.com',
          cached: true,
          stale: true,
          mode,
          date: dateParam,
          leagueId: leagueIdParam || undefined,
          count: cached.stale.length,
          matches: cached.stale,
        });
        return;
      }
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMIT',
        status: 429,
        retryAfterSeconds: cooldownLeft,
        message: buildRateLimitArabicMessage(cooldownLeft),
      });
      return;
    }

    const PAGE_LIMIT = 100;
    const MAX_PAGES = mode === 'live' ? 10 : mode === 'league' ? 15 : 25;

    const buildUrl = (offset = 0) => {
      if (mode === 'live') {
        return `${GOAL_API_BASE}/fixtures/live?limit=${PAGE_LIMIT}&offset=${offset}`;
      }
      if (mode === 'league' && leagueIdParam) {
        return `${GOAL_API_BASE}/fixtures?leagueId=${encodeURIComponent(leagueIdParam)}&limit=${PAGE_LIMIT}&offset=${offset}`;
      }
      return `${GOAL_API_BASE}/fixtures?from=${encodeURIComponent(dateParam)}&to=${encodeURIComponent(dateParam)}&limit=${PAGE_LIMIT}&offset=${offset}`;
    };

    const fetchAndCacheFixtures = () =>
      runDeduplicated(cacheKey, async () => {
        const headers = {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        };

        const upstream = await fetch(buildUrl(0), { method: 'GET', headers });
        if (upstream.status === 429) {
          const retrySec = markRateLimited(upstream.headers.get('retry-after'));
          throw new GoalApiRateLimitError(retrySec);
        }

        const contentType = upstream.headers.get('content-type') || '';
        const rawBody = contentType.includes('application/json')
          ? await upstream.json()
          : await upstream.text();

        if (!upstream.ok) {
          const err = new Error(
            typeof rawBody === 'object' && rawBody && 'message' in rawBody
              ? String((rawBody as Record<string, unknown>).message)
              : `تعذر جلب البيانات من Goalapi.com (رمز ${upstream.status})`
          ) as Error & { status?: number };
          err.status = upstream.status;
          throw err;
        }

        clearRateLimitCooldown();
        const rawList: Record<string, unknown>[] = [];
        const rawSeenIds = new Set<string>();

        const appendUniqueRawItems = (payload: unknown): { pageCount: number; addedCount: number } => {
          const items = extractArrayFromPayload(payload).filter(
            (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
          );
          let addedCount = 0;
          for (const item of items) {
            const rawId = String(item.id || item.match_id || item.fixtureId || '').trim();
            if (rawId) {
              if (rawSeenIds.has(rawId)) continue;
              rawSeenIds.add(rawId);
            }
            rawList.push(item);
            addedCount += 1;
          }
          return { pageCount: items.length, addedCount };
        };

        const page0Stats = appendUniqueRawItems(rawBody);
        const total = extractPaginationTotal(rawBody);
        let truncatedByRateLimit = false;

        // Paginate through ALL remaining pages in controlled waves of 3 concurrent requests
        if (page0Stats.pageCount > 0 && hasMorePages(rawBody, page0Stats.pageCount, PAGE_LIMIT)) {
          const WAVE_SIZE = 3;
          let nextOffset = PAGE_LIMIT;
          let pagesFetched = 1;

          while (pagesFetched < MAX_PAGES) {
            const batchOffsets: number[] = [];
            for (let k = 0; k < WAVE_SIZE && pagesFetched + k < MAX_PAGES; k++) {
              const off = nextOffset + k * PAGE_LIMIT;
              if (total !== null && off >= total) break;
              batchOffsets.push(off);
            }
            if (batchOffsets.length === 0) break;

            const waveResults = await Promise.all(
              batchOffsets.map(async (off) => {
                try {
                  const r = await fetch(buildUrl(off), { method: 'GET', headers });
                  if (r.status === 429) {
                    markRateLimited(r.headers.get('retry-after'));
                    return { rateLimited: true as const, body: null };
                  }
                  if (!r.ok) {
                    return { rateLimited: false as const, body: null };
                  }
                  const ct = r.headers.get('content-type') || '';
                  const body = ct.includes('application/json') ? await r.json() : null;
                  return { rateLimited: false as const, body };
                } catch {
                  return { rateLimited: false as const, body: null };
                }
              })
            );

            let keepGoing = true;
            let waveAdded = 0;
            for (const pageRes of waveResults) {
              if (pageRes.rateLimited) {
                truncatedByRateLimit = true;
                keepGoing = false;
                continue;
              }
              if (!pageRes.body) {
                keepGoing = false;
                continue;
              }
              const stats = appendUniqueRawItems(pageRes.body);
              waveAdded += stats.addedCount;
              if (
                stats.pageCount < PAGE_LIMIT ||
                stats.addedCount === 0 ||
                !hasMorePages(pageRes.body, stats.pageCount, PAGE_LIMIT)
              ) {
                keepGoing = false;
              }
            }

            pagesFetched += batchOffsets.length;
            nextOffset += batchOffsets.length * PAGE_LIMIT;

            if (!keepGoing || waveAdded === 0) {
              break;
            }
            if (total !== null && nextOffset >= total) {
              break;
            }
          }
        }

        const seenIds = new Set<string>();
        let rawMatches = filterWithdrawnGhostFixtures(
          rawList
            .map((item, idx) => normalizeFixtureRecord(item, idx))
            .filter((m) => {
              if (seenIds.has(m.id)) return false;
              seenIds.add(m.id);
              return true;
            })
        );

        // Supplement active international tournaments (e.g. FIFA U-17 World Cup Round of 32)
        // whose knockout rounds GoalAPI hasn't ingested yet
        for (const tourn of ACTIVE_TOURNAMENT_DAILY_SUPPLEMENTS) {
          if (mode === 'league' && leagueIdParam !== tourn.goalLeagueId) continue;
          const suppGames = await fetch365CompetitionFixturesOnly({
            compId: tourn.compId,
            maxPages: 4,
          }).catch(() => []);
          if (suppGames.length === 0) continue;

          const relevantGames = suppGames.filter((sg) => {
            if (mode === 'live') return sg.status === 'LIVE';
            if (mode === 'league') return true;
            return sg.kickoffIso.slice(0, 10) === dateParam;
          });
          if (relevantGames.length === 0) continue;

          const existingLeagueMatches = rawMatches.filter((m) => m.leagueId === tourn.goalLeagueId);
          const otherMatches = rawMatches.filter((m) => m.leagueId !== tourn.goalLeagueId);
          const mergedLeagueMatches = mergeSupplementMatchesWithGoalApi({
            goalMatches: existingLeagueMatches,
            supplementGames: relevantGames,
            leagueMeta: {
              id: tourn.goalLeagueId,
              name: tourn.leagueName,
              country: tourn.leagueCountry,
              logo: existingLeagueMatches[0]?.leagueLogo || tourn.leagueLogo,
            },
          });
          rawMatches = [...otherMatches, ...mergedLeagueMatches];
        }

        // Sort chronologically ascending so matches appear in natural kickoff order
        rawMatches.sort((a, b) => {
          const ta = Date.parse(a.kickoffIso);
          const tb = Date.parse(b.kickoffIso);
          if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
          return 0;
        });

        const normalizedMatches = await enrichFixturesWithTvChannels(
          applyCircularNationalFlagsToFixtures(
            await enrichMissingLogosForFixtures(
              await translateFixturesToArabic(rawMatches)
            )
          )
        );
        observeMatchesAndInvalidateLeagues(normalizedMatches);
        if (!truncatedByRateLimit) {
          setGoalCacheEntry(cacheKey, normalizedMatches);
        }
        return normalizedMatches;
      });

    // Stale-While-Revalidate: return stale daily/league fixtures immediately and refresh in background
    if (!forceRefresh && mode !== 'live' && cached.stale) {
      void fetchAndCacheFixtures().catch(() => {});
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=300');
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: true,
        stale: true,
        mode,
        date: dateParam,
        leagueId: leagueIdParam || undefined,
        count: cached.stale.length,
        matches: cached.stale,
      });
      return;
    }

    try {
      const matches = await fetchAndCacheFixtures();

      if (mode !== 'live') {
        res.setHeader('Cache-Control', 'public, max-age=45, stale-while-revalidate=300');
      }
      res.json({
        ok: true,
        source: 'goal-api.com',
        cached: false,
        mode,
        date: dateParam,
        leagueId: leagueIdParam || undefined,
        count: matches.length,
        matches,
      });
    } catch (err) {
      if (cached.stale) {
        res.json({
          ok: true,
          source: 'goal-api.com',
          cached: true,
          stale: true,
          mode,
          date: dateParam,
          leagueId: leagueIdParam || undefined,
          count: cached.stale.length,
          matches: cached.stale,
        });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      const status = (err as { status?: number })?.status;
      if (status) {
        res.status(status).json({
          ok: false,
          code: 'UPSTREAM_ERROR',
          status,
          message: (err as Error).message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `تعذر الاتصال بخادم Goalapi.com: ${err.message}`
            : 'تعذر الاتصال بخادم Goalapi.com',
      });
    }
  });

  async function fetchGoalJson(endpointPath: string, apiKey: string): Promise<unknown | null> {
    if (getRateLimitRemainingSeconds() > 0) {
      throw new GoalApiRateLimitError(getRateLimitRemainingSeconds());
    }
    try {
      const res = await fetch(`${GOAL_API_BASE}${endpointPath}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      });
      if (res.status === 429) {
        const retrySec = markRateLimited(res.headers.get('retry-after'));
        throw new GoalApiRateLimitError(retrySec);
      }
      if (!res.ok) return null;
      clearRateLimitCooldown();
      return await res.json();
    } catch (err) {
      if (err instanceof GoalApiRateLimitError) throw err;
      return null;
    }
  }

  const SAFE_GOAL_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

  async function getCachedTeamRawResults(
    rawTeamId: string,
    apiKey: string,
    forceRefresh = false
  ): Promise<Record<string, unknown>[]> {
    const encTeamId = encodeURIComponent(rawTeamId);
    const cacheKey = `team_raw_results_v1_${encTeamId}`;
    const cached = getGoalCacheEntry<Record<string, unknown>[]>(cacheKey, 15 * 60 * 1000);
    if (!forceRefresh && cached.fresh) {
      return cached.fresh;
    }
    return runDeduplicated(cacheKey, async () => {
      const items = await fetchSmartPaginatedMatches(
        (offset, limit) => `/teams/${encTeamId}/results?limit=${limit}&offset=${offset}`,
        apiKey,
        { includeHistorical: true, maxPages: 12 }
      );
      setGoalCacheEntry(cacheKey, items);
      return items;
    });
  }

  async function fetchAllH2HBetweenTeams(
    homeId: string,
    awayId: string,
    homeTeamNameHint: string,
    apiKey: string,
    forceRefresh = false
  ) {
    const encHome = encodeURIComponent(homeId);
    const encAway = encodeURIComponent(awayId);

    const [paginatedDirect, h2hStatsRaw, homeTeamRawResults] = await Promise.all([
      fetchSmartPaginatedMatches(
        (offset, limit) => `/h2h/${encHome}/${encAway}/direct?limit=${limit}&offset=${offset}`,
        apiKey,
        { includeHistorical: true, maxPages: 4 }
      ).catch(() => [] as Record<string, unknown>[]),
      fetchGoalJson(`/h2h/${encHome}/${encAway}/stats`, apiKey).catch(() => null),
      getCachedTeamRawResults(homeId, apiKey, forceRefresh).catch(
        () => [] as Record<string, unknown>[]
      ),
    ]);

    // Also pull from awayTeam's results if already cached OR if homeTeam history was empty/near page cap
    let awayTeamRawResults: Record<string, unknown>[] = [];
    const awayCacheKey = `team_raw_results_v1_${encAway}`;
    const awayCached = getGoalCacheEntry<Record<string, unknown>[]>(awayCacheKey, 15 * 60 * 1000);
    if (awayCached.fresh) {
      awayTeamRawResults = awayCached.fresh;
    } else if (awayCached.stale) {
      awayTeamRawResults = awayCached.stale;
    } else if (homeTeamRawResults.length === 0 || homeTeamRawResults.length >= 1100) {
      awayTeamRawResults = await getCachedTeamRawResults(awayId, apiKey, false).catch(
        () => [] as Record<string, unknown>[]
      );
    }

    let directRawItems: Record<string, unknown>[] = paginatedDirect;
    if (directRawItems.length === 0) {
      const fallbackRaw = await fetchGoalJson(`/h2h/${encHome}/${encAway}`, apiKey).catch(
        () => null
      );
      directRawItems = extractArrayFromPayload(fallbackRaw).filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')
      );
    }

    const normName = (s?: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\butd\b/g, 'united')
        .replace(/\bfc\b/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const isBetweenTargetTeams = (m: NormalizedGoalMatch) =>
      (m.homeTeamId === homeId && m.awayTeamId === awayId) ||
      (m.homeTeamId === awayId && m.awayTeamId === homeId);

    // Normalize team-history H2H first so rich CUID records (valid fixture IDs, full league country/logo)
    // take precedence over numeric-only /h2h/direct duplicates when both represent the same match.
    const teamHistoryNormalized: NormalizedGoalMatch[] = [];
    let seqIdx = 0;
    for (const raw of homeTeamRawResults) {
      const m = normalizeFixtureRecord(raw, seqIdx++);
      if (isBetweenTargetTeams(m)) teamHistoryNormalized.push(m);
    }
    for (const raw of awayTeamRawResults) {
      const m = normalizeFixtureRecord(raw, seqIdx++);
      if (isBetweenTargetTeams(m)) teamHistoryNormalized.push(m);
    }

    const directNormalized = directRawItems.map((raw) => normalizeFixtureRecord(raw, seqIdx++));

    // Smart deduplication: exact ID match OR same matchup + score within 48h (handles UTC/local 1-day shift)
    const mergedFixtures: NormalizedGoalMatch[] = [];
    const seenIds = new Set<string>();
    const isSameFixtureEvent = (a: NormalizedGoalMatch, b: NormalizedGoalMatch): boolean => {
      if (a.id === b.id) return true;
      const ta = Date.parse(a.kickoffIso);
      const tb = Date.parse(b.kickoffIso);
      if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false;
      if (Math.abs(ta - tb) > 48 * 60 * 60 * 1000) return false;

      const sameScore =
        a.homeScore === b.homeScore && a.awayScore === b.awayScore;
      if (!sameScore) return false;

      const sameIds =
        Boolean(a.homeTeamId && b.homeTeamId && a.awayTeamId && b.awayTeamId) &&
        a.homeTeamId === b.homeTeamId &&
        a.awayTeamId === b.awayTeamId;
      if (sameIds) return true;

      const sameNames =
        normName(a.homeTeam) === normName(b.homeTeam) &&
        normName(a.awayTeam) === normName(b.awayTeam);
      return sameNames;
    };

    for (const candidate of [...teamHistoryNormalized, ...directNormalized]) {
      if (seenIds.has(candidate.id)) continue;
      if (mergedFixtures.some((existing) => isSameFixtureEvent(existing, candidate))) {
        continue;
      }
      seenIds.add(candidate.id);
      mergedFixtures.push(candidate);
    }

    mergedFixtures.sort((a, b) => {
      const ta = Date.parse(a.kickoffIso);
      const tb = Date.parse(b.kickoffIso);
      if (Number.isFinite(ta) && Number.isFinite(tb)) return tb - ta;
      return 0;
    });

    const h2hRecent = applyCircularNationalFlagsToFixtures(
      await enrichMissingLogosForFixtures(
        await translateFixturesToArabic(mergedFixtures)
      )
    );

    const statsDataObj =
      h2hStatsRaw && typeof h2hStatsRaw === 'object'
        ? ((h2hStatsRaw as Record<string, unknown>).data ?? h2hStatsRaw)
        : null;
    let apiHomeWins = 0;
    let apiAwayWins = 0;
    let apiDraws = 0;
    let apiHomeGoals = 0;
    let apiAwayGoals = 0;

    if (statsDataObj && typeof statsDataObj === 'object' && !Array.isArray(statsDataObj)) {
      const sRoot = statsDataObj as Record<string, unknown>;
      const h2hHead = (
        sRoot.headToHead && typeof sRoot.headToHead === 'object' ? sRoot.headToHead : sRoot
      ) as Record<string, unknown>;
      const teamsObj = (
        sRoot.teams && typeof sRoot.teams === 'object' ? sRoot.teams : {}
      ) as Record<string, unknown>;
      const team1Obj = (
        teamsObj.team1 && typeof teamsObj.team1 === 'object' ? teamsObj.team1 : {}
      ) as Record<string, unknown>;
      const team1IsHome = !homeId || !team1Obj.id || String(team1Obj.id) === homeId;

      const t1Wins = Number(h2hHead.team1Wins ?? h2hHead.homeWins ?? 0) || 0;
      const t2Wins = Number(h2hHead.team2Wins ?? h2hHead.awayWins ?? 0) || 0;
      const t1Goals = Number(h2hHead.team1Goals ?? h2hHead.homeGoals ?? 0) || 0;
      const t2Goals = Number(h2hHead.team2Goals ?? h2hHead.awayGoals ?? 0) || 0;

      apiHomeWins = team1IsHome ? t1Wins : t2Wins;
      apiAwayWins = team1IsHome ? t2Wins : t1Wins;
      apiHomeGoals = team1IsHome ? t1Goals : t2Goals;
      apiAwayGoals = team1IsHome ? t2Goals : t1Goals;
      apiDraws = Number(h2hHead.draws ?? 0) || 0;
    }

    // Always compute full-history stats from all merged finished meetings
    let calcHomeWins = 0;
    let calcAwayWins = 0;
    let calcDraws = 0;
    let calcHomeGoals = 0;
    let calcAwayGoals = 0;
    const targetHomeNorm = normName(homeTeamNameHint);
    for (const m of h2hRecent) {
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') continue;
      const isTargetHome =
        (homeId && m.homeTeamId === homeId) ||
        (awayId && m.awayTeamId === awayId && m.homeTeamId !== awayId) ||
        (Boolean(targetHomeNorm) &&
          (normName(m.homeTeamEn) === targetHomeNorm || normName(m.homeTeam) === targetHomeNorm));
      const gHome = isTargetHome ? m.homeScore : m.awayScore;
      const gAway = isTargetHome ? m.awayScore : m.homeScore;
      calcHomeGoals += gHome;
      calcAwayGoals += gAway;
      if (gHome > gAway) calcHomeWins += 1;
      else if (gAway > gHome) calcAwayWins += 1;
      else calcDraws += 1;
    }

    const apiStatsTotal = apiHomeWins + apiDraws + apiAwayWins;
    const calcTotal = calcHomeWins + calcDraws + calcAwayWins;
    const useComputedStats = calcTotal >= apiStatsTotal && calcTotal > 0;

    const homeWins = useComputedStats ? calcHomeWins : apiHomeWins;
    const draws = useComputedStats ? calcDraws : apiDraws;
    const awayWins = useComputedStats ? calcAwayWins : apiAwayWins;
    const homeGoals = useComputedStats ? calcHomeGoals : apiHomeGoals;
    const awayGoals = useComputedStats ? calcAwayGoals : apiAwayGoals;
    const h2hTotal = Math.max(homeWins + draws + awayWins, h2hRecent.length);

    return h2hTotal > 0 || h2hRecent.length > 0
      ? {
          totalMatches: h2hTotal,
          homeWins,
          draws,
          awayWins,
          homeGoals,
          awayGoals,
          recentMatches: h2hRecent,
        }
      : null;
  }

  // GoalAPI.com Proxy: Dedicated Full Head-to-Head (All Direct Meetings + Stats)
  app.get('/api/goalapi/h2h/:team1Id/:team2Id', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const team1Id = String(req.params.team1Id || '').trim();
    const team2Id = String(req.params.team2Id || '').trim();
    const team1NameHint = String(req.query.team1Name || '').trim().slice(0, 120);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';

    if (
      !SAFE_GOAL_ID_RE.test(team1Id) ||
      !SAFE_GOAL_ID_RE.test(team2Id) ||
      team1Id === team2Id
    ) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_TEAM_IDS',
        message: 'معرّفات الفريقين غير صالحة لجلب المواجهات المباشرة.',
      });
      return;
    }

    const cacheKey = `h2h_direct_v2_${team1Id}_${team2Id}`;
    const cached = getGoalCacheEntry<Record<string, unknown> | null>(cacheKey, 10 * 60 * 1000);
    if (!forceRefresh && cached.fresh !== undefined) {
      res.json({ ok: true, cached: true, h2h: cached.fresh });
      return;
    }

    try {
      const h2h = await runDeduplicated(cacheKey, async () => {
        const result = await fetchAllH2HBetweenTeams(
          team1Id,
          team2Id,
          team1NameHint,
          apiKey,
          forceRefresh
        );
        setGoalCacheEntry(cacheKey, result);
        return result;
      });
      res.json({ ok: true, h2h });
    } catch (err) {
      if (cached.stale !== undefined) {
        res.json({ ok: true, cached: true, stale: true, h2h: cached.stale });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `تعذر جلب المواجهات المباشرة: ${err.message}`
            : 'تعذر جلب المواجهات المباشرة.',
      });
    }
  });

  // GoalAPI.com Proxy: Full Match Center (Fixture + Events + Statistics + Lineups + Full H2H)
  app.get('/api/goalapi/match/:fixtureId', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const rawFixtureId = String(req.params.fixtureId || '').trim();
    if (!SAFE_GOAL_ID_RE.test(rawFixtureId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_FIXTURE_ID',
        message: 'معرّف المباراة غير صالح.',
      });
      return;
    }
    const fixtureId = encodeURIComponent(rawFixtureId);
    const queryHomeId = String(req.query.homeTeamId || '').trim();
    const queryAwayId = String(req.query.awayTeamId || '').trim();
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = `match_center_v9_${fixtureId}`;
    const cached = getGoalCacheEntry<Record<string, unknown>>(cacheKey, 2 * 60 * 1000);
    if (!forceRefresh && cached.fresh) {
      res.json({ ok: true, cached: true, matchCenter: cached.fresh });
      return;
    }

    try {
      const matchCenter = await runDeduplicated(cacheKey, async () => {
        if (rawFixtureId.startsWith('s365-')) {
          const detail = await fetch365SingleGameDetail(rawFixtureId);
          if (!detail) {
            const notFoundErr = new Error('لم يتم العثور على تفاصيل هذه المباراة.') as Error & {
              status?: number;
            };
            notFoundErr.status = 404;
            throw notFoundErr;
          }
          const matchedTourn = ACTIVE_TOURNAMENT_DAILY_SUPPLEMENTS.find(
            (t) => t.compId === detail.competitionId
          );
          const d = new Date(detail.game.kickoffIso);
          const hh = Number.isNaN(d.getTime()) ? '00' : String(d.getUTCHours()).padStart(2, '0');
          const mm = Number.isNaN(d.getTime()) ? '00' : String(d.getUTCMinutes()).padStart(2, '0');
          const matchDateFormatted = Number.isNaN(d.getTime())
            ? detail.game.kickoffIso.slice(0, 10)
            : d.toLocaleDateString('ar-MA', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'UTC',
              });

          const baseSuppFixture: NormalizedGoalMatch = {
            id: detail.game.supplementId,
            leagueId: matchedTourn?.goalLeagueId || `s365-comp-${detail.competitionId || 'intl'}`,
            leagueName: matchedTourn?.leagueName || detail.competitionName,
            leagueCountry: matchedTourn?.leagueCountry || 'Worldcup',
            leagueLogo: matchedTourn?.leagueLogo || detail.competitionLogo,
            round: detail.game.roundLabel,
            stageName: detail.game.stageName,
            groupName: detail.game.groupName,
            kickoffIso: detail.game.kickoffIso,
            kickoffTime: `${hh}:${mm}`,
            matchDateFormatted,
            status: detail.game.status,
            statusLabelAr: detail.game.statusLabelAr,
            minute: detail.game.minute,
            homeTeam: detail.game.homeName,
            homeTeamId: `s365-team-${detail.game.homeCompId}`,
            homeLogo: detail.game.homeLogo,
            homeScore: detail.game.homeScore,
            homeHalftimeScore: null,
            awayTeam: detail.game.awayName,
            awayTeamId: `s365-team-${detail.game.awayCompId}`,
            awayLogo: detail.game.awayLogo,
            awayScore: detail.game.awayScore,
            awayHalftimeScore: null,
            venue: detail.venueName,
          };

          const [translatedFixture] = await translateFixturesToArabic([baseSuppFixture])
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list));

          const payload = {
            fixture: translatedFixture,
            events: [],
            statistics: [],
            lineups: null,
            h2h: null,
          };
          setGoalCacheEntry(cacheKey, payload);
          return payload;
        }

        const [fixtureRaw, eventsRaw, statsRaw, lineupsRaw] = await Promise.all([
          fetchGoalJson(`/fixtures/${fixtureId}`, apiKey),
          fetchGoalJson(`/fixtures/${fixtureId}/events`, apiKey),
          fetchGoalJson(`/fixtures/${fixtureId}/statistics`, apiKey),
          fetchGoalJson(`/fixtures/${fixtureId}/lineups`, apiKey),
        ]);

        const fixtureData =
          fixtureRaw && typeof fixtureRaw === 'object'
            ? ((fixtureRaw as Record<string, unknown>).data ?? fixtureRaw)
            : null;

        if (!fixtureData || typeof fixtureData !== 'object') {
          const notFoundErr = new Error('لم يتم العثور على تفاصيل هذه المباراة.') as Error & { status?: number };
          notFoundErr.status = 404;
          throw notFoundErr;
        }

        const rawFixtureObj = fixtureData as Record<string, unknown>;
        const baseNormalized = normalizeFixtureRecord(rawFixtureObj, 0);
        const homeId = baseNormalized.homeTeamId || queryHomeId;
        const awayId = baseNormalized.awayTeamId || queryAwayId;

        const [translatedFixtures, h2hData] = await Promise.all([
          translateFixturesToArabic([baseNormalized])
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list)),
          homeId &&
          awayId &&
          homeId !== awayId &&
          SAFE_GOAL_ID_RE.test(homeId) &&
          SAFE_GOAL_ID_RE.test(awayId)
            ? fetchAllH2HBetweenTeams(
                homeId,
                awayId,
                baseNormalized.homeTeam,
                apiKey,
                forceRefresh
              )
            : Promise.resolve(null),
        ]);
        const [translatedFixture] = translatedFixtures;
        const events = normalizeMatchEvents(eventsRaw, rawFixtureObj, homeId, baseNormalized.homeTeam);
        cacheFixtureGoalEventsFromRaw(fixtureId, eventsRaw, baseNormalized, rawFixtureObj);
        observeMatchesAndInvalidateLeagues([baseNormalized]);
        const statistics = normalizeMatchStatistics(statsRaw);
        const lineups = normalizeMatchLineups(
          lineupsRaw,
          String(rawFixtureObj.homeTeamSystem || ''),
          String(rawFixtureObj.awayTeamSystem || '')
        );

        const homeTeamEn = baseNormalized.homeTeam;
        const awayTeamEn = baseNormalized.awayTeam;
        const leagueCountryEn = baseNormalized.leagueCountry;

        // Cross-link short/initialed event names (e.g. "A. Aman", "Galeno") against full lineup names from the same team
        if (lineups) {
          const normPlayerStr = (s: string) =>
            s
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
          const expandFromSideLineup = (rawName: string, side: 'home' | 'away'): string => {
            const trimmed = rawName.trim();
            if (!trimmed) return rawName;
            const sidePlayers =
              side === 'home'
                ? [...lineups.home.starting, ...lineups.home.substitutes]
                : [...lineups.away.starting, ...lineups.away.substitutes];
            const evTokens = normPlayerStr(trimmed).split(/\s+/).filter(Boolean);
            if (evTokens.length === 0) return rawName;
            const isInit = evTokens[0].length === 1 && evTokens.length >= 2;
            const isSingle = evTokens.length === 1;
            if (!isInit && !isSingle) return rawName;

            for (const lp of sidePlayers) {
              const lpTokens = normPlayerStr(lp.name).split(/\s+/).filter(Boolean);
              if (lpTokens.length < 2) continue;
              if (isInit) {
                const init = evTokens[0];
                const surTokens = evTokens.slice(1).filter((t) => t.length >= 2);
                if (
                  surTokens.length > 0 &&
                  surTokens.every((st) => lpTokens.some((lt) => lt === st || (lt.length >= 5 && st.length >= 5 && lt.slice(0, 5) === st.slice(0, 5)))) &&
                  lpTokens.some((lt) => lt.startsWith(init))
                ) {
                  return lp.name;
                }
              } else if (isSingle) {
                const tok = evTokens[0];
                if (tok.length >= 4 && lpTokens.some((lt) => lt === tok)) {
                  return lp.name;
                }
              }
            }
            return rawName;
          };

          for (const ev of events) {
            ev.playerName = expandFromSideLineup(ev.playerName, ev.teamSide);
            if (ev.assistOrOutName) {
              ev.assistOrOutName = expandFromSideLineup(ev.assistOrOutName, ev.teamSide);
            }
          }
        }

        const namesToTranslate: WikiLookupItem[] = [];
        for (const ev of events) {
          const evTeamHint = ev.teamSide === 'home' ? homeTeamEn : awayTeamEn;
          namesToTranslate.push({
            term: ev.playerName,
            kind: 'player',
            teamHint: evTeamHint,
            countryHint: leagueCountryEn,
          });
          if (ev.assistOrOutName) {
            namesToTranslate.push({
              term: ev.assistOrOutName,
              kind: 'player',
              teamHint: evTeamHint,
              countryHint: leagueCountryEn,
            });
          }
        }
        if (lineups) {
          const lineupSides: Array<{ side: typeof lineups.home; teamHint: string }> = [
            { side: lineups.home, teamHint: homeTeamEn },
            { side: lineups.away, teamHint: awayTeamEn },
          ];
          for (const { side, teamHint } of lineupSides) {
            if (side.coach) {
              namesToTranslate.push({
                term: side.coach,
                kind: 'player',
                teamHint,
                countryHint: leagueCountryEn,
              });
            }
            for (const p of [...side.starting, ...side.substitutes]) {
              namesToTranslate.push({
                term: p.name,
                kind: 'player',
                teamHint,
                countryHint: leagueCountryEn,
              });
            }
          }
        }
        if (translatedFixture.venue) namesToTranslate.push({ term: translatedFixture.venue, kind: 'venue' });
        if (translatedFixture.referee) {
          namesToTranslate.push({
            term: translatedFixture.referee,
            kind: 'player',
            countryHint: leagueCountryEn,
          });
        }

        const translatedMap = await translateTermsMap(namesToTranslate, 150);
        const t = (val?: string) => (val ? translatedMap.get(val.trim()) || translateTermSync(val) : val);
        const tPlayer = (val?: string, teamHint?: string) => {
          if (!val) return val;
          const trimmed = val.trim();
          const scoped = teamHint ? translatedMap.get(`${teamHint.trim()}::${trimmed}`) : undefined;
          return scoped || translatedMap.get(trimmed) || translateTermSync(val);
        };

        for (const ev of events) {
          const evTeamHint = ev.teamSide === 'home' ? homeTeamEn : awayTeamEn;
          ev.playerName = tPlayer(ev.playerName, evTeamHint) || ev.playerName;
          if (ev.assistOrOutName) ev.assistOrOutName = tPlayer(ev.assistOrOutName, evTeamHint);
        }
        if (lineups) {
          const lineupSides: Array<{ side: typeof lineups.home; teamHint: string }> = [
            { side: lineups.home, teamHint: homeTeamEn },
            { side: lineups.away, teamHint: awayTeamEn },
          ];
          for (const { side, teamHint } of lineupSides) {
            if (side.coach) side.coach = tPlayer(side.coach, teamHint) || side.coach;
            for (const p of [...side.starting, ...side.substitutes]) {
              p.name = tPlayer(p.name, teamHint) || p.name;
            }
          }
        }
        if (translatedFixture.venue) translatedFixture.venue = t(translatedFixture.venue);
        if (translatedFixture.referee) translatedFixture.referee = tPlayer(translatedFixture.referee);

        const payload = {
          fixture: translatedFixture,
          events,
          statistics,
          lineups,
          h2h: h2hData,
        };
        setGoalCacheEntry(cacheKey, payload);
        return payload;
      });

      res.json({ ok: true, matchCenter });
    } catch (err) {
      if (cached.stale) {
        res.json({ ok: true, cached: true, stale: true, matchCenter: cached.stale });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      if ((err as { status?: number })?.status === 404) {
        res.status(404).json({
          ok: false,
          code: 'NOT_FOUND',
          message: 'لم يتم العثور على تفاصيل هذه المباراة.',
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error ? `تعذر جلب مركز المباراة: ${err.message}` : 'تعذر جلب مركز المباراة.',
      });
    }
  });

  async function fetchSmartPaginatedMatches(
    buildPagePath: (offset: number, limit: number) => string,
    apiKey: string,
    options?: { includeHistorical?: boolean; maxPages?: number }
  ): Promise<Record<string, unknown>[]> {
    const PAGE_LIMIT = 100;
    const includeHistorical = Boolean(options?.includeHistorical);
    const maxPages = options?.maxPages ?? (includeHistorical ? 12 : 8);
    const collected: Record<string, unknown>[] = [];

    const toItems = (raw: unknown): Record<string, unknown>[] =>
      extractArrayFromPayload(raw).filter(
        (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')
      );

    const fetchPage = async (offset: number) => fetchGoalJson(buildPagePath(offset, PAGE_LIMIT), apiKey);

    const page0Raw = await fetchPage(0);
    const page0Items = toItems(page0Raw);
    collected.push(...page0Items);

    if (page0Items.length === 0 || !hasMorePages(page0Raw, page0Items.length, PAGE_LIMIT)) {
      return collected;
    }

    const total = extractPaginationTotal(page0Raw);
    const first0Ts = Date.parse(normalizeFixtureRecord(page0Items[0], 0).kickoffIso);
    const last0Ts = Date.parse(normalizeFixtureRecord(page0Items[page0Items.length - 1], 0).kickoffIso);
    const isDescending =
      Number.isFinite(first0Ts) && Number.isFinite(last0Ts) && first0Ts > last0Ts;

    // Case A: Ascending (oldest-first) feed with known total > 400!
    // Jump directly to the newest tail pages so current season matches are NEVER truncated past offset 400!
    if (!isDescending && total !== null && total > PAGE_LIMIT) {
      const lastPageOffset = Math.floor((total - 1) / PAGE_LIMIT) * PAGE_LIMIT;
      const offsets: number[] = [];
      if (includeHistorical) {
        for (let off = PAGE_LIMIT; off <= lastPageOffset && offsets.length < maxPages - 1; off += PAGE_LIMIT) {
          offsets.push(off);
        }
        // Always guarantee the very newest tail pages are included even if total > maxPages * 100
        for (let off = Math.max(PAGE_LIMIT, lastPageOffset - 300); off <= lastPageOffset; off += PAGE_LIMIT) {
          if (!offsets.includes(off)) offsets.push(off);
        }
      } else {
        // Fetch newest up to 500 matches from the tail (covers current season + previous season cleanly)
        const tailStart = Math.max(PAGE_LIMIT, lastPageOffset - 400);
        for (let off = tailStart; off <= lastPageOffset; off += PAGE_LIMIT) {
          offsets.push(off);
        }
      }
      offsets.sort((a, b) => a - b);

      for (let i = 0; i < offsets.length; i += 3) {
        const batch = offsets.slice(i, i + 3);
        const pages = await Promise.all(batch.map((off) => fetchPage(off)));
        for (const rawPage of pages) {
          collected.push(...toItems(rawPage));
        }
      }
      return collected;
    }

    // Case B: Descending (newest-first) feed: check if page0 already crossed into a prior season
    if (!includeHistorical && isDescending && page0Items.length >= 25) {
      const timestamps = page0Items
        .map((x, idx) => Date.parse(normalizeFixtureRecord(x, idx).kickoffIso))
        .filter((t) => Number.isFinite(t));
      let hasOffSeasonGapAfterCurrent = false;
      for (let i = 1; i < timestamps.length; i++) {
        if (timestamps[i - 1] - timestamps[i] >= 55 * 24 * 60 * 60 * 1000) {
          // Only trust early stop if we already have a meaningful cluster before the gap AND newest is recent
          if (i >= 15 && Date.now() - timestamps[0] < 180 * 24 * 60 * 60 * 1000) {
            hasOffSeasonGapAfterCurrent = true;
          }
          break;
        }
      }
      if (hasOffSeasonGapAfterCurrent) {
        return collected;
      }
    }

    // Case C: Sequential batched pagination (3 pages in parallel per wave) until end of dataset or season window
    let nextOffset = PAGE_LIMIT;
    let pagesFetched = 1;
    const seasonWindowMs = 380 * 24 * 60 * 60 * 1000;

    while (pagesFetched < maxPages) {
      const batchOffsets: number[] = [];
      for (let k = 0; k < 3 && pagesFetched + k < maxPages; k++) {
        const off = nextOffset + k * PAGE_LIMIT;
        if (total !== null && off >= total) break;
        batchOffsets.push(off);
      }
      if (batchOffsets.length === 0) break;

      const pages = await Promise.all(batchOffsets.map((off) => fetchPage(off)));
      let keepGoing = true;
      let lastItems: Record<string, unknown>[] = [];
      let lastRaw: unknown = null;

      for (const rawPage of pages) {
        const items = toItems(rawPage);
        collected.push(...items);
        if (items.length < PAGE_LIMIT || !hasMorePages(rawPage, items.length, PAGE_LIMIT)) {
          keepGoing = false;
        }
        if (items.length > 0) {
          lastItems = items;
          lastRaw = rawPage;
        }
      }

      pagesFetched += batchOffsets.length;
      nextOffset += batchOffsets.length * PAGE_LIMIT;

      if (!keepGoing || lastItems.length === 0 || !hasMorePages(lastRaw, lastItems.length, PAGE_LIMIT)) {
        break;
      }

      // On descending feeds, stop once we've gone well past the current season (unless historical requested)
      if (!includeHistorical && isDescending && lastItems.length > 0) {
        const tailTs = Date.parse(normalizeFixtureRecord(lastItems[lastItems.length - 1], 0).kickoffIso);
        if (Number.isFinite(tailTs) && Date.now() - tailTs > seasonWindowMs) {
          break;
        }
      }
    }

    return collected;
  }

  async function fetchPaginatedLeagueFixtures(
    encodedLeagueId: string,
    apiKey: string,
    includeHistorical = false
  ): Promise<Record<string, unknown>[]> {
    return fetchSmartPaginatedMatches(
      (offset, limit) => `/leagues/${encodedLeagueId}/fixtures?limit=${limit}&offset=${offset}`,
      apiKey,
      { includeHistorical, maxPages: includeHistorical ? 12 : 9 }
    );
  }

  async function fetchPaginatedLeagueResults(
    encodedLeagueId: string,
    apiKey: string,
    includeHistorical = false
  ): Promise<Record<string, unknown>[]> {
    return fetchSmartPaginatedMatches(
      (offset, limit) => `/results/league/${encodedLeagueId}?limit=${limit}&offset=${offset}`,
      apiKey,
      { includeHistorical, maxPages: includeHistorical ? 12 : 9 }
    );
  }

  async function fetchLeagueFixturesByDateWindow(
    encodedLeagueId: string,
    fromDate: string,
    toDate: string,
    apiKey: string
  ): Promise<Record<string, unknown>[]> {
    return fetchSmartPaginatedMatches(
      (offset, limit) =>
        `/fixtures?leagueId=${encodedLeagueId}&from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}&limit=${limit}&offset=${offset}`,
      apiKey,
      { includeHistorical: false, maxPages: 8 }
    );
  }

  // GoalAPI.com Proxy: Full League Center (Info + Self-Calculated Standings + Top Scorers + Fixtures + Results)
  app.get('/api/goalapi/league/:leagueId', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const leagueId = encodeURIComponent(req.params.leagueId);
    const seasonParam = String(req.query.season || '').trim();
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const seasonSuffix = seasonParam ? encodeURIComponent(seasonParam) : 'current';
    const cacheKey = `league_center_calc_${LEAGUE_CENTER_CACHE_VERSION}_${leagueId}_${seasonSuffix}`;
    const seasonCtxKey = `league_season_ctx_v10_${leagueId}_${seasonSuffix}`;

    const baseCached = getGoalCacheEntry<Record<string, unknown>>(
      cacheKey,
      LEAGUE_STANDINGS_IDLE_TTL_MS
    );
    const adaptiveTtlMs =
      baseCached.fresh && hasActiveLeagueMatchWindow(baseCached.fresh)
        ? LEAGUE_STANDINGS_ACTIVE_TTL_MS
        : LEAGUE_STANDINGS_IDLE_TTL_MS;
    const cached =
      adaptiveTtlMs < LEAGUE_STANDINGS_IDLE_TTL_MS
        ? getGoalCacheEntry<Record<string, unknown>>(cacheKey, adaptiveTtlMs)
        : baseCached;

    if (!forceRefresh && cached.fresh) {
      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
      res.json({ ok: true, cached: true, leagueCenter: cached.fresh });
      return;
    }

    const cooldownLeft = getRateLimitRemainingSeconds();
    if (cooldownLeft > 0) {
      if (cached.stale) {
        res.json({ ok: true, cached: true, stale: true, leagueCenter: cached.stale });
        return;
      }
      res.status(429).json({
        ok: false,
        code: 'RATE_LIMIT',
        status: 429,
        retryAfterSeconds: cooldownLeft,
        message: buildRateLimitArabicMessage(cooldownLeft),
      });
      return;
    }

    const fetchAndCacheLeagueCenter = () =>
      runDeduplicated(cacheKey, async () => {
        const now = new Date();
        const windowFromDate = new Date(now.getTime() - 330 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const windowToDate = new Date(now.getTime() + 240 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);

        const [leagueRaw, fixturesItemsRaw, resultsItemsRaw, windowItemsRaw] = await Promise.all([
          fetchGoalJson(`/leagues/${leagueId}`, apiKey),
          fetchPaginatedLeagueFixtures(leagueId, apiKey, Boolean(seasonParam)),
          fetchPaginatedLeagueResults(leagueId, apiKey, Boolean(seasonParam)),
          fetchLeagueFixturesByDateWindow(leagueId, windowFromDate, windowToDate, apiKey).catch(() => []),
        ]);

        const leagueData =
          leagueRaw && typeof leagueRaw === 'object'
            ? ((leagueRaw as Record<string, unknown>).data ?? leagueRaw)
            : {};
        const normLeague = normalizeLeagueRecord(
          (leagueData && typeof leagueData === 'object' ? leagueData : {}) as Record<string, unknown>,
          0
        );
        if (!normLeague.id || normLeague.id === 'league-0') {
          normLeague.id = req.params.leagueId;
        }

        const [translatedLeague] = await enrichMissingLogosForLeagues(
          await translateLeaguesToArabic([normLeague])
        );

        const rawFixtureById = new Map<string, Record<string, unknown>>();
        const seenFixtureIds = new Set<string>();
        const allNormalizedFixtures = [...fixturesItemsRaw, ...windowItemsRaw]
          .map((x, idx) => {
            const norm = normalizeFixtureRecord(x, idx);
            if (!rawFixtureById.has(norm.id)) rawFixtureById.set(norm.id, x);
            return norm;
          })
          .filter((m) => {
            if (seenFixtureIds.has(m.id)) return false;
            seenFixtureIds.add(m.id);
            return true;
          });

        const seenResultIds = new Set<string>();
        const allNormalizedResults = resultsItemsRaw
          .map((x, idx) => {
            const norm = normalizeFixtureRecord(x, idx);
            rawFixtureById.set(norm.id, x);
            return norm;
          })
          .filter((m) => {
            if (seenResultIds.has(m.id)) return false;
            seenResultIds.add(m.id);
            return true;
          });

        const leagueRuleInput = {
          id: normLeague.id,
          name: normLeague.name,
          nameEn: normLeague.nameEn || normLeague.name,
          country: normLeague.country,
          countryEn: normLeague.countryEn || normLeague.country,
          type: normLeague.type,
        };
        const goalApiCombined = [...allNormalizedResults, ...allNormalizedFixtures];

        // Fetch real current-season match results supplement (matches ONLY, never any standings API)
        // to fill GoalAPI database round gaps (e.g. missing Botola Pro rounds 2-7 or missing PL rounds)
        const supplementGames = await fetchCompleteCurrentSeasonSupplement({
          goalLeagueId: normLeague.id,
          leagueNameEn: normLeague.nameEn || normLeague.name,
          countryEn: normLeague.countryEn || normLeague.country,
        }).catch(() => []);

        const combinedAllMatches = filterWithdrawnGhostFixtures(
          mergeSupplementMatchesWithGoalApi({
            goalMatches: goalApiCombined,
            supplementGames,
            leagueMeta: {
              id: normLeague.id,
              name: normLeague.name,
              country: normLeague.country,
              logo: normLeague.logo,
            },
          }),
          leagueRuleInput
        );

        // Calculate official & live standings directly from ALL fetched competition matches & results
        const computedStandings = calculateCompetitionStandings({
          league: leagueRuleInput,
          matches: combinedAllMatches,
          seasonKey: seasonParam || undefined,
        });

        const standings = computedStandings.standings;
        const liveStandings = computedStandings.liveStandings;
        const standingsMeta = computedStandings.meta;

        // Record baseline match snapshots so any future change detected via /fixtures or /match immediately invalidates this league
        observeMatchesAndInvalidateLeagues(combinedAllMatches, { recordOnly: true });

        // Isolate selected-season matches (including knockouts) & calculate Top Scorers from match goal events
        const { seasonMatches } = selectCurrentSeasonMatches({
          league: leagueRuleInput,
          matches: combinedAllMatches,
          seasonKey: seasonParam || undefined,
        });
        setGoalCacheEntry(seasonCtxKey, {
          country: normLeague.country,
          seasonMatches,
        });

        const isViewingHistoricalSeason = Boolean(
          seasonParam &&
            standingsMeta.availableSeasons?.some(
              (s) => s.key === standingsMeta.seasonKey && !s.isCurrent
            )
        );

        const officialScorers = !isViewingHistoricalSeason
          ? await fetch365CompetitionTopScorers({
              goalLeagueId: normLeague.id,
              leagueNameEn: normLeague.nameEn || normLeague.name,
              countryEn: normLeague.countryEn || normLeague.country,
              goalMatches: combinedAllMatches,
              limit: 30,
            }).catch(() => [])
          : [];

        const officialTopGoals = officialScorers[0]?.goals ?? 0;
        const hasStrongOfficialScorers =
          !isViewingHistoricalSeason && officialScorers.length >= 3 && officialTopGoals >= 3;

        const computedScorers = await computeCompetitionTopScorers({
          seasonMatches,
          rawFixtureById,
          fetchMatchEvents: (mid) =>
            mid.startsWith('s365-')
              ? fetch365GameGoalEvents(mid)
              : fetchGoalJson(`/fixtures/${encodeURIComponent(mid)}/events`, apiKey),
          // When strong official current-season stats are already available, avoid burning GoalAPI/365 game-event quota
          maxFetchBatch: hasStrongOfficialScorers ? 0 : 36,
          maxSupplementFetchBatch: hasStrongOfficialScorers ? 0 : 80,
          limit: 30,
        });

        let topScorers = computedScorers.topScorers;
        let scorersMeta = computedScorers.meta;

        const calcTopGoals = computedScorers.topScorers[0]?.goals ?? 0;
        const shouldUseOfficialScorers =
          !isViewingHistoricalSeason &&
          officialScorers.length >= 3 &&
          officialTopGoals > 0 &&
          (officialTopGoals > calcTopGoals ||
            (!computedScorers.meta.isComplete && officialTopGoals >= calcTopGoals) ||
            (officialTopGoals >= calcTopGoals &&
              officialScorers.length >= computedScorers.topScorers.length));

        if (shouldUseOfficialScorers) {
          // Cross-enrich assists from cached match events if any player wasn't in the top-20 assists table
          const mergedOfficial = officialScorers.map((osc) => {
            if (osc.assists > 0) return { ...osc };
            const oNorm = normalizePlayerLookupKey(osc.playerName);
            const oTeamNorm = normalizePlayerLookupKey(osc.teamName);
            const matchedCalc = computedScorers.topScorers.find((csc) => {
              const sameTeam =
                (osc.teamId && csc.teamId && osc.teamId === csc.teamId) ||
                (oTeamNorm && oTeamNorm === normalizePlayerLookupKey(csc.teamName));
              return sameTeam && namesLikelySamePlayer(oNorm, normalizePlayerLookupKey(csc.playerName));
            });
            if (matchedCalc && matchedCalc.assists > osc.assists) {
              return { ...osc, assists: matchedCalc.assists };
            }
            return { ...osc };
          });

          topScorers = mergedOfficial
            .sort((a, b) => {
              if (b.goals !== a.goals) return b.goals - a.goals;
              if (b.assists !== a.assists) return b.assists - a.assists;
              const pa = a.penalties ?? 0;
              const pb = b.penalties ?? 0;
              if (pa !== pb) return pa - pb;
              return a.playerName.localeCompare(b.playerName);
            })
            .slice(0, 30)
            .map((item, idx) => ({ ...item, rank: idx + 1 }));

          scorersMeta = {
            analyzedMatches: computedScorers.meta.totalScoringMatches,
            totalScoringMatches: computedScorers.meta.totalScoringMatches,
            isComplete: true,
            source: 'official',
          };
        }

        const teamLookup = new Map<string, { id: string; logo: string }>();
        const registerTeamLookup = (name?: string, id?: string, logo?: string) => {
          if (!name) return;
          const lower = name.toLowerCase().trim();
          const clean = lower.replace(/\bfc\b/g, '').trim();
          const existing = teamLookup.get(lower);
          const entry = {
            id: id || existing?.id || '',
            logo: logo || existing?.logo || '',
          };
          teamLookup.set(lower, entry);
          if (clean) teamLookup.set(clean, entry);
        };
        for (const row of standings) {
          registerTeamLookup(row.teamName, row.teamId, row.teamLogo);
        }
        for (const m of combinedAllMatches) {
          registerTeamLookup(m.homeTeam, m.homeTeamId, m.homeLogo);
          registerTeamLookup(m.awayTeam, m.awayTeamId, m.awayLogo);
        }
        for (const sc of topScorers) {
          if (!sc.teamLogo && sc.teamName) {
            const clean = sc.teamName.toLowerCase().replace(/\bfc\b/g, '').trim();
            const found = teamLookup.get(sc.teamName.toLowerCase()) || teamLookup.get(clean);
            if (found) {
              if (!sc.teamLogo) sc.teamLogo = found.logo;
              if (!sc.teamId) sc.teamId = found.id;
            }
          }
        }

        const selectedSeasonIds = new Set(seasonMatches.map((m) => m.id));

        const upcomingCutoffMs = Date.now() - 6 * 60 * 60 * 1000;
        const seenUpcomingDisplay = new Set<string>();
        const rawFixtures = (isViewingHistoricalSeason
          ? combinedAllMatches.filter((m) => selectedSeasonIds.has(m.id))
          : combinedAllMatches
        )
          .filter((m) => {
            if (seenUpcomingDisplay.has(m.id)) return false;
            seenUpcomingDisplay.add(m.id);
            if (m.status === 'LIVE') return true;
            if (m.status === 'FINISHED') return false;
            const ts = Date.parse(m.kickoffIso);
            if (Number.isFinite(ts) && ts < upcomingCutoffMs) return false;
            return true;
          })
          .sort((a, b) => {
            if (a.status === 'LIVE' && b.status !== 'LIVE') return -1;
            if (b.status === 'LIVE' && a.status !== 'LIVE') return 1;
            const ta = Date.parse(a.kickoffIso);
            const tb = Date.parse(b.kickoffIso);
            if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
            return 0;
          });

        // Merge all finished matches (GoalAPI + supplement), strictly isolated to the selected season
        const mergedResultMap = new Map<string, NormalizedGoalMatch>();
        for (const m of combinedAllMatches) {
          if (m.status === 'FINISHED' && !mergedResultMap.has(m.id)) {
            mergedResultMap.set(m.id, m);
          }
        }
        const allFinishedMerged = Array.from(mergedResultMap.values());
        const selectedSeasonFinished = allFinishedMerged.filter((m) => selectedSeasonIds.has(m.id));
        const rawResults = (
          selectedSeasonFinished.length > 0 ? selectedSeasonFinished : allFinishedMerged
        )
          .sort((a, b) => {
            const ta = Date.parse(a.kickoffIso);
            const tb = Date.parse(b.kickoffIso);
            if (Number.isFinite(ta) && Number.isFinite(tb)) return tb - ta;
            return 0;
          })
          .slice(0, 80);

        const [fixtures, results] = await Promise.all([
          translateFixturesToArabic(rawFixtures)
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list)),
          translateFixturesToArabic(rawResults)
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list, { fetchLive: false })),
        ]);

        const termsToTranslate: WikiLookupItem[] = [];
        for (const row of [...standings, ...liveStandings]) {
          termsToTranslate.push({ term: row.teamName, kind: 'team', countryHint: normLeague.country });
          if (row.groupName) termsToTranslate.push({ term: row.groupName, kind: 'other' });
        }
        for (const sc of topScorers) {
          const scTeamEn = sc.teamName;
          termsToTranslate.push({
            term: sc.playerName,
            kind: 'player',
            teamHint: scTeamEn,
            countryHint: normLeague.country,
          });
          if (sc.teamName) termsToTranslate.push({ term: sc.teamName, kind: 'team', countryHint: normLeague.country });
        }
        const termMap = await translateTermsMap(termsToTranslate, 150);
        const t = (val?: string) => (val ? termMap.get(val.trim()) || translateTermSync(val) : '');
        const tPlayer = (val?: string, teamHint?: string) => {
          if (!val) return '';
          const trimmed = val.trim();
          const scoped = teamHint ? termMap.get(`${teamHint.trim()}::${trimmed}`) : undefined;
          return scoped || termMap.get(trimmed) || translateTermSync(val);
        };

        for (const row of [...standings, ...liveStandings]) {
          row.teamNameEn = row.teamNameEn || row.teamName;
          row.teamName = t(row.teamName) || row.teamName;
          if (row.groupName) row.groupName = t(row.groupName) || row.groupName;
        }
        applyCircularNationalFlagsToStandings(standings, normLeague.country, normLeague.name);
        await enrichLogosForTeamRows(standings, normLeague.country, normLeague.name);
        applyCircularNationalFlagsToStandings(standings, normLeague.country, normLeague.name);
        if (liveStandings.length > 0) {
          applyCircularNationalFlagsToStandings(liveStandings, normLeague.country, normLeague.name);
          await enrichLogosForTeamRows(liveStandings, normLeague.country, normLeague.name);
          applyCircularNationalFlagsToStandings(liveStandings, normLeague.country, normLeague.name);
        }

        for (const sc of topScorers) {
          const scTeamEn = sc.teamNameEn || sc.teamName;
          sc.teamNameEn = scTeamEn;
          sc.playerName = tPlayer(sc.playerName, scTeamEn) || sc.playerName;
          if (sc.teamName) sc.teamName = t(sc.teamName) || sc.teamName;
        }
        applyCircularNationalFlagsToTopScorers(topScorers, normLeague.country, normLeague.name);
        await enrichLogosForTeamRows(topScorers, normLeague.country, normLeague.name);
        applyCircularNationalFlagsToTopScorers(topScorers, normLeague.country, normLeague.name);

        // Automatically compute the tournament's full Knockout Bracket from ALL season matches (+ standings projection fallback)
        const parseOptNum = (v: unknown): number | null => {
          if (typeof v === 'number' && Number.isFinite(v)) return v;
          if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
          return null;
        };
        const knockoutMatchInputs = seasonMatches.map((m) => {
          const raw = rawFixtureById.get(m.id) as Record<string, unknown> | undefined;
          const scoreObj =
            raw && typeof raw.score === 'object' && raw.score
              ? (raw.score as Record<string, unknown>)
              : undefined;
          const penObj =
            scoreObj && typeof scoreObj.penalties === 'object' && scoreObj.penalties
              ? (scoreObj.penalties as Record<string, unknown>)
              : undefined;
          const homePenalties = raw
            ? parseOptNum(raw.homeTeamPenaltyScore ?? raw.homePenalties ?? penObj?.home)
            : null;
          const awayPenalties = raw
            ? parseOptNum(raw.awayTeamPenaltyScore ?? raw.awayPenalties ?? penObj?.away)
            : null;
          return {
            id: m.id,
            round: m.round,
            stageName: m.stageName,
            groupName: m.groupName,
            season: m.season,
            kickoffIso: m.kickoffIso,
            status: m.status,
            homeTeam: m.homeTeam,
            homeTeamEn: m.homeTeam,
            homeTeamId: m.homeTeamId,
            homeLogo: m.homeLogo,
            homeScore: m.homeScore,
            awayTeam: m.awayTeam,
            awayTeamEn: m.awayTeam,
            awayTeamId: m.awayTeamId,
            awayLogo: m.awayLogo,
            awayScore: m.awayScore,
            homePenalties,
            awayPenalties,
          };
        });

        const knockoutBracket = computeTournamentKnockoutBracket({
          league: leagueRuleInput,
          matches: knockoutMatchInputs,
          standings,
        });

        // Translate team names & resolve crisp rectangular national flags or club crests for every bracket slot
        const kbRounds: Array<Array<ComputedKnockoutTeamSlot | null>> = [
          knockoutBracket.r32,
          knockoutBracket.r16,
          knockoutBracket.qf,
          knockoutBracket.sf,
          knockoutBracket.final,
          knockoutBracket.thirdPlace,
        ];
        const flagCtx = {
          leagueCountryEn: normLeague.countryEn || normLeague.country,
          leagueNameEn: normLeague.nameEn || normLeague.name,
        };
        const clubSlotRefs: Array<{
          slot: ComputedKnockoutTeamSlot;
          row: { teamName: string; teamNameEn: string; teamLogo: string };
        }> = [];
        for (const arr of kbRounds) {
          for (const slot of arr) {
            if (!slot) continue;
            const origEn = slot.nameEn || slot.name;
            slot.nameEn = origEn;
            slot.name = t(origEn) || t(slot.name) || slot.name;

            const circleFlag = resolveCircularNationalFlagUrl(origEn, slot.name, flagCtx);
            const isoMatch = circleFlag?.match(/\/flags\/([a-z0-9-]+)\.svg$/i);
            let iso = isoMatch ? isoMatch[1].toLowerCase() : '';
            if (!iso && slot.logoUrl) {
              let decodedLogo = slot.logoUrl;
              try {
                decodedLogo = decodeURIComponent(slot.logoUrl);
              } catch {
                decodedLogo = slot.logoUrl;
              }
              const existingCircleMatch = decodedLogo.match(
                /circle[-_]flags\/flags\/([a-z0-9-]+)\.(?:svg|png)/i
              );
              const existingFlagcdnMatch = decodedLogo.match(
                /flagcdn\.com\/(?:w\d+|h\d+)\/([a-z0-9-]+)\.(?:png|svg|webp)/i
              );
              if (existingCircleMatch) {
                iso = existingCircleMatch[1].toLowerCase();
              } else if (existingFlagcdnMatch) {
                iso = existingFlagcdnMatch[1].toLowerCase();
              }
            }

            if (iso && (iso.length === 2 || /^gb-(eng|sct|wls|nir)$/.test(iso))) {
              slot.flagIso = iso;
              slot.logoUrl = `/api/image-proxy?url=${encodeURIComponent(
                `https://flagcdn.com/w320/${iso}.png`
              )}&format=png`;
              slot.isRectFlag = true;
            } else {
              if (!slot.logoUrl) {
                const lower = origEn.toLowerCase().trim();
                const clean = lower.replace(/\bfc\b/g, '').trim();
                const found = teamLookup.get(lower) || teamLookup.get(clean);
                if (found?.logo) slot.logoUrl = found.logo;
              }
              slot.isRectFlag = false;
              clubSlotRefs.push({
                slot,
                row: {
                  teamName: slot.name,
                  teamNameEn: origEn,
                  teamLogo: slot.logoUrl || '',
                },
              });
            }
          }
        }
        if (clubSlotRefs.length > 0) {
          await enrichLogosForTeamRows(
            clubSlotRefs.map((r) => r.row),
            normLeague.country,
            normLeague.name
          );
          for (const item of clubSlotRefs) {
            const enrichedLogo = item.row.teamLogo;
            if (!enrichedLogo) continue;
            const flagFromEnriched =
              enrichedLogo.match(/circle[-_]flags\/flags\/([a-z0-9-]+)\.(?:svg|png)/i)?.[1] ||
              resolveNationalFlagFromUrl(enrichedLogo)?.match(/\/flags\/([a-z0-9-]+)\.svg$/i)?.[1];
            if (
              flagFromEnriched &&
              (flagFromEnriched.length === 2 || /^gb-(eng|sct|wls|nir)$/.test(flagFromEnriched))
            ) {
              const iso = flagFromEnriched.toLowerCase();
              item.slot.flagIso = iso;
              item.slot.logoUrl = `/api/image-proxy?url=${encodeURIComponent(
                `https://flagcdn.com/w320/${iso}.png`
              )}&format=png`;
              item.slot.isRectFlag = true;
            } else {
              item.slot.logoUrl = enrichedLogo;
            }
          }
        }

        const payload = {
          league: translatedLeague,
          standings,
          liveStandings,
          standingsMeta,
          topScorers,
          scorersMeta,
          fixtures,
          results,
          knockoutBracket,
        };
        setGoalCacheEntry(cacheKey, payload);
        return payload;
      });

    // Stale-While-Revalidate: return stale league center immediately and refresh in background
    if (!forceRefresh && cached.stale) {
      void fetchAndCacheLeagueCenter().catch(() => {});
      res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=600');
      res.json({ ok: true, cached: true, stale: true, leagueCenter: cached.stale });
      return;
    }

    try {
      const leagueCenter = await fetchAndCacheLeagueCenter();

      res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
      res.json({ ok: true, leagueCenter });
    } catch (err) {
      if (cached.stale) {
        res.json({ ok: true, cached: true, stale: true, leagueCenter: cached.stale });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error ? `تعذر جلب مركز البطولة: ${err.message}` : 'تعذر جلب مركز البطولة.',
      });
    }
  });

  // Progressive Top Scorers Calculator for large domestic leagues (fetches next uncached batch & persists to disk)
  app.post('/api/goalapi/league/:leagueId/compute-scorers', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const leagueId = encodeURIComponent(req.params.leagueId);
    const seasonParam = String(req.query.season || '').trim();
    const seasonSuffix = seasonParam ? encodeURIComponent(seasonParam) : 'current';
    const cacheKey = `league_center_calc_${LEAGUE_CENTER_CACHE_VERSION}_${leagueId}_${seasonSuffix}`;
    const seasonCtxKey = `league_season_ctx_v10_${leagueId}_${seasonSuffix}`;

    try {
      const ctxCached = getGoalCacheEntry<{ country: string; seasonMatches: ScorerMatchInput[] }>(
        seasonCtxKey,
        60 * 60 * 1000
      );
      let country = ctxCached.fresh?.country || ctxCached.stale?.country || '';
      let seasonMatches: ScorerMatchInput[] =
        ctxCached.fresh?.seasonMatches || ctxCached.stale?.seasonMatches || [];

      if (seasonMatches.length === 0) {
        const now = new Date();
        const windowFromDate = new Date(now.getTime() - 330 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const windowToDate = new Date(now.getTime() + 240 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const [leagueRaw, fixturesItemsRaw, resultsItemsRaw, windowItemsRaw] = await Promise.all([
          fetchGoalJson(`/leagues/${leagueId}`, apiKey),
          fetchPaginatedLeagueFixtures(leagueId, apiKey, Boolean(seasonParam)),
          fetchPaginatedLeagueResults(leagueId, apiKey, Boolean(seasonParam)),
          fetchLeagueFixturesByDateWindow(leagueId, windowFromDate, windowToDate, apiKey).catch(() => []),
        ]);
        const leagueData =
          leagueRaw && typeof leagueRaw === 'object'
            ? ((leagueRaw as Record<string, unknown>).data ?? leagueRaw)
            : {};
        const normLeague = normalizeLeagueRecord(
          (leagueData && typeof leagueData === 'object' ? leagueData : {}) as Record<string, unknown>,
          0
        );
        if (!normLeague.id || normLeague.id === 'league-0') {
          normLeague.id = req.params.leagueId;
        }
        country = normLeague.country;
        const leagueRuleInput = {
          id: normLeague.id,
          name: normLeague.name,
          nameEn: normLeague.nameEn || normLeague.name,
          country: normLeague.country,
          countryEn: normLeague.countryEn || normLeague.country,
          type: normLeague.type,
        };
        const goalApiMatches = [
          ...resultsItemsRaw.map((x, idx) => normalizeFixtureRecord(x, idx)),
          ...fixturesItemsRaw.map((x, idx) => normalizeFixtureRecord(x, idx)),
          ...windowItemsRaw.map((x, idx) => normalizeFixtureRecord(x, idx)),
        ];
        const supplementGames = await fetchCompleteCurrentSeasonSupplement({
          goalLeagueId: normLeague.id,
          leagueNameEn: normLeague.nameEn || normLeague.name,
          countryEn: normLeague.countryEn || normLeague.country,
        }).catch(() => []);
        const allMatches = filterWithdrawnGhostFixtures(
          mergeSupplementMatchesWithGoalApi({
            goalMatches: goalApiMatches,
            supplementGames,
            leagueMeta: {
              id: normLeague.id,
              name: normLeague.name,
              country: normLeague.country,
              logo: normLeague.logo,
            },
          }),
          leagueRuleInput
        );
        const selected = selectCurrentSeasonMatches({
          league: leagueRuleInput,
          matches: allMatches,
          seasonKey: seasonParam || undefined,
        });
        seasonMatches = selected.seasonMatches;
        setGoalCacheEntry(seasonCtxKey, { country, seasonMatches });
      }

      const computed = await computeCompetitionTopScorers({
        seasonMatches,
        fetchMatchEvents: (mid) =>
          mid.startsWith('s365-')
            ? fetch365GameGoalEvents(mid)
            : fetchGoalJson(`/fixtures/${encodeURIComponent(mid)}/events`, apiKey),
        maxFetchBatch: 48,
        maxSupplementFetchBatch: 100,
        limit: 30,
      });

      const topScorers = computed.topScorers;
      const scorersMeta = computed.meta;

      const termsToTranslate: WikiLookupItem[] = [];
      for (const sc of topScorers) {
        const scTeamEn = sc.teamName;
        termsToTranslate.push({
          term: sc.playerName,
          kind: 'player',
          teamHint: scTeamEn,
          countryHint: country,
        });
        if (sc.teamName) termsToTranslate.push({ term: sc.teamName, kind: 'team', countryHint: country });
      }
      const termMap = await translateTermsMap(termsToTranslate, 150);
      const t = (val?: string) => (val ? termMap.get(val.trim()) || translateTermSync(val) : '');
      const tPlayer = (val?: string, teamHint?: string) => {
        if (!val) return '';
        const trimmed = val.trim();
        const scoped = teamHint ? termMap.get(`${teamHint.trim()}::${trimmed}`) : undefined;
        return scoped || termMap.get(trimmed) || translateTermSync(val);
      };

      for (const sc of topScorers) {
        const scTeamEn = sc.teamNameEn || sc.teamName;
        sc.teamNameEn = scTeamEn;
        sc.playerName = tPlayer(sc.playerName, scTeamEn) || sc.playerName;
        if (sc.teamName) sc.teamName = t(sc.teamName) || sc.teamName;
      }
      applyCircularNationalFlagsToTopScorers(topScorers, country);
      await enrichLogosForTeamRows(topScorers, country);

      // Update cached league center payload with refreshed scorers
      const lcCached = getGoalCacheEntry<Record<string, unknown>>(cacheKey, 10 * 60 * 1000);
      const existingLc = lcCached.fresh || lcCached.stale;
      if (existingLc) {
        setGoalCacheEntry(cacheKey, {
          ...existingLc,
          topScorers,
          scorersMeta,
        });
      }

      res.json({ ok: true, topScorers, scorersMeta });
    } catch (err) {
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error ? `تعذر استكمال حساب الهدافين: ${err.message}` : 'تعذر استكمال حساب الهدافين.',
      });
    }
  });

  // GoalAPI.com Proxy: Team Profile & Stats (Info + Season Stats + Recent Results + Upcoming + Squad)
  app.get('/api/goalapi/team/:teamId', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const rawTeamId = String(req.params.teamId || '').trim();
    if (!SAFE_GOAL_ID_RE.test(rawTeamId)) {
      res.status(400).json({
        ok: false,
        code: 'INVALID_TEAM_ID',
        message: 'معرّف الفريق غير صالح.',
      });
      return;
    }
    const teamId = encodeURIComponent(rawTeamId);
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const cacheKey = `team_profile_v8_${teamId}`;
    const cached = getGoalCacheEntry<Record<string, unknown>>(cacheKey, 10 * 60 * 1000);
    if (!forceRefresh && cached.fresh) {
      res.json({ ok: true, cached: true, teamProfile: cached.fresh });
      return;
    }

    try {
      const teamProfile = await runDeduplicated(cacheKey, async () => {
        const now = new Date();
        const upcomingFromDate = new Date(now.getTime() - 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);
        const upcomingToDate = new Date(now.getTime() + 240 * 24 * 60 * 60 * 1000)
          .toISOString()
          .slice(0, 10);

        const [teamRaw, statsRaw, resultsItemsRaw, upcomingDirectRaw, teamWindowRaw] =
          await Promise.all([
            fetchGoalJson(`/teams/${teamId}?includePlayers=true`, apiKey),
            fetchGoalJson(`/teams/${teamId}/statistics`, apiKey),
            getCachedTeamRawResults(rawTeamId, apiKey, forceRefresh),
            fetchSmartPaginatedMatches(
              (offset, limit) => `/teams/${teamId}/upcoming?limit=${limit}&offset=${offset}`,
              apiKey,
              { includeHistorical: false, maxPages: 4 }
            ).catch(() => []),
            fetchSmartPaginatedMatches(
              (offset, limit) =>
                `/fixtures?teamId=${teamId}&from=${encodeURIComponent(upcomingFromDate)}&to=${encodeURIComponent(upcomingToDate)}&limit=${limit}&offset=${offset}`,
              apiKey,
              { includeHistorical: false, maxPages: 4 }
            ).catch(() => []),
          ]);

        const teamObj = (
          teamRaw && typeof teamRaw === 'object'
            ? ((teamRaw as Record<string, unknown>).data ?? teamRaw)
            : {}
        ) as Record<string, unknown>;
        const coachObj = (
          teamObj.coach && typeof teamObj.coach === 'object' ? teamObj.coach : {}
        ) as Record<string, unknown>;
        const venueObj = (
          teamObj.venue && typeof teamObj.venue === 'object' ? teamObj.venue : {}
        ) as Record<string, unknown>;

        const firstCoach =
          Array.isArray(teamObj.coaches) && teamObj.coaches.length > 0
            ? (teamObj.coaches[0] as Record<string, unknown>)
            : null;
        const teamNameRaw = String(teamObj.name || teamObj.teamName || 'فريق كرة قدم');
        const teamCountryRaw = String(teamObj.countryName || teamObj.country || '');
        const teamVenueRaw = String(
          teamObj.stadiumName ||
            teamObj.venueName ||
            venueObj.name ||
            (typeof teamObj.venue === 'string' ? teamObj.venue : '') ||
            ''
        );
        const teamCoachRaw = String(
          firstCoach?.name ||
            teamObj.coachName ||
            coachObj.name ||
            (typeof teamObj.coach === 'string' ? teamObj.coach : '') ||
            ''
        );
        const rawTeamLogo = String(teamObj.badge || teamObj.logo || teamObj.teamBadge || '');
        const directNationalFlag = resolveCircularNationalFlagUrl(teamNameRaw);
        const countryNationalFlag = teamCountryRaw
          ? resolveCircularNationalFlagUrl(teamCountryRaw)
          : null;
        const isNationalTeamProfile =
          Boolean(teamObj.isNational || teamObj.national) ||
          !isDomesticOrClubCompetition(teamCountryRaw) ||
          Boolean(
            directNationalFlag &&
              countryNationalFlag &&
              directNationalFlag === countryNationalFlag
          );
        const nationalProfileFlag = isNationalTeamProfile
          ? directNationalFlag || resolveNationalFlagFromUrl(rawTeamLogo)
          : resolveNationalFlagFromUrl(rawTeamLogo);
        const upgradedClubPng = nationalProfileFlag
          ? null
          : await findBestFootballLogoUrl(
              teamNameRaw,
              'team',
              isNationalTeamProfile ? undefined : teamCountryRaw,
              undefined,
              rawTeamLogo
            );
        const teamLogo =
          nationalProfileFlag ||
          (upgradedClubPng && !upgradedClubPng.includes('/64x64/')
            ? upgradedClubPng
            : rawTeamLogo) ||
          upgradedClubPng ||
          '';

        const statistics = normalizeTeamStatistics(statsRaw);
        const squad = normalizeSquadPlayers(teamObj.players ?? teamObj.squad);

        const seenResultIds = new Set<string>();
        const rawResults = resultsItemsRaw
          .map((x, idx) => normalizeFixtureRecord(x, idx))
          .filter((m) => {
            if (seenResultIds.has(m.id)) return false;
            seenResultIds.add(m.id);
            return true;
          })
          .sort((a, b) => {
            const ta = Date.parse(a.kickoffIso);
            const tb = Date.parse(b.kickoffIso);
            if (Number.isFinite(ta) && Number.isFinite(tb)) return tb - ta;
            return 0;
          });

        const teamUpcomingCutoffMs = Date.now() - 6 * 60 * 60 * 1000;
        const normalizedTeamNameLower = teamNameRaw.trim().toLowerCase();
        const isFixtureForTeam = (m: ReturnType<typeof normalizeFixtureRecord>): boolean => {
          if (m.homeTeamId === rawTeamId || m.awayTeamId === rawTeamId) return true;
          if (
            normalizedTeamNameLower &&
            normalizedTeamNameLower.length >= 3 &&
            (m.homeTeam?.trim().toLowerCase() === normalizedTeamNameLower ||
              m.awayTeam?.trim().toLowerCase() === normalizedTeamNameLower)
          ) {
            return true;
          }
          return false;
        };

        const extractValidUpcoming = (rawItems: Record<string, unknown>[]) => {
          const seenIds = new Set<string>();
          return filterWithdrawnGhostFixtures(
            rawItems
              .map((x, idx) => normalizeFixtureRecord(x, idx))
              .filter((m) => {
                if (seenIds.has(m.id)) return false;
                seenIds.add(m.id);
                if (!isFixtureForTeam(m)) return false;
                if (m.status === 'LIVE') return true;
                if (m.status === 'FINISHED') return false;
                const ts = Date.parse(m.kickoffIso);
                if (Number.isFinite(ts) && ts < teamUpcomingCutoffMs) return false;
                return true;
              })
          );
        };

        let combinedUpcomingRaw: Record<string, unknown>[] = [
          ...upcomingDirectRaw,
          ...teamWindowRaw,
        ];
        let rawUpcoming = extractValidUpcoming(combinedUpcomingRaw);

        // Fallback 1: try /teams/:id/fixtures endpoint if direct upcoming + teamId window returned 0
        if (rawUpcoming.length === 0) {
          const teamFixturesRaw = await fetchSmartPaginatedMatches(
            (offset, limit) => `/teams/${teamId}/fixtures?limit=${limit}&offset=${offset}`,
            apiKey,
            { includeHistorical: false, maxPages: 4 }
          ).catch(() => []);
          if (teamFixturesRaw.length > 0) {
            combinedUpcomingRaw = [...combinedUpcomingRaw, ...teamFixturesRaw];
            rawUpcoming = extractValidUpcoming(combinedUpcomingRaw);
          }
        }

        // Fallback 2: query the team's active competitions' upcoming fixture window & filter strictly to this team
        if (rawUpcoming.length < 3) {
          const activeLeagueIds: string[] = [];
          const pushLeagueId = (candidate?: unknown) => {
            const clean = typeof candidate === 'string' ? candidate.trim() : '';
            if (clean && SAFE_GOAL_ID_RE.test(clean) && !activeLeagueIds.includes(clean)) {
              activeLeagueIds.push(clean);
            }
          };

          const teamLeagueObj =
            teamObj.league && typeof teamObj.league === 'object'
              ? (teamObj.league as Record<string, unknown>)
              : null;
          pushLeagueId(teamObj.leagueId);
          pushLeagueId(teamLeagueObj?.id);

          const recentWindowCutoffMs = Date.now() - 240 * 24 * 60 * 60 * 1000;
          for (const rm of rawResults) {
            if (activeLeagueIds.length >= 3) break;
            const ts = Date.parse(rm.kickoffIso);
            if (Number.isFinite(ts) && ts < recentWindowCutoffMs && activeLeagueIds.length > 0) {
              break;
            }
            pushLeagueId(rm.leagueId);
          }

          if (activeLeagueIds.length > 0) {
            const leagueWindowLists = await Promise.all(
              activeLeagueIds.slice(0, 3).map(async (lid) => {
                const encLid = encodeURIComponent(lid);
                const winItems = await fetchLeagueFixturesByDateWindow(
                  encLid,
                  upcomingFromDate,
                  upcomingToDate,
                  apiKey
                ).catch(() => []);
                if (winItems.length > 0) return winItems;
                return fetchPaginatedLeagueFixtures(encLid, apiKey, false).catch(() => []);
              })
            );
            const mergedLeagueItems = leagueWindowLists.flat();
            if (mergedLeagueItems.length > 0) {
              combinedUpcomingRaw = [...combinedUpcomingRaw, ...mergedLeagueItems];
              rawUpcoming = extractValidUpcoming(combinedUpcomingRaw);
            }
          }
        }

        rawUpcoming = rawUpcoming.sort((a, b) => {
          if (a.status === 'LIVE' && b.status !== 'LIVE') return -1;
          if (b.status === 'LIVE' && a.status !== 'LIVE') return 1;
          const ta = Date.parse(a.kickoffIso);
          const tb = Date.parse(b.kickoffIso);
          if (Number.isFinite(ta) && Number.isFinite(tb)) return ta - tb;
          return 0;
        });

        const [recentResults, upcomingFixtures] = await Promise.all([
          translateFixturesToArabic(rawResults)
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list, { fetchLive: false })),
          translateFixturesToArabic(rawUpcoming)
            .then(enrichMissingLogosForFixtures)
            .then(applyCircularNationalFlagsToFixtures)
            .then((list) => enrichFixturesWithTvChannels(list)),
        ]);

        if (statistics && statistics.form.length === 0 && recentResults.length > 0) {
          const derivedForm: Array<'W' | 'D' | 'L'> = [];
          for (const r of recentResults.slice(0, 5)) {
            if (typeof r.homeScore !== 'number' || typeof r.awayScore !== 'number') continue;
            const isHome =
              r.homeTeamId === req.params.teamId ||
              r.homeTeamEn?.toLowerCase() === teamNameRaw.toLowerCase();
            const gf = isHome ? r.homeScore : r.awayScore;
            const ga = isHome ? r.awayScore : r.homeScore;
            derivedForm.push(gf > ga ? 'W' : gf < ga ? 'L' : 'D');
          }
          statistics.form = derivedForm;
        }

        const termsToTranslate: WikiLookupItem[] = [
          { term: teamNameRaw, kind: 'team', countryHint: teamCountryRaw },
          { term: teamCountryRaw, kind: 'country' },
          { term: teamVenueRaw, kind: 'venue' },
          { term: teamCoachRaw, kind: 'player', teamHint: teamNameRaw, countryHint: teamCountryRaw },
        ];
        for (const pl of squad) {
          termsToTranslate.push({
            term: pl.name,
            kind: 'player',
            teamHint: teamNameRaw,
            countryHint: pl.nationality || teamCountryRaw,
          });
          if (pl.nationality) termsToTranslate.push({ term: pl.nationality, kind: 'country' });
        }
        const termMap = await translateTermsMap(termsToTranslate, 150);
        const t = (val: string) => (val ? termMap.get(val.trim()) || translateTermSync(val) : '');
        const tPlayer = (val: string) => {
          if (!val) return '';
          const trimmed = val.trim();
          const scoped = teamNameRaw ? termMap.get(`${teamNameRaw.trim()}::${trimmed}`) : undefined;
          return scoped || termMap.get(trimmed) || translateTermSync(val);
        };

        for (const pl of squad) {
          pl.name = tPlayer(pl.name) || pl.name;
          if (pl.nationality) pl.nationality = t(pl.nationality) || pl.nationality;
        }

        const payload = {
          team: {
            id: String(teamObj.id || req.params.teamId),
            name: t(teamNameRaw) || teamNameRaw,
            logo: teamLogo,
            country: t(teamCountryRaw),
            venue: t(teamVenueRaw),
            coach: tPlayer(teamCoachRaw),
            founded: teamObj.founded ? String(teamObj.founded) : undefined,
          },
          statistics,
          recentResults,
          upcomingFixtures,
          squad,
        };
        setGoalCacheEntry(cacheKey, payload);
        return payload;
      });

      res.json({ ok: true, teamProfile });
    } catch (err) {
      if (cached.stale) {
        res.json({ ok: true, cached: true, stale: true, teamProfile: cached.stale });
        return;
      }
      if (err instanceof GoalApiRateLimitError) {
        res.status(429).json({
          ok: false,
          code: 'RATE_LIMIT',
          status: 429,
          retryAfterSeconds: err.retrySeconds,
          message: err.message,
        });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error ? `تعذر جلب ملف الفريق: ${err.message}` : 'تعذر جلب ملف الفريق.',
      });
    }
  });

  // GoalAPI.com Proxy: Expected Lineup (Previous Match Starting XI reconciled against Current Team Squad)
  app.get('/api/goalapi/team/:teamId/expected-lineup', async (req, res) => {
    const apiKey = process.env.GOAL_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        code: 'MISSING_API_KEY',
        message: 'مفتاح GOAL_API_KEY غير مُضاف.',
      });
      return;
    }

    const rawTeamId = String(req.params.teamId || '').trim();
    const excludeFixtureId = String(req.query.excludeFixtureId || '').trim();
    const queryTeamNameEn = String(req.query.teamNameEn || '').trim();
    const queryTeamNameAr = String(req.query.teamNameAr || '').trim();
    const queryOpponentNameEn = String(req.query.opponentNameEn || '').trim();
    const queryOpponentNameAr = String(req.query.opponentNameAr || '').trim();
    const queryMatchDate = String(req.query.matchDate || '').trim();
    const encodedTeamId = encodeURIComponent(rawTeamId);
    const cacheKey = `team_expected_lineup_v2_${encodedTeamId}_${encodeURIComponent(excludeFixtureId)}_${encodeURIComponent(queryOpponentNameEn || queryOpponentNameAr)}_${encodeURIComponent(queryMatchDate.slice(0, 10))}`;
    const cached = getGoalCacheEntry<Record<string, unknown>>(cacheKey, 10 * 60 * 1000);
    if (cached.fresh) {
      res.json({ ok: true, cached: true, expectedLineup: cached.fresh });
      return;
    }

    const normNameStr = (s: string) =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const classifyBucket = (pos?: string): 'GK' | 'DEF' | 'MID' | 'FWD' => {
      const s = (pos || '').toLowerCase();
      if (s.includes('حارس') || s.includes('goal') || s === 'gk') return 'GK';
      if (s.includes('مدافع') || s.includes('دفاع') || s.includes('def') || s.includes('back')) {
        return 'DEF';
      }
      if (
        s.includes('مهاجم') ||
        s.includes('هجوم') ||
        s.includes('att') ||
        s.includes('forw') ||
        s.includes('strik') ||
        s.includes('wing')
      ) {
        return 'FWD';
      }
      return 'MID';
    };

    try {
      const expectedLineup = await runDeduplicated(cacheKey, async () => {
        const s365EarlyPromise =
          queryTeamNameEn || queryTeamNameAr
            ? fetch365ScoresExpectedLineup({
                teamNameEn: queryTeamNameEn || undefined,
                teamNameAr: queryTeamNameAr || undefined,
                opponentNameEn: queryOpponentNameEn || undefined,
                opponentNameAr: queryOpponentNameAr || undefined,
                matchDateIso: queryMatchDate || undefined,
              }).catch(() => null)
            : Promise.resolve(null);

        const [teamRaw, resultsRaw, s365Early] = await Promise.all([
          fetchGoalJson(`/teams/${encodedTeamId}?includePlayers=true`, apiKey),
          fetchGoalJson(`/teams/${encodedTeamId}/results?limit=8`, apiKey),
          s365EarlyPromise,
        ]);

        const teamObj = (
          teamRaw && typeof teamRaw === 'object'
            ? ((teamRaw as Record<string, unknown>).data ?? teamRaw)
            : {}
        ) as Record<string, unknown>;
        const coachObj = (
          teamObj.coach && typeof teamObj.coach === 'object' ? teamObj.coach : {}
        ) as Record<string, unknown>;
        const firstCoach =
          Array.isArray(teamObj.coaches) && teamObj.coaches.length > 0
            ? (teamObj.coaches[0] as Record<string, unknown>)
            : null;

        const teamNameRaw = String(teamObj.name || teamObj.teamName || queryTeamNameEn || '');
        const teamCountryRaw = String(teamObj.countryName || teamObj.country || '');
        const teamCoachRaw = String(
          firstCoach?.name ||
            teamObj.coachName ||
            coachObj.name ||
            (typeof teamObj.coach === 'string' ? teamObj.coach : '') ||
            ''
        );
        const rawTeamLogo = String(teamObj.badge || teamObj.logo || teamObj.teamBadge || '');
        const directNationalFlag = resolveCircularNationalFlagUrl(teamNameRaw);
        const countryNationalFlag = teamCountryRaw
          ? resolveCircularNationalFlagUrl(teamCountryRaw)
          : null;
        const isNationalTeamProfile =
          Boolean(teamObj.isNational || teamObj.national) ||
          !isDomesticOrClubCompetition(teamCountryRaw) ||
          Boolean(
            directNationalFlag &&
              countryNationalFlag &&
              directNationalFlag === countryNationalFlag
          );
        const nationalProfileFlag = isNationalTeamProfile
          ? directNationalFlag || resolveNationalFlagFromUrl(rawTeamLogo)
          : resolveNationalFlagFromUrl(rawTeamLogo);
        const upgradedClubPng =
          !nationalProfileFlag && teamNameRaw
            ? await findBestFootballLogoUrl(
                teamNameRaw,
                'team',
                isNationalTeamProfile ? undefined : teamCountryRaw,
                undefined,
                rawTeamLogo
              )
            : '';
        const teamLogo =
          nationalProfileFlag ||
          (upgradedClubPng && !upgradedClubPng.includes('/64x64/')
            ? upgradedClubPng
            : rawTeamLogo) ||
          upgradedClubPng ||
          '';

        const squad = normalizeSquadPlayers(teamObj.players ?? teamObj.squad);

        // If 365Scores wasn't queried yet (no teamName in query), query it now using GoalAPI's teamNameRaw
        const s365Lineup =
          s365Early ||
          (!queryTeamNameEn && !queryTeamNameAr && teamNameRaw
            ? await fetch365ScoresExpectedLineup({
                teamNameEn: teamNameRaw,
                opponentNameEn: queryOpponentNameEn || undefined,
                opponentNameAr: queryOpponentNameAr || undefined,
                matchDateIso: queryMatchDate || undefined,
              }).catch(() => null)
            : null);

        // Sort recent finished matches newest-first (only inspect if 365Scores didn't provide an expected lineup)
        const rawResultEntries = extractArrayFromPayload(resultsRaw)
          .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((raw, idx) => ({
            raw,
            match: normalizeFixtureRecord(raw, idx),
          }))
          .filter((entry) => entry.match.id && entry.match.id !== excludeFixtureId)
          .sort((a, b) => {
            const ta = Date.parse(a.match.kickoffIso);
            const tb = Date.parse(b.match.kickoffIso);
            if (Number.isFinite(ta) && Number.isFinite(tb)) return tb - ta;
            return 0;
          });

        let prevFormation = '';
        let prevCoachRaw = '';
        let prevStarting: NormalizedLineupPlayer[] = [];
        let prevSubstitutes: NormalizedLineupPlayer[] = [];
        let sourceMatchRaw: {
          id: string;
          opponentNameEn: string;
          dateFormatted: string;
          scoreText: string;
        } | null = null;

        const normTeamRaw = normNameStr(teamNameRaw);

        if (!s365Lineup || s365Lineup.starting.length < 7) {
          for (const entry of rawResultEntries.slice(0, 5)) {
            try {
              const lineupsRaw = await fetchGoalJson(
                `/fixtures/${encodeURIComponent(entry.match.id)}/lineups`,
                apiKey
              );
              const parsed = normalizeMatchLineups(
                lineupsRaw,
                String(entry.raw.homeTeamSystem || ''),
                String(entry.raw.awayTeamSystem || '')
              );
              if (!parsed) continue;

            const isHomeSide =
              (entry.match.homeTeamId && String(entry.match.homeTeamId) === rawTeamId) ||
              (normTeamRaw &&
                normNameStr(entry.match.homeTeam).includes(normTeamRaw)) ||
              (normTeamRaw &&
                normTeamRaw.includes(normNameStr(entry.match.homeTeam)));

            const sideData = isHomeSide ? parsed.home : parsed.away;
            if (sideData.starting.length >= 7) {
              prevStarting = sideData.starting;
              prevSubstitutes = sideData.substitutes;
              prevFormation = sideData.formation || '';
              prevCoachRaw = sideData.coach || '';
              const scoreText =
                typeof entry.match.homeScore === 'number' &&
                typeof entry.match.awayScore === 'number'
                  ? `${entry.match.homeScore} - ${entry.match.awayScore}`
                  : '';
              sourceMatchRaw = {
                id: entry.match.id,
                opponentNameEn: isHomeSide ? entry.match.awayTeam : entry.match.homeTeam,
                dateFormatted: entry.match.matchDateFormatted,
                scoreText,
              };
              break;
            }
            } catch {
              // Try next recent match
            }
          }
        }

        // Helper: find matching player in current team squad list
        const findSquadMatch = (
          lp: NormalizedLineupPlayer,
          usedSquadIds: Set<string>
        ): NormalizedSquadPlayer | null => {
          if (squad.length === 0) return null;
          // 1. Exact ID match
          const byId = squad.find((s) => s.id && lp.id && s.id === lp.id && !usedSquadIds.has(s.id));
          if (byId) return byId;

          const lpNorm = normNameStr(lp.name);
          const lpTokens = lpNorm.split(' ').filter((t) => t.length >= 2);
          const lpNum = lp.number.trim();

          // 2. Exact normalized full name match
          if (lpNorm) {
            const byExact = squad.find(
              (s) => !usedSquadIds.has(s.id) && normNameStr(s.name) === lpNorm
            );
            if (byExact) return byExact;
          }

          // 3. Initial + surname match or strong surname token match
          if (lpTokens.length > 0) {
            const lpInitial = normNameStr(lp.name).split(' ')[0]?.[0] || '';
            const lpSurname = lpTokens[lpTokens.length - 1];
            let best: { sp: NormalizedSquadPlayer; score: number } | null = null;
            for (const sp of squad) {
              if (usedSquadIds.has(sp.id)) continue;
              const spNorm = normNameStr(sp.name);
              const spTokens = spNorm.split(' ').filter((t) => t.length >= 2);
              let score = 0;
              if (lpNum && sp.number.trim() === lpNum) score += 3;
              const surnameHit = spTokens.some(
                (t) =>
                  t === lpSurname ||
                  (t.length >= 5 && lpSurname.length >= 5 && t.slice(0, 5) === lpSurname.slice(0, 5))
              );
              if (surnameHit) score += 5;
              const overlap = lpTokens.filter((lt) => spTokens.includes(lt)).length;
              score += overlap * 2;
              if (lpInitial && spTokens.some((t) => t.startsWith(lpInitial))) score += 1;

              if (score >= 6 && (!best || score > best.score)) {
                best = { sp, score };
              }
            }
            if (best) return best.sp;
          }

          // 4. Unique jersey number match when position bucket also matches
          if (lpNum) {
            const lpBucket = classifyBucket(lp.positionAr);
            const numMatches = squad.filter(
              (s) => !usedSquadIds.has(s.id) && s.number.trim() === lpNum
            );
            if (numMatches.length === 1) {
              const cand = numMatches[0];
              if (!lp.positionAr || classifyBucket(cand.positionAr) === lpBucket) {
                return cand;
              }
            }
          }

          return null;
        };

        type ResolvedExpectedPlayer = {
          id: string;
          name: string;
          number: string;
          positionAr: string;
          photo: string;
          isCaptain?: boolean;
          rating?: string;
          inSquad: boolean;
        };

        const usedSquadIds = new Set<string>();
        const resolvedStarting: ResolvedExpectedPlayer[] = [];
        let sourceKind:
          | '365scores-expected'
          | '365scores-official'
          | 'previous-match-and-squad'
          | 'squad-only'
          | 'previous-match-only' = 'squad-only';

        const isPureArabicName = (val: string) =>
          /[\u0600-\u06FF]/.test(val) && !/[A-Za-z]/.test(val);

        if (s365Lineup && s365Lineup.starting.length >= 7) {
          sourceKind = s365Lineup.isProbable ? '365scores-expected' : '365scores-official';
          prevFormation = s365Lineup.formation || prevFormation || '4-3-3';
          prevCoachRaw = s365Lineup.coach || prevCoachRaw;
          sourceMatchRaw = {
            id: String(s365Lineup.gameId),
            opponentNameEn:
              s365Lineup.opponentNameAr || queryOpponentNameAr || queryOpponentNameEn || '',
            dateFormatted: '',
            scoreText: '',
          };

          for (const sp365 of s365Lineup.starting.slice(0, 11)) {
            const matched = findSquadMatch(
              {
                id: sp365.id,
                name: sp365.name,
                number: sp365.number,
                positionAr: sp365.positionAr,
                isCaptain: sp365.isCaptain,
              },
              usedSquadIds
            );
            if (matched) usedSquadIds.add(matched.id);
            const use365ArName = isPureArabicName(sp365.name);
            resolvedStarting.push({
              id: matched?.id || sp365.id,
              name: use365ArName ? sp365.name : matched?.name || sp365.name,
              number: sp365.number || matched?.number || '',
              positionAr: sp365.positionAr || matched?.positionAr || 'لاعب',
              photo: sp365.photo || matched?.photo || '',
              isCaptain: Boolean(sp365.isCaptain),
              rating: sp365.rating,
              inSquad: Boolean(matched),
            });
          }
        } else if (prevStarting.length > 0 && squad.length > 0) {
          sourceKind = 'previous-match-and-squad';
          // First pass: keep every previous starter verified inside current squad (preserving order/positions)
          const slotMatches: Array<ResolvedExpectedPlayer | null> = prevStarting
            .slice(0, 11)
            .map((lp) => {
              const matched = findSquadMatch(lp, usedSquadIds);
              if (!matched) return null;
              usedSquadIds.add(matched.id);
              return {
                id: matched.id,
                name: matched.name,
                number: matched.number || lp.number,
                positionAr: matched.positionAr || lp.positionAr,
                photo: matched.photo || '',
                isCaptain: Boolean(lp.isCaptain),
                inSquad: true,
              };
            });

          // Second pass: fill any missing slots with available squad players matching the same tactical role
          const pickReplacementFromSquad = (
            desiredBucket: 'GK' | 'DEF' | 'MID' | 'FWD'
          ): NormalizedSquadPlayer | undefined => {
            const candidates = squad.filter((s) => !usedSquadIds.has(s.id) && s.name.trim());
            const sameRole = candidates
              .filter((s) => classifyBucket(s.positionAr) === desiredBucket)
              .sort((a, b) => (b.photo ? 2 : 0) + (b.number ? 1 : 0) - ((a.photo ? 2 : 0) + (a.number ? 1 : 0)));
            const chosen = sameRole[0] || candidates[0];
            if (chosen) usedSquadIds.add(chosen.id);
            return chosen;
          };

          for (let i = 0; i < 11; i++) {
            const matched = slotMatches[i];
            if (matched) {
              resolvedStarting.push(matched);
              continue;
            }
            const prevPlayer = prevStarting[i];
            const desiredBucket =
              i === 0
                ? 'GK'
                : prevPlayer?.positionAr
                ? classifyBucket(prevPlayer.positionAr)
                : i <= 4
                ? 'DEF'
                : i <= 7
                ? 'MID'
                : 'FWD';
            const repl = pickReplacementFromSquad(desiredBucket);
            if (repl) {
              resolvedStarting.push({
                id: repl.id,
                name: repl.name,
                number: repl.number,
                positionAr: repl.positionAr,
                photo: repl.photo || '',
                isCaptain: false,
                inSquad: true,
              });
            }
          }
        } else if (squad.length > 0) {
          sourceKind = 'squad-only';
          const buckets: Array<'GK' | 'DEF' | 'MID' | 'FWD'> = [
            'GK',
            'DEF',
            'DEF',
            'DEF',
            'DEF',
            'MID',
            'MID',
            'MID',
            'FWD',
            'FWD',
            'FWD',
          ];
          for (const desired of buckets) {
            const candidates = squad.filter((s) => !usedSquadIds.has(s.id) && s.name.trim());
            const sameRole = candidates
              .filter((s) => classifyBucket(s.positionAr) === desired)
              .sort((a, b) => (b.photo ? 2 : 0) + (b.number ? 1 : 0) - ((a.photo ? 2 : 0) + (a.number ? 1 : 0)));
            const chosen = sameRole[0] || candidates[0];
            if (!chosen) break;
            usedSquadIds.add(chosen.id);
            resolvedStarting.push({
              id: chosen.id,
              name: chosen.name,
              number: chosen.number,
              positionAr: chosen.positionAr,
              photo: chosen.photo || '',
              isCaptain: false,
              inSquad: true,
            });
          }
        } else if (prevStarting.length > 0) {
          sourceKind = 'previous-match-only';
          for (const lp of prevStarting.slice(0, 11)) {
            resolvedStarting.push({
              id: lp.id,
              name: lp.name,
              number: lp.number,
              positionAr: lp.positionAr,
              photo: '',
              isCaptain: Boolean(lp.isCaptain),
              inSquad: false,
            });
          }
        }

        // Effective squad list for user selection in Design Studio
        const s365AllPlayers = s365Lineup
          ? [...s365Lineup.starting, ...s365Lineup.substitutes]
          : [];
        const effectiveSquad: NormalizedSquadPlayer[] =
          squad.length > 0
            ? squad.map((s) => {
                if (s.photo || s365AllPlayers.length === 0) return { ...s };
                const sNum = s.number.trim();
                const hit = s365AllPlayers.find(
                  (p) => (sNum && p.number.trim() === sNum) || normNameStr(p.name) === normNameStr(s.name)
                );
                return hit?.photo ? { ...s, photo: hit.photo } : { ...s };
              })
            : s365AllPlayers.length > 0
            ? s365AllPlayers.map((p, idx) => ({
                id: p.id || `365-sq-${idx + 1}`,
                name: p.name,
                number: p.number,
                positionAr: p.positionAr || 'لاعب',
                nationality: '',
                photo: p.photo || '',
              }))
            : [...prevStarting, ...prevSubstitutes].map((lp, idx) => ({
                id: lp.id || `prev-sq-${idx + 1}`,
                name: lp.name,
                number: lp.number,
                positionAr: lp.positionAr || 'لاعب',
                nationality: '',
                photo: '',
              }));

        // Translate team, coach, opponent, starting XI, and full squad to full Arabic names
        const finalCoachRaw = prevCoachRaw || teamCoachRaw;
        const termsToTranslate: WikiLookupItem[] = [];
        if (teamNameRaw && !isPureArabicName(teamNameRaw)) {
          termsToTranslate.push({ term: teamNameRaw, kind: 'team', countryHint: teamCountryRaw });
        }
        if (finalCoachRaw && !isPureArabicName(finalCoachRaw)) {
          termsToTranslate.push({
            term: finalCoachRaw,
            kind: 'player',
            teamHint: teamNameRaw,
            countryHint: teamCountryRaw,
          });
        }
        if (sourceMatchRaw?.opponentNameEn && !isPureArabicName(sourceMatchRaw.opponentNameEn)) {
          termsToTranslate.push({
            term: sourceMatchRaw.opponentNameEn,
            kind: 'team',
            countryHint: teamCountryRaw,
          });
        }
        for (const p of resolvedStarting) {
          if (p.name && !isPureArabicName(p.name)) {
            termsToTranslate.push({
              term: p.name,
              kind: 'player',
              teamHint: teamNameRaw,
              countryHint: teamCountryRaw,
            });
          }
        }
        for (const sp of effectiveSquad) {
          if (sp.name && !isPureArabicName(sp.name)) {
            termsToTranslate.push({
              term: sp.name,
              kind: 'player',
              teamHint: teamNameRaw,
              countryHint: sp.nationality || teamCountryRaw,
            });
          }
        }

        const termMap =
          termsToTranslate.length > 0
            ? await translateTermsMap(termsToTranslate, 180)
            : new Map<string, string>();
        const tTeam = (val: string) => {
          if (!val) return '';
          if (isPureArabicName(val)) return val;
          return termMap.get(val.trim()) || translateTermSync(val);
        };
        const tPlayer = (val: string) => {
          if (!val) return '';
          if (isPureArabicName(val)) return val;
          const trimmed = val.trim();
          const scoped = teamNameRaw ? termMap.get(`${teamNameRaw.trim()}::${trimmed}`) : undefined;
          return scoped || termMap.get(trimmed) || translateTermSync(val);
        };

        for (const p of resolvedStarting) {
          p.name = tPlayer(p.name) || p.name;
        }
        for (const sp of effectiveSquad) {
          sp.name = tPlayer(sp.name) || sp.name;
        }

        const payload = {
          teamId: String(teamObj.id || rawTeamId),
          teamName:
            (s365Lineup?.teamNameAr && isPureArabicName(s365Lineup.teamNameAr)
              ? s365Lineup.teamNameAr
              : tTeam(teamNameRaw)) || teamNameRaw,
          teamLogo,
          coach: tPlayer(finalCoachRaw),
          formation: prevFormation || '4-3-3',
          source: sourceKind,
          sourceMatch: sourceMatchRaw
            ? {
                id: sourceMatchRaw.id,
                opponentName:
                  tTeam(sourceMatchRaw.opponentNameEn) || sourceMatchRaw.opponentNameEn,
                date: sourceMatchRaw.dateFormatted,
                scoreText: sourceMatchRaw.scoreText,
              }
            : null,
          starting: resolvedStarting,
          squad: effectiveSquad,
        };

        setGoalCacheEntry(cacheKey, payload);
        return payload;
      });

      res.json({ ok: true, expectedLineup });
    } catch (err) {
      if (cached.stale) {
        res.json({ ok: true, cached: true, stale: true, expectedLineup: cached.stale });
        return;
      }
      res.status(502).json({
        ok: false,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `تعذر جلب التشكيلة السابقة للفريق: ${err.message}`
            : 'تعذر جلب التشكيلة السابقة للفريق.',
      });
    }
  });

  // Live / Recent Match Player Ratings from 365Scores (for Lineup Posters)
  app.post('/api/365scores/lineup-ratings', async (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
        string,
        unknown
      >;
      const teamNameAr = String(body.teamNameAr || '').trim();
      const teamNameEn = String(body.teamNameEn || '').trim();
      const opponentNameAr = String(body.opponentNameAr || '').trim();
      const opponentNameEn = String(body.opponentNameEn || '').trim();
      const matchDateIso = String(body.matchDateIso || '').trim();
      const rawPlayers = Array.isArray(body.players) ? body.players : [];

      if (!teamNameAr && !teamNameEn) {
        res.status(400).json({
          ok: false,
          message: 'يرجى تحديد اسم الفريق أولاً لجلب تنقيط اللاعبين من 365Scores.',
        });
        return;
      }

      const players = rawPlayers
        .slice(0, 15)
        .map((p, idx) => {
          const obj = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
          return {
            id: String(obj.id || `slot-${idx + 1}`),
            name: String(obj.name || '').trim(),
            number: String(obj.number || '').trim(),
          };
        })
        .filter((p) => Boolean(p.id));

      const ratingsResult = await fetch365ScoresLineupRatings({
        teamNameAr: teamNameAr || undefined,
        teamNameEn: teamNameEn || undefined,
        opponentNameAr: opponentNameAr || undefined,
        opponentNameEn: opponentNameEn || undefined,
        matchDateIso: matchDateIso || undefined,
        players,
      });

      if (!ratingsResult) {
        res.status(404).json({
          ok: false,
          message:
            'لم يتم العثور على مباراة حديثة بتقييمات لاعبين لهذا الفريق على 365Scores حالياً.',
        });
        return;
      }

      res.json({ ok: true, ratingsResult });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر جلب تنقيط اللاعبين من 365Scores: ${err.message}`
            : 'تعذر جلب تنقيط اللاعبين من 365Scores.',
      });
    }
  });

  // Football-Logos.cc Catalog: Countries & Totals
  app.get('/api/football-logos/meta', async (_req, res) => {
    try {
      const meta = await getFootballLogosMeta();
      res.json({ ok: true, ...meta });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر تحميل فهرس الشعارات: ${err.message}`
            : 'تعذر تحميل فهرس الشعارات.',
      });
    }
  });

  // Football-Logos.cc Browse & Bilingual Search (National Teams, Clubs, Tournaments)
  app.get('/api/football-logos/browse', async (req, res) => {
    try {
      const typeParam = String(req.query.type || 'all') as FootballLogoFilterType;
      const type: FootballLogoFilterType =
        typeParam === 'national-teams' ||
        typeParam === 'tournaments' ||
        typeParam === 'clubs'
          ? typeParam
          : 'all';
      const country = String(req.query.country || 'all');
      const q = String(req.query.q || '');
      const limit = Number(req.query.limit || 36);
      const offset = Number(req.query.offset || 0);

      const data = await browseFootballLogos({ type, country, q, limit, offset });
      res.json({ ok: true, ...data });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر البحث في الشعارات: ${err.message}`
            : 'تعذر البحث في الشعارات.',
      });
    }
  });

  // Football-Logos.cc High-Res PNG Resolver (512x512 / 700x700)
  app.get('/api/football-logos/resolve', async (req, res) => {
    const categoryId = String(req.query.categoryId || '').trim();
    const id = String(req.query.id || '').trim();
    if (!categoryId || !id) {
      res.status(400).json({ ok: false, message: 'Missing categoryId or id' });
      return;
    }
    try {
      const resolved = await resolveFootballLogoHires(categoryId, id);
      res.json({ ok: true, ...resolved });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر جلب الشعار عالي الدقة: ${err.message}`
            : 'تعذر جلب الشعار عالي الدقة.',
      });
    }
  });

  // Player Photos Search & Squad Lookup (TheSportsDB Cutouts + GoalAPI Squad + Wikipedia fallback)
  app.get('/api/players/search', async (req, res) => {
    try {
      const mode = String(req.query.mode || 'search').trim();
      const q = String(req.query.q || '').trim();
      const teamHome = String(req.query.teamHome || '').trim();
      const teamHomeEn = String(req.query.teamHomeEn || '').trim();
      const homeTeamId = String(req.query.homeTeamId || '').trim();
      const teamAway = String(req.query.teamAway || '').trim();
      const teamAwayEn = String(req.query.teamAwayEn || '').trim();
      const awayTeamId = String(req.query.awayTeamId || '').trim();

      if (mode === 'home') {
        const items = await getTeamPlayerPhotos({
          teamId: homeTeamId,
          teamName: teamHome,
          teamNameEn: teamHomeEn,
        });
        res.json({ ok: true, mode, count: items.length, items });
        return;
      }

      if (mode === 'away') {
        const items = await getTeamPlayerPhotos({
          teamId: awayTeamId,
          teamName: teamAway,
          teamNameEn: teamAwayEn,
        });
        res.json({ ok: true, mode, count: items.length, items });
        return;
      }

      const items = await searchPlayerPhotos(q);
      res.json({ ok: true, mode: 'search', count: items.length, items });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر جلب صور اللاعبين: ${err.message}`
            : 'تعذر جلب صور اللاعبين.',
      });
    }
  });

  // Batch-resolve portraits for all players in a tactical lineup
  app.post('/api/players/resolve-lineup-photos', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        players?: Array<{ id?: unknown; name?: unknown; number?: unknown }>;
        teamId?: unknown;
        teamName?: unknown;
        teamNameEn?: unknown;
      };
      if (!Array.isArray(body.players) || body.players.length === 0) {
        res.status(400).json({ ok: false, message: 'قائمة اللاعبين مطلوبة.' });
        return;
      }
      const cleanPlayers = body.players
        .slice(0, 15)
        .map((p) => ({
          id: String(p?.id || '').trim(),
          name: String(p?.name || '').trim(),
          number: p?.number ? String(p.number).trim() : undefined,
        }))
        .filter((p) => p.id && p.name);

      const photos = await resolveLineupPlayerPhotos({
        players: cleanPlayers,
        teamId: body.teamId ? String(body.teamId).trim() : undefined,
        teamName: body.teamName ? String(body.teamName).trim() : undefined,
        teamNameEn: body.teamNameEn ? String(body.teamNameEn).trim() : undefined,
      });

      res.json({
        ok: true,
        count: Object.keys(photos).length,
        photos,
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        message:
          err instanceof Error
            ? `تعذر جلب صور لاعبي التشكيلة: ${err.message}`
            : 'تعذر جلب صور لاعبي التشكيلة.',
      });
    }
  });

  // Safe image proxy for external club/league/national logos & player portraits.
  // Automatically converts SVG / WebP / AVIF / GIF logos (and any ?format=png request)
  // into crisp transparent PNGs so EVERY logo across the app is real PNG,
  // while supporting fast compact thumbnails (?norm=none&w=72) and in-flight deduplication.
  const proxyPngCache = new Map<string, { buf: Buffer; ct: string }>();
  const proxyInFlight = new Map<string, Promise<{ buf: Buffer; ct: string } | { errorStatus: number; errorMsg: string }>>();
  const MAX_PROXY_CACHE = 1500;

  app.get('/api/image-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '');
    const forcePng = String(req.query.format || '').toLowerCase() === 'png';
    const normParam = String(req.query.norm || '').toLowerCase();
    const rawWidth = Number(req.query.w || 0);
    const thumbWidth =
      Number.isFinite(rawWidth) && rawWidth >= 32 && rawWidth <= 512
        ? Math.round(rawWidth)
        : 0;

    if (!rawUrl.startsWith('https://')) {
      res.status(400).send('Invalid URL');
      return;
    }
    try {
      const flagOverrideUrl = resolveNationalFlagFromUrl(rawUrl);
      const parsed = new URL(flagOverrideUrl || rawUrl);
      if (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.endsWith('.local')
      ) {
        res.status(403).send('Forbidden host');
        return;
      }

      const normMode = detectLogoNormalizationMode(parsed, normParam);
      const cacheKey = `${forcePng ? 'png:' : ''}n:${normMode}:w:${thumbWidth}:${parsed.toString()}`;
      const cachedImg = proxyPngCache.get(cacheKey);
      if (cachedImg) {
        res.setHeader('Content-Type', cachedImg.ct);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(cachedImg.buf);
        return;
      }

      let pending = proxyInFlight.get(cacheKey);
      if (!pending) {
        pending = (async () => {
          const isWikimedia = parsed.hostname.endsWith('wikimedia.org');
          const headers: Record<string, string> = {
            'User-Agent': isWikimedia
              ? 'GoalPosterStudio/1.0 (https://goal-api.com)'
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'image/png,image/webp,image/svg+xml,image/*,*/*;q=0.8',
          };
          if (parsed.hostname.endsWith('football-logos.cc')) {
            headers.Referer = 'https://football-logos.cc/';
          } else if (parsed.hostname.endsWith('365scores.com')) {
            headers.Referer = 'https://www.365scores.com/';
          }
          const imgRes = await fetch(parsed.toString(), {
            headers,
            signal: AbortSignal.timeout(8000),
          });
          if (!imgRes.ok) {
            return { errorStatus: imgRes.status, errorMsg: 'Upstream error' };
          }
          const ctRaw = (imgRes.headers.get('content-type') || 'image/png').toLowerCase();
          if (!ctRaw.startsWith('image/')) {
            return { errorStatus: 400, errorMsg: 'Not an image' };
          }
          let buf: Buffer = Buffer.from(await imgRes.arrayBuffer());
          let outCt = ctRaw;

          const isSvg =
            ctRaw.includes('svg') || parsed.pathname.toLowerCase().endsWith('.svg');
          const isNonPngRasterLogo =
            ctRaw.includes('webp') ||
            ctRaw.includes('avif') ||
            ctRaw.includes('gif') ||
            ctRaw.includes('bmp') ||
            ctRaw.includes('x-icon') ||
            (forcePng && !ctRaw.includes('png'));

          // Fast path for small UI list thumbnails (e.g. w=72) — skip heavy 512px optical normalization
          if (thumbWidth > 0 && normMode === 'none') {
            if (!isSvg) {
              try {
                buf = await sharp(buf)
                  .resize(thumbWidth, thumbWidth, {
                    fit: 'inside',
                    withoutEnlargement: true,
                  })
                  .webp({ quality: 82 })
                  .toBuffer();
                outCt = 'image/webp';
              } catch {
                // Keep original bytes if resize fails
              }
            } else {
              // SVGs (e.g. circular flags) are already ~1-3 KB vector graphics — serve directly!
              outCt = 'image/svg+xml';
            }
          } else {
            let normalized = false;
            if (normMode !== 'none') {
              const normBuf = await normalizeLogoBuffer(buf, {
                isSvg,
                mode: normMode,
              });
              if (normBuf) {
                buf = normBuf;
                outCt = 'image/png';
                normalized = true;
              }
            }

            if (!normalized) {
              if (isSvg) {
                try {
                  buf = await sharp(buf, { density: 384 })
                    .resize(512, 512, {
                      fit: 'contain',
                      background: { r: 0, g: 0, b: 0, alpha: 0 },
                    })
                    .png({ compressionLevel: 6 })
                    .toBuffer();
                  outCt = 'image/png';
                } catch {
                  // keep original if sharp cannot parse exotic SVG
                }
              } else if (isNonPngRasterLogo) {
                try {
                  buf = await sharp(buf).png({ compressionLevel: 6 }).toBuffer();
                  outCt = 'image/png';
                } catch {
                  // keep original if sharp conversion fails
                }
              }
            }
          }

          if (buf.length <= 2 * 1024 * 1024) {
            if (proxyPngCache.size >= MAX_PROXY_CACHE) {
              const oldestKey = proxyPngCache.keys().next().value;
              if (oldestKey) proxyPngCache.delete(oldestKey);
            }
            proxyPngCache.set(cacheKey, { buf, ct: outCt });
          }

          return { buf, ct: outCt };
        })().finally(() => {
          proxyInFlight.delete(cacheKey);
        });
        proxyInFlight.set(cacheKey, pending);
      }

      const result = await pending;
      if ('errorStatus' in result) {
        res.status(result.errorStatus).send(result.errorMsg);
        return;
      }

      res.setHeader('Content-Type', result.ct);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(result.buf);
    } catch {
      res.status(502).send('Image fetch failed');
    }
  });

  // Finalize / transcode Reels video into a 100% Facebook, Instagram & TikTok compatible
  // standard non-fragmented MP4 (H.264 yuv420p + AAC audio + moov faststart + exact duration).
  app.post(
    '/api/reels/finalize-mp4',
    express.raw({ type: '*/*', limit: '150mb' }),
    async (req, res) => {
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (bodyBuf.length < 256) {
        res.status(400).json({ ok: false, message: 'Empty video payload' });
        return;
      }

      const requestedDuration = Math.max(
        3.5,
        Math.min(60, Number(req.query.duration) || 10)
      );
      const requestedFps = Math.max(24, Math.min(60, Number(req.query.fps) || 30));
      const copyVideo = req.query.copyVideo === '1';
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      const inExt = contentType.includes('mp4') ? 'mp4' : 'webm';

      const jobId = crypto.randomBytes(8).toString('hex');
      const tmpIn = path.join(os.tmpdir(), `reel-in-${jobId}.${inExt}`);
      const tmpOut = path.join(os.tmpdir(), `reel-out-${jobId}.mp4`);

      const runProc = (
        cmd: string,
        args: string[],
        timeoutMs = 120_000
      ): Promise<{ code: number; stdout: string; stderr: string }> =>
        new Promise((resolve, reject) => {
          const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
          let stdout = '';
          let stderr = '';
          const timer = setTimeout(() => {
            child.kill('SIGKILL');
            reject(new Error('FFmpeg timeout'));
          }, timeoutMs);
          child.stdout.on('data', (d) => {
            stdout += String(d);
          });
          child.stderr.on('data', (d) => {
            stderr += String(d);
          });
          child.on('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
          child.on('close', (code) => {
            clearTimeout(timer);
            resolve({ code: code ?? 1, stdout, stderr });
          });
        });

      try {
        await fs.promises.writeFile(tmpIn, bodyBuf);

        // Check whether uploaded stream already contains an audio track
        let hasAudio = false;
        try {
          const probe = await runProc(
            'ffprobe',
            [
              '-v',
              'error',
              '-select_streams',
              'a',
              '-show_entries',
              'stream=codec_type',
              '-of',
              'csv=p=0',
              tmpIn,
            ],
            15_000
          );
          hasAudio = probe.stdout.trim().includes('audio');
        } catch {
          hasAudio = false;
        }

        const args: string[] = ['-y', '-i', tmpIn];
        if (!hasAudio) {
          args.push(
            '-f',
            'lavfi',
            '-t',
            requestedDuration.toFixed(2),
            '-i',
            'anullsrc=channel_layout=stereo:sample_rate=44100'
          );
        }

        args.push('-map', '0:v:0');
        args.push('-map', hasAudio ? '0:a:0' : '1:a:0');

        if (copyVideo) {
          args.push('-c:v', 'copy');
        } else {
          args.push(
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '21',
            '-pix_fmt',
            'yuv420p',
            '-profile:v',
            'high',
            '-level',
            '4.1',
            '-r',
            String(requestedFps),
            '-g',
            String(requestedFps * 2)
          );
        }

        args.push(
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-t',
          requestedDuration.toFixed(2),
          '-shortest',
          '-movflags',
          '+faststart',
          tmpOut
        );

        const ffRes = await runProc('ffmpeg', args, 150_000);
        if (ffRes.code !== 0 || !fs.existsSync(tmpOut)) {
          res.status(500).json({
            ok: false,
            message: 'FFmpeg finalization failed',
          });
          return;
        }

        const outBuf = await fs.promises.readFile(tmpOut);
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Length', String(outBuf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.send(outBuf);
      } catch (err) {
        console.error('Reels finalize-mp4 error:', err);
        res.status(500).json({ ok: false, message: 'Video finalization error' });
      } finally {
        fs.promises.unlink(tmpIn).catch(() => {});
        fs.promises.unlink(tmpOut).catch(() => {});
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          maxAge: '7d',
          setHeaders: (res, filePath) => {
            if (filePath.endsWith('.html')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    // Pre-warm today's fixtures cache silently after boot so the first visitor loads instantly
    setTimeout(() => {
      const todayIso = new Date().toISOString().slice(0, 10);
      fetch(`http://127.0.0.1:${PORT}/api/goalapi/fixtures?date=${todayIso}`)
        .catch(() => {});
    }, 1500);
  });
}

createAppServer();
