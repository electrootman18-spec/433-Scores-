export type KnockoutEngineRoundKey =
  | 'r32'
  | 'r16'
  | 'qf'
  | 'sf'
  | 'final'
  | 'thirdPlace';

export interface KnockoutEngineMatchInput {
  id: string;
  round?: string;
  stageName?: string;
  groupName?: string;
  season?: string;
  kickoffIso?: string;
  status: 'LIVE' | 'SCHEDULED' | 'FINISHED' | 'POSTPONED';
  statusLabelAr?: string;
  homeTeam: string;
  homeTeamEn?: string;
  homeTeamId?: string;
  homeLogo?: string;
  homeScore?: number | null;
  awayTeam: string;
  awayTeamEn?: string;
  awayTeamId?: string;
  awayLogo?: string;
  awayScore?: number | null;
  homePenalties?: number | null;
  awayPenalties?: number | null;
  winnerSide?: 'home' | 'away' | null;
}

export interface KnockoutEngineStandingInput {
  rank: number;
  teamId?: string;
  teamName: string;
  teamNameEn?: string;
  teamLogo?: string;
  points: number;
  goalDiff: number;
  goalsFor: number;
  played?: number;
  groupName?: string;
}

export interface KnockoutEngineLeagueInput {
  id?: string;
  name?: string;
  nameEn?: string;
  country?: string;
  countryEn?: string;
  type?: string;
}

export interface ComputedKnockoutTeamSlot {
  name: string;
  nameEn?: string;
  teamId?: string;
  flagIso?: string;
  logoUrl?: string;
  isRectFlag?: boolean;
}

export interface ComputedKnockoutBracketResult {
  mode: '32' | '16';
  source: 'knockout_matches' | 'projected_standings' | 'empty';
  knockoutMatchesCount: number;
  completedKnockoutTies: number;
  detectedRounds: KnockoutEngineRoundKey[];
  showThirdPlace: boolean;
  r32: Array<ComputedKnockoutTeamSlot | null>;
  r16: Array<ComputedKnockoutTeamSlot | null>;
  qf: Array<ComputedKnockoutTeamSlot | null>;
  sf: Array<ComputedKnockoutTeamSlot | null>;
  final: Array<ComputedKnockoutTeamSlot | null>;
  thirdPlace: Array<ComputedKnockoutTeamSlot | null>;
}

interface InternalTie {
  keyA: string;
  keyB: string;
  slotA: ComputedKnockoutTeamSlot;
  slotB: ComputedKnockoutTeamSlot;
  firstKickoffMs: number;
  matches: KnockoutEngineMatchInput[];
  isFinished: boolean;
  winnerKey: string | null;
  loserKey: string | null;
}

const ROUND_ORDER: KnockoutEngineRoundKey[] = [
  'r32',
  'r16',
  'qf',
  'sf',
  'final',
  'thirdPlace',
];

function normalizeNameKey(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/['’`.]/g, '')
    .replace(/\b(fc|sc|cf|ac|afc|fk|sk|cd|ud|sd|rc|ca|as|ss|sv|vfl|vfb|rb)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamCanonicalKey(teamId?: string, nameEn?: string, name?: string): string {
  const cleanId = (teamId || '').trim();
  if (cleanId && !cleanId.startsWith('tmp-') && cleanId !== '0') {
    return `id:${cleanId}`;
  }
  const norm = normalizeNameKey(nameEn || name);
  return norm ? `nm:${norm}` : '';
}

function matchSlotMatchesTeam(
  slot: ComputedKnockoutTeamSlot | null,
  key: string,
  altName?: string
): boolean {
  if (!slot || !key) return false;
  const slotKey = teamCanonicalKey(slot.teamId, slot.nameEn, slot.name);
  if (slotKey && slotKey === key) return true;
  const sEn = normalizeNameKey(slot.nameEn);
  const sAr = normalizeNameKey(slot.name);
  const target = normalizeNameKey(altName);
  if (target && (sEn === target || sAr === target)) return true;
  if (key.startsWith('nm:')) {
    const rawKey = key.slice(3);
    if (rawKey && (sEn === rawKey || sAr === rawKey)) return true;
  }
  return false;
}

function tieContainsSlot(tie: InternalTie, slot: ComputedKnockoutTeamSlot | null): boolean {
  if (!slot) return false;
  return (
    matchSlotMatchesTeam(slot, tie.keyA, tie.slotA.nameEn || tie.slotA.name) ||
    matchSlotMatchesTeam(slot, tie.keyB, tie.slotB.nameEn || tie.slotB.name)
  );
}

function isPlaceholderTeamName(name?: string): boolean {
  const n = (name || '').trim().toLowerCase();
  if (!n) return true;
  return (
    n === 'tbd' ||
    n === 'tba' ||
    n === 'winner' ||
    n === 'loser' ||
    /^w\d+$/i.test(n) ||
    /^l\d+$/i.test(n) ||
    /^winner\s+/i.test(n) ||
    /^loser\s+/i.test(n) ||
    /^الفائز\s+/i.test(n) ||
    /^الخاسر\s+/i.test(n) ||
    /^فائز\s+/i.test(n) ||
    /^[123][a-l](?:\/[a-l])*$/i.test(n)
  );
}

/**
 * Classifies a fixture's round/stage text into a knockout stage, or null for group/league rounds.
 */
export function classifyKnockoutRound(
  round?: string,
  stageName?: string
): KnockoutEngineRoundKey | null {
  const combined = `${round || ''} ${stageName || ''}`
    .replace(/[_–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!combined) return null;

  const lower = combined.toLowerCase();

  // Explicit group / regular / qualifying exclusions (unless also naming an explicit knockout round)
  const isQualifyingOrPre =
    /\b(qualif|preliminar|pre[\s-]*round|first\s+round\s+qual|second\s+round\s+qual|third\s+round\s+qual|relegation|promotion)\b/i.test(
      lower
    ) || /(تصفيات|تمهيدي|ملحق\s*الهبوط|تفادي\s*الهبوط)/.test(combined);
  if (isQualifyingOrPre) return null;

  // 1. Third place / Bronze
  if (
    /\b(3rd\s*place|third[\s-]*place|bronze\s*medal|match\s*for\s*3rd|play[\s-]*off\s*for\s*3rd|3e\s*place|petite\s*finale)\b/i.test(
      lower
    ) ||
    /(المركز\s*(الثالث|3)|تحديد\s*المركز\s*(الثالث|3))/.test(combined)
  ) {
    return 'thirdPlace';
  }

  // 2. Round of 32
  if (
    /\b(round\s*of\s*32|last\s*32|1\/16|16th[\s-]*finals?|sixteenth[\s-]*finals?|r32|16es?\s*de\s*finale|seizi[eè]mes?)\b/i.test(
      lower
    ) ||
    /(دور\s*(الـ\s*)?32|دور\s*الـ?32|دور\s*الـ?\s*٣٢)/.test(combined)
  ) {
    return 'r32';
  }

  // 3. Round of 16
  if (
    /\b(round\s*of\s*16|last\s*16|1\/8|8th[\s-]*finals?|eighth[\s-]*finals?|r16|8es?\s*de\s*finale|huiti[eè]mes?)\b/i.test(
      lower
    ) ||
    /(دور\s*(الـ\s*)?16|دور\s*الـ?16|دور\s*الـ?\s*١٦|ثمن\s*النهائي)/.test(combined)
  ) {
    return 'r16';
  }

  // 4. Quarter-finals
  if (
    /\b(quarter[\s-]*finals?|1\/4|qf|quarts?\s*de\s*finale)\b/i.test(lower) ||
    /(ربع\s*النهائي|دور\s*(الـ\s*)?8|دور\s*الثمانية)/.test(combined)
  ) {
    return 'qf';
  }

  // 5. Semi-finals
  if (
    /\b(semi[\s-]*finals?|1\/2|sf|demi[\s-]*finales?)\b/i.test(lower) ||
    /(نصف\s*النهائي|قبل\s*النهائي|دور\s*(الـ\s*)?4|المربع\s*الذهبي)/.test(combined)
  ) {
    return 'sf';
  }

  // 6. Final (excluding group stage, quarter/semi/8th/16th/32nd, play-off, etc.)
  const isGroupOrLeague =
    /\b(group|league\s*phase|regular\s*season|matchday|round\s*\d+|week\s*\d+|jornada|journ[eé]e)\b/i.test(
      lower
    ) || /(المجموعة|مجموعة|الجولة|الأسبوع)/.test(combined);
  if (isGroupOrLeague) return null;

  if (
    /(?:^|\b)(?:grand\s+)?final(?:e)?(?:\b|$)/i.test(lower) ||
    /(النهائي|النهائى|المباراة\s*النهائية)/.test(combined)
  ) {
    if (
      !/\b(quarter|semi|8th|16th|32nd|eighth|sixteenth|3rd|third|play[\s-]*off|knockout\s*round)\b/i.test(
        lower
      ) &&
      !/(ربع|نصف|ثمن|قبل|المركز)/.test(combined)
    ) {
      return 'final';
    }
  }

  return null;
}

function hasValidScore(m: KnockoutEngineMatchInput): boolean {
  return (
    typeof m.homeScore === 'number' &&
    Number.isFinite(m.homeScore) &&
    m.homeScore >= 0 &&
    typeof m.awayScore === 'number' &&
    Number.isFinite(m.awayScore) &&
    m.awayScore >= 0
  );
}

function parseIsoMs(iso?: string): number {
  if (!iso) return Number.MAX_SAFE_INTEGER;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : Number.MAX_SAFE_INTEGER;
}

function buildSlotFromMatchSide(
  name: string,
  nameEn?: string,
  teamId?: string,
  logoUrl?: string
): ComputedKnockoutTeamSlot {
  return {
    name: name.trim(),
    nameEn: (nameEn || name).trim(),
    teamId: teamId || undefined,
    logoUrl: logoUrl || undefined,
    isRectFlag: false,
  };
}

function groupRoundMatchesIntoTies(
  matches: KnockoutEngineMatchInput[],
  nextRoundTeamKeys: Set<string>,
  thirdPlaceTeamKeys?: Set<string>
): InternalTie[] {
  const sorted = [...matches].sort((a, b) => parseIsoMs(a.kickoffIso) - parseIsoMs(b.kickoffIso));
  const byPair = new Map<string, InternalTie>();
  const ordered: InternalTie[] = [];

  for (const m of sorted) {
    if (isPlaceholderTeamName(m.homeTeam) && isPlaceholderTeamName(m.awayTeam)) {
      continue;
    }
    const homeKey =
      teamCanonicalKey(m.homeTeamId, m.homeTeamEn, m.homeTeam) || `home-${m.id}`;
    const awayKey =
      teamCanonicalKey(m.awayTeamId, m.awayTeamEn, m.awayTeam) || `away-${m.id}`;
    const pairKey = [homeKey, awayKey].sort().join('__VS__');

    let tie = byPair.get(pairKey);
    if (!tie) {
      tie = {
        keyA: homeKey,
        keyB: awayKey,
        slotA: buildSlotFromMatchSide(m.homeTeam, m.homeTeamEn, m.homeTeamId, m.homeLogo),
        slotB: buildSlotFromMatchSide(m.awayTeam, m.awayTeamEn, m.awayTeamId, m.awayLogo),
        firstKickoffMs: parseIsoMs(m.kickoffIso),
        matches: [m],
        isFinished: false,
        winnerKey: null,
        loserKey: null,
      };
      byPair.set(pairKey, tie);
      ordered.push(tie);
    } else {
      tie.matches.push(m);
      // Fill missing logos if the second leg had a better logo
      if (!tie.slotA.logoUrl) {
        if (homeKey === tie.keyA && m.homeLogo) tie.slotA.logoUrl = m.homeLogo;
        else if (awayKey === tie.keyA && m.awayLogo) tie.slotA.logoUrl = m.awayLogo;
      }
      if (!tie.slotB.logoUrl) {
        if (homeKey === tie.keyB && m.homeLogo) tie.slotB.logoUrl = m.homeLogo;
        else if (awayKey === tie.keyB && m.awayLogo) tie.slotB.logoUrl = m.awayLogo;
      }
    }
  }

  for (const tie of ordered) {
    const validMatches = tie.matches.filter((m) => m.status !== 'POSTPONED');
    const finishedLegs = validMatches.filter((m) => m.status === 'FINISHED' && hasValidScore(m));
    const allFinished =
      validMatches.length > 0 && finishedLegs.length === validMatches.length;

    tie.isFinished = allFinished;

    let goalsA = 0;
    let goalsB = 0;
    for (const m of finishedLegs) {
      const hk = teamCanonicalKey(m.homeTeamId, m.homeTeamEn, m.homeTeam);
      const hScore = m.homeScore ?? 0;
      const aScore = m.awayScore ?? 0;
      if (hk === tie.keyA) {
        goalsA += hScore;
        goalsB += aScore;
      } else {
        goalsA += aScore;
        goalsB += hScore;
      }
    }

    if (allFinished) {
      if (goalsA > goalsB) {
        tie.winnerKey = tie.keyA;
        tie.loserKey = tie.keyB;
      } else if (goalsB > goalsA) {
        tie.winnerKey = tie.keyB;
        tie.loserKey = tie.keyA;
      } else {
        // Tied on regular/extra time: inspect penalties or explicit winnerSide on last finished leg
        const lastLeg = finishedLegs[finishedLegs.length - 1];
        const lastHomeKey = teamCanonicalKey(
          lastLeg.homeTeamId,
          lastLeg.homeTeamEn,
          lastLeg.homeTeam
        );
        const hPen = lastLeg.homePenalties;
        const aPen = lastLeg.awayPenalties;
        if (
          typeof hPen === 'number' &&
          typeof aPen === 'number' &&
          hPen !== aPen
        ) {
          const winnerIsHome = hPen > aPen;
          const winKey = winnerIsHome ? lastHomeKey : lastHomeKey === tie.keyA ? tie.keyB : tie.keyA;
          tie.winnerKey = winKey;
          tie.loserKey = winKey === tie.keyA ? tie.keyB : tie.keyA;
        } else if (lastLeg.winnerSide === 'home' || lastLeg.winnerSide === 'away') {
          const winnerIsHome = lastLeg.winnerSide === 'home';
          const winKey = winnerIsHome ? lastHomeKey : lastHomeKey === tie.keyA ? tie.keyB : tie.keyA;
          tie.winnerKey = winKey;
          tie.loserKey = winKey === tie.keyA ? tie.keyB : tie.keyA;
        }
      }
    }

    // Cross-round inference: if winner still undetermined, check who appears in the next round
    if (!tie.winnerKey) {
      const aInNext = nextRoundTeamKeys.has(tie.keyA);
      const bInNext = nextRoundTeamKeys.has(tie.keyB);
      if (aInNext && !bInNext) {
        tie.winnerKey = tie.keyA;
        tie.loserKey = tie.keyB;
        tie.isFinished = true;
      } else if (bInNext && !aInNext) {
        tie.winnerKey = tie.keyB;
        tie.loserKey = tie.keyA;
        tie.isFinished = true;
      } else if (thirdPlaceTeamKeys) {
        const aIn3rd = thirdPlaceTeamKeys.has(tie.keyA);
        const bIn3rd = thirdPlaceTeamKeys.has(tie.keyB);
        if (aIn3rd && !bIn3rd) {
          tie.winnerKey = tie.keyB;
          tie.loserKey = tie.keyA;
          tie.isFinished = true;
        } else if (bIn3rd && !aIn3rd) {
          tie.winnerKey = tie.keyA;
          tie.loserKey = tie.keyB;
          tie.isFinished = true;
        }
      }
    }
  }

  return ordered;
}

function collectTeamKeysFromMatches(matches: KnockoutEngineMatchInput[]): Set<string> {
  const keys = new Set<string>();
  for (const m of matches) {
    const hk = teamCanonicalKey(m.homeTeamId, m.homeTeamEn, m.homeTeam);
    const ak = teamCanonicalKey(m.awayTeamId, m.awayTeamEn, m.awayTeam);
    if (hk) keys.add(hk);
    if (ak) keys.add(ak);
  }
  return keys;
}

function placeTiesAlignedToParent(
  ties: InternalTie[],
  maxTies: number,
  parentSlots: Array<ComputedKnockoutTeamSlot | null>
): {
  slots: Array<ComputedKnockoutTeamSlot | null>;
  placedTies: Array<InternalTie | null>;
} {
  const slots: Array<ComputedKnockoutTeamSlot | null> = Array(maxTies * 2).fill(null);
  const placedTies: Array<InternalTie | null> = Array(maxTies).fill(null);
  const usedTieIndices = new Set<number>();

  // Step 1: Anchor each tie directly under the parent slot that contains one of its teams
  for (let pIdx = 0; pIdx < Math.min(maxTies, parentSlots.length); pIdx++) {
    const parentTeam = parentSlots[pIdx];
    if (!parentTeam) continue;
    const matchIdx = ties.findIndex(
      (t, idx) => !usedTieIndices.has(idx) && tieContainsSlot(t, parentTeam)
    );
    if (matchIdx >= 0) {
      usedTieIndices.add(matchIdx);
      const t = ties[matchIdx];
      placedTies[pIdx] = t;
      slots[pIdx * 2] = isPlaceholderTeamName(t.slotA.name) ? null : t.slotA;
      slots[pIdx * 2 + 1] = isPlaceholderTeamName(t.slotB.name) ? null : t.slotB;
    }
  }

  // Step 2: Fill remaining open tie indices chronologically
  let cursor = 0;
  for (let i = 0; i < ties.length; i++) {
    if (usedTieIndices.has(i)) continue;
    while (cursor < maxTies && placedTies[cursor] !== null) cursor++;
    if (cursor >= maxTies) break;
    const t = ties[i];
    placedTies[cursor] = t;
    slots[cursor * 2] = isPlaceholderTeamName(t.slotA.name) ? null : t.slotA;
    slots[cursor * 2 + 1] = isPlaceholderTeamName(t.slotB.name) ? null : t.slotB;
    usedTieIndices.add(i);
    cursor++;
  }

  return { slots, placedTies };
}

function inferShowThirdPlace(
  league?: KnockoutEngineLeagueInput,
  hasThirdPlaceMatch?: boolean
): boolean {
  if (hasThirdPlaceMatch) return true;
  const txt = `${league?.name || ''} ${league?.nameEn || ''} ${league?.country || ''} ${league?.countryEn || ''}`.toLowerCase();
  // Club UEFA / CAF club cups generally do NOT have a 3rd place match
  if (
    /(champions\s*league|europa\s*league|conference\s*league|libertadores|sudamericana|fa\s*cup|copa\s*del\s*rey|dfb[\s-]*pokal|coppa\s*italia|coupe\s*de\s*france|دوري\s*أبطال|الدوري\s*الأوروبي|كأس\s*الكونفدرالية)/.test(
      txt
    )
  ) {
    return false;
  }
  return true;
}

function standingToSlot(row: KnockoutEngineStandingInput): ComputedKnockoutTeamSlot {
  return {
    name: row.teamName.trim(),
    nameEn: (row.teamNameEn || row.teamName).trim(),
    teamId: row.teamId || undefined,
    logoUrl: row.teamLogo || undefined,
    isRectFlag: false,
  };
}

function projectBracketFromStandings(
  standings: KnockoutEngineStandingInput[],
  league?: KnockoutEngineLeagueInput
): ComputedKnockoutBracketResult | null {
  if (!Array.isArray(standings) || standings.length < 4) return null;

  const grouped = new Map<string, KnockoutEngineStandingInput[]>();
  for (const row of standings) {
    const g = (row.groupName || '').trim();
    if (!g) continue;
    const list = grouped.get(g) || [];
    list.push(row);
    grouped.set(g, list);
  }

  const r32: Array<ComputedKnockoutTeamSlot | null> = Array(32).fill(null);
  const r16: Array<ComputedKnockoutTeamSlot | null> = Array(16).fill(null);
  const qf: Array<ComputedKnockoutTeamSlot | null> = Array(8).fill(null);
  const sf: Array<ComputedKnockoutTeamSlot | null> = Array(4).fill(null);
  const final: Array<ComputedKnockoutTeamSlot | null> = Array(2).fill(null);
  const thirdPlace: Array<ComputedKnockoutTeamSlot | null> = Array(2).fill(null);

  const showThirdPlace = inferShowThirdPlace(league, false);

  // Grouped competition (World Cup, U-17 World Cup, AFCON, Euro, Copa América, CAF CL...)
  if (grouped.size >= 2) {
    const groupKeys = Array.from(grouped.keys()).sort((a, b) =>
      a.localeCompare(b, 'en', { numeric: true })
    );
    const groups = groupKeys.map((k) =>
      [...(grouped.get(k) || [])].sort((a, b) => a.rank - b.rank)
    );

    // 12 groups (FIFA 48-team World Cup / U-17 World Cup -> 32 teams in Round of 32!)
    if (groups.length >= 10) {
      const winners = groups.map((g) => g[0]).filter(Boolean);
      const runnersUp = groups.map((g) => g[1]).filter(Boolean);
      const thirds = groups
        .map((g) => g[2])
        .filter(Boolean)
        .sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
          return b.goalsFor - a.goalsFor;
        })
        .slice(0, Math.max(0, 32 - winners.length - runnersUp.length));

      // Pair winners against thirds + opposite-side runners-up cleanly across 16 R32 ties
      const opponents: KnockoutEngineStandingInput[] = [
        ...thirds,
        ...[...runnersUp].reverse(),
      ];
      const pairedUsed = new Set<string>();
      const ties: Array<[KnockoutEngineStandingInput, KnockoutEngineStandingInput]> = [];

      for (const w of winners) {
        const wKey = teamCanonicalKey(w.teamId, w.teamNameEn, w.teamName);
        if (pairedUsed.has(wKey)) continue;
        const opp = opponents.find((o) => {
          const oKey = teamCanonicalKey(o.teamId, o.teamNameEn, o.teamName);
          return !pairedUsed.has(oKey) && o.groupName !== w.groupName;
        });
        if (opp) {
          pairedUsed.add(wKey);
          pairedUsed.add(teamCanonicalKey(opp.teamId, opp.teamNameEn, opp.teamName));
          ties.push([w, opp]);
        }
      }
      // Pair any remaining runners-up against each other
      const remaining = [...winners, ...runnersUp, ...thirds].filter(
        (t) => !pairedUsed.has(teamCanonicalKey(t.teamId, t.teamNameEn, t.teamName))
      );
      for (let i = 0; i + 1 < remaining.length && ties.length < 16; i += 2) {
        ties.push([remaining[i], remaining[i + 1]]);
      }

      ties.slice(0, 16).forEach(([a, b], idx) => {
        r32[idx * 2] = standingToSlot(a);
        r32[idx * 2 + 1] = standingToSlot(b);
      });

      return {
        mode: '32',
        source: 'projected_standings',
        knockoutMatchesCount: 0,
        completedKnockoutTies: 0,
        detectedRounds: ['r32'],
        showThirdPlace,
        r32,
        r16,
        qf,
        sf,
        final,
        thirdPlace,
      };
    }

    // 8 groups -> classic 16-team Round of 16 bracket
    if (groups.length === 8) {
      const pairs: Array<[number, number, number, number]> = [
        // Left wing: 1A-2B, 1C-2D, 1E-2F, 1G-2H
        [0, 0, 1, 1],
        [2, 0, 3, 1],
        [4, 0, 5, 1],
        [6, 0, 7, 1],
        // Right wing: 1B-2A, 1D-2C, 1F-2E, 1H-2G
        [1, 0, 0, 1],
        [3, 0, 2, 1],
        [5, 0, 4, 1],
        [7, 0, 6, 1],
      ];
      pairs.forEach(([gA, rA, gB, rB], idx) => {
        if (groups[gA]?.[rA]) r16[idx * 2] = standingToSlot(groups[gA][rA]);
        if (groups[gB]?.[rB]) r16[idx * 2 + 1] = standingToSlot(groups[gB][rB]);
      });

      return {
        mode: '16',
        source: 'projected_standings',
        knockoutMatchesCount: 0,
        completedKnockoutTies: 0,
        detectedRounds: ['r16'],
        showThirdPlace,
        r32,
        r16,
        qf,
        sf,
        final,
        thirdPlace,
      };
    }

    // 6 groups (AFCON / Euro / Asian Cup -> 16 teams: top 2 + best 4 thirds)
    if (groups.length === 6) {
      const thirds = groups
        .map((g) => g[2])
        .filter(Boolean)
        .sort((a, b) => {
          if (b.points !== a.points) return b.points - a.points;
          if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
          return b.goalsFor - a.goalsFor;
        })
        .slice(0, 4);

      const pairings: Array<[KnockoutEngineStandingInput | undefined, KnockoutEngineStandingInput | undefined]> = [
        // Left wing
        [groups[0]?.[0], thirds[0]],
        [groups[1]?.[1], groups[5]?.[1]],
        [groups[3]?.[0], thirds[1]],
        [groups[1]?.[0], thirds[2]],
        // Right wing
        [groups[2]?.[0], thirds[3]],
        [groups[0]?.[1], groups[2]?.[1]],
        [groups[4]?.[0], groups[3]?.[1]],
        [groups[5]?.[0], groups[4]?.[1]],
      ];
      pairings.forEach(([a, b], idx) => {
        if (a) r16[idx * 2] = standingToSlot(a);
        if (b) r16[idx * 2 + 1] = standingToSlot(b);
      });

      return {
        mode: '16',
        source: 'projected_standings',
        knockoutMatchesCount: 0,
        completedKnockoutTies: 0,
        detectedRounds: ['r16'],
        showThirdPlace,
        r32,
        r16,
        qf,
        sf,
        final,
        thirdPlace,
      };
    }

    // 4 groups -> Quarter-finals (1A-2B, 1C-2D | 1B-2A, 1D-2C)
    if (groups.length === 4) {
      const pairs: Array<[number, number, number, number]> = [
        [0, 0, 1, 1],
        [2, 0, 3, 1],
        [1, 0, 0, 1],
        [3, 0, 2, 1],
      ];
      pairs.forEach(([gA, rA, gB, rB], idx) => {
        if (groups[gA]?.[rA]) qf[idx * 2] = standingToSlot(groups[gA][rA]);
        if (groups[gB]?.[rB]) qf[idx * 2 + 1] = standingToSlot(groups[gB][rB]);
      });

      return {
        mode: '16',
        source: 'projected_standings',
        knockoutMatchesCount: 0,
        completedKnockoutTies: 0,
        detectedRounds: ['qf'],
        showThirdPlace,
        r32,
        r16,
        qf,
        sf,
        final,
        thirdPlace,
      };
    }

    // Generic multi-group fallback
    const qualifiers: KnockoutEngineStandingInput[] = [];
    for (const g of groups) {
      if (g[0]) qualifiers.push(g[0]);
    }
    for (const g of groups) {
      if (g[1]) qualifiers.push(g[1]);
    }
    const use32 = qualifiers.length > 16;
    const targetArr = use32 ? r32 : r16;
    const cap = use32 ? 32 : 16;
    qualifiers.slice(0, cap).forEach((row, idx) => {
      targetArr[idx] = standingToSlot(row);
    });
    return {
      mode: use32 ? '32' : '16',
      source: 'projected_standings',
      knockoutMatchesCount: 0,
      completedKnockoutTies: 0,
      detectedRounds: [use32 ? 'r32' : 'r16'],
      showThirdPlace,
      r32,
      r16,
      qf,
      sf,
      final,
      thirdPlace,
    };
  }

  // Single league table (e.g. UCL 36-team League Phase or domestic league) -> Seeded Top 16 bracket
  const sortedTable = [...standings].sort((a, b) => a.rank - b.rank).slice(0, 16);
  const seedPairs: Array<[number, number]> = [
    // Left wing
    [0, 15],
    [7, 8],
    [4, 11],
    [3, 12],
    // Right wing
    [1, 14],
    [6, 9],
    [5, 10],
    [2, 13],
  ];
  seedPairs.forEach(([sA, sB], idx) => {
    if (sortedTable[sA]) r16[idx * 2] = standingToSlot(sortedTable[sA]);
    if (sortedTable[sB]) r16[idx * 2 + 1] = standingToSlot(sortedTable[sB]);
  });

  return {
    mode: '16',
    source: 'projected_standings',
    knockoutMatchesCount: 0,
    completedKnockoutTies: 0,
    detectedRounds: ['r16'],
    showThirdPlace,
    r32,
    r16,
    qf,
    sf,
    final,
    thirdPlace,
  };
}

/**
 * Automatically calculates a tournament's full knockout bracket directly from
 * all competition matches (and falls back to group/league standings projection
 * when knockout fixtures haven't started yet).
 */
export function computeTournamentKnockoutBracket(params: {
  league?: KnockoutEngineLeagueInput;
  matches: KnockoutEngineMatchInput[];
  standings?: KnockoutEngineStandingInput[];
}): ComputedKnockoutBracketResult {
  const { league, matches, standings = [] } = params;

  const byRound: Record<KnockoutEngineRoundKey, KnockoutEngineMatchInput[]> = {
    r32: [],
    r16: [],
    qf: [],
    sf: [],
    final: [],
    thirdPlace: [],
  };

  for (const m of matches) {
    const rk = classifyKnockoutRound(m.round, m.stageName);
    if (rk) {
      byRound[rk].push(m);
    }
  }

  const knockoutMatchesCount = ROUND_ORDER.reduce(
    (sum, rk) => sum + byRound[rk].length,
    0
  );

  // If no knockout fixtures exist yet, project automatically from group/league standings!
  if (knockoutMatchesCount === 0) {
    const projected = projectBracketFromStandings(standings, league);
    if (projected) return projected;

    return {
      mode: '16',
      source: 'empty',
      knockoutMatchesCount: 0,
      completedKnockoutTies: 0,
      detectedRounds: [],
      showThirdPlace: inferShowThirdPlace(league, false),
      r32: Array(32).fill(null),
      r16: Array(16).fill(null),
      qf: Array(8).fill(null),
      sf: Array(4).fill(null),
      final: Array(2).fill(null),
      thirdPlace: Array(2).fill(null),
    };
  }

  const finalKeys = collectTeamKeysFromMatches(byRound.final);
  const thirdKeys = collectTeamKeysFromMatches(byRound.thirdPlace);
  const sfKeys = collectTeamKeysFromMatches(byRound.sf);
  const qfKeys = collectTeamKeysFromMatches(byRound.qf);
  const r16Keys = collectTeamKeysFromMatches(byRound.r16);

  // Build ties for each round with cross-round winner inference
  const finalTies = groupRoundMatchesIntoTies(byRound.final, new Set());
  const thirdTies = groupRoundMatchesIntoTies(byRound.thirdPlace, new Set());
  const sfTies = groupRoundMatchesIntoTies(byRound.sf, finalKeys, thirdKeys);
  const qfTies = groupRoundMatchesIntoTies(byRound.qf, sfKeys);
  const r16Ties = groupRoundMatchesIntoTies(byRound.r16, qfKeys);
  const r32Ties = groupRoundMatchesIntoTies(byRound.r32, r16Keys);

  const mode: '32' | '16' =
    r32Ties.length > 0 || r16Ties.length > 8 ? '32' : '16';

  // Top-down placement so bracket connector lines follow the true tournament tree!
  const finalSlots: Array<ComputedKnockoutTeamSlot | null> = Array(2).fill(null);
  if (finalTies[0]) {
    finalSlots[0] = isPlaceholderTeamName(finalTies[0].slotA.name)
      ? null
      : finalTies[0].slotA;
    finalSlots[1] = isPlaceholderTeamName(finalTies[0].slotB.name)
      ? null
      : finalTies[0].slotB;
  }

  const thirdSlots: Array<ComputedKnockoutTeamSlot | null> = Array(2).fill(null);
  if (thirdTies[0]) {
    thirdSlots[0] = isPlaceholderTeamName(thirdTies[0].slotA.name)
      ? null
      : thirdTies[0].slotA;
    thirdSlots[1] = isPlaceholderTeamName(thirdTies[0].slotB.name)
      ? null
      : thirdTies[0].slotB;
  }

  // Align SF ties to Final (or 3rd Place if Final not yet populated)
  const sfAnchors: Array<ComputedKnockoutTeamSlot | null> = [
    finalSlots[0] || thirdSlots[0],
    finalSlots[1] || thirdSlots[1],
  ];
  const { slots: sfSlots, placedTies: placedSf } = placeTiesAlignedToParent(
    sfTies,
    2,
    sfAnchors
  );

  // If Third Place teams are reversed relative to SF wings, swap them so left SF loser is on left
  if (thirdSlots[0] && thirdSlots[1] && placedSf[0] && placedSf[1]) {
    const left3InRightSf = tieContainsSlot(placedSf[1], thirdSlots[0]);
    const right3InLeftSf = tieContainsSlot(placedSf[0], thirdSlots[1]);
    if (left3InRightSf || right3InLeftSf) {
      const tmp = thirdSlots[0];
      thirdSlots[0] = thirdSlots[1];
      thirdSlots[1] = tmp;
    }
  }

  const { slots: qfSlots, placedTies: placedQf } = placeTiesAlignedToParent(
    qfTies,
    4,
    sfSlots
  );

  const { slots: r16Slots, placedTies: placedR16 } = placeTiesAlignedToParent(
    r16Ties,
    8,
    qfSlots
  );

  const { slots: r32Slots, placedTies: placedR32 } =
    mode === '32'
      ? placeTiesAlignedToParent(r32Ties, 16, r16Slots)
      : {
          slots: Array<ComputedKnockoutTeamSlot | null>(32).fill(null),
          placedTies: Array<InternalTie | null>(16).fill(null),
        };

  // Upward auto-advancement: for any completed tie whose destination slot is still empty, advance winner automatically!
  const getWinnerSlot = (tie: InternalTie | null): ComputedKnockoutTeamSlot | null => {
    if (!tie || !tie.winnerKey) return null;
    const winSlot = tie.winnerKey === tie.keyA ? tie.slotA : tie.slotB;
    return isPlaceholderTeamName(winSlot.name) ? null : winSlot;
  };
  const getLoserSlot = (tie: InternalTie | null): ComputedKnockoutTeamSlot | null => {
    if (!tie || !tie.loserKey) return null;
    const loseSlot = tie.loserKey === tie.keyA ? tie.slotA : tie.slotB;
    return isPlaceholderTeamName(loseSlot.name) ? null : loseSlot;
  };

  if (mode === '32') {
    for (let i = 0; i < 16; i++) {
      if (!r16Slots[i]) {
        const w = getWinnerSlot(placedR32[i]);
        if (w) r16Slots[i] = w;
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    if (!qfSlots[i]) {
      const w = getWinnerSlot(placedR16[i]);
      if (w) qfSlots[i] = w;
    }
  }
  for (let i = 0; i < 4; i++) {
    if (!sfSlots[i]) {
      const w = getWinnerSlot(placedQf[i]);
      if (w) sfSlots[i] = w;
    }
  }
  for (let i = 0; i < 2; i++) {
    if (!finalSlots[i]) {
      const w = getWinnerSlot(placedSf[i]);
      if (w) finalSlots[i] = w;
    }
    if (!thirdSlots[i]) {
      const l = getLoserSlot(placedSf[i]);
      if (l) thirdSlots[i] = l;
    }
  }

  const allTies = [...r32Ties, ...r16Ties, ...qfTies, ...sfTies, ...finalTies, ...thirdTies];
  const completedKnockoutTies = allTies.filter((t) => t.isFinished).length;
  const detectedRounds = ROUND_ORDER.filter((rk) => byRound[rk].length > 0);
  const showThirdPlace = inferShowThirdPlace(
    league,
    byRound.thirdPlace.length > 0 || Boolean(thirdSlots[0] || thirdSlots[1])
  );

  return {
    mode,
    source: 'knockout_matches',
    knockoutMatchesCount,
    completedKnockoutTies,
    detectedRounds,
    showThirdPlace,
    r32: r32Slots,
    r16: r16Slots,
    qf: qfSlots,
    sf: sfSlots,
    final: finalSlots,
    thirdPlace: thirdSlots,
  };
}
