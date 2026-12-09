import { translateTermSync } from './arabicSportsTranslator.ts';

export interface NormalizedStatRow {
  key: string;
  labelAr: string;
  homeDisplay: string;
  awayDisplay: string;
  homeValue: number;
  awayValue: number;
}

export interface NormalizedMatchEvent {
  id: string;
  minute: string;
  minuteNum: number;
  type:
    | 'goal'
    | 'own_goal'
    | 'penalty_goal'
    | 'missed_penalty'
    | 'yellow_card'
    | 'red_card'
    | 'substitution'
    | 'var'
    | 'other';
  teamSide: 'home' | 'away';
  playerName: string;
  assistOrOutName?: string;
  detailAr: string;
  scoreText?: string;
}

export interface NormalizedLineupPlayer {
  id: string;
  name: string;
  number: string;
  positionAr: string;
  isCaptain?: boolean;
}

export interface NormalizedTeamLineup {
  formation: string;
  coach: string;
  starting: NormalizedLineupPlayer[];
  substitutes: NormalizedLineupPlayer[];
}

export interface NormalizedStandingRow {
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
  zoneType?: 'champions' | 'europa' | 'conference' | 'promotion' | 'relegation' | 'playoff' | 'neutral';
  groupName?: string;
}

export interface NormalizedTopScorer {
  rank: number;
  playerId: string;
  playerName: string;
  playerPhoto: string;
  teamId: string;
  teamName: string;
  teamNameEn?: string;
  teamLogo: string;
  goals: number;
  assists: number;
  penalties?: number;
  appearances: number;
}

export interface NormalizedTeamStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  cleanSheets: number;
  homeWins?: number;
  awayWins?: number;
  winPercentage?: number;
  avgGoalsScored?: number;
  avgGoalsConceded?: number;
  form: Array<'W' | 'D' | 'L'>;
}

export interface NormalizedSquadPlayer {
  id: string;
  name: string;
  number: string;
  positionAr: string;
  nationality: string;
  photo: string;
}

function toNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace('%', '').trim();
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function parseMinuteSortValue(minuteStr: string): number {
  const cleaned = minuteStr.replace(/'/g, '').trim();
  if (!cleaned) return 0;
  const parts = cleaned.split('+');
  const base = toNum(parts[0], 0);
  const extra = parts[1] ? toNum(parts[1], 0) * 0.01 : 0;
  return base + extra;
}

function parseFormSequence(raw: unknown): Array<'W' | 'D' | 'L'> {
  if (Array.isArray(raw)) {
    return raw
      .map((c) => String(c || '').toUpperCase().trim())
      .filter((c): c is 'W' | 'D' | 'L' => c === 'W' || c === 'D' || c === 'L')
      .slice(-5);
  }
  const s = String(raw || '').toUpperCase().trim();
  if (/^[WDL]+$/.test(s)) {
    return s.split('').filter((c): c is 'W' | 'D' | 'L' => c === 'W' || c === 'D' || c === 'L').slice(-5);
  }
  return s
    .split(/[\s,-]+/)
    .filter((c): c is 'W' | 'D' | 'L' => c === 'W' || c === 'D' || c === 'L')
    .slice(-5);
}

const STAT_LABELS_AR: Record<string, string> = {
  possession: 'الاستحواذ',
  ballpossession: 'الاستحواذ',
  'ball possession': 'الاستحواذ',
  shotstotal: 'إجمالي التسديدات',
  'shots total': 'إجمالي التسديدات',
  'total shots': 'إجمالي التسديدات',
  shots: 'إجمالي التسديدات',
  ontarget: 'التسديدات على المرمى',
  'on target': 'التسديدات على المرمى',
  shotsongoal: 'التسديدات على المرمى',
  'shots on goal': 'التسديدات على المرمى',
  shotsontarget: 'التسديدات على المرمى',
  'shots on target': 'التسديدات على المرمى',
  offtarget: 'تسديدات خارج المرمى',
  'off target': 'تسديدات خارج المرمى',
  shotsoffgoal: 'تسديدات خارج المرمى',
  'shots off goal': 'تسديدات خارج المرمى',
  shotsofftarget: 'تسديدات خارج المرمى',
  shotsblocked: 'تسديدات متصدى لها',
  'shots blocked': 'تسديدات متصدى لها',
  blockedshots: 'تسديدات متصدى لها',
  'blocked shots': 'تسديدات متصدى لها',
  shotsinsidebox: 'تسديدات داخل المنطقة',
  'shots inside box': 'تسديدات داخل المنطقة',
  shotsoutsidebox: 'تسديدات خارج المنطقة',
  'shots outside box': 'تسديدات خارج المنطقة',
  corners: 'الركنيات',
  cornerkicks: 'الركنيات',
  'corner kicks': 'الركنيات',
  fouls: 'الأخطاء',
  offsides: 'التسلل',
  saves: 'تصديات الحارس',
  goalkeepersaves: 'تصديات الحارس',
  passestotal: 'إجمالي التمريرات',
  'passes total': 'إجمالي التمريرات',
  totalpasses: 'إجمالي التمريرات',
  passesaccurate: 'التمريرات الصحيحة',
  'passes accurate': 'التمريرات الصحيحة',
  accuratepasses: 'التمريرات الصحيحة',
  passaccuracy: 'دقة التمرير',
  yellowcards: 'البطاقات الصفراء',
  'yellow cards': 'البطاقات الصفراء',
  redcards: 'البطاقات الحمراء',
  'red cards': 'البطاقات الحمراء',
  attacks: 'الهجمات',
  dangerousattacks: 'الهجمات الخطيرة',
  'dangerous attacks': 'الهجمات الخطيرة',
  expectedgoals: 'الأهداف المتوقعة (xG)',
  xg: 'الأهداف المتوقعة (xG)',
  tackles: 'الافتكاكات',
  interceptions: 'الاعتراضات',
  throwins: 'رميات التماس',
  throwin: 'رميات التماس',
  'throw in': 'رميات التماس',
  freekicks: 'الركلات الحرة',
  freekick: 'الركلات الحرة',
  'free kick': 'الركلات الحرة',
  goalkicks: 'ركلات المرمى',
  goalkick: 'ركلات المرمى',
  'goal kick': 'ركلات المرمى',
  penalty: 'ركلات الجزاء',
  penalties: 'ركلات الجزاء',
  substitution: 'التبديلات',
  substitutions: 'التبديلات',
};

function translateStatLabel(rawKey: string): string {
  const k = rawKey.toLowerCase().trim();
  const compact = k.replace(/[\s_-]+/g, '');
  if (STAT_LABELS_AR[k]) return STAT_LABELS_AR[k];
  if (STAT_LABELS_AR[compact]) return STAT_LABELS_AR[compact];
  return translateTermSync(rawKey);
}

const STAT_PRIORITY_ORDER = [
  'الاستحواذ',
  'الأهداف المتوقعة (xG)',
  'إجمالي التسديدات',
  'التسديدات على المرمى',
  'تسديدات خارج المرمى',
  'تسديدات متصدى لها',
  'تسديدات داخل المنطقة',
  'تسديدات خارج المنطقة',
  'الهجمات',
  'الهجمات الخطيرة',
  'الركنيات',
  'إجمالي التمريرات',
  'التمريرات الصحيحة',
  'تصديات الحارس',
  'الأخطاء',
  'التسلل',
  'البطاقات الصفراء',
  'البطاقات الحمراء',
  'الركلات الحرة',
  'رميات التماس',
  'ركلات المرمى',
  'التبديلات',
  'ركلات الجزاء',
];

export function normalizeStatsPeriodArray(rawBlock: unknown): NormalizedStatRow[] {
  if (!rawBlock) return [];

  const rows: NormalizedStatRow[] = [];
  const seenLabels = new Set<string>();

  if (Array.isArray(rawBlock)) {
    for (const item of rawBlock) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const rawKey = String(obj.type || obj.name || obj.label || obj.stat || obj.key || '').trim();
      if (!rawKey) continue;
      const labelAr = translateStatLabel(rawKey);
      if (seenLabels.has(labelAr)) continue;
      seenLabels.add(labelAr);

      const rawH = obj.home ?? obj.homeValue ?? obj.homeTeam ?? 0;
      const rawA = obj.away ?? obj.awayValue ?? obj.awayTeam ?? 0;
      const hVal = toNum(rawH, 0);
      const aVal = toNum(rawA, 0);
      const isPct =
        String(rawH).includes('%') ||
        String(rawA).includes('%') ||
        rawKey.toLowerCase().includes('possession') ||
        rawKey.toLowerCase().includes('accuracy') ||
        rawKey.toLowerCase().includes('percentage');
      rows.push({
        key: rawKey,
        labelAr,
        homeDisplay: isPct ? `${Math.round(hVal)}%` : String(rawH ?? hVal),
        awayDisplay: isPct ? `${Math.round(aVal)}%` : String(rawA ?? aVal),
        homeValue: hVal,
        awayValue: aVal,
      });
    }
  } else if (typeof rawBlock === 'object') {
    const obj = rawBlock as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const pair = v as Record<string, unknown>;
      if (!('home' in pair) && !('away' in pair) && !('homeValue' in pair)) continue;
      const labelAr = translateStatLabel(k);
      if (seenLabels.has(labelAr)) continue;
      seenLabels.add(labelAr);

      const rawH = pair.home ?? pair.homeValue ?? 0;
      const rawA = pair.away ?? pair.awayValue ?? 0;
      const hVal = toNum(rawH, 0);
      const aVal = toNum(rawA, 0);
      const isPct =
        String(rawH).includes('%') ||
        String(rawA).includes('%') ||
        k.toLowerCase().includes('possession') ||
        k.toLowerCase().includes('accuracy');
      rows.push({
        key: k,
        labelAr,
        homeDisplay: isPct ? `${Math.round(hVal)}%` : String(rawH ?? hVal),
        awayDisplay: isPct ? `${Math.round(aVal)}%` : String(rawA ?? aVal),
        homeValue: hVal,
        awayValue: aVal,
      });
    }
  }

  return rows.sort((a, b) => {
    const idxA = STAT_PRIORITY_ORDER.indexOf(a.labelAr);
    const idxB = STAT_PRIORITY_ORDER.indexOf(b.labelAr);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return 0;
  });
}

export function normalizeMatchStatistics(rawBody: unknown): {
  fullTime: NormalizedStatRow[];
  firstHalf: NormalizedStatRow[];
  secondHalf: NormalizedStatRow[];
} {
  const root =
    rawBody && typeof rawBody === 'object'
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : null;
  if (!root || typeof root !== 'object') {
    return { fullTime: [], firstHalf: [], secondHalf: [] };
  }

  if (Array.isArray(root)) {
    return {
      fullTime: normalizeStatsPeriodArray(root),
      firstHalf: [],
      secondHalf: [],
    };
  }

  const obj = root as Record<string, unknown>;
  const matchObj = (obj.match && typeof obj.match === 'object' ? obj.match : obj) as Record<
    string,
    unknown
  >;

  const fullTime = normalizeStatsPeriodArray(
    matchObj.fullTime ?? matchObj.full ?? obj.fullTime ?? obj.statistics ?? obj
  );
  const firstHalf = normalizeStatsPeriodArray(
    matchObj.firstHalf ?? matchObj['1half'] ?? obj.firstHalf
  );
  const secondHalf = normalizeStatsPeriodArray(
    matchObj.secondHalf ?? matchObj['2half'] ?? obj.secondHalf
  );

  return { fullTime, firstHalf, secondHalf };
}

export function normalizeMatchEvents(
  rawEventsBody: unknown,
  rawFixtureObj?: Record<string, unknown> | null,
  homeTeamId?: string,
  homeTeamName?: string
): NormalizedMatchEvent[] {
  const root =
    rawEventsBody && typeof rawEventsBody === 'object'
      ? ((rawEventsBody as Record<string, unknown>).data ?? rawEventsBody)
      : null;

  const baseEvents: unknown[] = Array.isArray(root)
    ? root
    : root && typeof root === 'object' && Array.isArray((root as Record<string, unknown>).events)
    ? ((root as Record<string, unknown>).events as unknown[])
    : Array.isArray(rawFixtureObj?.events)
    ? (rawFixtureObj.events as unknown[])
    : [];

  const cardsList: unknown[] = Array.isArray(rawFixtureObj?.cards)
    ? (rawFixtureObj.cards as unknown[])
    : [];
  const subsList: unknown[] = Array.isArray(rawFixtureObj?.substitutions)
    ? (rawFixtureObj.substitutions as unknown[])
    : [];

  const combined: Array<{ kind: 'event' | 'card' | 'sub'; raw: Record<string, unknown> }> = [];

  for (const item of baseEvents) {
    if (item && typeof item === 'object') {
      combined.push({ kind: 'event', raw: item as Record<string, unknown> });
    }
  }
  for (const item of cardsList) {
    if (item && typeof item === 'object') {
      combined.push({ kind: 'card', raw: item as Record<string, unknown> });
    }
  }
  for (const item of subsList) {
    if (item && typeof item === 'object') {
      combined.push({ kind: 'sub', raw: item as Record<string, unknown> });
    }
  }

  const normalized: NormalizedMatchEvent[] = [];

  combined.forEach(({ kind, raw: ev }, idx) => {
    const rawType = String(ev.type || ev.eventType || '').toLowerCase();
    const rawInfo = String(ev.info || ev.detail || ev.card || ev.cardType || '').toLowerCase();
    const minuteRaw = String(ev.time ?? ev.minute ?? ev.elapsed ?? '').replace(/'/g, '').trim();
    const minuteNum = parseMinuteSortValue(minuteRaw);

    if (kind === 'card' || rawType.includes('card') || Boolean(ev.card) || Boolean(ev.homeFault) || Boolean(ev.awayFault)) {
      const isAway = Boolean(ev.awayFault) || String(ev.team || ev.teamSide || '').toLowerCase() === 'away';
      const playerName = String(ev.homeFault || ev.awayFault || ev.playerName || ev.player || 'لاعب').trim();
      const isRed = rawInfo.includes('red') || rawInfo.includes('second') || rawType.includes('red');
      normalized.push({
        id: String(ev.id || `card-${idx}`),
        minute: minuteRaw ? `${minuteRaw}'` : '',
        minuteNum,
        type: isRed ? 'red_card' : 'yellow_card',
        teamSide: isAway ? 'away' : 'home',
        playerName,
        detailAr: rawInfo.includes('second')
          ? 'طرد (بطاقة صفراء ثانية)'
          : isRed
          ? 'بطاقة حمراء'
          : 'بطاقة صفراء',
      });
      return;
    }

    if (kind === 'sub' || rawType.includes('sub') || Boolean(ev.substitution) || Boolean(ev.homeSubstitution) || Boolean(ev.awaySubstitution)) {
      const subText = String(ev.homeSubstitution || ev.awaySubstitution || ev.substitution || '').trim();
      let playerIn = String(ev.playerIn || ev.inPlayerName || '').trim();
      let playerOut = String(ev.playerOut || ev.outPlayerName || '').trim();
      if (!playerIn && subText.includes('|')) {
        const parts = subText.split('|').map((s) => s.trim());
        playerIn = parts[0] || '';
        playerOut = parts[1] || '';
      } else if (!playerIn && subText.includes('->')) {
        const parts = subText.split('->').map((s) => s.trim());
        playerOut = parts[0] || '';
        playerIn = parts[1] || '';
      }
      const sideStr = String(ev.team || ev.teamSide || ev.side || '').toLowerCase();
      const isAway = Boolean(ev.awaySubstitution) || sideStr === 'away';
      normalized.push({
        id: String(ev.id || `sub-${idx}`),
        minute: minuteRaw ? `${minuteRaw}'` : '',
        minuteNum,
        type: 'substitution',
        teamSide: isAway ? 'away' : 'home',
        playerName: playerIn || subText || 'لاعب بديل',
        assistOrOutName: playerOut || undefined,
        detailAr: 'تبديل',
      });
      return;
    }

    // Goal or standard event
    const hasHomeScorer = Boolean(ev.homeScorer && String(ev.homeScorer).trim());
    const hasAwayScorer = Boolean(ev.awayScorer && String(ev.awayScorer).trim());
    let teamSide: 'home' | 'away' = 'home';
    if (hasAwayScorer) teamSide = 'away';
    else if (hasHomeScorer) teamSide = 'home';
    else {
      const sideStr = String(ev.teamSide || ev.side || ev.team || '').toLowerCase();
      const evTeamId = String(ev.teamId || '');
      const evTeamName = String(ev.teamName || '');
      if (sideStr === 'away') teamSide = 'away';
      else if (homeTeamId && evTeamId) teamSide = evTeamId === homeTeamId ? 'home' : 'away';
      else if (homeTeamName && evTeamName) teamSide = evTeamName.toLowerCase() === homeTeamName.toLowerCase() ? 'home' : 'away';
    }

    const playerName = String(
      ev.homeScorer || ev.awayScorer || ev.playerName || ev.scorer || 'لاعب'
    ).trim();
    const assistOrOutName = String(
      ev.homeAssist || ev.awayAssist || ev.assistName || ev.assist || ''
    ).trim() || undefined;

    let type: NormalizedMatchEvent['type'] = 'other';
    let detailAr = 'حدث';
    if (rawType.includes('goal') || rawType === 'score' || hasHomeScorer || hasAwayScorer) {
      if (rawInfo.includes('own') || ev.isOwnGoal) {
        type = 'own_goal';
        detailAr = 'هدف في مرماه';
      } else if (rawInfo.includes('pen') || ev.isPenalty) {
        type = 'penalty_goal';
        detailAr = 'هدف من ركلة جزاء';
      } else {
        type = 'goal';
        detailAr = 'هدف';
      }
    } else if (rawType.includes('miss') || rawInfo.includes('missed penalty')) {
      type = 'missed_penalty';
      detailAr = 'إهدار ركلة جزاء';
    } else if (rawType.includes('var')) {
      type = 'var';
      detailAr = 'تقنية الفيديو (VAR)';
    }

    normalized.push({
      id: String(ev.id || `ev-${idx}`),
      minute: minuteRaw ? `${minuteRaw}'` : '',
      minuteNum,
      type,
      teamSide,
      playerName,
      assistOrOutName,
      detailAr,
      scoreText: ev.score ? String(ev.score).replace(/\s+/g, '') : undefined,
    });
  });

  return normalized.sort((a, b) => a.minuteNum - b.minuteNum);
}

export function translatePositionAr(rawPos: string): string {
  const p = rawPos.toLowerCase().trim();
  if (p.includes('goal') || p === 'gk' || p === 'g') return 'حارس مرمى';
  if (p.includes('def') || p === 'd' || p === 'cb' || p === 'lb' || p === 'rb') return 'مدافع';
  if (p.includes('mid') || p === 'm' || p === 'cm' || p === 'dm' || p === 'am') return 'وسط';
  if (p.includes('for') || p.includes('att') || p.includes('strik') || p === 'f' || p === 'st' || p === 'fw') return 'مهاجم';
  return rawPos || 'لاعب';
}

function parseLineupPlayers(rawList: unknown): NormalizedLineupPlayer[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((p, idx) => {
      const playerObj = (p.player && typeof p.player === 'object' ? p.player : p) as Record<string, unknown>;
      return {
        id: String(p.playerId || playerObj.id || `p-${idx}`),
        name: String(p.lineupPlayer || p.playerName || playerObj.name || p.name || 'لاعب').trim(),
        number: String(p.lineupNumber ?? p.shirtNumber ?? p.number ?? playerObj.number ?? ''),
        positionAr: translatePositionAr(String(p.playerPosition || p.position || playerObj.position || p.pos || '')),
        isCaptain: Boolean(p.isCaptain || p.captain),
      };
    });
}

export function normalizeMatchLineups(
  rawBody: unknown,
  fallbackHomeFormation?: string,
  fallbackAwayFormation?: string
): {
  home: NormalizedTeamLineup;
  away: NormalizedTeamLineup;
} | null {
  const root =
    rawBody && typeof rawBody === 'object'
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : null;
  if (!root || typeof root !== 'object') return null;
  const obj = root as Record<string, unknown>;

  if (obj.hasLineups === false) return null;

  let homeBlock = (obj.home || obj.homeLineup || obj.homeTeam) as Record<string, unknown> | undefined;
  let awayBlock = (obj.away || obj.awayLineup || obj.awayTeam) as Record<string, unknown> | undefined;

  if (!homeBlock && Array.isArray(root) && root.length >= 2) {
    homeBlock = root[0] as Record<string, unknown>;
    awayBlock = root[1] as Record<string, unknown>;
  }
  if (!homeBlock && !awayBlock) return null;

  const extractCoachName = (rawCoach: unknown, fallback?: unknown): string => {
    if (Array.isArray(rawCoach) && rawCoach.length > 0) {
      const first = rawCoach[0] as Record<string, unknown>;
      return String(first?.lineupPlayer || first?.name || '').trim();
    }
    if (rawCoach && typeof rawCoach === 'object') {
      return String((rawCoach as Record<string, unknown>).name || '').trim();
    }
    if (typeof rawCoach === 'string') return rawCoach.trim();
    return String(fallback || '').trim();
  };

  const extractSide = (side?: Record<string, unknown>, topFormation?: unknown, fallbackFormation?: string): NormalizedTeamLineup => {
    if (!side) return { formation: fallbackFormation || '', coach: '', starting: [], substitutes: [] };
    return {
      formation: String(topFormation || side.formation || side.system || fallbackFormation || '').trim(),
      coach: extractCoachName(side.coach, side.coachName),
      starting: parseLineupPlayers(
        side.startingLineups ?? side.starting ?? side.startingXI ?? side.starters ?? side.lineup
      ),
      substitutes: parseLineupPlayers(side.substitutes ?? side.subs ?? side.bench),
    };
  };

  const home = extractSide(homeBlock, obj.homeFormation, fallbackHomeFormation);
  const away = extractSide(awayBlock, obj.awayFormation, fallbackAwayFormation);
  if (home.starting.length === 0 && away.starting.length === 0) return null;
  return { home, away };
}

function classifyZone(desc: string): {
  zoneLabelAr?: string;
  zoneType: NormalizedStandingRow['zoneType'];
} {
  const d = desc.toLowerCase();
  if (!d) return { zoneType: 'neutral' };
  if (d.includes('champions league')) return { zoneLabelAr: 'دوري أبطال أوروبا', zoneType: 'champions' };
  if (d.includes('europa league')) return { zoneLabelAr: 'الدوري الأوروبي', zoneType: 'europa' };
  if (d.includes('conference league')) return { zoneLabelAr: 'دوري المؤتمر', zoneType: 'conference' };
  if (d.includes('relegat')) return { zoneLabelAr: 'منطقة الهبوط', zoneType: 'relegation' };
  if (d.includes('promot')) return { zoneLabelAr: 'تأهل / صعود', zoneType: 'promotion' };
  if (d.includes('playoff') || d.includes('play-off')) return { zoneLabelAr: 'ملحق فاصل', zoneType: 'playoff' };
  return { zoneLabelAr: translateTermSync(desc), zoneType: 'neutral' };
}

export function normalizeStandings(rawBody: unknown): NormalizedStandingRow[] {
  const root =
    rawBody && typeof rawBody === 'object'
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : null;

  let list: unknown[] = [];
  if (Array.isArray(root)) {
    list = root;
  } else if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;
    if (Array.isArray(obj.standings)) list = obj.standings;
    else if (Array.isArray(obj.table)) list = obj.table;
    else if (Array.isArray(obj.rows)) list = obj.rows;
    else if (Array.isArray(obj.total)) list = obj.total;
  }

  const flattened: Record<string, unknown>[] = [];
  for (const item of list) {
    if (Array.isArray(item)) {
      for (const sub of item) {
        if (sub && typeof sub === 'object') flattened.push(sub as Record<string, unknown>);
      }
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      if (Array.isArray(obj.standings)) {
        for (const sub of obj.standings) {
          if (sub && typeof sub === 'object') flattened.push(sub as Record<string, unknown>);
        }
      } else {
        flattened.push(obj);
      }
    }
  }

  const rows = flattened.map((row, idx) => {
    const teamObj = (row.team && typeof row.team === 'object' ? row.team : {}) as Record<string, unknown>;
    const allObj = (row.all && typeof row.all === 'object' ? row.all : {}) as Record<string, unknown>;

    const goalsFor = toNum(
      row.overallLeagueGF ?? row.goalsFor ?? row.gf ?? row.goalsScored ?? allObj.goalsFor ?? 0
    );
    const goalsAgainst = toNum(
      row.overallLeagueGA ?? row.goalsAgainst ?? row.ga ?? row.goalsConceded ?? allObj.goalsAgainst ?? 0
    );
    const goalDiff =
      row.goalDifference !== undefined || row.gd !== undefined || row.goalDiff !== undefined
        ? toNum(row.goalDifference ?? row.gd ?? row.goalDiff, goalsFor - goalsAgainst)
        : goalsFor - goalsAgainst;

    const zoneDesc = String(
      row.overallPromotion || row.description || row.zone || row.promotion || row.status || ''
    );
    const { zoneLabelAr, zoneType } = classifyZone(zoneDesc);

    const rawStage = String(row.leagueRound || row.group || row.stageName || row.stage || '').trim();
    const groupName = rawStage && rawStage.toLowerCase() !== 'current' ? rawStage : undefined;

    return {
      rank: toNum(row.overallLeaguePosition ?? row.position ?? row.rank ?? row.leaguePosition, idx + 1),
      teamId: String(row.teamId || teamObj.id || ''),
      teamName: String(row.teamName || teamObj.name || 'فريق'),
      teamLogo: String(row.teamLogo || row.teamBadge || teamObj.logo || teamObj.badge || ''),
      played: toNum(row.overallLeaguePlayed ?? row.played ?? row.matchesPlayed ?? allObj.played ?? 0),
      won: toNum(row.overallLeagueW ?? row.won ?? row.wins ?? allObj.win ?? 0),
      drawn: toNum(row.overallLeagueD ?? row.drawn ?? row.draws ?? allObj.draw ?? 0),
      lost: toNum(row.overallLeagueL ?? row.lost ?? row.losses ?? allObj.lose ?? 0),
      goalsFor,
      goalsAgainst,
      goalDiff,
      points: toNum(row.overallLeaguePTS ?? row.points ?? row.pts ?? 0),
      form: parseFormSequence(row.form ?? row.recentForm),
      zoneLabelAr,
      zoneType,
      groupName,
    };
  });

  return rows.sort((a, b) => a.rank - b.rank || b.points - a.points || b.goalDiff - a.goalDiff);
}

export function normalizeTopScorers(rawBody: unknown): NormalizedTopScorer[] {
  const root =
    rawBody && typeof rawBody === 'object'
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : null;

  let list: unknown[] = [];
  if (Array.isArray(root)) list = root;
  else if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;
    if (Array.isArray(obj.scorers)) list = obj.scorers;
    else if (Array.isArray(obj.topScorers)) list = obj.topScorers;
    else if (Array.isArray(obj.players)) list = obj.players;
  }

  return list
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((item, idx) => {
      const playerObj = (item.player && typeof item.player === 'object' ? item.player : {}) as Record<string, unknown>;
      const teamObj = (item.team && typeof item.team === 'object' ? item.team : {}) as Record<string, unknown>;
      return {
        rank: toNum(item.playerPlace ?? item.rank ?? item.position, idx + 1),
        playerId: String(item.playerId || playerObj.id || item.playerKey || `scorer-${idx}`),
        playerName: String(item.playerName || playerObj.name || item.name || 'لاعب'),
        playerPhoto: String(item.playerPhoto || playerObj.photo || playerObj.image || item.photo || ''),
        teamId: String(item.teamId || teamObj.id || ''),
        teamName: String(item.teamName || teamObj.name || ''),
        teamLogo: String(item.teamLogo || item.teamBadge || teamObj.logo || teamObj.badge || ''),
        goals: toNum(item.goals ?? item.goalsScored ?? item.value ?? 0),
        assists: toNum(item.assists ?? 0),
        penalties: item.penaltyGoals !== undefined
          ? toNum(item.penaltyGoals)
          : item.penalties !== undefined
          ? toNum(item.penalties)
          : undefined,
        appearances: toNum(item.appearances ?? item.matchesPlayed ?? item.games ?? 0),
      };
    });
}

export function normalizeTeamStatistics(rawBody: unknown): NormalizedTeamStats | null {
  const root =
    rawBody && typeof rawBody === 'object'
      ? ((rawBody as Record<string, unknown>).data ?? rawBody)
      : null;
  if (!root || typeof root !== 'object') return null;
  const obj = root as Record<string, unknown>;

  // GoalAPI shape: { overall: { played, wins, draws, losses, goalsFor, goalsAgainst, winPercentage, avgGoalsScored, avgGoalsConceded }, home: { wins }, away: { wins }, form: "WWWLW" }
  const overall = (obj.overall && typeof obj.overall === 'object' ? obj.overall : {}) as Record<string, unknown>;
  const homeBlock = (obj.home && typeof obj.home === 'object' ? obj.home : {}) as Record<string, unknown>;
  const awayBlock = (obj.away && typeof obj.away === 'object' ? obj.away : {}) as Record<string, unknown>;

  if (Object.keys(overall).length > 0) {
    const played = toNum(overall.played ?? obj.totalMatches ?? 0);
    const wins = toNum(overall.wins ?? 0);
    const draws = toNum(overall.draws ?? 0);
    const losses = toNum(overall.losses ?? 0);
    const goalsFor = toNum(overall.goalsFor ?? 0);
    const goalsAgainst = toNum(overall.goalsAgainst ?? 0);

    // Derive clean sheets count from recentFixtures if available
    let cleanSheets = toNum(overall.cleanSheets ?? obj.cleanSheets ?? 0);
    if (cleanSheets === 0 && Array.isArray(obj.recentFixtures)) {
      for (const rf of obj.recentFixtures) {
        if (!rf || typeof rf !== 'object') continue;
        const rfo = rf as Record<string, unknown>;
        const scoreParts = String(rfo.score || '').split('-').map((s) => Number(s.trim()));
        if (scoreParts.length === 2 && !Number.isNaN(scoreParts[0]) && !Number.isNaN(scoreParts[1])) {
          const conceded = rfo.isHome ? scoreParts[1] : scoreParts[0];
          if (conceded === 0) cleanSheets += 1;
        }
      }
    }

    return {
      played: played || wins + draws + losses,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      cleanSheets,
      homeWins: homeBlock.wins !== undefined ? toNum(homeBlock.wins) : undefined,
      awayWins: awayBlock.wins !== undefined ? toNum(awayBlock.wins) : undefined,
      winPercentage: overall.winPercentage !== undefined ? toNum(overall.winPercentage) : undefined,
      avgGoalsScored: overall.avgGoalsScored !== undefined ? toNum(overall.avgGoalsScored) : undefined,
      avgGoalsConceded: overall.avgGoalsConceded !== undefined ? toNum(overall.avgGoalsConceded) : undefined,
      form: parseFormSequence(obj.form),
    };
  }

  return null;
}

export function normalizeSquadPlayers(rawList: unknown): NormalizedSquadPlayer[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((p, idx) => ({
      id: String(p.id || p.playerId || `sq-${idx}`),
      name: String(p.name || p.playerName || 'لاعب'),
      number: String(p.shirtNumber ?? p.number ?? ''),
      positionAr: translatePositionAr(String(p.position || p.type || '')),
      nationality: String(p.country || p.nationality || ''),
      photo: String(p.photo || p.image || ''),
    }));
}
