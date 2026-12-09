export type TiebreakerRule = 'h2h_first' | 'gd_first';

export type TiebreakerProfile =
  | 'h2h_first'
  | 'gd_first'
  | 'uefa_league_phase'
  | 'brasileirao_wins';

export interface AvailableSeasonInfo {
  key: string;
  label: string;
  isCurrent: boolean;
  matchesCount: number;
}

export interface SeasonPartition {
  key: string;
  label: string;
  isCurrent: boolean;
  startTs: number;
  endTs: number;
  matches: StandingsMatchInput[];
}

export type StandingZoneType =
  | 'champions'
  | 'europa'
  | 'conference'
  | 'promotion'
  | 'relegation'
  | 'playoff'
  | 'neutral';

export interface StandingsMatchInput {
  id: string;
  round?: string;
  stageName?: string;
  groupName?: string;
  season?: string;
  kickoffIso?: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  homeTeam: string;
  homeTeamId?: string;
  homeLogo?: string;
  homeScore?: number | null;
  awayTeam: string;
  awayTeamId?: string;
  awayLogo?: string;
  awayScore?: number | null;
}

export interface StandingsLeagueInput {
  id?: string;
  name?: string;
  nameEn?: string;
  country?: string;
  countryEn?: string;
  type?: string;
}

export interface ComputedStandingRow {
  rank: number;
  teamId: string;
  teamName: string;
  teamNameEn?: string;
  teamLogo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: Array<'W' | 'D' | 'L'>;
  zoneLabelAr?: string;
  zoneType?: StandingZoneType;
  groupName?: string;
}

export interface StandingsCalculationMeta {
  calculatedFromMatches: number;
  totalSeasonMatches: number;
  liveMatchesCount: number;
  tiebreakerRule: TiebreakerRule;
  tiebreakerProfile: TiebreakerProfile;
  seasonKey?: string;
  seasonLabel?: string;
  availableSeasons?: AvailableSeasonInfo[];
  matchesFingerprint?: string;
  isPartialData?: boolean;
  maxRoundPlayed?: number;
}

export interface CompetitionStandingsResult {
  standings: ComputedStandingRow[];
  liveStandings: ComputedStandingRow[];
  meta: StandingsCalculationMeta;
}

const STATUS_PRIORITY: Record<StandingsMatchInput['status'], number> = {
  FINISHED: 4,
  LIVE: 3,
  SCHEDULED: 2,
  POSTPONED: 1,
};

function hasValidScore(m: StandingsMatchInput): boolean {
  return (
    typeof m.homeScore === 'number' &&
    Number.isFinite(m.homeScore) &&
    m.homeScore >= 0 &&
    typeof m.awayScore === 'number' &&
    Number.isFinite(m.awayScore) &&
    m.awayScore >= 0
  );
}

function normalizeTeamNameKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’`.]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseIsoMs(iso?: string): number | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : null;
}

function extractDayKey(iso?: string): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const ts = parseIsoMs(iso);
  if (ts === null) return '';
  return new Date(ts).toISOString().slice(0, 10);
}

function cleanFieldText(v?: string): string {
  const s = (v || '').trim();
  if (!s || s === '[object Object]' || s === 'undefined' || s === 'null') return '';
  return s;
}

const FIFA_U17_WC_LEAGUE_ID = 'cmr77dw4s00frrx06072phd0g';
const USA_U17_TEAM_ID = 'cmr7dl7a724x0rx06et7p1ti2';

function isFifaU17WorldCup2026Match(
  m: StandingsMatchInput & { leagueId?: string; leagueName?: string; leagueNameEn?: string },
  leagueHint?: StandingsLeagueInput
): boolean {
  const lid = (m.leagueId || leagueHint?.id || '').trim();
  const lname = `${m.leagueName || ''} ${m.leagueNameEn || ''} ${leagueHint?.name || ''} ${leagueHint?.nameEn || ''}`.toLowerCase();
  const isU17Wc =
    lid === FIFA_U17_WC_LEAGUE_ID ||
    (/fifa\s*u-?17\s*world\s*cup/i.test(lname) && !/women/i.test(lname)) ||
    (lname.includes('كأس العالم تحت 17') && !lname.includes('سيدات'));
  if (!isU17Wc) return false;
  const day = extractDayKey(m.kickoffIso);
  const seasonText = cleanFieldText(m.season);
  return day.startsWith('2026-') || seasonText === '2026';
}

function isUsaU17Team(teamId?: string, teamName?: string): boolean {
  if (teamId && teamId.trim() === USA_U17_TEAM_ID) return true;
  const norm = normalizeTeamNameKey(teamName || '');
  return (
    norm === 'usa u17' ||
    norm === 'usa u-17' ||
    norm === 'united states u17' ||
    norm === 'united states u-17' ||
    norm === 'أمريكا تحت 17' ||
    norm === 'امريكا تحت 17' ||
    norm === 'الولايات المتحدة تحت 17'
  );
}

/**
 * Removes stale ghost SCHEDULED fixtures belonging to withdrawn/replaced teams:
 * 1) Explicit safeguard for USA U17 withdrawal from FIFA U-17 World Cup 2026 (replaced by Dominican Republic U17).
 * 2) Automatic tournament collision detector: if two SCHEDULED fixtures share the exact same kickoff timestamp
 *    and one common opponent, and one team has already played (>0 finished/live matches) while the other has 0,
 *    the 0-played team's duplicate fixture is pruned as a stale withdrawn-team record.
 */
export function filterWithdrawnGhostFixtures<
  T extends StandingsMatchInput & { leagueId?: string; leagueName?: string; leagueNameEn?: string }
>(matches: T[], leagueHint?: StandingsLeagueInput): T[] {
  if (!matches || matches.length === 0) return [];

  // Pass 1: Remove known withdrawn-team stale SCHEDULED fixtures
  const pass1 = matches.filter((m) => {
    if (m.status === 'FINISHED' || m.status === 'LIVE') return true;
    if (
      isFifaU17WorldCup2026Match(m, leagueHint) &&
      (isUsaU17Team(m.homeTeamId, m.homeTeam) || isUsaU17Team(m.awayTeamId, m.awayTeam))
    ) {
      return false;
    }
    return true;
  });

  // Pass 2: Generic ghost-fixture collision detector (same kickoff + same opponent, active team vs 0-played team)
  const teamKey = (id?: string, name?: string) =>
    (id && id.trim()) || normalizeTeamNameKey(name || '');

  const playedCount = new Map<string, number>();
  for (const m of pass1) {
    if (m.status !== 'FINISHED' && m.status !== 'LIVE') continue;
    const hk = teamKey(m.homeTeamId, m.homeTeam);
    const ak = teamKey(m.awayTeamId, m.awayTeam);
    if (hk) playedCount.set(hk, (playedCount.get(hk) || 0) + 1);
    if (ak) playedCount.set(ak, (playedCount.get(ak) || 0) + 1);
  }

  if (playedCount.size === 0) return pass1;

  // Group SCHEDULED matches by (leagueId + exact kickoff minute + opponent team)
  const bySlotOpponent = new Map<string, Array<{ idx: number; otherTeam: string }>>();
  pass1.forEach((m, idx) => {
    if (m.status !== 'SCHEDULED') return;
    const ts = parseIsoMs(m.kickoffIso);
    if (ts === null) return;
    const minuteBucket = Math.floor(ts / 60_000);
    const lid = (m.leagueId || leagueHint?.id || 'default').trim();
    const hk = teamKey(m.homeTeamId, m.homeTeam);
    const ak = teamKey(m.awayTeamId, m.awayTeam);
    if (!hk || !ak || hk === ak) return;

    const addSlot = (opp: string, other: string) => {
      const slotKey = `${lid}::${minuteBucket}::${opp}`;
      const list = bySlotOpponent.get(slotKey) || [];
      list.push({ idx, otherTeam: other });
      bySlotOpponent.set(slotKey, list);
    };
    addSlot(hk, ak);
    addSlot(ak, hk);
  });

  const ghostIndices = new Set<number>();
  for (const entries of bySlotOpponent.values()) {
    if (entries.length < 2) continue;
    const hasActiveReplacement = entries.some((e) => (playedCount.get(e.otherTeam) || 0) > 0);
    if (!hasActiveReplacement) continue;
    for (const e of entries) {
      if ((playedCount.get(e.otherTeam) || 0) === 0) {
        ghostIndices.add(e.idx);
      }
    }
  }

  if (ghostIndices.size === 0) return pass1;
  return pass1.filter((_, idx) => !ghostIndices.has(idx));
}

/**
 * Deduplicates matches coming from both `/results/league/:id` and `/leagues/:id/fixtures`,
 * preferring FINISHED records with scores while preserving richer metadata from either source.
 */
function deduplicateMatches(
  matches: StandingsMatchInput[],
  leagueHint?: StandingsLeagueInput
): StandingsMatchInput[] {
  const cleanedInput = filterWithdrawnGhostFixtures(matches, leagueHint);
  const byId = new Map<string, StandingsMatchInput>();

  const mergeTwo = (a: StandingsMatchInput, b: StandingsMatchInput): StandingsMatchInput => {
    const aScore = hasValidScore(a) ? 1 : 0;
    const bScore = hasValidScore(b) ? 1 : 0;
    const aPri = STATUS_PRIORITY[a.status] * 10 + aScore;
    const bPri = STATUS_PRIORITY[b.status] * 10 + bScore;
    const primary = bPri > aPri ? b : a;
    const secondary = bPri > aPri ? a : b;

    const pRound = cleanFieldText(primary.round);
    const sRound = cleanFieldText(secondary.round);

    return {
      ...secondary,
      ...primary,
      round:
        pRound && pRound !== 'مباراة رسمية'
          ? pRound
          : sRound || pRound || undefined,
      stageName: cleanFieldText(primary.stageName) || cleanFieldText(secondary.stageName) || undefined,
      groupName: cleanFieldText(primary.groupName) || cleanFieldText(secondary.groupName) || undefined,
      season: cleanFieldText(primary.season) || cleanFieldText(secondary.season) || undefined,
      kickoffIso: primary.kickoffIso || secondary.kickoffIso,
      homeTeamId: primary.homeTeamId || secondary.homeTeamId,
      awayTeamId: primary.awayTeamId || secondary.awayTeamId,
      homeLogo: primary.homeLogo || secondary.homeLogo,
      awayLogo: primary.awayLogo || secondary.awayLogo,
      homeScore: hasValidScore(primary) ? primary.homeScore : secondary.homeScore,
      awayScore: hasValidScore(primary) ? primary.awayScore : secondary.awayScore,
    };
  };

  for (const m of cleanedInput) {
    if (!m.homeTeam || !m.awayTeam) continue;
    const idKey = (m.id || '').trim();
    if (idKey && byId.has(idKey)) {
      byId.set(idKey, mergeTwo(byId.get(idKey)!, m));
    } else if (idKey) {
      byId.set(idKey, m);
    } else {
      byId.set(`anon-${byId.size}`, m);
    }
  }

  // Secondary safety pass: merge exact same fixture (same calendar day + same home/away teams)
  const bySignature = new Map<string, StandingsMatchInput>();
  const finalList: StandingsMatchInput[] = [];
  for (const m of byId.values()) {
    const day = extractDayKey(m.kickoffIso);
    if (!day) {
      finalList.push(m);
      continue;
    }
    const hKey = m.homeTeamId?.trim() || normalizeTeamNameKey(m.homeTeam);
    const aKey = m.awayTeamId?.trim() || normalizeTeamNameKey(m.awayTeam);
    const sig = `${day}::${hKey}::${aKey}`;
    if (bySignature.has(sig)) {
      bySignature.set(sig, mergeTwo(bySignature.get(sig)!, m));
    } else {
      bySignature.set(sig, m);
    }
  }

  return [...bySignature.values(), ...finalList];
}

interface CompetitionCycleProfile {
  isQualifier: boolean;
  isContinentalClubCup: boolean;
  isTournamentCup: boolean;
  gapThresholdDays: number;
  minSpanToSplitDays: number;
}

function classifyCompetitionCycle(league: StandingsLeagueInput): CompetitionCycleProfile {
  const text = `${league.name || ''} ${league.nameEn || ''} ${league.type || ''}`.toLowerCase();

  const isQualifier =
    /\b(qualif|qualifications?|qualifiers?|eliminator)\b/i.test(text) ||
    /(تصفيات|إقصائيات)/i.test(text);

  const isContinentalClubCup =
    /\b(champions\s*league|europa\s*league|conference\s*league|confederation\s*cup|libertadores|sudamericana|nations\s*league|caf\s*cl|caf\s*cc|afc\s*cup|arab\s*club)\b/i.test(
      text
    ) ||
    /(دوري\s*أبطال|الدوري\s*الأوروبي|دوري\s*المؤتمر|الكونفدرالية|دوري\s*الأمم|ليبرتادوريس)/i.test(
      text
    );

  const isTournamentCup =
    !isQualifier &&
    !isContinentalClubCup &&
    (/\b(cup|afcon|world\s*cup|euro\b|copa|unaf|arab|olympic|chan\b|u-?17|u-?20|u-?23|championship|tournament|gold\s*cup|asian\s*cup)\b/i.test(
      text
    ) ||
      /(كأس|دورة|شمال\s*أفريقيا|بطولة\s*أفريقيا|أمم\s*أفريقيا|أمم\s*أوروبا|تحت\s*\d+|أقل\s*من\s*\d+|أولمبياد)/i.test(
        text
      ));

  if (isQualifier) {
    // Qualifiers span 1-2.5 years with 3-5 month international breaks
    return {
      isQualifier: true,
      isContinentalClubCup: false,
      isTournamentCup: false,
      gapThresholdDays: 240,
      minSpanToSplitDays: 360,
    };
  }
  if (isContinentalClubCup) {
    // Continental club cups have ~6-8 month gaps between consecutive seasons' League Phase / Group Stage
    return {
      isQualifier: false,
      isContinentalClubCup: true,
      isTournamentCup: false,
      gapThresholdDays: 110,
      minSpanToSplitDays: 140,
    };
  }
  if (isTournamentCup) {
    // Final tournaments (AFCON, World Cup, UNAF, Arab Cup, Euro) are 1-4 years between editions
    return {
      isQualifier: false,
      isContinentalClubCup: false,
      isTournamentCup: true,
      gapThresholdDays: 110,
      minSpanToSplitDays: 130,
    };
  }
  // Standard domestic league (summer break between regular seasons is typically 45-100 days)
  return {
    isQualifier: false,
    isContinentalClubCup: false,
    isTournamentCup: false,
    gapThresholdDays: 45,
    minSpanToSplitDays: 90,
  };
}

function extractNumericRound(round?: string): number | null {
  const s = cleanFieldText(round);
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 60 ? n : null;
  }
  const m =
    s.match(/\b(?:round|matchday|md|week|day|journ[eé]e)\s*[-:#]?\s*(\d{1,2})\b/i) ||
    s.match(/(?:الجولة|الأسبوع)\s*[-:#]?\s*(\d{1,2})/);
  if (m) {
    const n = Number(m[1]);
    return n >= 1 && n <= 60 ? n : null;
  }
  return null;
}

/**
 * Extracts normalized group name from match stage/group/round metadata,
 * or returns undefined if no explicit group label exists.
 */
function extractGroupName(m: StandingsMatchInput): string | undefined {
  const explicitGroupRaw = cleanFieldText(m.groupName);
  const stageRaw = cleanFieldText(m.stageName);
  const roundRaw = cleanFieldText(m.round);

  // If the explicit `groupName` field is just a standalone letter or small number (e.g. "A", "B", "1")
  if (explicitGroupRaw) {
    if (/^[A-L]$/i.test(explicitGroupRaw)) {
      return `Group ${explicitGroupRaw.toUpperCase()}`;
    }
    if (/^[1-9][0-2]?$/.test(explicitGroupRaw)) {
      return `Group ${explicitGroupRaw}`;
    }
  }

  const candidates = [explicitGroupRaw, stageRaw, roundRaw].filter(Boolean);

  for (const s of candidates) {
    if (/^(current|regular\s*season|league\s*stage|league\s*phase|main|group\s*stage|groups?)$/i.test(s)) {
      continue;
    }

    // UEFA Nations League / multi-tier style: "League A - Group 1" or "Division B, Grp 2"
    const leagueGroup = s.match(
      /(?:League|Division)\s+([A-D])\s*[-–,:\/]?\s*(?:Group|Grp\.?|Gr\.?)\s+([A-Z0-9]{1,2})/i
    );
    if (leagueGroup) {
      return `League ${leagueGroup[1].toUpperCase()} - Group ${leagueGroup[2].toUpperCase()}`;
    }

    // Standard English: "Group A", "Group 1", "Grp A", "Gr. B", "Pool C", "Zone A"
    const enGroup = s.match(/\b(?:Group|Grp\.?|Gr\.?|Pool)\s*[-:]?\s*([A-Z0-9]{1,2})\b/i);
    if (enGroup) {
      return `Group ${enGroup[1].toUpperCase()}`;
    }

    // "Group Stage - A" or "Group Stage (B)" or "Groups - C"
    const stageLetter = s.match(/\bGroups?(?:\s+Stage)?\s*[-–:(]\s*([A-L]|[1-9][0-2]?)\s*\)?/i);
    if (stageLetter) {
      return `Group ${stageLetter[1].toUpperCase()}`;
    }

    // French / Spanish / Portuguese: "Groupe A", "Poule A", "Grupo A"
    const romanceGroup = s.match(/\b(?:Groupe|Poule|Grupo)\s*[-:]?\s*([A-Z0-9]{1,2})\b/i);
    if (romanceGroup) {
      return `Group ${romanceGroup[1].toUpperCase()}`;
    }

    // Arabic: "المجموعة الأولى", "المجموعة A", "المجموعة أ", "المجموعة 1", "مجموعة A"
    const arGroup = s.match(
      /((?:ال)?مجموعة\s+(?:الأولى|الثانية|الثالثة|الرابعة|الخامسة|السادسة|السابعة|الثامنة|التاسعة|العاشرة|[أبجدهوزح]|[A-Z0-9]{1,2}))/i
    );
    if (arGroup) {
      const normalized = arGroup[1].replace(/\s+/g, ' ').trim();
      return normalized.startsWith('ال') ? normalized : `ال${normalized}`;
    }

    // Conferences / Split Groups (MLS, Scottish Premiership, Belgian Pro League, etc.)
    const conf = s.match(/\b(Eastern|Western|Northern|Southern)\s+Conference\b/i);
    if (conf) {
      return `${conf[1]} Conference`;
    }
    const splitGroup = s.match(/\b(Championship|Relegation|Promotion)\s+(?:Group|Round)\b/i);
    if (splitGroup) {
      return `${splitGroup[1]} Group`;
    }
    const zone = s.match(/\bZone\s+([A-Z0-9]{1,2}|North|South|East|West)\b/i);
    if (zone) {
      return `Group ${zone[1].toUpperCase()}`;
    }
  }

  return undefined;
}

function hasExplicitGroupStageLabel(m: StandingsMatchInput): boolean {
  const combined = `${cleanFieldText(m.groupName)} ${cleanFieldText(m.stageName)} ${cleanFieldText(m.round)}`;
  if (!combined.trim()) return false;
  return (
    /\b(group\s*stage|group\s*phase|groups?\b|grp\.?|poule|grupo|league\s*phase|league\s*stage)\b/i.test(
      combined
    ) ||
    /(دور\s*المجموعات|مرحلة\s*المجموعات|المجموعات|المجموعة|مجموعة)/i.test(combined)
  );
}

function isKnockoutMatch(
  m: StandingsMatchInput,
  extractedGroup?: string,
  cycle?: CompetitionCycleProfile
): boolean {
  // If an explicit group was detected, it is always a group-stage match, never knockout
  if (extractedGroup) return false;

  const stageText = cleanFieldText(m.stageName);
  const roundText = cleanFieldText(m.round);
  const groupText = cleanFieldText(m.groupName);
  const combined = `${groupText} ${stageText} ${roundText}`.trim();
  if (!combined) return false;

  // Explicit group/league stage markers always keep the match in the standings table
  if (
    hasExplicitGroupStageLabel(m) ||
    /\b(regular\s*season|matchday\s*\d*|md\s*\d+|week\s*\d+|journ[eé]e\s*\d+)\b/i.test(combined) ||
    /(الجولة\s*\d*|الأسبوع\s*\d*|الموسم\s*الاعتيادي)/i.test(combined)
  ) {
    return false;
  }

  // Exclude standalone "Relegation" / "Promotion" playoff stages (e.g. Botola Pro Relegation Final)
  // while preserving multi-team split phases ("Relegation Group", "Relegation Round", "Championship Group")
  const isSplitPhase = /\b(relegation|promotion|championship)\s+(?:group|round|stage|phase)\b/i.test(
    combined
  );
  if (
    !isSplitPhase &&
    (/^(?:relegation|promotion|play[\s-]?offs?|barrage)$/i.test(stageText) ||
      /^(?:relegation|promotion|play[\s-]?offs?|barrage|ريليغاشن)$/i.test(roundText))
  ) {
    return true;
  }

  // For non-qualifier competitions (e.g. CAF CL, UEFA CL, domestic cups), exclude Qualifying / Qualification rounds!
  if (
    !cycle?.isQualifier &&
    (/\b(qualifying|qualification|preliminary|pre[\s-]?season|friendly)\b/i.test(combined) ||
      /(الدور\s*التمهيدي|التصفيات\s*التمهيدية|تصفيات\s*دوري)/i.test(combined))
  ) {
    return true;
  }

  // Pure numeric round (e.g. "1", "2", "3", "Round 1") is NOT knockout unless paired with a specific knockout stage
  const isBareRound = /^(?:round\s+)?\d{1,2}$/i.test(roundText);
  if (
    isBareRound &&
    !/\b(semi[\s-]?final|quarter[\s-]?final|round\s+of\s+(?:16|32|64|128)|last\s+(?:16|32|64)|1\/(?:2|4|8|16|32)|knockout|play[\s-]?off|preliminary|qualifying|qualification|relegation|promotion)\b/i.test(
      stageText
    )
  ) {
    return false;
  }

  // Specific knockout patterns (English, French, Arabic)
  // Note: Match Semi-finals / Quarter-finals / Eighth-finals directly, and match standalone singular "Final"
  // only when NOT part of "Final Tournament" / "Final Stage" / "Final Phase" / "Final Round".
  if (
    /\b(grand\s*final|semi[\s-]?finals?|quarter[\s-]?finals?|eighth[\s-]?finals?|round\s+of\s+(?:16|32|64|128)|last\s+(?:16|32|64)|1\/(?:2|4|8|16|32)(?:[\s-]?finals?)?|3rd\s+place|third\s+place|knockout|play[\s-]?offs?|relegation\s+play[\s-]?off|preliminary\s*round|qualifying\s*round|extra\s*preliminary)\b/i.test(
      combined
    ) ||
    /(?:^|[\s\-–:/(])final(?=$|[\s\-–:/)])(?!\s+(?:tournament|stage|phase|round))/i.test(
      combined
    ) ||
    /(النهائي|نهائي|نصف\s*النهائي|ربع\s*النهائي|ثمن\s*النهائي|دور\s*الـ?\s*(?:16|32|64)|تحديد\s*المركز\s*الثالث|المركز\s*الثالث|ملحق|الدور\s*التمهيدي|إقصائ|خروج\s*المغلوب|finale|demi[\s-]?finale|quart\s*de\s*finale|huiti[eè]me|barrage)/i.test(
      combined
    )
  ) {
    return true;
  }

  return false;
}

function buildSeasonLabelFromTs(startTs: number, endTs: number): string {
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) return 'current';
  const startYr = new Date(startTs).getUTCFullYear();
  const endYr = new Date(endTs).getUTCFullYear();
  return startYr === endYr ? String(startYr) : `${startYr}/${endYr}`;
}

function assignUniqueSeasonKeys(
  rawPartitions: Array<{
    label: string;
    isCurrent: boolean;
    startTs: number;
    endTs: number;
    matches: StandingsMatchInput[];
  }>
): SeasonPartition[] {
  // Sort newest first for deterministic UI display & stable suffixes
  const sorted = [...rawPartitions].sort((a, b) => b.endTs - a.endTs || b.startTs - a.startTs);
  const used = new Map<string, number>();
  return sorted.map((p) => {
    const baseKey = p.label.trim() || 'current';
    const count = used.get(baseKey) || 0;
    used.set(baseKey, count + 1);
    const key = count === 0 ? baseKey : `${baseKey}-${count + 1}`;
    const label = count === 0 ? baseKey : `${baseKey} (${count + 1})`;
    return {
      key,
      label,
      isCurrent: p.isCurrent,
      startTs: p.startTs,
      endTs: p.endTs,
      matches: p.matches,
    };
  });
}

/**
 * Partitions all competition matches into strictly isolated seasons/editions (current + historical).
 * Segments on standings-eligible (regular / group / league-phase) matches FIRST using both
 * explicit season metadata, off-season time gaps, AND round-number resets (e.g. Round 29 -> Round 1),
 * ensuring no two seasons or editions ever contaminate each other.
 */
export function partitionMatchesBySeason(
  league: StandingsLeagueInput,
  matches: StandingsMatchInput[],
  nowMs = Date.now()
): SeasonPartition[] {
  if (matches.length === 0) return [];

  const cycle = classifyCompetitionCycle(league);
  const DAY_MS = 24 * 60 * 60 * 1000;

  // 1. Explicit season field partitioning when present on at least half the matches
  const seasonBuckets = new Map<
    string,
    { items: StandingsMatchInput[]; minTs: number; maxTs: number }
  >();
  let withSeasonCount = 0;
  for (const m of matches) {
    const s = cleanFieldText(m.season);
    if (!s) continue;
    withSeasonCount += 1;
    const ts = parseIsoMs(m.kickoffIso);
    const entry = seasonBuckets.get(s) || {
      items: [],
      minTs: Number.POSITIVE_INFINITY,
      maxTs: Number.NEGATIVE_INFINITY,
    };
    entry.items.push(m);
    if (ts !== null) {
      entry.minTs = Math.min(entry.minTs, ts);
      entry.maxTs = Math.max(entry.maxTs, ts);
    }
    seasonBuckets.set(s, entry);
  }

  if (seasonBuckets.size > 1 && withSeasonCount >= Math.ceil(matches.length * 0.5)) {
    const entries = Array.from(seasonBuckets.entries());
    const MARGIN_MS = 35 * DAY_MS;
    const activeEntries = entries.filter(
      ([, v]) =>
        Number.isFinite(v.minTs) &&
        Number.isFinite(v.maxTs) &&
        nowMs >= v.minTs - MARGIN_MS &&
        nowMs <= v.maxTs + MARGIN_MS
    );
    let currentKey: string;
    if (activeEntries.length > 0) {
      currentKey = activeEntries.sort((a, b) => b[1].maxTs - a[1].maxTs)[0][0];
    } else {
      currentKey = entries.sort((a, b) => {
        const distA = Number.isFinite(a[1].maxTs)
          ? Math.min(Math.abs(nowMs - a[1].minTs), Math.abs(nowMs - a[1].maxTs))
          : Number.POSITIVE_INFINITY;
        const distB = Number.isFinite(b[1].maxTs)
          ? Math.min(Math.abs(nowMs - b[1].minTs), Math.abs(nowMs - b[1].maxTs))
          : Number.POSITIVE_INFINITY;
        return distA - distB;
      })[0][0];
    }

    // Assign any untagged matches to the nearest explicit season by timestamp
    const untagged = matches.filter((m) => !cleanFieldText(m.season));
    const perSeason = new Map<string, StandingsMatchInput[]>();
    for (const [label, v] of entries) {
      perSeason.set(label, [...v.items]);
    }
    for (const m of untagged) {
      const ts = parseIsoMs(m.kickoffIso);
      if (ts === null) {
        perSeason.get(currentKey)!.push(m);
        continue;
      }
      let bestLabel = currentKey;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const [label, v] of entries) {
        if (!Number.isFinite(v.minTs) || !Number.isFinite(v.maxTs)) continue;
        const dist =
          ts >= v.minTs && ts <= v.maxTs
            ? 0
            : Math.min(Math.abs(ts - v.minTs), Math.abs(ts - v.maxTs));
        if (dist < bestDist) {
          bestDist = dist;
          bestLabel = label;
        }
      }
      perSeason.get(bestLabel)!.push(m);
    }

    return assignUniqueSeasonKeys(
      entries.map(([label, v]) => ({
        label,
        isCurrent: label === currentKey,
        startTs: Number.isFinite(v.minTs) ? v.minTs : 0,
        endTs: Number.isFinite(v.maxTs) ? v.maxTs : 0,
        matches: perSeason.get(label) || v.items,
      }))
    );
  }

  const explicitSingleLabel =
    seasonBuckets.size === 1 ? Array.from(seasonBuckets.keys())[0] : undefined;

  // 2. Regular / Group-Stage Segmentation (time-gap + round-number reset)
  const datedAll: Array<{
    match: StandingsMatchInput;
    ts: number;
    isKo: boolean;
    roundNum: number | null;
  }> = [];
  const undated: StandingsMatchInput[] = [];
  for (const m of matches) {
    const ts = parseIsoMs(m.kickoffIso);
    if (ts !== null) {
      const g = extractGroupName(m);
      datedAll.push({
        match: m,
        ts,
        isKo: isKnockoutMatch(m, g, cycle),
        roundNum: extractNumericRound(m.round),
      });
    } else {
      undated.push(m);
    }
  }

  if (datedAll.length < 2) {
    const ts = datedAll[0]?.ts ?? 0;
    const label = explicitSingleLabel || (datedAll[0] ? buildSeasonLabelFromTs(ts, ts) : 'current');
    return assignUniqueSeasonKeys([
      {
        label,
        isCurrent: true,
        startTs: ts,
        endTs: ts,
        matches,
      },
    ]);
  }

  datedAll.sort((a, b) => a.ts - b.ts);
  const regularDated = datedAll.filter((x) => !x.isKo);
  const koDated = datedAll.filter((x) => x.isKo);

  const hasKoBetween = (tsA: number, tsB: number): boolean =>
    koDated.some((k) => k.ts > tsA && k.ts < tsB);

  if (regularDated.length >= 2) {
    const regularSegments: Array<typeof regularDated> = [];
    let currentSeg: typeof regularDated = [regularDated[0]];
    let segMaxRound = regularDated[0].roundNum ?? 0;

    for (let i = 1; i < regularDated.length; i++) {
      const prev = regularDated[i - 1];
      const cur = regularDated[i];
      const gapDays = (cur.ts - prev.ts) / DAY_MS;

      // Distinguish a TRUE new-season Round 1 from a single postponed Round 1 match played mid-season
      let isPostponedEarlyRound = false;
      if (cur.roundNum !== null && cur.roundNum <= 2 && gapDays < 45) {
        let lowAhead = 0;
        let highAhead = 0;
        const lookaheadEnd = Math.min(regularDated.length, i + 7);
        for (let j = i + 1; j < lookaheadEnd; j++) {
          const rn = regularDated[j].roundNum;
          if (rn === null) continue;
          if (rn <= 4) lowAhead += 1;
          else if (rn >= 8) highAhead += 1;
        }
        if (highAhead > lowAhead && highAhead >= 2) {
          isPostponedEarlyRound = true;
        }
      }

      // Detect unmistakable round-number reset between seasons (e.g. Botola R29 -> R1, UCL R8 -> R1)
      let isRoundReset = false;
      if (!isPostponedEarlyRound && cur.roundNum !== null && segMaxRound > 0) {
        if (!cycle.isQualifier && !cycle.isContinentalClubCup && !cycle.isTournamentCup) {
          if (
            segMaxRound >= 6 &&
            cur.roundNum <= 2 &&
            (gapDays >= 12 || hasKoBetween(prev.ts, cur.ts))
          ) {
            isRoundReset = true;
          }
        } else if (cycle.isContinentalClubCup) {
          if (
            segMaxRound >= 4 &&
            cur.roundNum <= 2 &&
            (gapDays >= 30 || hasKoBetween(prev.ts, cur.ts))
          ) {
            isRoundReset = true;
          }
        } else if (cycle.isTournamentCup) {
          if (segMaxRound >= 3 && cur.roundNum === 1 && gapDays >= 30) {
            isRoundReset = true;
          }
        } else if (cycle.isQualifier) {
          if (segMaxRound >= 6 && cur.roundNum <= 2 && gapDays >= 120) {
            isRoundReset = true;
          }
        }
      }

      // A mid-season pause or sparse feed where round numbers strictly increase within a single season (< 290 days),
      // or remain on the same round across a shorter break (< 130 days), belongs to the SAME season.
      const isMonotonicSameSeason =
        cur.roundNum !== null &&
        segMaxRound > 0 &&
        ((cur.roundNum > segMaxRound && gapDays < 290) ||
          (cur.roundNum === segMaxRound && gapDays < 130));
      const isTimeGapSplit = gapDays >= cycle.gapThresholdDays && !isMonotonicSameSeason;

      if (isRoundReset || isTimeGapSplit) {
        regularSegments.push(currentSeg);
        currentSeg = [cur];
        segMaxRound = cur.roundNum ?? 0;
      } else {
        currentSeg.push(cur);
        if (cur.roundNum !== null && cur.roundNum > segMaxRound) {
          segMaxRound = cur.roundNum;
        }
      }
    }
    regularSegments.push(currentSeg);

    if (regularSegments.length > 1) {
      const MARGIN_MS = 45 * DAY_MS;
      const withBounds = regularSegments.map((seg, idx) => ({
        idx,
        seg,
        startTs: seg[0].ts,
        endTs: seg[seg.length - 1].ts,
      }));

      const activeSegs = withBounds.filter(
        (s) => nowMs >= s.startTs - MARGIN_MS && nowMs <= s.endTs + MARGIN_MS
      );
      let best = activeSegs.sort((a, b) => b.endTs - a.endTs)[0];

      if (!best) {
        const recentPast = withBounds
          .filter((s) => s.endTs <= nowMs && nowMs - s.endTs <= 220 * DAY_MS)
          .sort((a, b) => b.endTs - a.endTs)[0];
        if (recentPast) {
          const imminentUpcoming = withBounds
            .filter((s) => s.startTs > nowMs && s.startTs - nowMs <= 65 * DAY_MS)
            .sort((a, b) => a.startTs - b.startTs)[0];
          best = imminentUpcoming || recentPast;
        } else {
          best = withBounds.sort((a, b) => {
            const distA = Math.min(Math.abs(nowMs - a.startTs), Math.abs(nowMs - a.endTs));
            const distB = Math.min(Math.abs(nowMs - b.startTs), Math.abs(nowMs - b.endTs));
            return distA - distB;
          })[0];
        }
      }

      const bestIdx = best?.idx ?? withBounds.length - 1;
      const partitions = withBounds.map((segInfo) => {
        const prevSegEnd =
          segInfo.idx > 0 ? withBounds[segInfo.idx - 1].endTs : Number.NEGATIVE_INFINITY;
        const nextSegStart =
          segInfo.idx + 1 < withBounds.length
            ? withBounds[segInfo.idx + 1].startTs
            : Number.POSITIVE_INFINITY;

        const seasonKoMatches = koDated.filter((k) => {
          const afterThisStart = k.ts >= segInfo.startTs - 7 * DAY_MS;
          const afterPrevBuffer =
            !Number.isFinite(prevSegEnd) || k.ts > (prevSegEnd + segInfo.startTs) / 2;
          const beforeNextSeason =
            k.ts <= Math.min(segInfo.endTs + 160 * DAY_MS, nextSegStart - 7 * DAY_MS);
          return afterThisStart && afterPrevBuffer && beforeNextSeason;
        });

        const combinedSeason = [...segInfo.seg, ...seasonKoMatches].sort((a, b) => a.ts - b.ts);
        const startTs = combinedSeason[0]?.ts ?? segInfo.startTs;
        const endTs = combinedSeason[combinedSeason.length - 1]?.ts ?? segInfo.endTs;
        const isCurrent = segInfo.idx === bestIdx;
        const label =
          isCurrent && explicitSingleLabel
            ? explicitSingleLabel
            : buildSeasonLabelFromTs(startTs, endTs);

        return {
          label,
          isCurrent,
          startTs,
          endTs,
          matches: isCurrent
            ? [...combinedSeason.map((x) => x.match), ...undated]
            : combinedSeason.map((x) => x.match),
        };
      });

      return assignUniqueSeasonKeys(partitions);
    }
  }

  // Fallback: if ALL dated matches are knockouts and span multiple seasons
  const totalSpanDays = (datedAll[datedAll.length - 1].ts - datedAll[0].ts) / DAY_MS;
  if (regularDated.length === 0 && totalSpanDays > cycle.minSpanToSplitDays) {
    const segs: Array<typeof datedAll> = [];
    let curSeg: typeof datedAll = [datedAll[0]];
    for (let i = 1; i < datedAll.length; i++) {
      if ((datedAll[i].ts - datedAll[i - 1].ts) / DAY_MS >= cycle.gapThresholdDays) {
        segs.push(curSeg);
        curSeg = [datedAll[i]];
      } else {
        curSeg.push(datedAll[i]);
      }
    }
    segs.push(curSeg);
    if (segs.length > 1) {
      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      segs.forEach((seg, idx) => {
        const d = Math.min(Math.abs(nowMs - seg[0].ts), Math.abs(nowMs - seg[seg.length - 1].ts));
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      return assignUniqueSeasonKeys(
        segs.map((seg, idx) => ({
          label:
            idx === bestIdx && explicitSingleLabel
              ? explicitSingleLabel
              : buildSeasonLabelFromTs(seg[0].ts, seg[seg.length - 1].ts),
          isCurrent: idx === bestIdx,
          startTs: seg[0].ts,
          endTs: seg[seg.length - 1].ts,
          matches:
            idx === bestIdx
              ? [...seg.map((x) => x.match), ...undated]
              : seg.map((x) => x.match),
        }))
      );
    }
  }

  // Single regular segment alongside older/newer-season knockout matches: trim stray knockouts
  if (regularDated.length >= 2 && koDated.length > 0) {
    const regStart = regularDated[0].ts;
    const regEnd = regularDated[regularDated.length - 1].ts;
    const keptKo = koDated.filter(
      (k) => k.ts >= regStart - 7 * DAY_MS && k.ts <= regEnd + 160 * DAY_MS
    );
    const trimmed = [...regularDated, ...keptKo].sort((a, b) => a.ts - b.ts);
    const startTs = trimmed[0].ts;
    const endTs = trimmed[trimmed.length - 1].ts;
    return assignUniqueSeasonKeys([
      {
        label: explicitSingleLabel || buildSeasonLabelFromTs(startTs, endTs),
        isCurrent: true,
        startTs,
        endTs,
        matches: [...trimmed.map((x) => x.match), ...undated],
      },
    ]);
  }

  const startTs = datedAll[0].ts;
  const endTs = datedAll[datedAll.length - 1].ts;
  return assignUniqueSeasonKeys([
    {
      label: explicitSingleLabel || buildSeasonLabelFromTs(startTs, endTs),
      isCurrent: true,
      startTs,
      endTs,
      matches,
    },
  ]);
}

function filterSeasonMatches(
  league: StandingsLeagueInput,
  matches: StandingsMatchInput[],
  nowMs: number,
  requestedSeasonKey?: string
): {
  seasonMatches: StandingsMatchInput[];
  seasonKey?: string;
  seasonLabel?: string;
  availableSeasons: AvailableSeasonInfo[];
} {
  const partitions = partitionMatchesBySeason(league, matches, nowMs);
  if (partitions.length === 0) {
    return { seasonMatches: [], availableSeasons: [] };
  }

  const cleanReq = cleanFieldText(requestedSeasonKey);
  const chosen =
    (cleanReq
      ? partitions.find((p) => p.key === cleanReq || p.label === cleanReq)
      : undefined) ||
    partitions.find((p) => p.isCurrent) ||
    partitions[0];

  return {
    seasonMatches: chosen.matches,
    seasonKey: chosen.key,
    seasonLabel: chosen.label,
    availableSeasons: partitions.map((p) => ({
      key: p.key,
      label: p.label,
      isCurrent: p.isCurrent,
      matchesCount: p.matches.length,
    })),
  };
}

/**
 * Determines official competition tiebreaking profile based on competition identity:
 * - `uefa_league_phase`: UEFA Champions/Europa/Conference League (2024/25+ Article 18: Pts -> GD -> GF -> Away GF -> Wins -> Away Wins)
 * - `brasileirao_wins`: Brasileirão Série A/B (Pts -> Wins -> GD -> GF -> H2H)
 * - `h2h_first`: La Liga, Serie A, Botola Pro, Saudi Pro, Egyptian Premier, CAF/AFCON, UEFA Euro/Nations (Pts -> Recursive H2H -> GD -> GF -> Wins)
 * - `gd_first`: Premier League, Bundesliga, Ligue 1, Eredivisie, FIFA World Cup, Copa América, MLS, default (Pts -> GD -> GF -> H2H -> Wins)
 */
export function resolveTiebreakerProfile(league: StandingsLeagueInput): TiebreakerProfile {
  const hay = `${league.name || ''} ${league.nameEn || ''} ${league.country || ''} ${league.countryEn || ''}`.toLowerCase();

  // 1. Brasileirão Série A / B (Wins come BEFORE Goal Difference)
  if (
    /\b(brasileir[aã]o|campeonato\s*brasileiro)\b/i.test(hay) ||
    (/(brazil|brasil|البرازيل)/i.test(hay) && /\b(s[eé]rie\s*[ab]|الدوري\s*البرازيلي)\b/i.test(hay))
  ) {
    return 'brasileirao_wins';
  }

  // 2. UEFA Club Competitions (League Phase Article 18: GD -> GF -> Away GF -> Wins -> Away Wins)
  // Note: CAF/AFC/CONCACAF Champions League are excluded and routed to `h2h_first` below.
  const isNonUefaChampions =
    /\b(caf|afc|concacaf|ofc|africa|asia|arab|african|asian)\b/i.test(hay) ||
    /(أفريقيا|افريقيا|آسيا|اسيا|العرب|الأفريقي)/i.test(hay);
  if (
    !isNonUefaChampions &&
    (/\b(uefa\s*champions|uefa\s*women'?s?\s*champions|champions\s*league|europa\s*league|conference\s*league)\b/i.test(
      hay
    ) ||
      /(دوري\s*أبطال\s*أوروبا|الدوري\s*الأوروبي|دوري\s*المؤتمر\s*الأوروبي)/i.test(hay))
  ) {
    return 'uefa_league_phase';
  }

  // 3. Goal Difference First leagues & global tournaments
  if (
    /\b(world\s*cup|premier\s*league|efl|championship|bundesliga|ligue\s*1|ligue\s*2|eredivisie|mls|liga\s*mx|copa\s*am[eé]rica|scottish|super\s*league\s*swiss|a-league)\b/i.test(
      hay
    ) ||
    /(كأس\s*العالم|الدوري\s*الإنجليزي|الدوري\s*الألماني|الدوري\s*الفرنسي|الدوري\s*الهولندي|كوبا\s*أمريكا)/i.test(
      hay
    )
  ) {
    if (
      !/(egypt|saudi|morocco|algeria|tunisia|africa|arab|مصر|السعودي|المغرب|الجزائر|تونس|أفريقيا)/i.test(
        hay
      )
    ) {
      return 'gd_first';
    }
  }

  // 4. Head-to-Head First leagues & continental/regional competitions
  if (
    /\b(la\s*liga|primera\s*divisi|segunda|serie\s*a|serie\s*b|primeira\s*liga|super\s*lig|uefa|euro\b|nations\s*league|afcon|africa\s*cup|caf|confederation\s*cup|unaf|chan\b|botola|morocco|egypt|algeria|tunisia|saudi|roshn|afc|asian\s*cup|arab\s*cup|champions\s*league)\b/i.test(
      hay
    ) ||
    /(الدوري\s*الإسباني|الدوري\s*الإيطالي|دوري\s*أبطال|يورو|أمم\s*أوروبا|أمم\s*أفريقيا|شمال\s*أفريقيا|البطولة\s*الاحترافية|المغرب|مصر|الجزائر|تونس|السعودي|روشن|كأس\s*آسيا|كأس\s*العرب|الكونفدرالية)/i.test(
      hay
    )
  ) {
    return 'h2h_first';
  }

  return 'gd_first';
}

export function resolveTiebreakerRule(league: StandingsLeagueInput): TiebreakerRule {
  return resolveTiebreakerProfile(league) === 'h2h_first' ? 'h2h_first' : 'gd_first';
}

function assignCompetitionZones(
  rows: ComputedStandingRow[],
  league: StandingsLeagueInput,
  isGrouped: boolean
): void {
  const count = rows.length;
  if (count === 0) return;

  const hay = `${league.name || ''} ${league.nameEn || ''} ${league.country || ''} ${league.countryEn || ''}`.toLowerCase();

  const setZone = (
    row: ComputedStandingRow,
    zoneType: StandingZoneType,
    zoneLabelAr: string
  ) => {
    row.zoneType = zoneType;
    row.zoneLabelAr = zoneLabelAr;
  };

  if (isGrouped && count <= 8) {
    const hasThirdPlace =
      /\b(afcon|africa\s*cup|euro\b|world\s*cup)\b/i.test(hay) ||
      /(أمم\s*أفريقيا|أمم\s*أوروبا|كأس\s*العالم)/i.test(hay);
    for (const r of rows) {
      if (r.rank <= 2) {
        setZone(r, 'promotion', 'تأهل للدور القادم');
      } else if (r.rank === 3 && hasThirdPlace && count >= 4) {
        setZone(r, 'playoff', 'أفضل الثوالث');
      } else {
        r.zoneType = 'neutral';
      }
    }
    return;
  }

  if (!isGrouped && count >= 3 && count <= 7) {
    for (const r of rows) {
      if (r.rank === 1) {
        setZone(r, 'champions', 'المتصدر / البطل');
      } else if (r.rank === 2 && count >= 4) {
        setZone(r, 'promotion', 'الوصيف / تأهل');
      } else {
        r.zoneType = 'neutral';
      }
    }
    return;
  }

  if (
    count >= 28 &&
    (/\b(champions\s*league|europa\s*league|conference\s*league|uefa)\b/i.test(hay) ||
      /(دوري\s*أبطال\s*أوروبا|الدوري\s*الأوروبي|دوري\s*المؤتمر)/i.test(hay))
  ) {
    for (const r of rows) {
      if (r.rank <= 8) setZone(r, 'champions', 'تأهل مباشر لدور الـ16');
      else if (r.rank <= 24) setZone(r, 'playoff', 'ملحق دور الـ16');
      else r.zoneType = 'neutral';
    }
    return;
  }

  if (/\bbundesliga\b/i.test(hay) || /الدوري\s*الألماني/i.test(hay)) {
    for (const r of rows) {
      if (r.rank <= 4) setZone(r, 'champions', 'دوري أبطال أوروبا');
      else if (r.rank === 5) setZone(r, 'europa', 'الدوري الأوروبي');
      else if (r.rank === 6) setZone(r, 'conference', 'دوري المؤتمر');
      else if (count >= 16 && r.rank === count - 2) setZone(r, 'playoff', 'ملحق البقاء');
      else if (count >= 16 && r.rank > count - 2) setZone(r, 'relegation', 'منطقة الهبوط');
      else r.zoneType = 'neutral';
    }
    return;
  }

  if (/\bligue\s*1\b/i.test(hay) || /الدوري\s*الفرنسي/i.test(hay)) {
    if (!/(algeria|tunisia|الجزائر|تونس)/i.test(hay)) {
      for (const r of rows) {
        if (r.rank <= 3) setZone(r, 'champions', 'دوري أبطال أوروبا');
        else if (r.rank === 4) setZone(r, 'playoff', 'تصفيات دوري الأبطال');
        else if (r.rank === 5) setZone(r, 'europa', 'الدوري الأوروبي');
        else if (r.rank === 6) setZone(r, 'conference', 'دوري المؤتمر');
        else if (count >= 16 && r.rank === count - 2) setZone(r, 'playoff', 'ملحق البقاء');
        else if (count >= 16 && r.rank > count - 2) setZone(r, 'relegation', 'منطقة الهبوط');
        else r.zoneType = 'neutral';
      }
      return;
    }
  }

  if (
    /\b(premier\s*league|la\s*liga|serie\s*a)\b/i.test(hay) ||
    /(الدوري\s*الإنجليزي|الدوري\s*الإسباني|الدوري\s*الإيطالي)/i.test(hay)
  ) {
    if (!/(egypt|saudi|morocco|algeria|tunisia|مصر|السعودي|المغرب|الجزائر|تونس)/i.test(hay)) {
      for (const r of rows) {
        if (r.rank <= 4) setZone(r, 'champions', 'دوري أبطال أوروبا');
        else if (r.rank === 5) setZone(r, 'europa', 'الدوري الأوروبي');
        else if (r.rank === 6) setZone(r, 'conference', 'دوري المؤتمر');
        else if (count >= 16 && r.rank > count - 3) setZone(r, 'relegation', 'منطقة الهبوط');
        else r.zoneType = 'neutral';
      }
      return;
    }
  }

  if (/\b(botola|morocco)\b/i.test(hay) || /(البطولة\s*الاحترافية|المغرب)/i.test(hay)) {
    for (const r of rows) {
      if (r.rank <= 2) setZone(r, 'champions', 'دوري أبطال أفريقيا');
      else if (r.rank === 3) setZone(r, 'europa', 'كأس الكونفدرالية');
      else if (count >= 16 && (r.rank === count - 3 || r.rank === count - 2))
        setZone(r, 'playoff', 'ملحق البقاء');
      else if (count >= 14 && r.rank > count - 2) setZone(r, 'relegation', 'منطقة الهبوط');
      else r.zoneType = 'neutral';
    }
    return;
  }

  if (
    /\b(egypt|algeria|tunisia|south\s*africa|caf)\b/i.test(hay) ||
    /(مصر|الجزائر|تونس|أفريقيا)/i.test(hay)
  ) {
    const relCount = count >= 16 ? 3 : 2;
    for (const r of rows) {
      if (r.rank <= 2) setZone(r, 'champions', 'دوري أبطال أفريقيا');
      else if (r.rank === 3) setZone(r, 'europa', 'كأس الكونفدرالية');
      else if (count >= 12 && r.rank > count - relCount) setZone(r, 'relegation', 'منطقة الهبوط');
      else r.zoneType = 'neutral';
    }
    return;
  }

  if (
    /\b(saudi|roshn|qatar|uae|afc|japan|korea)\b/i.test(hay) ||
    /(السعودي|روشن|قطر|الإمارات|آسيا)/i.test(hay)
  ) {
    const relCount = count >= 16 ? 3 : 2;
    for (const r of rows) {
      if (r.rank <= 3) setZone(r, 'champions', 'دوري أبطال آسيا');
      else if (count >= 12 && r.rank > count - relCount) setZone(r, 'relegation', 'منطقة الهبوط');
      else r.zoneType = 'neutral';
    }
    return;
  }

  if (count >= 10) {
    const relCount = count >= 16 ? 3 : 2;
    for (const r of rows) {
      if (r.rank === 1) setZone(r, 'champions', 'الصدارة / التتويج');
      else if (r.rank > count - relCount) setZone(r, 'relegation', 'منطقة الهبوط');
      else r.zoneType = 'neutral';
    }
  } else {
    for (const r of rows) {
      r.zoneType = r.rank === 1 ? 'champions' : 'neutral';
      if (r.rank === 1) r.zoneLabelAr = 'المتصدر';
    }
  }
}

interface InternalTeamRecord {
  key: string;
  teamId: string;
  teamName: string;
  teamLogo: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  awayGoalsFor: number;
  awayWins: number;
  points: number;
  results: Array<{ ts: number; outcome: 'W' | 'D' | 'L' }>;
}

interface CountedGroupMatch {
  homeKey: string;
  awayKey: string;
  homeScore: number;
  awayScore: number;
}

function getCanonicalTeamKey(
  teamName: string,
  teamId: string | undefined,
  canonicalNameToId: Map<string, string>
): string {
  const cleanId = (teamId || '').trim();
  if (cleanId) return `id:${cleanId}`;
  const normName = normalizeTeamNameKey(teamName);
  const knownId = canonicalNameToId.get(normName);
  if (knownId) return `id:${knownId}`;
  return `name:${normName}`;
}

/**
 * Automatic Graph Connected-Components Group Discovery.
 * When a tournament has Group Stage matches without explicit "Group A"/"Group B" text
 * (e.g. API only labels matches as "Group Stage" or "Round 1".."Round 6"),
 * teams within each group only play each other, forming disconnected components of 3-8 teams.
 */
function inferGroupsFromMatchGraph(
  matches: StandingsMatchInput[],
  canonicalNameToId: Map<string, string>,
  hasGroupContext: boolean
): Map<string, StandingsMatchInput[]> | null {
  if (matches.length < 4) return null;

  // Exclude postponed/cancelled matches (e.g. replaced teams in youth/cup tournaments) from graph edges
  const activeMatches = matches.filter((m) => m.status !== 'POSTPONED');
  if (activeMatches.length < 4) return null;

  const adj = new Map<string, Set<string>>();
  const matchKeys: Array<{ m: StandingsMatchInput; hk: string; ak: string; ts: number }> = [];

  for (const m of activeMatches) {
    const hk = getCanonicalTeamKey(m.homeTeam, m.homeTeamId, canonicalNameToId);
    const ak = getCanonicalTeamKey(m.awayTeam, m.awayTeamId, canonicalNameToId);
    if (!adj.has(hk)) adj.set(hk, new Set());
    if (!adj.has(ak)) adj.set(ak, new Set());
    adj.get(hk)!.add(ak);
    adj.get(ak)!.add(hk);
    matchKeys.push({ m, hk, ak, ts: parseIsoMs(m.kickoffIso) ?? Number.MAX_SAFE_INTEGER });
  }

  // BFS to find connected components
  const visited = new Set<string>();
  const teamToCompIdx = new Map<string, number>();
  const compTeams: string[][] = [];

  for (const node of adj.keys()) {
    if (visited.has(node)) continue;
    const comp: string[] = [];
    const queue: string[] = [node];
    visited.add(node);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    const idx = compTeams.length;
    for (const t of comp) teamToCompIdx.set(t, idx);
    compTeams.push(comp);
  }

  if (compTeams.length < 2) return null;

  const compMatches: Array<{
    teams: string[];
    matches: StandingsMatchInput[];
    earliestTs: number;
    firstTeamName: string;
  }> = compTeams.map((teams) => ({
    teams,
    matches: [],
    earliestTs: Number.MAX_SAFE_INTEGER,
    firstTeamName: '',
  }));

  for (const item of matchKeys) {
    const ci = teamToCompIdx.get(item.hk)!;
    const entry = compMatches[ci];
    entry.matches.push(item.m);
    if (item.ts < entry.earliestTs) entry.earliestTs = item.ts;
    if (!entry.firstTeamName || item.m.homeTeam.localeCompare(entry.firstTeamName) < 0) {
      entry.firstTeamName = item.m.homeTeam;
    }
  }

  // Filter valid group-sized components (3 to 8 teams)
  // Any component > 10 teams means it's a connected league table, NOT separate groups
  if (compMatches.some((c) => c.teams.length > 10)) return null;

  const groupSized = compMatches.filter((c) => c.teams.length >= 3 && c.teams.length <= 8);
  if (groupSized.length < 2) return null;

  // Guard against domestic leagues on Matchday 1-2 (where components are trees/paths with edges < teams):
  // Real group stages have cyclic play (edges >= teams, e.g. 4 teams with 4..12 matches) OR explicit group-stage context!
  const cyclicOrExplicitGroups = groupSized.filter(
    (c) => c.matches.length >= c.teams.length || (hasGroupContext && c.matches.length >= c.teams.length - 1)
  );
  if (cyclicOrExplicitGroups.length < 2) return null;

  // Sort deterministically by earliest fixture timestamp then team name
  cyclicOrExplicitGroups.sort(
    (a, b) => a.earliestTs - b.earliestTs || a.firstTeamName.localeCompare(b.firstTeamName)
  );

  const result = new Map<string, StandingsMatchInput[]>();
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  cyclicOrExplicitGroups.forEach((comp, idx) => {
    const label = idx < letters.length ? `Group ${letters[idx]}` : `Group ${idx + 1}`;
    result.set(label, comp.matches);
  });

  return result;
}

function buildGroupTable(
  groupName: string | undefined,
  groupMatches: StandingsMatchInput[],
  canonicalNameToId: Map<string, string>,
  includeLive: boolean,
  tiebreakerProfile: TiebreakerProfile,
  league: StandingsLeagueInput,
  isGrouped: boolean,
  nowMs: number
): { rows: ComputedStandingRow[]; countedMatches: number } {
  const teams = new Map<string, InternalTeamRecord>();
  const counted: CountedGroupMatch[] = [];

  const ensureTeam = (teamName: string, teamId?: string, teamLogo?: string): InternalTeamRecord => {
    const key = getCanonicalTeamKey(teamName, teamId, canonicalNameToId);
    let rec = teams.get(key);
    if (!rec) {
      const cleanId =
        (teamId || '').trim() || canonicalNameToId.get(normalizeTeamNameKey(teamName)) || '';
      rec = {
        key,
        teamId: cleanId,
        teamName: teamName.trim(),
        teamLogo: (teamLogo || '').trim(),
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        awayGoalsFor: 0,
        awayWins: 0,
        points: 0,
        results: [],
      };
      teams.set(key, rec);
    } else {
      if (!rec.teamId && teamId?.trim()) rec.teamId = teamId.trim();
      if (!rec.teamLogo && teamLogo?.trim()) rec.teamLogo = teamLogo.trim();
    }
    return rec;
  };

  const ordered = [...groupMatches].sort((a, b) => {
    const ta = parseIsoMs(a.kickoffIso) ?? 0;
    const tb = parseIsoMs(b.kickoffIso) ?? 0;
    return ta - tb;
  });

  const STALE_LIVE_CUTOFF_MS = 3 * 60 * 60 * 1000;
  const unplayedPairs = new Map<string, number>();
  const makePairKey = (k1: string, k2: string) => (k1 < k2 ? `${k1}::${k2}` : `${k2}::${k1}`);

  for (const m of ordered) {
    if (m.status === 'POSTPONED') continue;

    const home = ensureTeam(m.homeTeam, m.homeTeamId, m.homeLogo);
    const away = ensureTeam(m.awayTeam, m.awayTeamId, m.awayLogo);

    if (!hasValidScore(m)) {
      const pk = makePairKey(home.key, away.key);
      unplayedPairs.set(pk, (unplayedPairs.get(pk) || 0) + 1);
      continue;
    }

    const kickoffTs = parseIsoMs(m.kickoffIso);
    const isEffectivelyFinished =
      m.status === 'FINISHED' ||
      (m.status === 'LIVE' &&
        kickoffTs !== null &&
        nowMs - kickoffTs > STALE_LIVE_CUTOFF_MS);

    const shouldCount = isEffectivelyFinished || (includeLive && m.status === 'LIVE');
    if (!shouldCount) {
      const pk = makePairKey(home.key, away.key);
      unplayedPairs.set(pk, (unplayedPairs.get(pk) || 0) + 1);
      continue;
    }

    const hs = m.homeScore as number;
    const as = m.awayScore as number;
    const ts = kickoffTs ?? counted.length;

    home.played += 1;
    away.played += 1;
    home.goalsFor += hs;
    home.goalsAgainst += as;
    away.goalsFor += as;
    away.goalsAgainst += hs;
    away.awayGoalsFor += as;

    if (hs > as) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
      home.results.push({ ts, outcome: 'W' });
      away.results.push({ ts, outcome: 'L' });
    } else if (hs < as) {
      away.won += 1;
      away.awayWins += 1;
      away.points += 3;
      home.lost += 1;
      home.results.push({ ts, outcome: 'L' });
      away.results.push({ ts, outcome: 'W' });
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
      home.results.push({ ts, outcome: 'D' });
      away.results.push({ ts, outcome: 'D' });
    }

    counted.push({
      homeKey: home.key,
      awayKey: away.key,
      homeScore: hs,
      awayScore: as,
    });
  }

  const byPoints = new Map<number, InternalTeamRecord[]>();
  for (const rec of teams.values()) {
    const arr = byPoints.get(rec.points) || [];
    arr.push(rec);
    byPoints.set(rec.points, arr);
  }

  const totalUnplayedCount = Array.from(unplayedPairs.values()).reduce((acc, n) => acc + n, 0);
  const maxTeamPlayed = Array.from(teams.values()).reduce((acc, r) => Math.max(acc, r.played), 0);
  const isLikelyDoubleLegDomestic = !isGrouped && teams.size >= 10 && teams.size <= 24;

  // Classic UEFA Group Stage (pre-2024/25 or grouped format) uses H2H first, whereas Swiss League Phase uses Article 18
  const effectiveProfile: TiebreakerProfile =
    tiebreakerProfile === 'uefa_league_phase' && isGrouped ? 'h2h_first' : tiebreakerProfile;

  const compareOverallGdGf = (a: InternalTeamRecord, b: InternalTeamRecord): number => {
    const aGD = a.goalsFor - a.goalsAgainst;
    const bGD = b.goalsFor - b.goalsAgainst;
    if (bGD !== aGD) return bGD - aGD;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    if (b.won !== a.won) return b.won - a.won;
    if (b.awayGoalsFor !== a.awayGoalsFor) return b.awayGoalsFor - a.awayGoalsFor;
    return a.teamName.localeCompare(b.teamName);
  };

  const evaluateH2H = (bucket: InternalTeamRecord[]) => {
    const tiedKeys = new Set(bucket.map((r) => r.key));
    const h2hStats = new Map<
      string,
      { pts: number; gd: number; gf: number; awayGf: number; played: number }
    >();
    for (const r of bucket) {
      h2hStats.set(r.key, { pts: 0, gd: 0, gf: 0, awayGf: 0, played: 0 });
    }
    const pairPlayedCount = new Map<string, number>();
    let h2hMatchCount = 0;

    for (const cm of counted) {
      if (!tiedKeys.has(cm.homeKey) || !tiedKeys.has(cm.awayKey)) continue;
      h2hMatchCount += 1;
      const pk = makePairKey(cm.homeKey, cm.awayKey);
      pairPlayedCount.set(pk, (pairPlayedCount.get(pk) || 0) + 1);
      const hs = h2hStats.get(cm.homeKey)!;
      const as = h2hStats.get(cm.awayKey)!;
      hs.played += 1;
      as.played += 1;
      hs.gf += cm.homeScore;
      hs.gd += cm.homeScore - cm.awayScore;
      as.gf += cm.awayScore;
      as.awayGf += cm.awayScore;
      as.gd += cm.awayScore - cm.homeScore;
      if (cm.homeScore > cm.awayScore) hs.pts += 3;
      else if (cm.homeScore < cm.awayScore) as.pts += 3;
      else {
        hs.pts += 1;
        as.pts += 1;
      }
    }

    // Official FIFA/UEFA/RFEF/FIGC/CAF rule: Head-to-Head tiebreaker applies ONLY when
    // ALL head-to-head fixtures among the tied teams have been played.
    let h2hComplete = h2hMatchCount > 0;
    if (h2hComplete) {
      const minRequiredPerPair =
        isLikelyDoubleLegDomestic && totalUnplayedCount === 0 && maxTeamPlayed < (teams.size - 1) * 1.6
          ? 2
          : 1;
      let expectedPairPlayed = -1;
      for (let i = 0; i < bucket.length && h2hComplete; i++) {
        for (let j = i + 1; j < bucket.length && h2hComplete; j++) {
          const pk = makePairKey(bucket[i].key, bucket[j].key);
          const playedBetween = pairPlayedCount.get(pk) || 0;
          const remainingBetween = unplayedPairs.get(pk) || 0;
          if (remainingBetween > 0 || playedBetween < minRequiredPerPair) {
            h2hComplete = false;
            break;
          }
          if (expectedPairPlayed === -1) expectedPairPlayed = playedBetween;
          else if (playedBetween !== expectedPairPlayed) {
            h2hComplete = false;
            break;
          }
        }
      }
    }

    return { h2hStats, h2hComplete };
  };

  // Recursive H2H mini-table resolver (official UEFA/La Liga/CAF/Serie A multi-team tiebreaker)
  const sortWithRecursiveH2H = (
    bucket: InternalTeamRecord[],
    fallbackCompare: (a: InternalTeamRecord, b: InternalTeamRecord) => number,
    depth = 0
  ): InternalTeamRecord[] => {
    if (bucket.length <= 1) return bucket;
    const { h2hStats, h2hComplete } = evaluateH2H(bucket);
    if (!h2hComplete || depth >= 4) {
      return [...bucket].sort(fallbackCompare);
    }

    const sorted = [...bucket].sort((a, b) => {
      const aH = h2hStats.get(a.key)!;
      const bH = h2hStats.get(b.key)!;
      if (bH.pts !== aH.pts) return bH.pts - aH.pts;
      if (bH.gd !== aH.gd) return bH.gd - aH.gd;
      if (bH.gf !== aH.gf) return bH.gf - aH.gf;
      return 0;
    });

    // Partition into sub-groups still tied on H2H (pts, gd, gf)
    const subGroups: InternalTeamRecord[][] = [];
    for (const rec of sorted) {
      const curH = h2hStats.get(rec.key)!;
      const prevGroup = subGroups[subGroups.length - 1];
      if (prevGroup) {
        const prevH = h2hStats.get(prevGroup[0].key)!;
        if (prevH.pts === curH.pts && prevH.gd === curH.gd && prevH.gf === curH.gf) {
          prevGroup.push(rec);
          continue;
        }
      }
      subGroups.push([rec]);
    }

    const result: InternalTeamRecord[] = [];
    for (const sub of subGroups) {
      if (sub.length === 1) {
        result.push(sub[0]);
      } else if (sub.length < bucket.length) {
        // Strictly smaller subset still tied -> recursively reapply H2H exclusively among these teams
        result.push(...sortWithRecursiveH2H(sub, fallbackCompare, depth + 1));
      } else {
        // Complete H2H deadlock across the entire bucket -> fall back to overall table criteria
        result.push(...[...sub].sort(fallbackCompare));
      }
    }
    return result;
  };

  const partitionByKey = (
    items: InternalTeamRecord[],
    keyFn: (r: InternalTeamRecord) => string
  ): InternalTeamRecord[][] => {
    const groups: InternalTeamRecord[][] = [];
    for (const item of items) {
      const k = keyFn(item);
      const last = groups[groups.length - 1];
      if (last && keyFn(last[0]) === k) {
        last.push(item);
      } else {
        groups.push([item]);
      }
    }
    return groups;
  };

  const sortedPointsDesc = Array.from(byPoints.keys()).sort((a, b) => b - a);
  const rankedRecords: InternalTeamRecord[] = [];

  for (const pts of sortedPointsDesc) {
    const bucket = byPoints.get(pts)!;
    if (bucket.length === 1) {
      rankedRecords.push(bucket[0]);
      continue;
    }

    if (effectiveProfile === 'uefa_league_phase') {
      // UEFA Article 18 (League Phase): Points -> GD -> GF -> Away GF -> Wins -> Away Wins
      bucket.sort((a, b) => {
        const aGD = a.goalsFor - a.goalsAgainst;
        const bGD = b.goalsFor - b.goalsAgainst;
        if (bGD !== aGD) return bGD - aGD;
        if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
        if (b.awayGoalsFor !== a.awayGoalsFor) return b.awayGoalsFor - a.awayGoalsFor;
        if (b.won !== a.won) return b.won - a.won;
        if (b.awayWins !== a.awayWins) return b.awayWins - a.awayWins;
        return a.teamName.localeCompare(b.teamName);
      });
      rankedRecords.push(...bucket);
    } else if (effectiveProfile === 'brasileirao_wins') {
      // Brasileirão: Points -> Wins -> GD -> GF -> H2H (when complete) -> Name
      const primary = [...bucket].sort((a, b) => {
        if (b.won !== a.won) return b.won - a.won;
        const aGD = a.goalsFor - a.goalsAgainst;
        const bGD = b.goalsFor - b.goalsAgainst;
        if (bGD !== aGD) return bGD - aGD;
        if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
        return 0;
      });
      const subGroups = partitionByKey(
        primary,
        (r) => `${r.won}|${r.goalsFor - r.goalsAgainst}|${r.goalsFor}`
      );
      for (const sub of subGroups) {
        if (sub.length === 1) rankedRecords.push(sub[0]);
        else
          rankedRecords.push(
            ...sortWithRecursiveH2H(sub, (a, b) => a.teamName.localeCompare(b.teamName))
          );
      }
    } else if (effectiveProfile === 'h2h_first') {
      // La Liga, Serie A, Botola Pro, Saudi Pro, CAF/AFCON, UEFA Euro/Nations:
      // Points -> Recursive H2H (when complete) -> Overall GD -> Overall GF -> Wins -> Name
      rankedRecords.push(...sortWithRecursiveH2H(bucket, compareOverallGdGf));
    } else {
      // Premier League, Bundesliga, Ligue 1, FIFA World Cup, Eredivisie, MLS, default:
      // Points -> Overall GD -> Overall GF -> Recursive H2H (when complete) -> Wins -> Name
      const primary = [...bucket].sort((a, b) => {
        const aGD = a.goalsFor - a.goalsAgainst;
        const bGD = b.goalsFor - b.goalsAgainst;
        if (bGD !== aGD) return bGD - aGD;
        if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
        return 0;
      });
      const subGroups = partitionByKey(
        primary,
        (r) => `${r.goalsFor - r.goalsAgainst}|${r.goalsFor}`
      );
      for (const sub of subGroups) {
        if (sub.length === 1) rankedRecords.push(sub[0]);
        else
          rankedRecords.push(
            ...sortWithRecursiveH2H(sub, (a, b) => {
              if (b.won !== a.won) return b.won - a.won;
              if (b.awayGoalsFor !== a.awayGoalsFor) return b.awayGoalsFor - a.awayGoalsFor;
              return a.teamName.localeCompare(b.teamName);
            })
          );
      }
    }
  }

  const rows: ComputedStandingRow[] = rankedRecords.map((rec, idx) => {
    const last5 = rec.results
      .sort((a, b) => a.ts - b.ts)
      .slice(-5)
      .map((x) => x.outcome);

    return {
      rank: idx + 1,
      teamId: rec.teamId,
      teamName: rec.teamName,
      teamLogo: rec.teamLogo,
      played: rec.played,
      won: rec.won,
      drawn: rec.drawn,
      lost: rec.lost,
      goalsFor: rec.goalsFor,
      goalsAgainst: rec.goalsAgainst,
      goalDiff: rec.goalsFor - rec.goalsAgainst,
      points: rec.points,
      form: last5,
      zoneType: 'neutral',
      groupName,
    };
  });

  assignCompetitionZones(rows, league, isGrouped);
  return { rows, countedMatches: counted.length };
}

function compareGroupNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

const MAX_MEMO_ENTRIES = 150;
const standingsMemoCache = new Map<string, CompetitionStandingsResult>();

export function clearStandingsEngineMemoCache(): void {
  standingsMemoCache.clear();
}

function cloneStandingsResult(res: CompetitionStandingsResult): CompetitionStandingsResult {
  return {
    standings: res.standings.map((r) => ({ ...r, form: [...r.form] })),
    liveStandings: res.liveStandings.map((r) => ({ ...r, form: [...r.form] })),
    meta: {
      ...res.meta,
      availableSeasons: res.meta.availableSeasons?.map((s) => ({ ...s })),
    },
  };
}

function fnv1aPair(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}

/**
 * Computes a deterministic content fingerprint across all matches in a league/season.
 * Any score change, status transition (e.g. LIVE -> FINISHED, FINISHED -> POSTPONED),
 * new fixture, or team/round/group edit produces a new fingerprint and forces instant recalculation.
 */
export function computeMatchesFingerprint(
  league: StandingsLeagueInput,
  seasonKey: string | undefined,
  matches: StandingsMatchInput[]
): string {
  const parts = matches
    .map(
      (m) =>
        `${m.id || ''}|${m.status}|${m.homeTeamId || m.homeTeam}|${m.homeScore ?? ''}|${m.awayTeamId || m.awayTeam}|${m.awayScore ?? ''}|${m.round || ''}|${m.groupName || ''}|${m.stageName || ''}|${m.season || ''}|${m.kickoffIso || ''}`
    )
    .sort();
  const header = `${league.id || ''}|${league.nameEn || league.name || ''}|${seasonKey || 'current'}|${parts.length}`;
  return fnv1aPair(`${header}\n${parts.join('\n')}`);
}

/**
 * Deduplicates and isolates all matches belonging strictly to the selected (or current/active)
 * season or tournament edition (including both group stage and knockout rounds).
 * Shared by both the Standings Engine and the Top Scorers Engine.
 */
export function selectCurrentSeasonMatches(options: {
  league: StandingsLeagueInput;
  matches: StandingsMatchInput[];
  seasonKey?: string;
  nowMs?: number;
}): {
  seasonMatches: StandingsMatchInput[];
  seasonKey?: string;
  seasonLabel?: string;
  availableSeasons: AvailableSeasonInfo[];
} {
  const { league, matches, seasonKey, nowMs = Date.now() } = options;
  const uniqueMatches = deduplicateMatches(matches, league);
  return filterSeasonMatches(league, uniqueMatches, nowMs, seasonKey);
}

/**
 * Self-contained competition standings engine.
 * Calculates full official & live standings strictly from competition matches & results,
 * supporting domestic leagues, multi-group tournaments (both explicit group names AND
 * automatic graph-based group discovery when API omits group letters), knockout exclusion,
 * multi-season isolation, competition-specific tiebreaker profiles (UEFA League Phase,
 * Brasileirão, recursive H2H mini-tables, GD-first), qualification/relegation zones,
 * and content-addressed memoization for instant zero-stale recalculations.
 */
export function calculateCompetitionStandings(options: {
  league: StandingsLeagueInput;
  matches: StandingsMatchInput[];
  seasonKey?: string;
  nowMs?: number;
}): CompetitionStandingsResult {
  const { league, matches, seasonKey: requestedSeasonKey, nowMs = Date.now() } = options;
  const tiebreakerProfile = resolveTiebreakerProfile(league);
  const tiebreakerRule: TiebreakerRule = tiebreakerProfile === 'h2h_first' ? 'h2h_first' : 'gd_first';
  const cycle = classifyCompetitionCycle(league);

  const uniqueMatches = deduplicateMatches(matches, league);
  const matchesFingerprint = computeMatchesFingerprint(league, requestedSeasonKey, uniqueMatches);
  const hasAnyLiveMatch = uniqueMatches.some((m) => m.status === 'LIVE');
  // When no match is LIVE, pure match-content fingerprint + daily window (for season selection) is sufficient.
  // When any match is LIVE, include a 1-minute bucket so stale-live promotion updates cleanly.
  const timeBucket = hasAnyLiveMatch
    ? `L${Math.floor(nowMs / 60_000)}`
    : `D${Math.floor(nowMs / (24 * 60 * 60 * 1000))}`;
  const memoKey = `${matchesFingerprint}::${timeBucket}`;

  const memoHit = standingsMemoCache.get(memoKey);
  if (memoHit) {
    // Refresh LRU recency
    standingsMemoCache.delete(memoKey);
    standingsMemoCache.set(memoKey, memoHit);
    return cloneStandingsResult(memoHit);
  }

  const { seasonMatches, seasonKey, seasonLabel, availableSeasons } = filterSeasonMatches(
    league,
    uniqueMatches,
    nowMs,
    requestedSeasonKey
  );

  const canonicalNameToId = new Map<string, string>();
  for (const m of seasonMatches) {
    if (m.homeTeamId?.trim() && m.homeTeam) {
      canonicalNameToId.set(normalizeTeamNameKey(m.homeTeam), m.homeTeamId.trim());
    }
    if (m.awayTeamId?.trim() && m.awayTeam) {
      canonicalNameToId.set(normalizeTeamNameKey(m.awayTeam), m.awayTeamId.trim());
    }
  }

  // Classify each match: extract group & exclude knockout rounds
  let groupedEntries: Array<{
    match: StandingsMatchInput;
    groupName?: string;
    hasGroupStageTag: boolean;
  }> = [];

  for (const m of seasonMatches) {
    const groupName = extractGroupName(m);
    if (isKnockoutMatch(m, groupName, cycle)) continue;
    const roundNum = extractNumericRound(m.round);
    if (roundNum !== null && roundNum < 1) continue;
    groupedEntries.push({
      match: m,
      groupName,
      hasGroupStageTag: Boolean(groupName) || hasExplicitGroupStageLabel(m),
    });
  }

  // Strict Round-1 Anchor: when Round 1 genuinely opens the season (not a lone
  // postponed Round 1 match played months after Rounds 2+), exclude any pre-Round-1 matches
  // (warm-ups, leftover prior-stage/prior-season fixtures) while preserving postponed Round 1 matches.
  const round1Timestamps: number[] = [];
  let earliestRound2PlusTs = Number.POSITIVE_INFINITY;
  for (const entry of groupedEntries) {
    const rn = extractNumericRound(entry.match.round);
    const ts = parseIsoMs(entry.match.kickoffIso);
    if (ts === null) continue;
    if (rn === 1) {
      round1Timestamps.push(ts);
    } else if (rn !== null && rn >= 2 && ts < earliestRound2PlusTs) {
      earliestRound2PlusTs = ts;
    }
  }
  if (round1Timestamps.length > 0) {
    const round1StartTs = Math.min(...round1Timestamps);
    const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
    const round1OpensSeason =
      !Number.isFinite(earliestRound2PlusTs) || earliestRound2PlusTs >= round1StartTs - SEVEN_DAYS_MS;

    if (round1OpensSeason) {
      groupedEntries = groupedEntries.filter((entry) => {
        const ts = parseIsoMs(entry.match.kickoffIso);
        if (ts === null) return true;
        if (ts < round1StartTs - TWO_DAYS_MS) return false;
        const rn = extractNumericRound(entry.match.round);
        if (ts < round1StartTs && (rn === null || rn >= 4)) return false;
        return true;
      });
    }
  }

  const storeMemo = (result: CompetitionStandingsResult): CompetitionStandingsResult => {
    if (standingsMemoCache.size >= MAX_MEMO_ENTRIES) {
      const oldestKey = standingsMemoCache.keys().next().value;
      if (oldestKey !== undefined) standingsMemoCache.delete(oldestKey);
    }
    standingsMemoCache.set(memoKey, result);
    return cloneStandingsResult(result);
  };

  if (groupedEntries.length === 0) {
    return storeMemo({
      standings: [],
      liveStandings: [],
      meta: {
        calculatedFromMatches: 0,
        totalSeasonMatches: seasonMatches.length,
        liveMatchesCount: 0,
        tiebreakerRule,
        tiebreakerProfile,
        seasonKey,
        seasonLabel,
        availableSeasons: availableSeasons.length > 0 ? availableSeasons : undefined,
        matchesFingerprint,
      },
    });
  }

  // If this is a cup/continental competition that mixes explicit Group Stage matches with
  // unlabelled preliminary rounds (e.g. CAF CL 1st/2nd Round + Group Stage), focus on the Group Stage!
  const explicitGroupStageEntries = groupedEntries.filter((e) => e.hasGroupStageTag);
  if (
    (cycle.isContinentalClubCup || cycle.isTournamentCup) &&
    explicitGroupStageEntries.length >= 4 &&
    explicitGroupStageEntries.length < groupedEntries.length
  ) {
    const groupStageTeamKeys = new Set<string>();
    for (const e of explicitGroupStageEntries) {
      groupStageTeamKeys.add(
        getCanonicalTeamKey(e.match.homeTeam, e.match.homeTeamId, canonicalNameToId)
      );
      groupStageTeamKeys.add(
        getCanonicalTeamKey(e.match.awayTeam, e.match.awayTeamId, canonicalNameToId)
      );
    }
    groupedEntries = groupedEntries.filter((e) => {
      if (e.hasGroupStageTag) return true;
      const hk = getCanonicalTeamKey(e.match.homeTeam, e.match.homeTeamId, canonicalNameToId);
      const ak = getCanonicalTeamKey(e.match.awayTeam, e.match.awayTeamId, canonicalNameToId);
      return groupStageTeamKeys.has(hk) && groupStageTeamKeys.has(ak);
    });
  }

  // Stage 1: Check explicit group names
  const explicitGroupNames = new Set<string>();
  const teamToGroup = new Map<string, string>();
  for (const entry of groupedEntries) {
    if (entry.groupName) {
      explicitGroupNames.add(entry.groupName);
      const hk = getCanonicalTeamKey(entry.match.homeTeam, entry.match.homeTeamId, canonicalNameToId);
      const ak = getCanonicalTeamKey(entry.match.awayTeam, entry.match.awayTeamId, canonicalNameToId);
      teamToGroup.set(hk, entry.groupName);
      teamToGroup.set(ak, entry.groupName);
    }
  }

  let isGrouped = explicitGroupNames.size > 0;
  let groupsMap = new Map<string, StandingsMatchInput[]>();

  if (isGrouped) {
    // Stage 2: Iteratively propagate group membership to unlabelled non-knockout matches
    let changed = true;
    let passes = 0;
    while (changed && passes < 6) {
      changed = false;
      passes += 1;
      for (const entry of groupedEntries) {
        if (entry.groupName) continue;
        const hk = getCanonicalTeamKey(
          entry.match.homeTeam,
          entry.match.homeTeamId,
          canonicalNameToId
        );
        const ak = getCanonicalTeamKey(
          entry.match.awayTeam,
          entry.match.awayTeamId,
          canonicalNameToId
        );
        const hg = teamToGroup.get(hk);
        const ag = teamToGroup.get(ak);
        if (hg && ag && hg === ag) {
          entry.groupName = hg;
          changed = true;
        } else if (hg && !ag) {
          entry.groupName = hg;
          teamToGroup.set(ak, hg);
          changed = true;
        } else if (ag && !hg) {
          entry.groupName = ag;
          teamToGroup.set(hk, ag);
          changed = true;
        }
      }
    }

    const assignedCount = groupedEntries.filter((e) => Boolean(e.groupName)).length;
    if (explicitGroupNames.size === 1 && assignedCount < groupedEntries.length * 0.25) {
      isGrouped = false;
      groupsMap.set(
        '',
        groupedEntries.map((e) => e.match)
      );
    } else {
      for (const entry of groupedEntries) {
        if (!entry.groupName) continue;
        const arr = groupsMap.get(entry.groupName) || [];
        arr.push(entry.match);
        groupsMap.set(entry.groupName, arr);
      }
    }
  } else {
    // Stage 3: Automatic Graph Connected-Components Group Discovery
    const hasGroupContext =
      explicitGroupStageEntries.length > 0 ||
      cycle.isQualifier ||
      cycle.isContinentalClubCup ||
      cycle.isTournamentCup;

    const inferredGroups = inferGroupsFromMatchGraph(
      groupedEntries.map((e) => e.match),
      canonicalNameToId,
      hasGroupContext
    );

    if (inferredGroups && inferredGroups.size >= 2) {
      isGrouped = true;
      groupsMap = inferredGroups;
    } else {
      groupsMap.set(
        '',
        groupedEntries.map((e) => e.match)
      );
    }
  }

  const effectiveProfile: TiebreakerProfile =
    tiebreakerProfile === 'uefa_league_phase' && isGrouped ? 'h2h_first' : tiebreakerProfile;
  const effectiveRule: TiebreakerRule =
    effectiveProfile === 'h2h_first' ? 'h2h_first' : 'gd_first';

  const sortedGroupKeys = Array.from(groupsMap.keys()).sort(compareGroupNames);

  const countedInputMatches = Array.from(groupsMap.values()).flat();
  const liveMatchesCount = countedInputMatches.filter(
    (m) => m.status === 'LIVE' && hasValidScore(m)
  ).length;

  const officialStandings: ComputedStandingRow[] = [];
  let officialCountedTotal = 0;

  for (const gKey of sortedGroupKeys) {
    const gMatches = groupsMap.get(gKey) || [];
    const { rows, countedMatches } = buildGroupTable(
      gKey || undefined,
      gMatches,
      canonicalNameToId,
      false,
      effectiveProfile,
      league,
      isGrouped,
      nowMs
    );
    officialStandings.push(...rows);
    officialCountedTotal += countedMatches;
  }

  let liveStandings: ComputedStandingRow[] = [];
  if (liveMatchesCount > 0) {
    for (const gKey of sortedGroupKeys) {
      const gMatches = groupsMap.get(gKey) || [];
      const { rows } = buildGroupTable(
        gKey || undefined,
        gMatches,
        canonicalNameToId,
        true,
        effectiveProfile,
        league,
        isGrouped,
        nowMs
      );
      liveStandings.push(...rows);
    }
  }

  // Detect whether historical rounds are missing from upstream fixture/result feed
  let maxRoundPlayed = 0;
  for (const m of countedInputMatches) {
    if (m.status === 'FINISHED' && hasValidScore(m)) {
      const rn = extractNumericRound(m.round);
      if (rn !== null && rn > maxRoundPlayed) maxRoundPlayed = rn;
    }
  }
  const teamCount = officialStandings.length;
  const expectedMatchesByRound =
    !isGrouped && teamCount >= 8 && maxRoundPlayed >= 3
      ? Math.floor((teamCount / 2) * maxRoundPlayed)
      : 0;
  const isPartialData =
    expectedMatchesByRound > 0 && officialCountedTotal < expectedMatchesByRound * 0.85;

  return storeMemo({
    standings: officialStandings,
    liveStandings,
    meta: {
      calculatedFromMatches: officialCountedTotal,
      totalSeasonMatches: countedInputMatches.length,
      liveMatchesCount,
      tiebreakerRule: effectiveRule,
      tiebreakerProfile: effectiveProfile,
      seasonKey,
      seasonLabel,
      availableSeasons: availableSeasons.length > 0 ? availableSeasons : undefined,
      matchesFingerprint,
      isPartialData: isPartialData || undefined,
      maxRoundPlayed: maxRoundPlayed > 0 ? maxRoundPlayed : undefined,
    },
  });
}
