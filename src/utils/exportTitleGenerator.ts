import {
  isStandingsTemplate,
  isTopScorersTemplate,
  MatchItem,
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';
import { getDesignNumber, TEMPLATE_DEFINITIONS } from '../data/defaults';
import { getTemplateLabel } from '../i18n';
import { isLineupOfficial, isLineupTemplate } from '../data/lineupFormations';
import { formatVenueArabic } from './arabicVenueNames';
import { getTimezonePreset } from '../timezone';
import { resolveFocusTeam, resolveMatchOutcome } from './teamResultsUtils';

export type FacebookPostStyleId = 'facebook-pro' | 'viral-short' | 'official-news';

export interface FacebookPostVariant {
  id: FacebookPostStyleId;
  labelAr: string;
  labelFr: string;
  title: string;
  caption: string;
}

export interface GeneratedExportMeta {
  designNumber: number;
  designLabel: string;
  filenameBase: string;
  pngFilename: string;
  reelFilename: string;
  postTitle: string;
  postCaption: string;
  variants: FacebookPostVariant[];
}

const SINGLE_MATCH_TEMPLATES = new Set<ThemeTemplateId>([
  'matchday-hero',
  'purple-gold-matchday',
  'neon-matchday-frame',
  'gold-vs-matchcard',
  'emerald-dual-time',
]);

const NUMBER_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣'];
const RANK_EMOJIS = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];

const GENERIC_TOURNAMENT_PATTERNS = [
  /^مباريات اليوم$/i,
  /^أهم مباريات اليوم$/i,
  /^أبرز مباريات اليوم$/i,
  /^جدول مباريات اليوم$/i,
  /^جدول المباريات$/i,
  /^نتائج مباريات اليوم$/i,
  /^نتائج اليوم$/i,
  /^مباريات الغد$/i,
  /^مباريات الأمس$/i,
  /^مباريات قادمة$/i,
  /^المباريات القادمة$/i,
  /^matchs? du jour$/i,
  /^programme du jour$/i,
  /^r[eé]sultats? du jour$/i,
];

function cleanText(val?: string | null): string {
  return String(val || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompareKey(val?: string | null): string {
  return cleanText(val)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

function isGenericTournamentTitle(val?: string | null): boolean {
  const cleaned = cleanText(val);
  if (!cleaned) return true;
  return GENERIC_TOURNAMENT_PATTERNS.some((re) => re.test(cleaned));
}

function toLatinDigits(str: string): string {
  return str.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

function sanitizeFilenamePart(raw: string): string {
  return toLatinDigits(raw)
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[^\p{L}\p{N}\s._-]+/gu, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '');
}

function makeHashtag(raw?: string | null): string {
  const cleaned = cleanText(raw)
    .replace(/[^\p{L}\p{N}\s]+/gu, '')
    .replace(/\s+/g, '_');
  if (!cleaned || cleaned.length < 2) return '';
  return `#${cleaned}`;
}

function uniqueHashtags(items: Array<string | undefined | null>, max = 8): string {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const item of items) {
    const tag = makeHashtag(item);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= max) break;
  }
  return tags.join(' ');
}

function formatMatchChannel(m: MatchItem): string {
  const b = cleanText(m.broadcaster);
  const c = cleanText(m.channelNumber);
  if (!b && !c) return '';
  if (b && c) {
    if (b.toLowerCase().includes(c.toLowerCase())) return b;
    return `${b} ${c}`;
  }
  return b || c;
}

function resolveTimezoneLabel(config: PosterConfig, isFr: boolean): string {
  const note = cleanText(config.timezoneNote);
  if (note) return note;
  if (config.timezoneId) {
    const preset = getTimezonePreset(config.timezoneId);
    return isFr ? preset.noteFr : preset.noteAr;
  }
  return '';
}

function hasValidScore(m?: MatchItem | null): boolean {
  return Boolean(
    m && typeof m.homeScore === 'number' && typeof m.awayScore === 'number'
  );
}

function isMatchFinished(m: MatchItem): boolean {
  if (m.status === 'FINISHED') return true;
  if (m.status === 'LIVE' || m.status === 'POSTPONED') return false;
  return hasValidScore(m);
}

function isMatchLive(m: MatchItem): boolean {
  return m.status === 'LIVE';
}

function getVisibleMatchLimit(tpl: ThemeTemplateId): number {
  if (SINGLE_MATCH_TEMPLATES.has(tpl)) return 1;
  if (tpl === 'cyan-split-matchday') return 3;
  if (tpl === 'afcon-emerald') return 4;
  if (tpl === 'team-results-pro') return 6;
  return 6;
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractMatchDateKey(m: MatchItem): {
  ymd: string | null;
  label: string;
} {
  const rawIso = cleanText(m.kickoffIso);
  if (rawIso) {
    const dt = new Date(rawIso);
    if (!Number.isNaN(dt.getTime())) {
      return { ymd: toLocalYmd(dt), label: cleanText(m.matchDate) };
    }
  }
  return { ymd: null, label: cleanText(m.matchDate) };
}

type DayRelation = 'today' | 'tomorrow' | 'yesterday' | 'future-single' | 'past-single' | 'multi-date' | 'unknown';

interface SelectedMatchesContext {
  visible: MatchItem[];
  finishedCount: number;
  liveCount: number;
  upcomingCount: number;
  allFinished: boolean;
  allUpcoming: boolean;
  hasLive: boolean;
  singleLeagueName: string;
  isMultiLeague: boolean;
  sharedTeamName: string | null;
  sharedTeamId?: string;
  isSamePairDouble: boolean;
  dayRelation: DayRelation;
  singleDateLabel: string;
}

function analyzeSelectedMatches(
  visible: MatchItem[],
  config: PosterConfig
): SelectedMatchesContext {
  let finishedCount = 0;
  let liveCount = 0;
  let upcomingCount = 0;

  const leagueMap = new Map<string, string>();
  const dateKeys = new Set<string>();
  const ymdSet = new Set<string>();
  const rawDateLabels: string[] = [];

  for (const m of visible) {
    if (isMatchLive(m)) liveCount++;
    else if (isMatchFinished(m)) finishedCount++;
    else upcomingCount++;

    const lg = cleanText(m.leagueName);
    if (lg && !isGenericTournamentTitle(lg)) {
      const k = normalizeCompareKey(lg);
      if (!leagueMap.has(k)) leagueMap.set(k, lg);
    }

    const { ymd, label } = extractMatchDateKey(m);
    if (ymd) {
      ymdSet.add(ymd);
      dateKeys.add(ymd);
    } else if (label) {
      dateKeys.add(normalizeCompareKey(label));
    }
    if (label) rawDateLabels.push(label);
  }

  // Resolve league: explicit per-match leagues take priority over tournamentTitle
  let singleLeagueName = '';
  let isMultiLeague = false;
  if (leagueMap.size === 1) {
    singleLeagueName = Array.from(leagueMap.values())[0];
  } else if (leagueMap.size > 1) {
    isMultiLeague = true;
  } else {
    const t = cleanText(config.tournamentTitle);
    if (t && !isGenericTournamentTitle(t)) {
      singleLeagueName = t;
    }
  }

  // Detect 2 matches between the exact same pair of teams (e.g. Round 3 & Round 4 / Home & Away)
  const isSamePairDouble =
    visible.length === 2 &&
    ((normalizeCompareKey(visible[0].homeTeam) ===
      normalizeCompareKey(visible[1].awayTeam) &&
      normalizeCompareKey(visible[0].awayTeam) ===
        normalizeCompareKey(visible[1].homeTeam)) ||
      (normalizeCompareKey(visible[0].homeTeam) ===
        normalizeCompareKey(visible[1].homeTeam) &&
        normalizeCompareKey(visible[0].awayTeam) ===
          normalizeCompareKey(visible[1].awayTeam)));

  // Detect if all (or almost all) selected matches belong to ONE specific team (e.g. Raja Casablanca's upcoming/past matches)
  let sharedTeamName: string | null = null;
  let sharedTeamId: string | undefined;

  if (visible.length >= 2 && !isSamePairDouble) {
    const teamFreq = new Map<
      string,
      { name: string; id?: string; count: number }
    >();
    for (const m of visible) {
      const seenInMatch = new Set<string>();
      const sides = [
        { name: cleanText(m.homeTeam), id: m.homeTeamId },
        { name: cleanText(m.awayTeam), id: m.awayTeamId },
      ];
      for (const s of sides) {
        const key = normalizeCompareKey(s.name);
        if (!key || seenInMatch.has(key)) continue;
        seenInMatch.add(key);
        const prev = teamFreq.get(key);
        teamFreq.set(key, {
          name: prev?.name || s.name,
          id: prev?.id || s.id,
          count: (prev?.count || 0) + 1,
        });
      }
    }

    let best: { name: string; id?: string; count: number } | null = null;
    for (const entry of teamFreq.values()) {
      if (!best || entry.count > best.count) best = entry;
    }
    if (best && best.count === visible.length) {
      sharedTeamName = best.name;
      sharedTeamId = best.id;
    } else if (
      config.focusTeam?.name &&
      best &&
      normalizeCompareKey(best.name) === normalizeCompareKey(config.focusTeam.name) &&
      best.count >= Math.ceil(visible.length * 0.75)
    ) {
      sharedTeamName = cleanText(config.focusTeam.name);
      sharedTeamId = config.focusTeam.id || best.id;
    }
  }

  // Detect day relation (today / tomorrow / yesterday / multi-date / specific date)
  const now = new Date();
  const todayYmd = toLocalYmd(now);
  const tomorrowDate = new Date(now);
  tomorrowDate.setDate(now.getDate() + 1);
  const tomorrowYmd = toLocalYmd(tomorrowDate);
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const yesterdayYmd = toLocalYmd(yesterdayDate);

  const dateHeading = cleanText(config.dateHeading);
  const singleDateLabel =
    (dateKeys.size === 1 ? rawDateLabels[0] : '') || dateHeading;

  let dayRelation: DayRelation = 'unknown';
  if (dateKeys.size > 1) {
    dayRelation = 'multi-date';
  } else if (ymdSet.size === 1) {
    const onlyYmd = Array.from(ymdSet)[0];
    if (onlyYmd === todayYmd) dayRelation = 'today';
    else if (onlyYmd === tomorrowYmd) dayRelation = 'tomorrow';
    else if (onlyYmd === yesterdayYmd) dayRelation = 'yesterday';
    else if (onlyYmd > todayYmd) dayRelation = 'future-single';
    else dayRelation = 'past-single';
  } else {
    const hint = `${dateHeading} ${cleanText(config.kickerTitle)} ${rawDateLabels[0] || ''}`;
    if (/اليوم|aujourd'hui|today/i.test(hint)) dayRelation = 'today';
    else if (/غد[اً]?|demain|tomorrow/i.test(hint)) dayRelation = 'tomorrow';
    else if (/أمس|الأمس|hier|yesterday/i.test(hint)) dayRelation = 'yesterday';
  }

  return {
    visible,
    finishedCount,
    liveCount,
    upcomingCount,
    allFinished: visible.length > 0 && finishedCount === visible.length,
    allUpcoming: visible.length > 0 && upcomingCount === visible.length,
    hasLive: liveCount > 0,
    singleLeagueName,
    isMultiLeague,
    sharedTeamName,
    sharedTeamId,
    isSamePairDouble,
    dayRelation,
    singleDateLabel,
  };
}

function getDayWordAr(rel: DayRelation, fallback = 'اليوم'): string {
  if (rel === 'today') return 'اليوم';
  if (rel === 'tomorrow') return 'غداً';
  if (rel === 'yesterday') return 'أمس';
  return fallback;
}

function getDayWordFr(rel: DayRelation, fallback = 'du jour'): string {
  if (rel === 'today') return 'du jour';
  if (rel === 'tomorrow') return 'de demain';
  if (rel === 'yesterday') return "d'hier";
  return fallback;
}

function joinBlocks(blocks: Array<string | undefined | null>): string {
  return blocks
    .map((b) => (b || '').trim())
    .filter(Boolean)
    .join('\n\n');
}

function buildVariants(params: {
  proTitle: string;
  proBody: string;
  proCta: string;
  shortTitle: string;
  shortBody: string;
  shortCta: string;
  newsTitle: string;
  newsBody: string;
  tags: string;
}): FacebookPostVariant[] {
  return [
    {
      id: 'facebook-pro',
      labelAr: 'احترافي فيسبوك',
      labelFr: 'Facebook Pro',
      title: params.proTitle,
      caption: joinBlocks([params.proTitle, params.proBody, params.proCta, params.tags]),
    },
    {
      id: 'viral-short',
      labelAr: 'حماسي قصير',
      labelFr: 'Court & Viral',
      title: params.shortTitle,
      caption: joinBlocks([params.shortTitle, params.shortBody, params.shortCta, params.tags]),
    },
    {
      id: 'official-news',
      labelAr: 'إخباري رسمي',
      labelFr: 'Officiel / Média',
      title: params.newsTitle,
      caption: joinBlocks([params.newsTitle, params.newsBody, params.tags]),
    },
  ];
}

export function generateAutoExportMeta(
  config: PosterConfig,
  reelExt = 'mp4'
): GeneratedExportMeta {
  const isFr = config.lang === 'fr';
  const tpl = config.template;
  const designNumber = getDesignNumber(tpl);
  const def = TEMPLATE_DEFINITIONS.find((t) => t.id === tpl);
  const designLabel = def
    ? getTemplateLabel(tpl, def.nameAr, def.subtitleAr, isFr ? 'fr' : 'ar').name
    : isFr
    ? `Design ${designNumber}`
    : `تصميم ${designNumber}`;
  const aspectSlug = config.aspect.replace(':', 'x');
  const designTag = isFr ? `D${designNumber}` : `تصميم_${designNumber}`;
  const tournament = cleanText(config.tournamentTitle);
  const round = cleanText(config.roundHeading);
  const dateHeading = cleanText(config.dateHeading);
  const tzLabel = resolveTimezoneLabel(config, isFr);
  const brand = cleanText(config.brandName || config.socialHandle);
  const matches = config.matches || [];

  let fileCore = '';
  let variants: FacebookPostVariant[] = [];
  const hashtagSeeds: Array<string | undefined | null> = [];

  // =========================================================================
  // 1. FULL-TIME RESULT FRAME
  // =========================================================================
  if (tpl === 'fulltime-result-frame') {
    const ft = config.fulltimeResult;
    const home = cleanText(ft?.homeTeamName || matches[0]?.homeTeam) || (isFr ? 'Domicile' : 'الفريق 1');
    const away = cleanText(ft?.awayTeamName || matches[0]?.awayTeam) || (isFr ? 'Extérieur' : 'الفريق 2');
    const hScoreStr = cleanText(ft?.homeScore) || String(matches[0]?.homeScore ?? '0');
    const aScoreStr = cleanText(ft?.awayScore) || String(matches[0]?.awayScore ?? '0');
    const hNum = Number.parseInt(toLatinDigits(hScoreStr), 10);
    const aNum = Number.parseInt(toLatinDigits(aScoreStr), 10);
    const comp = cleanText(ft?.competitionLabel || (!isGenericTournamentTitle(tournament) ? tournament : ''));

    fileCore = `${isFr ? 'Resultat' : 'نتيجة_مباراة'}_${home}_${hScoreStr}-${aScoreStr}_${away}`;
    hashtagSeeds.push(comp, home, away, isFr ? 'ScoreFinal' : 'نهاية_المباراة', isFr ? 'Football' : 'كرة_القدم');

    const winnerName =
      !Number.isNaN(hNum) && !Number.isNaN(aNum)
        ? hNum > aNum
          ? home
          : aNum > hNum
          ? away
          : null
        : null;
    const loserName = winnerName === home ? away : winnerName === away ? home : null;

    const proTitle = winnerName
      ? isFr
        ? `🏁 FIN DU MATCH | ${winnerName} bat ${loserName} (${hScoreStr} - ${aScoreStr})${comp ? ` en ${comp}` : ''} ! 🔥⚽`
        : `🏁 نهاية المباراة | ${winnerName} يفوز على ${loserName} بنتيجة (${hScoreStr} - ${aScoreStr})${comp ? ` في ${comp}` : ''}! 🔥⚽`
      : isFr
      ? `🏁 FIN DU MATCH | Match nul (${hScoreStr} - ${aScoreStr}) entre ${home} et ${away}${comp ? ` en ${comp}` : ''} ⚖️⚽`
      : `🏁 نهاية المباراة | التعادل (${hScoreStr} - ${aScoreStr}) يحسم مواجهة ${home} و${away}${comp ? ` في ${comp}` : ''} ⚖️⚽`;

    const shortTitle = isFr
      ? `🏁 ${home} ${hScoreStr} - ${aScoreStr} ${away}${comp ? ` | ${comp}` : ''} 🔥`
      : `🏁 نتيجة مباراة ${home} (${hScoreStr} - ${aScoreStr}) ${away}${comp ? ` | ${comp}` : ''} 🔥`;

    const newsTitle = isFr
      ? `Résultat final : ${home} ${hScoreStr} - ${aScoreStr} ${away}${comp ? ` — ${comp}` : ''}`
      : `نتيجة مباراة ${home} أمام ${away} (${hScoreStr} - ${aScoreStr})${comp ? ` — ${comp}` : ''}`;

    const homeGoals = (ft?.homeScorers || [])
      .filter((s) => cleanText(s.playerName))
      .map((s) => `${cleanText(s.playerName)} ${cleanText(s.minute)}`.trim());
    const awayGoals = (ft?.awayScorers || [])
      .filter((s) => cleanText(s.playerName))
      .map((s) => `${cleanText(s.playerName)} ${cleanText(s.minute)}`.trim());

    const details: string[] = [];
    if (comp) details.push(`🏆 ${isFr ? 'Compétition' : 'البطولة'}: ${comp}`);
    if (homeGoals.length > 0) details.push(`⚽ ${home}: ${homeGoals.join(' • ')}`);
    if (awayGoals.length > 0) details.push(`⚽ ${away}: ${awayGoals.join(' • ')}`);

    const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
    variants = buildVariants({
      proTitle,
      proBody: details.join('\n'),
      proCta: isFr
        ? '👇 Quelle est votre note pour ce match et qui a été l’homme du match selon vous ? 💬🌟'
        : '👇 ما تقييمكم لأداء الفريقين ومن كان نجم المباراة برأيكم؟ شاركونا في التعليقات! 💬🌟',
      shortTitle,
      shortBody: winnerName
        ? isFr
          ? `${winnerName} décroche une victoire importante${comp ? ` en ${comp}` : ''} ! 💪`
          : `فوز مهم يحققه ${winnerName}${comp ? ` في ${comp}` : ''}! 💪⚽`
        : isFr
        ? `Un point pour chaque équipe au terme d'un duel disputé.`
        : `تقاسم النقاط في مواجهة قوية بين ${home} و${away}.`,
      shortCta: isFr ? '👇 Votre homme du match ? 💬' : '👇 من يستحق لقب رجل المباراة؟ 💬🔥',
      newsTitle,
      newsBody: details.join('\n'),
      tags,
    });
  }

  // =========================================================================
  // 2. LINEUP TEMPLATES (EXPECTED / OFFICIAL BLUE / UCL NAVY)
  // =========================================================================
  else if (isLineupTemplate(tpl)) {
    const lu = config.expectedLineup;
    const isOfficial = isLineupOfficial(lu);
    const team =
      cleanText(lu?.teamName || config.focusTeam?.name || matches[0]?.homeTeam) ||
      (isFr ? 'Équipe' : 'الفريق');
    const opp = cleanText(lu?.opponentName || matches[0]?.awayTeam);
    const formation = cleanText(lu?.formation);
    const coach = cleanText(lu?.coachName);
    const matchMeta = cleanText(lu?.matchMeta);
    const kickoff = cleanText(lu?.kickoffTime);
    const comp = !isGenericTournamentTitle(tournament) ? tournament : '';
    const starters = (lu?.players || [])
      .map((p) => cleanText(p.name))
      .filter(Boolean);

    const prefixAr = isOfficial ? 'التشكيلة الرسمية' : 'التشكيلة المتوقعة';
    const prefixFr = isOfficial ? 'Composition officielle' : 'Composition probable';

    fileCore = opp
      ? `${isFr ? prefixFr : prefixAr}_${team}_${isFr ? 'vs' : 'ضد'}_${opp}`
      : `${isFr ? prefixFr : prefixAr}_${team}`;
    hashtagSeeds.push(comp, team, opp, isFr ? 'Compo' : isOfficial ? 'التشكيلة_الرسمية' : 'التشكيلة_المتوقعة', isFr ? 'Football' : 'كرة_القدم');

    const proTitle = isFr
      ? `${isOfficial ? '🚨 OFFICIEL' : '📋 PROBABLE'} | ${prefixFr} de ${team}${opp ? ` face à ${opp}` : ''}${comp ? ` (${comp})` : ''} ⚽🔥`
      : `${isOfficial ? '🚨 رسمياً' : '📋 متوقع'} | ${prefixAr} لفريق ${team}${opp ? ` أمام ${opp}` : ''}${comp ? ` في ${comp}` : ''} ⚽🔥`;

    const shortTitle = isFr
      ? `📋 ${prefixFr} : ${team}${opp ? ` 🆚 ${opp}` : ''}${formation ? ` (${formation})` : ''}`
      : `📋 ${prefixAr} لـ ${team}${opp ? ` 🆚 ${opp}` : ''}${formation ? ` (${formation})` : ''}`;

    const newsTitle = isFr
      ? `${prefixFr} de ${team}${opp ? ` contre ${opp}` : ''}${comp ? ` — ${comp}` : ''}`
      : `${prefixAr} لفريق ${team}${opp ? ` ضد ${opp}` : ''}${comp ? ` — ${comp}` : ''}`;

    const lines: string[] = [];
    if (comp) lines.push(`🏆 ${isFr ? 'Compétition' : 'البطولة'}: ${comp}`);
    if (formation) lines.push(`📐 ${isFr ? 'Système tactique' : 'الرسم التكتيكي'}: ${formation}`);
    if (coach && lu?.showCoach !== false) {
      lines.push(`👔 ${isFr ? 'Entraîneur' : 'المدرب'}: ${coach}`);
    }
    if (matchMeta || kickoff) {
      lines.push(`⏰ ${[matchMeta, kickoff].filter(Boolean).join(' • ')}`);
    }
    if (starters.length >= 6) {
      lines.push(
        `\n👥 ${isFr ? 'Les 11 titulaires' : 'التشكيلة الأساسية'}:\n${starters.join(' • ')}`
      );
    }

    const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
    variants = buildVariants({
      proTitle,
      proBody: lines.join('\n'),
      proCta: isFr
        ? '👇 Que pensez-vous de ce XI de départ ? Un joueur méritait-il sa place ? 💬⚽'
        : '👇 ما رأيكم في اختيارات المدرب؟ هل يستحق لاعب آخر التواجد أساسياً؟ 💬⚽',
      shortTitle,
      shortBody: [
        coach && lu?.showCoach !== false ? `👔 ${coach}` : '',
        kickoff ? `⏰ ${kickoff}${tzLabel ? ` (${tzLabel})` : ''}` : '',
      ]
        .filter(Boolean)
        .join(' • '),
      shortCta: isFr ? '👇 Votre avis sur ce XI ? 💬' : '👇 راضون عن هذه التشكيلة؟ 💬🔥',
      newsTitle,
      newsBody: lines.join('\n'),
      tags,
    });
  }

  // =========================================================================
  // 3. LEAGUE STANDINGS
  // =========================================================================
  else if (isStandingsTemplate(tpl)) {
    const titleBase =
      cleanText(config.standingsTitle) ||
      (!isGenericTournamentTitle(tournament) ? tournament : '') ||
      (isFr ? 'Classement' : 'الدوري');
    const group = cleanText(config.standingsGroup);
    const rows = config.standings || [];
    const leader = rows[0];
    const runnerUp = rows[1];
    const gap =
      leader && runnerUp ? Math.max(0, leader.points - runnerUp.points) : null;

    fileCore = `${isFr ? 'Classement' : 'جدول_ترتيب'}_${titleBase}${group ? `_${group}` : ''}`;
    hashtagSeeds.push(
      titleBase,
      leader?.teamName,
      runnerUp?.teamName,
      isFr ? 'Classement' : 'جدول_الترتيب',
      isFr ? 'Football' : 'كرة_القدم'
    );

    const proTitle = leader
      ? isFr
        ? `🏆 Classement de ${titleBase}${group ? ` (${group})` : ''} | ${cleanText(leader.teamName)} en tête avec ${leader.points} pts ! 🔥📊`
        : `🏆 جدول ترتيب ${titleBase}${group ? ` (${group})` : ''} | ${cleanText(leader.teamName)} في الصدارة بـ ${leader.points} نقطة! 🔥📊`
      : isFr
      ? `🏆 Classement de ${titleBase}${group ? ` (${group})` : ''} 📊`
      : `🏆 جدول ترتيب ${titleBase}${group ? ` (${group})` : ''} 📊`;

    const shortTitle = leader
      ? isFr
        ? `📊 ${titleBase} : ${cleanText(leader.teamName)} leader (${leader.points} pts)${gap !== null && gap > 0 ? ` • +${gap} pts` : ''} 🔥`
        : `📊 ترتيب ${titleBase}: ${cleanText(leader.teamName)} متصدر (${leader.points} ن)${gap !== null && gap > 0 ? ` بفارق ${gap} نقاط` : ''} 🔥`
      : proTitle;

    const newsTitle = isFr
      ? `Classement mis à jour : ${titleBase}${group ? ` (${group})` : ''}${round ? ` — ${round}` : ''}`
      : `جدول ترتيب ${titleBase}${group ? ` (${group})` : ''}${round ? ` — ${round}` : ''}`;

    const topLines: string[] = [];
    if (round) topLines.push(`📌 ${round}`);
    if (rows.length > 0) {
      topLines.push(isFr ? '🔝 Le Top 5 :' : '🔝 صراع المقدمة:');
      rows.slice(0, 5).forEach((row, idx) => {
        const badge = RANK_EMOJIS[idx] || `${row.rank}.`;
        topLines.push(
          `${badge} ${cleanText(row.teamName)} — ${row.points} ${isFr ? 'pts' : 'نقطة'} (${row.played} ${isFr ? 'MJ' : 'لعب'})`
        );
      });
    }

    const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
    variants = buildVariants({
      proTitle,
      proBody: topLines.join('\n'),
      proCta: leader
        ? isFr
          ? `👇 ${cleanText(leader.teamName)} gardera-t-il la tête jusqu'au bout ? Vos pronostics ! 💬🏆`
          : `👇 هل يحافظ ${cleanText(leader.teamName)} على الصدارة أم نشهد تغييراً في الجولات القادمة؟ 💬🏆`
        : isFr
        ? '👇 Qui sera champion cette saison ? 💬🏆'
        : '👇 من سيتوج باللقب هذا الموسم برأيكم؟ 💬🏆',
      shortTitle,
      shortBody: rows
        .slice(0, 3)
        .map(
          (r, i) =>
            `${RANK_EMOJIS[i]} ${cleanText(r.teamName)} (${r.points} ${isFr ? 'pts' : 'ن'})`
        )
        .join(' | '),
      shortCta: isFr ? '👇 Votre favori pour le titre ? 🏆💬' : '👇 توقعكم للبطل في التعليقات! 🏆💬',
      newsTitle,
      newsBody: topLines.join('\n'),
      tags,
    });
  }

  // =========================================================================
  // 4. TOP SCORERS
  // =========================================================================
  else if (isTopScorersTemplate(tpl)) {
    const titleBase =
      cleanText(config.topScorersTitle) ||
      (!isGenericTournamentTitle(tournament) ? tournament : '') ||
      (isFr ? 'Meilleurs buteurs' : 'الهدافين');
    const scorers = config.topScorers || [];
    const top1 = scorers[0];

    fileCore = `${isFr ? 'Buteurs' : 'ترتيب_هدافي'}_${titleBase}`;
    hashtagSeeds.push(
      titleBase,
      top1?.playerName,
      top1?.teamName,
      isFr ? 'Buteurs' : 'ترتيب_الهدافين',
      isFr ? 'Football' : 'كرة_القدم'
    );

    const proTitle = top1
      ? isFr
        ? `⚽ Meilleurs buteurs de ${titleBase} | ${cleanText(top1.playerName)} en tête avec ${top1.goals} buts ! 👑🔥`
        : `⚽ ترتيب هدافي ${titleBase} | ${cleanText(top1.playerName)} يتصدر بـ ${top1.goals} هدفاً! 👑🔥`
      : isFr
      ? `⚽ Classement des buteurs de ${titleBase} 🔥`
      : `⚽ ترتيب هدافي ${titleBase} 🔥`;

    const shortTitle = top1
      ? isFr
        ? `👑 ${cleanText(top1.playerName)} meilleur buteur (${top1.goals} buts) — ${titleBase} ⚽`
        : `👑 ${cleanText(top1.playerName)} يتصدر هدافي ${titleBase} (${top1.goals} هدفاً) ⚽`
      : proTitle;

    const newsTitle = isFr
      ? `Classement des meilleurs buteurs : ${titleBase}`
      : `قائمة هدافي ${titleBase}`;

    const lines = scorers.slice(0, 5).map((sc, idx) => {
      const badge = RANK_EMOJIS[idx] || `${sc.rank}.`;
      const assistsPart =
        config.topScorersShowAssists && sc.assists > 0
          ? ` • ${sc.assists} ${isFr ? 'PD' : 'تمريرة'}`
          : '';
      return `${badge} ${cleanText(sc.playerName)} (${cleanText(sc.teamName)}) — ${sc.goals} ${isFr ? 'buts' : 'هدف'}${assistsPart}`;
    });

    const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
    variants = buildVariants({
      proTitle,
      proBody: lines.join('\n'),
      proCta: isFr
        ? `👇 Qui terminera meilleur buteur de ${titleBase} cette saison ? 💬⚽`
        : `👇 من سيتوج بلقب هداف ${titleBase} هذا الموسم برأيكم؟ 💬⚽`,
      shortTitle,
      shortBody: scorers
        .slice(0, 3)
        .map((sc, i) => `${RANK_EMOJIS[i]} ${cleanText(sc.playerName)} (${sc.goals})`)
        .join(' • '),
      shortCta: isFr ? '👇 Qui finira Soulier d’or ? 👑💬' : '👇 من يحسم صراع الهدافين؟ 👑💬',
      newsTitle,
      newsBody: lines.join('\n'),
      tags,
    });
  }

  // =========================================================================
  // 5. KNOCKOUT BRACKET
  // =========================================================================
  else if (tpl === 'knockout-bracket') {
    const kb = config.knockoutBracket;
    const comp =
      cleanText(kb?.sourceLeagueName) ||
      (!isGenericTournamentTitle(tournament) ? tournament : '') ||
      cleanText(kb?.finalTitle) ||
      (isFr ? 'Phase finale' : 'الأدوار الإقصائية');
    const finalists = (kb?.final || [])
      .map((s) => cleanText(s?.name))
      .filter(Boolean);
    const semiFinalists = (kb?.sf || [])
      .map((s) => cleanText(s?.name))
      .filter(Boolean);

    fileCore = `${isFr ? 'Tableau_Final' : 'مسار'}_${comp}`;
    hashtagSeeds.push(comp, ...finalists, ...semiFinalists.slice(0, 2), isFr ? 'PhaseFinale' : 'الأدوار_الإقصائية');

    const proTitle = isFr
      ? `🏆 Tableau des phases finales de ${comp} | La route vers le titre ! 🔥⚔️`
      : `🏆 مسار الأدوار الإقصائية في ${comp} | الطريق نحو النهائي! 🔥⚔️`;
    const shortTitle = isFr
      ? `⚔️ Phase finale : ${comp} — Qui soulèvera le trophée ? 🏆`
      : `⚔️ مسار ${comp} نحو الكأس — من سيتوج باللقب؟ 🏆`;
    const newsTitle = isFr
      ? `Tableau des phases finales : ${comp}`
      : `مسار الأدوار الإقصائية لبطولة ${comp}`;

    const bodyLines: string[] = [];
    if (kb?.finalTitle && cleanText(kb.finalTitle) !== comp) {
      bodyLines.push(`✨ ${cleanText(kb.finalTitle)}`);
    }
    if (finalists.length === 2) {
      bodyLines.push(`🔥 ${isFr ? 'Finale' : 'النهائي'}: ${finalists[0]} 🆚 ${finalists[1]}`);
    } else if (semiFinalists.length > 0) {
      bodyLines.push(`⚔️ ${isFr ? 'Demi-finales' : 'نصف النهائي'}: ${semiFinalists.join(' • ')}`);
    }

    const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
    variants = buildVariants({
      proTitle,
      proBody: bodyLines.join('\n'),
      proCta: isFr
        ? '👇 Quel est votre pronostic pour la finale et le vainqueur ? 💬🏆'
        : '👇 توقعوا معنا طرفي النهائي والبطل المتوج في التعليقات! 🏆💬🔥',
      shortTitle,
      shortBody: bodyLines.join('\n'),
      shortCta: isFr ? '👇 Votre vainqueur ? 🏆💬' : '👇 من يرفع الكأس؟ 🏆💬',
      newsTitle,
      newsBody: bodyLines.join('\n'),
      tags,
    });
  }

  // =========================================================================
  // 6. ALL MATCH-BASED TEMPLATES — SMART DYNAMIC TITLE BASED ON SELECTED MATCHES
  //    (Covers: Single Match, Team Upcoming/Recent Matches, Same-Pair Double Clash,
  //     Today's Schedule, Today's Results from League X, Multi-League Day, Live, etc.)
  // =========================================================================
  else {
    const visibleLimit = getVisibleMatchLimit(tpl);
    const visible = matches.slice(0, visibleLimit);
    const ctx = analyzeSelectedMatches(visible, config);

    // Case A: Single Match (either 1 match selected OR single-match hero design)
    if (visible.length === 1) {
      const hero = visible[0];
      const home = cleanText(hero.homeTeam) || (isFr ? 'Équipe 1' : 'الفريق 1');
      const away = cleanText(hero.awayTeam) || (isFr ? 'Équipe 2' : 'الفريق 2');
      const comp =
        cleanText(hero.leagueName) ||
        (!isGenericTournamentTitle(tournament) ? tournament : '');
      const matchRound = cleanText(hero.roundLabel) || round;
      const matchDate = cleanText(hero.matchDate) || dateHeading;
      const kickoff = toLatinDigits(cleanText(hero.kickoffTime));
      const venue = toLatinDigits(formatVenueArabic(hero.venue, config.lang).trim());
      const channel = formatMatchChannel(hero);
      const commentator = cleanText(hero.commentatorName);
      const scored = hasValidScore(hero);
      const isLive = isMatchLive(hero);
      const finished = isMatchFinished(hero);

      fileCore = scored
        ? `${isFr ? 'Resultat' : 'نتيجة_مباراة'}_${home}_${hero.homeScore}-${hero.awayScore}_${away}`
        : `${isFr ? 'Match' : 'مباراة'}_${home}_${isFr ? 'vs' : 'ضد'}_${away}`;

      hashtagSeeds.push(
        comp,
        home,
        away,
        finished
          ? isFr
            ? 'Resultat'
            : 'نتائج_المباريات'
          : isFr
          ? 'MatchDuJour'
          : 'مباريات_اليوم',
        isFr ? 'Football' : 'كرة_القدم'
      );

      let proTitle = '';
      let shortTitle = '';
      let newsTitle = '';

      if (isLive) {
        proTitle = isFr
          ? `🔴 EN DIRECT | ${home} ${scored ? `(${hero.homeScore} - ${hero.awayScore})` : '🆚'} ${away}${comp ? ` — ${comp}` : ''} 🔥`
          : `🔴 مباشر الآن | ${home} ${scored ? `(${hero.homeScore} - ${hero.awayScore})` : '🆚'} ${away}${comp ? ` في ${comp}` : ''} 🔥`;
        shortTitle = `🔴 ${home} ${scored ? `${hero.homeScore}-${hero.awayScore}` : '🆚'} ${away}${comp ? ` | ${comp}` : ''}`;
        newsTitle = isFr
          ? `En direct : ${home} contre ${away}${comp ? ` (${comp})` : ''}`
          : `مباشر: مباراة ${home} أمام ${away}${comp ? ` في ${comp}` : ''}`;
      } else if (finished && scored) {
        const hS = hero.homeScore as number;
        const aS = hero.awayScore as number;
        const winner = hS > aS ? home : aS > hS ? away : null;
        const loser = winner === home ? away : winner === away ? home : null;
        proTitle = winner
          ? isFr
            ? `🏁 Résultat du match | ${winner} s'impose face à ${loser} (${hS} - ${aS})${comp ? ` en ${comp}` : ''} ⚽🔥`
            : `🏁 نتيجة المباراة | ${winner} يفوز على ${loser} (${hS} - ${aS})${comp ? ` في ${comp}` : ''} ⚽🔥`
          : isFr
          ? `🏁 Résultat du match | Match nul (${hS} - ${aS}) entre ${home} et ${away}${comp ? ` en ${comp}` : ''} ⚖️⚽`
          : `🏁 نتيجة المباراة | التعادل (${hS} - ${aS}) يحسم مواجهة ${home} و${away}${comp ? ` في ${comp}` : ''} ⚖️⚽`;
        shortTitle = `🏁 ${home} ${hS} - ${aS} ${away}${comp ? ` | ${comp}` : ''} ⚽`;
        newsTitle = isFr
          ? `Résultat : ${home} ${hS} - ${aS} ${away}${comp ? ` — ${comp}` : ''}`
          : `نتيجة مباراة ${home} أمام ${away} (${hS} - ${aS})${comp ? ` — ${comp}` : ''}`;
      } else {
        const dayPrefixAr =
          ctx.dayRelation === 'today'
            ? 'مباراة اليوم'
            : ctx.dayRelation === 'tomorrow'
            ? 'مباراة غداً'
            : 'موعد مباراة';
        const dayPrefixFr =
          ctx.dayRelation === 'today'
            ? 'Match du jour'
            : ctx.dayRelation === 'tomorrow'
            ? 'Match de demain'
            : 'Rendez-vous';

        proTitle = isFr
          ? `🔥 ${dayPrefixFr} | ${home} 🆚 ${away}${comp ? ` en ${comp}` : ''} ⚽`
          : `🔥 ${dayPrefixAr} | ${home} 🆚 ${away}${comp ? ` في ${comp}` : ''} ⚽`;
        shortTitle = `⚔️ ${home} 🆚 ${away}${kickoff ? ` • ⏰ ${kickoff}` : ''}${comp ? ` | ${comp}` : ''} 🔥`;
        newsTitle = isFr
          ? `${dayPrefixFr} : ${home} contre ${away}${comp ? ` — ${comp}` : ''}`
          : `${dayPrefixAr}: ${home} أمام ${away}${comp ? ` في ${comp}` : ''}`;
      }

      const detailLines: string[] = [];
      if (comp) detailLines.push(`🏆 ${isFr ? 'Compétition' : 'البطولة'}: ${comp}`);
      if (matchRound) detailLines.push(`📌 ${isFr ? 'Journée' : 'الجولة'}: ${matchRound}`);
      if (matchDate) detailLines.push(`📅 ${isFr ? 'Date' : 'التاريخ'}: ${matchDate}`);
      if (!finished && kickoff) {
        detailLines.push(
          `⏰ ${isFr ? 'Coup d’envoi' : 'التوقيت'}: ${kickoff}${tzLabel ? ` (${tzLabel})` : ''}`
        );
      }
      if (venue) detailLines.push(`🏟️ ${isFr ? 'Stade' : 'الملعب'}: ${venue}`);
      if (channel) detailLines.push(`📺 ${isFr ? 'Chaîne TV' : 'القناة الناقلة'}: ${channel}`);
      if (commentator) {
        detailLines.push(`🎙️ ${isFr ? 'Commentateur' : 'المعلق'}: ${commentator}`);
      }

      const shortMeta = [
        matchDate ? `📅 ${matchDate}` : '',
        venue ? `🏟️ ${venue}` : '',
        channel ? `📺 ${channel}` : '',
      ]
        .filter(Boolean)
        .join(' • ');

      const tags = uniqueHashtags([...hashtagSeeds, brand], 8);
      variants = buildVariants({
        proTitle,
        proBody: detailLines.join('\n'),
        proCta: finished
          ? isFr
            ? '👇 Que pensez-vous de ce résultat et qui a été le meilleur joueur ? 💬🌟'
            : '👇 ما رأيكم في هذه النتيجة ومن كان نجم اللقاء برأيكم؟ 💬🌟'
          : isFr
          ? `👇 Qui va remporter ce duel : ${home} ou ${away} ? Vos pronostics en commentaire ! 💬🔥`
          : `👇 لمن ستكون الغلبة: ${home} أم ${away}؟ اكتبوا توقعاتكم للنتيجة في التعليقات! 💬🔥`,
        shortTitle,
        shortBody: shortMeta || (comp ? `🏆 ${comp}` : ''),
        shortCta: finished
          ? isFr
            ? '👇 Votre avis sur ce score ? 💬'
            : '👇 رأيكم في النتيجة؟ 💬'
          : isFr
          ? `👇 ${home} ou ${away} ? Pronostic ! 💬`
          : `👇 توقعكم: ${home} أم ${away}؟ 💬🔥`,
        newsTitle,
        newsBody: detailLines.join('\n'),
        tags,
      });
    }

    // Case B: Shared Single Team (2+ matches ALL involving ONE team — e.g. "مباريات الرجاء الرياضي القادمة" or "نتائج مباريات الرجاء الرياضي الأخيرة")
    else if (
      (ctx.sharedTeamName || tpl === 'team-results-pro') &&
      !ctx.isSamePairDouble &&
      visible.length >= 2
    ) {
      const focusInfo = ctx.sharedTeamName
        ? { id: ctx.sharedTeamId, name: ctx.sharedTeamName }
        : resolveFocusTeam(config);
      const teamName =
        cleanText(focusInfo.name) ||
        cleanText(visible[0]?.homeTeam) ||
        (isFr ? 'Équipe' : 'الفريق');
      const comp = ctx.singleLeagueName;

      let wins = 0;
      let draws = 0;
      let losses = 0;
      const lines: string[] = [];
      const shortLines: string[] = [];

      visible.forEach((m, idx) => {
        const res = resolveMatchOutcome(m, focusInfo);
        if (res.outcome === 'W') wins++;
        else if (res.outcome === 'D') draws++;
        else if (res.outcome === 'L') losses++;

        const scored = hasValidScore(m);
        const icon =
          res.outcome === 'W'
            ? '✅'
            : res.outcome === 'D'
            ? '🤝'
            : res.outcome === 'L'
            ? '❌'
            : NUMBER_EMOJIS[idx] || '📅';
        const mid = scored ? `(${m.homeScore} - ${m.awayScore})` : '🆚';
        const mDate = toLatinDigits(cleanText(m.matchDate));
        const mTime = toLatinDigits(cleanText(m.kickoffTime));
        const mVenue = toLatinDigits(formatVenueArabic(m.venue, config.lang).trim());
        const mCh = formatMatchChannel(m);
        const mLeague = cleanText(m.leagueName);

        const head = `${icon} ${cleanText(m.homeTeam)} ${mid} ${cleanText(m.awayTeam)}`;
        const sub = [
          !scored && mTime ? `⏰ ${mTime}` : '',
          mDate ? `📅 ${mDate}` : '',
          ctx.isMultiLeague && mLeague ? `🏆 ${mLeague}` : '',
          mVenue ? `🏟️ ${mVenue}` : '',
          mCh ? `📺 ${mCh}` : '',
        ]
          .filter(Boolean)
          .join(' • ');

        lines.push(sub ? `${head}\n   ${sub}` : head);
        shortLines.push(
          `• ${cleanText(m.homeTeam)} ${scored ? `${m.homeScore}-${m.awayScore}` : '🆚'} ${cleanText(m.awayTeam)}${!scored && mDate ? ` (${mDate})` : ''}`
        );
        hashtagSeeds.push(m.homeTeam, m.awayTeam);
      });

      const hasRecord = wins + draws + losses > 0;
      const recordAr = `${wins} فوز • ${draws} تعادل • ${losses} خسارة`;
      const recordFr = `${wins}V • ${draws}N • ${losses}D`;

      let proTitle = '';
      let shortTitle = '';
      let newsTitle = '';
      let proCta = '';
      let shortCta = '';

      if (ctx.allUpcoming) {
        fileCore = `${isFr ? 'Prochains_Matchs' : 'مباريات'}_${teamName}_${isFr ? 'a_venir' : 'القادمة'}`;
        proTitle = isFr
          ? `📅 Les prochains matchs de ${teamName}${comp ? ` en ${comp}` : ''} 🔥⚽`
          : `📅 مباريات ${teamName} القادمة${comp ? ` في ${comp}` : ''} 🔥⚽`;
        shortTitle = isFr
          ? `📅 Calendrier à venir de ${teamName} (${visible.length} matchs) ⚽`
          : `📅 جدول مباريات ${teamName} القادمة (${visible.length} مواجهات) ⚽`;
        newsTitle = isFr
          ? `Programme des prochains matchs de ${teamName}${comp ? ` — ${comp}` : ''}`
          : `جدول مباريات ${teamName} القادمة${comp ? ` — ${comp}` : ''}`;
        proCta = isFr
          ? `👇 Combien de victoires pour ${teamName} sur cette série selon vous ? 💬🔥`
          : `👇 كم نقطة تتوقعون أن يحصدها ${teamName} في هذه المباريات القادمة؟ شاركونا توقعاتكم! 💬🔥`;
        shortCta = isFr
          ? `👇 Quel match s'annonce le plus difficile pour ${teamName} ? 💬`
          : `👇 ما هي أصعب مواجهة تنتظر ${teamName}؟ 💬🔥`;
      } else if (ctx.allFinished) {
        fileCore = `${isFr ? 'Resultats' : 'نتائج_مباريات'}_${teamName}_${isFr ? 'recents' : 'الأخيرة'}`;
        proTitle = isFr
          ? `📊 Derniers résultats de ${teamName}${hasRecord ? ` | ${recordFr}` : ''} ⚽🔥`
          : `📊 نتائج مباريات ${teamName} الأخيرة${hasRecord ? ` | ${recordAr}` : ''} ⚽🔥`;
        shortTitle = isFr
          ? `📈 Bilan récent de ${teamName} : ${hasRecord ? recordFr : `${visible.length} matchs`} 🔥`
          : `📈 حصيلة ${teamName} الأخيرة: ${hasRecord ? recordAr : `${visible.length} مباريات`} 🔥`;
        newsTitle = isFr
          ? `Résultats récents de ${teamName}${comp ? ` — ${comp}` : ''}`
          : `نتائج مباريات ${teamName} الأخيرة${comp ? ` — ${comp}` : ''}`;
        proCta = isFr
          ? `👇 Comment évaluez-vous les dernières performances de ${teamName} ? 💬⚽`
          : `👇 كيف تقيمون نتائج ومستوى ${teamName} في المباريات الأخيرة؟ 💬⚽`;
        shortCta = isFr
          ? `👇 Satisfaits de cette série de ${teamName} ? 💬`
          : `👇 راضون عن مشوار ${teamName} الأخير؟ 💬🔥`;
      } else {
        fileCore = `${isFr ? 'Matchs' : 'جدول_ونتائج'}_${teamName}`;
        proTitle = isFr
          ? `⚽ Calendrier et résultats de ${teamName}${comp ? ` — ${comp}` : ''} 🔥`
          : `⚽ جدول ونتائج مباريات ${teamName}${comp ? ` في ${comp}` : ''} 🔥`;
        shortTitle = isFr
          ? `⚽ Les matchs de ${teamName} 🔥`
          : `⚽ مباريات ${teamName} 🔥`;
        newsTitle = isFr
          ? `Programme et résultats de ${teamName}${comp ? ` — ${comp}` : ''}`
          : `مباريات ونتائج ${teamName}${comp ? ` — ${comp}` : ''}`;
        proCta = isFr
          ? `👇 Que pensez-vous du parcours de ${teamName} ? 💬⚽`
          : `👇 ما رأيكم في مشوار ${teamName} وتوقعاتكم للمباريات القادمة؟ 💬⚽`;
        shortCta = isFr ? '👇 Votre avis en commentaires ! 💬' : '👇 شاركونا توقعاتكم في التعليقات! 💬';
      }

      const bodyParts: string[] = [];
      if (comp) bodyParts.push(`🏆 ${isFr ? 'Compétition' : 'البطولة'}: ${comp}`);
      bodyParts.push(...lines);
      if (tzLabel && ctx.upcomingCount > 0) bodyParts.push(`🕒 ${tzLabel}`);

      hashtagSeeds.unshift(comp, teamName);
      hashtagSeeds.push(isFr ? 'Football' : 'كرة_القدم');
      const tags = uniqueHashtags([...hashtagSeeds, brand], 8);

      variants = buildVariants({
        proTitle,
        proBody: bodyParts.join('\n'),
        proCta,
        shortTitle,
        shortBody: shortLines.join('\n'),
        shortCta,
        newsTitle,
        newsBody: bodyParts.join('\n'),
        tags,
      });
    }

    // Case C: Multi-Match Schedule / Results / Double Clash (2+ matches)
    else {
      const comp = ctx.singleLeagueName;
      const dayAr = getDayWordAr(ctx.dayRelation, 'اليوم');
      const dayFr = getDayWordFr(ctx.dayRelation, 'du jour');

      let proTitle = '';
      let shortTitle = '';
      let newsTitle = '';
      let proCta = '';
      let shortCta = '';

      if (ctx.isSamePairDouble && visible.length === 2) {
        const teamA = cleanText(visible[0].homeTeam);
        const teamB = cleanText(visible[0].awayTeam);
        if (ctx.allFinished) {
          fileCore = `${isFr ? 'Resultats' : 'نتائج_مواجهتي'}_${teamA}_${isFr ? 'vs' : 'و'}_${teamB}`;
          proTitle = isFr
            ? `🏁 Résultats des deux confrontations : ${teamA} 🆚 ${teamB}${comp ? ` en ${comp}` : ''} ⚽🔥`
            : `🏁 نتائج مواجهتي ${teamA} و${teamB}${comp ? ` في ${comp}` : ''} ⚽🔥`;
          shortTitle = `🏁 ${teamA} 🆚 ${teamB}${comp ? ` | ${comp}` : ''} 🔥`;
          newsTitle = isFr
            ? `Résultats de la double confrontation ${teamA} - ${teamB}${comp ? ` (${comp})` : ''}`
            : `نتائج مباراتي ${teamA} أمام ${teamB}${comp ? ` في ${comp}` : ''}`;
          proCta = isFr
            ? '👇 Qui a été le plus convaincant sur ces deux matchs ? 💬⚽'
            : '👇 من كان الطرف الأفضل خلال المواجهتين برأيكم؟ 💬⚽';
          shortCta = isFr ? '👇 Votre avis sur ces deux duels ? 💬' : '👇 رأيكم في المواجهتين؟ 💬';
        } else {
          fileCore = `${isFr ? 'Double_Choc' : 'مواجهتا'}_${teamA}_${isFr ? 'vs' : 'ضد'}_${teamB}`;
          proTitle = isFr
            ? `🔥 Double confrontation choc | ${teamA} 🆚 ${teamB}${comp ? ` en ${comp}` : ''} ⚔️🏆`
            : `🔥 مواجهتا القمة | ${teamA} 🆚 ${teamB}${comp ? ` في ${comp}` : ''} ⚔️🏆`;
          shortTitle = isFr
            ? `⚔️ ${teamA} 🆚 ${teamB} — Les deux matchs${comp ? ` en ${comp}` : ''} 🔥`
            : `⚔️ ${teamA} 🆚 ${teamB} — مواعيد القمتين${comp ? ` في ${comp}` : ''} 🔥`;
          newsTitle = isFr
            ? `Programme des deux matchs entre ${teamA} et ${teamB}${comp ? ` — ${comp}` : ''}`
            : `مواعيد مواجهتي ${teamA} أمام ${teamB}${comp ? ` في ${comp}` : ''}`;
          proCta = isFr
            ? `👇 Qui sortira vainqueur de cette double confrontation : ${teamA} ou ${teamB} ? 💬🔥`
            : `👇 لمن ستكون الغلبة في هاتين المواجهتين: ${teamA} أم ${teamB}؟ توقعاتكم في التعليقات! 💬🔥`;
          shortCta = isFr ? '👇 Vos pronostics en commentaires ! 💬🔥' : '👇 توقعكم للقمتين في التعليقات! 💬🔥';
        }
      }
      // ALL FINISHED → Results of Today / League Results
      else if (ctx.allFinished || tpl === 'scores-gold-strip') {
        if (comp) {
          if (ctx.dayRelation === 'multi-date') {
            fileCore = `${isFr ? 'Resultats' : 'نتائج_مباريات'}_${comp}`;
            proTitle = isFr
              ? `📊 Résultats des matchs de ${comp}${round ? ` (${round})` : ''} ⚽🔥`
              : `📊 نتائج مباريات ${comp}${round ? ` (${round})` : ''} ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Tous les scores de ${comp} 🔥`
              : `⚽ نتائج مباريات ${comp} 🔥`;
            newsTitle = isFr
              ? `Récapitulatif des résultats de ${comp}${round ? ` — ${round}` : ''}`
              : `حصيلة نتائج مباريات ${comp}${round ? ` — ${round}` : ''}`;
          } else {
            fileCore = `${isFr ? 'Resultats' : 'نتائج_مباريات'}_${dayAr}_${comp}`;
            proTitle = isFr
              ? `📊 Résultats des matchs ${dayFr} de ${comp}${round ? ` (${round})` : ''} ⚽🔥`
              : `📊 نتائج مباريات ${dayAr} من ${comp}${round ? ` (${round})` : ''} ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Scores ${dayFr} en ${comp} 🔥`
              : `⚽ نتائج ${dayAr} في ${comp} 🔥`;
            newsTitle = isFr
              ? `Résultats des rencontres ${dayFr} en ${comp}`
              : `نتائج مباريات ${dayAr} من ${comp}`;
          }
        } else {
          fileCore = `${isFr ? 'Resultats_Matchs' : 'نتائج_مباريات'}_${dayAr}`;
          proTitle = isFr
            ? `📊 Résultats des matchs ${dayFr} | Tous les scores ⚽🔥`
            : `📊 نتائج مباريات ${dayAr} | أبرز النتائج في مختلف البطولات ⚽🔥`;
          shortTitle = isFr
            ? `⚽ Les résultats ${dayFr} 🔥`
            : `⚽ نتائج مباريات ${dayAr} 🔥`;
          newsTitle = isFr
            ? `Récapitulatif des résultats des matchs ${dayFr}`
            : `حصيلة نتائج مباريات ${dayAr}`;
        }
        proCta = isFr
          ? '👇 Quel résultat vous a le plus marqué ? Partagez votre avis en commentaires ! 💬🔥'
          : '👇 ما هي أبرز نتيجة لفتت انتباهكم؟ شاركونا آراءكم في التعليقات! 💬🔥';
        shortCta = isFr ? '👇 Quelle surprise du jour ? 💬' : '👇 ما هي مفاجأة اليوم برأيكم؟ 💬🔥';
      }
      // LIVE MATCHES
      else if (ctx.hasLive) {
        fileCore = comp
          ? `${isFr ? 'En_Direct' : 'مباريات_مباشرة'}_${comp}`
          : `${isFr ? 'Matchs_En_Direct' : 'مباريات_اليوم_مباشر'}`;
        proTitle = comp
          ? isFr
            ? `🔴 EN DIRECT | Les matchs ${dayFr} de ${comp} ⚽🔥`
            : `🔴 مباشر الآن | مباريات ${dayAr} من ${comp} ⚽🔥`
          : isFr
          ? `🔴 EN DIRECT | Les résultats et matchs ${dayFr} ⚽🔥`
          : `🔴 مباشر الآن | نتائج ومباريات ${dayAr} ⚽🔥`;
        shortTitle = proTitle;
        newsTitle = comp
          ? isFr
            ? `Suivi en direct des matchs de ${comp}`
            : `متابعة مباشرة لمباريات ${comp}`
          : isFr
          ? `Suivi en direct des matchs ${dayFr}`
          : `متابعة مباشرة لمباريات ${dayAr}`;
        proCta = isFr
          ? '👇 Quel match suivez-vous en ce moment ? 💬🔥'
          : '👇 أي مباراة تتابعونها الآن؟ شاركونا في التعليقات! 💬🔥';
        shortCta = isFr ? '👇 Vous regardez quel match ? 💬' : '👇 أي مباراة تشاهدون الآن؟ 💬';
      }
      // ALL UPCOMING → Today's Schedule / League Upcoming Schedule
      else if (ctx.allUpcoming) {
        if (comp) {
          if (ctx.dayRelation === 'multi-date') {
            fileCore = `${isFr ? 'Programme' : 'جدول_مباريات'}_${comp}_${isFr ? 'a_venir' : 'القادمة'}`;
            proTitle = isFr
              ? `📅 Programme des prochains matchs de ${comp}${round ? ` (${round})` : ''} ⚽🔥`
              : `📅 جدول مباريات ${comp} القادمة${round ? ` (${round})` : ''} ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Prochains matchs de ${comp} 🔥`
              : `⚽ مباريات ${comp} القادمة 🔥`;
            newsTitle = isFr
              ? `Calendrier des prochains matchs de ${comp}${round ? ` — ${round}` : ''}`
              : `مواعيد مباريات ${comp} القادمة${round ? ` — ${round}` : ''}`;
          } else if (
            ctx.dayRelation === 'future-single' &&
            ctx.singleDateLabel
          ) {
            fileCore = `${isFr ? 'Programme' : 'جدول_مباريات'}_${comp}`;
            proTitle = isFr
              ? `📅 Programme des matchs de ${comp} — ${ctx.singleDateLabel} ⚽🔥`
              : `📅 جدول مباريات ${comp} | ${ctx.singleDateLabel} ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Matchs de ${comp} (${ctx.singleDateLabel}) 🔥`
              : `⚽ مباريات ${comp} (${ctx.singleDateLabel}) 🔥`;
            newsTitle = isFr
              ? `Programme de ${comp} pour le ${ctx.singleDateLabel}`
              : `مواعيد مباريات ${comp} — ${ctx.singleDateLabel}`;
          } else {
            fileCore = `${isFr ? 'Programme' : 'جدول_مباريات'}_${dayAr}_${comp}`;
            proTitle = isFr
              ? `📅 Programme des matchs ${dayFr} de ${comp}${round ? ` (${round})` : ''} ⚽🔥`
              : `📅 جدول مباريات ${dayAr} من ${comp}${round ? ` (${round})` : ''} ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Matchs ${dayFr} en ${comp} 🔥`
              : `⚽ مباريات ${dayAr} في ${comp} 🔥`;
            newsTitle = isFr
              ? `Programme des rencontres ${dayFr} en ${comp}`
              : `جدول مباريات ${dayAr} من ${comp}`;
          }
        } else {
          if (ctx.dayRelation === 'multi-date') {
            fileCore = `${isFr ? 'Prochains_Matchs' : 'جدول_أبرز_المباريات_القادمة'}`;
            proTitle = isFr
              ? `📅 Programme des prochains matchs | Les affiches à ne pas manquer ⚽🔥`
              : `📅 جدول أبرز المباريات القادمة | المواعيد والقنوات الناقلة ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Les grandes affiches à venir 🔥`
              : `⚽ أبرز المباريات القادمة 🔥`;
            newsTitle = isFr
              ? `Calendrier des prochaines rencontres`
              : `مواعيد أبرز المباريات القادمة`;
          } else {
            fileCore = `${isFr ? 'Programme_Matchs' : 'جدول_مباريات'}_${dayAr}`;
            proTitle = isFr
              ? `📅 Programme des matchs ${dayFr} | Les affiches et horaires ⚽🔥`
              : `📅 جدول مباريات ${dayAr} | أبرز المواجهات والمواعيد ⚽🔥`;
            shortTitle = isFr
              ? `⚽ Programme des matchs ${dayFr} 🔥`
              : `⚽ جدول مباريات ${dayAr} 🔥`;
            newsTitle = isFr
              ? `Programme complet des matchs ${dayFr}`
              : `جدول مباريات ${dayAr}`;
          }
        }
        proCta = isFr
          ? '👇 Quelle affiche attendez-vous le plus ? Laissez vos pronostics en commentaires ! 💬⚽'
          : '👇 أي مباراة تنتظرونها بشغف أكبر؟ شاركونا توقعاتكم في التعليقات! 💬⚽🔥';
        shortCta = isFr ? '👇 Vos pronostics en commentaires ! 💬🔥' : '👇 توقعاتكم في التعليقات! 💬🔥';
      }
      // MIXED (some finished + some upcoming)
      else {
        fileCore = comp
          ? `${isFr ? 'Matchs_et_Resultats' : 'جدول_ونتائج'}_${comp}`
          : `${isFr ? 'Matchs_et_Resultats' : 'جدول_ونتائج_مباريات'}_${dayAr}`;
        proTitle = comp
          ? isFr
            ? `⚽ Programme et résultats ${dayFr} de ${comp} 🔥`
            : `⚽ جدول ونتائج مباريات ${dayAr} من ${comp} 🔥`
          : isFr
          ? `⚽ Programme et résultats des matchs ${dayFr} 🔥`
          : `⚽ جدول ونتائج مباريات ${dayAr} 🔥`;
        shortTitle = proTitle;
        newsTitle = comp
          ? isFr
            ? `Matchs et résultats ${dayFr} : ${comp}`
            : `جدول ونتائج مباريات ${dayAr} من ${comp}`
          : isFr
          ? `Matchs et résultats ${dayFr}`
          : `جدول ونتائج مباريات ${dayAr}`;
        proCta = isFr
          ? '👇 Quelle est l’affiche qui retient votre attention ? 💬⚽'
          : '👇 ما هي أبرز مواجهة تلفت انتباهكم اليوم؟ شاركونا في التعليقات! 💬⚽';
        shortCta = isFr ? '👇 Vos pronostics ! 💬' : '👇 شاركونا توقعاتكم! 💬';
      }

      const proMatchBlocks: string[] = [];
      const shortMatchLines: string[] = [];

      if (
        dateHeading &&
        tpl !== 'cyan-split-matchday' &&
        ctx.dayRelation !== 'multi-date'
      ) {
        proMatchBlocks.push(`📅 ${dateHeading}`);
      }

      visible.forEach((m, idx) => {
        const numBadge = NUMBER_EMOJIS[idx] || '⚽';
        const home = cleanText(m.homeTeam);
        const away = cleanText(m.awayTeam);
        const scored = hasValidScore(m);
        const mid = scored ? `(${m.homeScore} - ${m.awayScore})` : '🆚';
        const mRound = cleanText(m.roundLabel);
        const mDate = toLatinDigits(cleanText(m.matchDate));
        const mTime = toLatinDigits(cleanText(m.kickoffTime));
        const mVenue = toLatinDigits(formatVenueArabic(m.venue, config.lang).trim());
        const mCh = formatMatchChannel(m);
        const mLeague = cleanText(m.leagueName);

        const headerLine = `${numBadge} ${mRound ? `[${mRound}] ` : ''}${home} ${mid} ${away}`;
        const subParts = [
          !scored && mTime ? `⏰ ${mTime}` : '',
          ctx.dayRelation === 'multi-date' || tpl === 'cyan-split-matchday'
            ? mDate
              ? `📅 ${mDate}`
              : ''
            : '',
          ctx.isMultiLeague && mLeague ? `🏆 ${mLeague}` : '',
          mVenue ? `🏟️ ${mVenue}` : '',
          mCh ? `📺 ${mCh}` : '',
        ].filter(Boolean);

        proMatchBlocks.push(
          subParts.length > 0 ? `${headerLine}\n   ${subParts.join(' • ')}` : headerLine
        );

        shortMatchLines.push(
          `• ${home} ${scored ? `${m.homeScore}-${m.awayScore}` : '🆚'} ${away}${!scored && mTime ? ` (${mTime})` : ''}`
        );

        hashtagSeeds.push(home, away);
      });

      if (tzLabel && ctx.upcomingCount > 0) {
        proMatchBlocks.push(`🕒 ${tzLabel}`);
      }

      hashtagSeeds.unshift(comp);
      hashtagSeeds.push(
        ctx.allFinished
          ? isFr
            ? 'Resultats'
            : 'نتائج_المباريات'
          : isFr
          ? 'MatchsDuJour'
          : 'مباريات_اليوم',
        isFr ? 'Football' : 'كرة_القدم'
      );
      const tags = uniqueHashtags([...hashtagSeeds, brand], 8);

      variants = buildVariants({
        proTitle,
        proBody: proMatchBlocks.join('\n'),
        proCta,
        shortTitle,
        shortBody: shortMatchLines.join('\n'),
        shortCta,
        newsTitle,
        newsBody: proMatchBlocks.join('\n'),
        tags,
      });
    }
  }

  const primary = variants[0];
  const sanitizedCore = sanitizeFilenamePart(fileCore).slice(0, 72);
  const safeBase = sanitizedCore
    ? `${sanitizedCore}_${designTag}_${aspectSlug}`
    : `${isFr ? 'poster' : 'تصميم'}_${designNumber}_${aspectSlug}`;

  const cleanExt = reelExt.replace(/^\./, '').toLowerCase() || 'mp4';

  return {
    designNumber,
    designLabel,
    filenameBase: safeBase,
    pngFilename: `${safeBase}.png`,
    reelFilename: `reel_${safeBase}.${cleanExt}`,
    postTitle: primary.title,
    postCaption: primary.caption,
    variants,
  };
}
