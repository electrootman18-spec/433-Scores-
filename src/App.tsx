import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Award,
  Bell,
  BellRing,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Download,
  Film,
  FlipHorizontal,
  Globe,
  ImagePlus,
  KeyRound,
  LayoutList,
  ListOrdered,
  Lock,
  LockOpen,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  UserSearch,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  FacebookPostStyleId,
  GeneratedExportMeta,
} from './utils/exportTitleGenerator';
import {
  BroadcastPoster,
  getStandingsRenderData,
  getTemplateBackgroundConfig,
} from './components/BroadcastPoster';
import { MatchesHub } from './components/MatchesHub';
import type { StudioLockModalMode } from './components/StudioLockModal';
import {
  getDesignNumber,
  getDesignShortHint,
  LKOOORA_ONE_BADGE_CROP,
  LKOOORA_ONE_BADGE_URL,
  TEMPLATE_DEFINITIONS,
} from './data/defaults';
import {
  createDefaultFulltimeResult,
  createFulltimeResultFromMatch,
  mapMatchEventsToResultScorers,
} from './data/fulltimeResultDefaults';
import {
  buildKnockoutConfigFromTournament,
  createDefaultKnockoutBracket,
  populateKnockoutBracketFromMatches,
} from './data/knockoutBracketDefaults';
import {
  createDefaultExpectedLineup,
  getDefaultLineupHeadline,
  isGenericLineupHeadline,
  isLineupTemplate,
  LINEUP_FORMATIONS,
  normalizeFormationId,
  resolveExpectedLineup,
} from './data/lineupFormations';
import { AppLang, getTemplateLabel, pickLocalizedText, useLanguage } from './i18n';
import {
  TimezoneId,
  formatKickoffInTimezone,
  formatMatchDateInTimezone,
  getTimezonePreset,
  isPresetTimezoneNote,
  useTimezone,
} from './timezone';
import { TimezonePickerModal } from './components/TimezonePickerModal';
import { NotificationsModal } from './components/NotificationsModal';
import { useNotifications } from './notifications';
import {
  CornerBrandBadgeId,
  GoalApiComputedKnockoutBracket,
  GoalApiMatch,
  GoalApiMatchCenterData,
  GoalApiSquadPlayer,
  GoalApiStandingRow,
  GoalApiTopScorer,
  isStandingsTemplate,
  isTopScorersTemplate,
  MatchItem,
  PlayerTransform,
  PosterConfig,
  resolveCornerBrandBadge,
  ThemeTemplateId,
} from './types/poster';
import {
  enrichLineupPlayersWithSquad,
  fetchLineupPlayerPhotos,
  fetchTeamExpectedLineup,
} from './utils/expectedLineupFetcher';
import type { ExtractedPortraits } from './utils/portraitExtractor';
import { resolveFocusTeam } from './utils/teamResultsUtils';
import { calculateCompetitionStandings } from '../shared/standingsEngine';

const EditorPanel = lazy(() =>
  import('./components/EditorPanel').then((m) => ({ default: m.EditorPanel }))
);
const ExpectedLineupEditor = lazy(() =>
  import('./components/ExpectedLineupEditor').then((m) => ({
    default: m.ExpectedLineupEditor,
  }))
);
const FulltimeResultEditor = lazy(() =>
  import('./components/FulltimeResultEditor').then((m) => ({
    default: m.FulltimeResultEditor,
  }))
);
const KnockoutBracketEditor = lazy(() =>
  import('./components/KnockoutBracketEditor').then((m) => ({
    default: m.KnockoutBracketEditor,
  }))
);
const MobileBottomSheet = lazy(() =>
  import('./components/MobileBottomSheet').then((m) => ({
    default: m.MobileBottomSheet,
  }))
);
const PlayerPhotoPickerModal = lazy(() =>
  import('./components/PlayerPhotoPickerModal').then((m) => ({
    default: m.PlayerPhotoPickerModal,
  }))
);
const ReelsStudioModal = lazy(() =>
  import('./components/ReelsStudioModal').then((m) => ({
    default: m.ReelsStudioModal,
  }))
);
const StandingsRankControl = lazy(() =>
  import('./components/StandingsRankControl').then((m) => ({
    default: m.StandingsRankControl,
  }))
);
const StudioLockModal = lazy(() =>
  import('./components/StudioLockModal').then((m) => ({
    default: m.StudioLockModal,
  }))
);
const StudioSecurityAlertsModal = lazy(() =>
  import('./components/StudioSecurityAlertsModal').then((m) => ({
    default: m.StudioSecurityAlertsModal,
  }))
);
const TemplatesGallery = lazy(() =>
  import('./components/TemplatesGallery').then((m) => ({
    default: m.TemplatesGallery,
  }))
);
const TopScorersEditor = lazy(() =>
  import('./components/TopScorersEditor').then((m) => ({
    default: m.TopScorersEditor,
  }))
);

type AppSection = 'matches' | 'studio';
type StudioSubTab = 'design' | 'editor' | 'templates';

const EMPTY_STUDIO_CONFIG: PosterConfig = {
  template: 'afcon-emerald',
  aspect: '1:1',
  portraitStyle: 'blended',
  brandName: '',
  kickerTitle: 'مباريات اليوم',
  tournamentTitle: 'مباريات اليوم',
  leagueBadgeText: '',
  leagueLogo: undefined,
  roundHeading: 'مباريات مختارة',
  dateHeading: '',
  timezoneNote: '',
  socialHandle: '',
  showFlags: true,
  showWatermark: false,
  showStadiumBackdrop: true,
  matches: [],
};

function toProxiedLogo(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  if (rawUrl.startsWith('https://')) {
    return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}&format=png`;
  }
  return rawUrl;
}

function toLatinDigits(value?: string): string {
  if (!value) return '';
  return value
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function formatLocalKickoff(
  isoValue?: string,
  fallbackTime?: string,
  tzId: TimezoneId = 'local'
): string {
  return formatKickoffInTimezone(isoValue, fallbackTime, tzId);
}

function formatLocalMatchDate(
  isoValue?: string,
  fallbackDate?: string,
  lang: AppLang = 'ar',
  tzId: TimezoneId = 'local'
): string {
  return formatMatchDateInTimezone(isoValue, fallbackDate, tzId, lang);
}

function extractStudioBroadcasterFromMatch(
  gm: GoalApiMatch,
  lang: AppLang
): { broadcaster: string; channelNumber: string } {
  const first = gm.tvChannels?.[0];
  if (!first) return { broadcaster: '', channelNumber: '' };
  const label = pickLocalizedText(first.name, first.nameEn, lang).trim();
  if (!label) return { broadcaster: '', channelNumber: '' };

  const suffixMatch = label.match(/^(.+?)\s+(\d{1,2}(?:\s*(?:HD|4K))?)$/i);
  if (suffixMatch) {
    return {
      broadcaster: suffixMatch[1].trim(),
      channelNumber: suffixMatch[2].trim(),
    };
  }
  return { broadcaster: label, channelNumber: '' };
}

function mapGoalMatchToStudioMatch(
  gm: GoalApiMatch,
  idx = 0,
  lang: AppLang = 'ar',
  tzId: TimezoneId = 'local'
): MatchItem {
  const { broadcaster, channelNumber } = extractStudioBroadcasterFromMatch(gm, lang);
  return {
    id: `goal-${gm.id}-${Date.now()}-${idx}`,
    sourceGoalId: gm.id,
    leagueId: gm.leagueId,
    leagueName: pickLocalizedText(gm.leagueName, gm.leagueNameEn, lang),
    leagueLogo: toProxiedLogo(gm.leagueLogo),
    roundLabel: gm.round || (lang === 'fr' ? 'Match officiel' : 'مباراة رسمية'),
    homeTeam: pickLocalizedText(gm.homeTeam, gm.homeTeamEn, lang),
    homeTeamId: gm.homeTeamId,
    homeTeamEn: gm.homeTeamEn,
    homeFlag: 'neutral',
    homeCustomLogo: toProxiedLogo(gm.homeLogo),
    awayTeam: pickLocalizedText(gm.awayTeam, gm.awayTeamEn, lang),
    awayTeamId: gm.awayTeamId,
    awayTeamEn: gm.awayTeamEn,
    awayFlag: 'neutral',
    awayCustomLogo: toProxiedLogo(gm.awayLogo),
    kickoffTime: formatLocalKickoff(gm.kickoffIso, gm.kickoffTime, tzId),
    kickoffIso: gm.kickoffIso,
    matchDate: formatLocalMatchDate(gm.kickoffIso, gm.matchDateFormatted, lang, tzId),
    venue: gm.venue,
    status: gm.status,
    statusLabelAr: gm.statusLabelAr,
    homeScore: gm.homeScore,
    awayScore: gm.awayScore,
    broadcaster,
    channelNumber,
    commentatorName: gm.tvChannels?.[0]?.commentator || '',
    portraitSource: 'none',
  };
}

function deriveMetaFromMatches(
  matches: MatchItem[],
  lang: AppLang = 'ar'
): {
  tournamentTitle: string;
  leagueId?: string;
  leagueLogo?: string;
  leagueBadgeText: string;
  roundHeading: string;
  dateHeading: string;
} {
  if (matches.length === 0) {
    return {
      tournamentTitle: lang === 'fr' ? 'Matchs du jour' : 'مباريات اليوم',
      leagueId: undefined,
      leagueLogo: undefined,
      leagueBadgeText: '',
      roundHeading: lang === 'fr' ? 'Matchs choisis' : 'مباريات مختارة',
      dateHeading: '',
    };
  }

  const distinctLeagues = Array.from(
    new Set(matches.map((m) => m.leagueName).filter(Boolean))
  ) as string[];

  const singleLeague = distinctLeagues.length === 1 ? distinctLeagues[0] : null;
  const first = matches[0];

  return {
    tournamentTitle: singleLeague || (lang === 'fr' ? 'Matchs du jour' : 'مباريات اليوم'),
    leagueId: singleLeague ? first.leagueId : undefined,
    leagueLogo: singleLeague ? first.leagueLogo : undefined,
    leagueBadgeText: singleLeague
      ? singleLeague.slice(0, 8).toUpperCase()
      : '',
    roundHeading: singleLeague
      ? first.roundLabel || (lang === 'fr' ? 'Programme' : 'جدول المباريات')
      : lang === 'fr'
      ? 'Matchs choisis'
      : 'مباريات مختارة',
    dateHeading: first.matchDate || (lang === 'fr' ? "Aujourd'hui" : 'اليوم'),
  };
}

export default function App() {
  const { lang, dir, toggleLang, tr } = useLanguage();
  const { timezoneId, preset: timezonePreset } = useTimezone();
  const {
    unreadCount: notificationsUnreadCount,
    watchedMatches: watchedAlertMatches,
    settings: notificationSettings,
    activeToast: activeNotificationToast,
    dismissToast: dismissNotificationToast,
    markAlertRead,
  } = useNotifications();
  const [timezoneModalOpen, setTimezoneModalOpen] = useState(false);
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [externalMatchRequest, setExternalMatchRequest] = useState<{
    match: GoalApiMatch;
    nonce: number;
  } | null>(null);
  const [section, setSection] = useState<AppSection>('matches');
  const [studioTab, setStudioTab] = useState<StudioSubTab>('design');
  const [config, setConfig] = useState<PosterConfig>(EMPTY_STUDIO_CONFIG);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [portraits, setPortraits] = useState<ExtractedPortraits>({
    'default-1': '',
    'default-2': '',
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportResultMeta, setExportResultMeta] =
    useState<GeneratedExportMeta | null>(null);
  const [exportPostStyle, setExportPostStyle] =
    useState<FacebookPostStyleId>('facebook-pro');
  const [exportDraftCaption, setExportDraftCaption] = useState<string>('');
  const [copiedExportField, setCopiedExportField] = useState<
    'title' | 'caption' | null
  >(null);
  const [reelsTargetTemplate, setReelsTargetTemplate] =
    useState<ThemeTemplateId | null>(null);
  const [standingsLoading, setStandingsLoading] = useState(false);
  const [standingsError, setStandingsError] = useState<string | null>(null);
  const [expectedLineupLoading, setExpectedLineupLoading] = useState(false);
  const [studioLockStatus, setStudioLockStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    envManaged: boolean;
  }>({
    loaded: false,
    configured: false,
    envManaged: false,
  });
  // Bearer token kept strictly in React memory (never localStorage/sessionStorage)
  const [studioToken, setStudioToken] = useState<string | null>(null);
  const [studioLockModal, setStudioLockModal] =
    useState<StudioLockModalMode | null>(null);
  const [securityAlertsOpen, setSecurityAlertsOpen] = useState(false);
  const [securityAlertsCount, setSecurityAlertsCount] = useState(0);
  // Fail-closed while lock status loads so Design Studio never flashes if password-locked
  const [studioHidden, setStudioHidden] = useState<boolean>(true);

  const fetchSecurityAlertCount = (token: string) => {
    fetch('/api/studio-lock/status', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data: { alertCount?: number }) => {
        if (typeof data?.alertCount === 'number') {
          setSecurityAlertsCount(data.alertCount);
        }
      })
      .catch(() => {
        // Ignore transient fetch errors
      });
  };

  useEffect(() => {
    let active = true;
    fetch('/api/studio-lock/status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { ok?: boolean; configured?: boolean; envManaged?: boolean }) => {
        if (!active) return;
        const configured = Boolean(data?.configured);
        const envManaged = Boolean(data?.envManaged);
        setStudioLockStatus({
          loaded: true,
          configured,
          envManaged,
        });
        if (configured) {
          setStudioHidden(true);
          setSection('matches');
        } else {
          setStudioHidden(false);
        }
      })
      .catch(() => {
        if (!active) return;
        setStudioLockStatus({
          loaded: true,
          configured: false,
          envManaged: false,
        });
        setStudioHidden(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const lockAndHideStudio = () => {
    setStudioToken(null);
    setSecurityAlertsOpen(false);
    setSecurityAlertsCount(0);
    setStudioHidden(true);
    setSection('matches');
    setStyleSheetOpen(false);
    setReelsTargetTemplate(null);
  };

  const handleToggleStudioHidden = async () => {
    if (!studioLockStatus.loaded) return;

    let configured = studioLockStatus.configured;
    let envManaged = studioLockStatus.envManaged;

    // Re-check live server lock status in case STUDIO_ACCESS_PASSWORD was added in Secrets
    if (!configured) {
      try {
        const res = await fetch('/api/studio-lock/status', { cache: 'no-store' });
        const data = (await res.json()) as {
          configured?: boolean;
          envManaged?: boolean;
        };
        configured = Boolean(data?.configured);
        envManaged = Boolean(data?.envManaged);
        setStudioLockStatus({ loaded: true, configured, envManaged });
      } catch {
        // Keep current client state on transient error
      }
    }

    if (studioHidden) {
      if (configured) {
        setStudioLockModal('unlock');
      } else {
        setStudioHidden(false);
      }
      return;
    }

    // Studio is currently visible -> lock & hide it
    if (!configured) {
      // First time locking: ask user to set the password to protect & hide the Studio
      setStudioLockModal('setup');
      return;
    }

    lockAndHideStudio();
  };

  useEffect(() => {
    if (section !== 'studio') return;
    if (portraits['default-1'] || portraits['default-2']) return;
    let active = true;
    import('./utils/portraitExtractor')
      .then(({ getExtractedPortraits }) => getExtractedPortraits())
      .then((res) => {
        if (active) setPortraits(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [section, portraits]);

  const selectedMatchGoalIds = useMemo(
    () =>
      config.matches
        .map((m) => m.sourceGoalId)
        .filter((id): id is string => Boolean(id)),
    [config.matches]
  );

  const isScheduleDesign =
    config.template === 'serie-a-fixtures' ||
    config.template === 'weekend-schedule-gold';
  const isHeroDesign = config.template === 'matchday-hero';
  const isStandingsDesign = isStandingsTemplate(config.template);
  const isTopScorersDesign = isTopScorersTemplate(config.template);
  const isTeamResultsDesign = config.template === 'team-results-pro';
  const isPurpleGoldDesign = config.template === 'purple-gold-matchday';
  const isEmeraldDualDesign = config.template === 'emerald-dual-time';
  const isExpectedLineupDesign = isLineupTemplate(config.template);
  const isOfficialBlueLineupDesign = config.template === 'official-lineup-blue';
  const isFulltimeResultDesign = config.template === 'fulltime-result-frame';
  const isScoresGoldStripDesign = config.template === 'scores-gold-strip';
  const isNeonMatchdayDesign = config.template === 'neon-matchday-frame';
  const isKnockoutBracketDesign = config.template === 'knockout-bracket';
  const isGoldVsMatchcardDesign = config.template === 'gold-vs-matchcard';
  const isCyanSplitDesign = config.template === 'cyan-split-matchday';
  const hasStandingsData = Boolean(
    config.standings && config.standings.length > 0
  );
  const hasTopScorersData = Boolean(
    config.topScorers && config.topScorers.length > 0
  );
  const hasStudioData =
    config.matches.length > 0 ||
    hasStandingsData ||
    hasTopScorersData ||
    isExpectedLineupDesign ||
    isFulltimeResultDesign ||
    isKnockoutBracketDesign;

  const [topScorersLoading, setTopScorersLoading] = useState(false);
  const [topScorersError, setTopScorersError] = useState<string | null>(null);
  const [knockoutLoading, setKnockoutLoading] = useState(false);
  const [knockoutError, setKnockoutError] = useState<string | null>(null);

  const attemptedLineupPhotoSigsRef = useRef<Set<string>>(new Set());
  const attemptedTopScorerPhotoSigsRef = useRef<Set<string>>(new Set());

  // Automatically resolve missing player portraits for visible Top Scorers
  useEffect(() => {
    if (!isTopScorersDesign || topScorersLoading) return;
    const list = config.topScorers || [];
    if (list.length === 0) return;
    const defaultLimit = config.template === 'top-scorers-gold-cards' ? 5 : 10;
    const limit = Math.max(3, Math.min(15, config.topScorersLimit ?? defaultLimit));
    const missing = list
      .slice(0, limit)
      .filter(
        (s) =>
          !s.playerPhoto &&
          s.playerName.trim().length >= 2 &&
          !/^(لاعب|Joueur)\s+\d+$/i.test(s.playerName.trim())
      );
    if (missing.length === 0) return;

    const sig = `${config.leagueId || config.tournamentTitle || ''}|${limit}|${missing
      .map((s) => `${s.playerId || s.rank}:${s.playerName.trim()}`)
      .join(',')}`;
    if (attemptedTopScorerPhotoSigsRef.current.has(sig)) return;
    attemptedTopScorerPhotoSigsRef.current.add(sig);

    let cancelled = false;
    import('./components/TopScorersEditor')
      .then(({ resolveTopScorerPhotos }) => resolveTopScorerPhotos(list, limit))
      .then((resolvedMap) => {
        if (cancelled || Object.keys(resolvedMap).length === 0) return;
        setConfig((prev) => {
          const curr = prev.topScorers || [];
          if (curr.length === 0) return prev;
          let changed = false;
          const next = curr.map((sc, idx) => {
            if (sc.playerPhoto) return sc;
            const key = sc.playerId || `${sc.rank}-${idx}`;
            const url = resolvedMap[key];
            if (!url) return sc;
            changed = true;
            return { ...sc, playerPhoto: url };
          });
          if (!changed) return prev;
          return { ...prev, topScorers: next };
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    isTopScorersDesign,
    topScorersLoading,
    config.template,
    config.leagueId,
    config.tournamentTitle,
    config.topScorers,
    config.topScorersLimit,
  ]);

  useEffect(() => {
    if (!isExpectedLineupDesign || expectedLineupLoading) return;
    const lineup = resolveExpectedLineup(config);
    if (lineup.playerDisplayMode === 'jerseys') return;

    const missingPlayers = lineup.players.filter(
      (p) =>
        !p.photoUrl &&
        p.name.trim().length >= 2 &&
        !/^(لاعب|Joueur)\s+\d+$/i.test(p.name.trim())
    );
    if (missingPlayers.length === 0) return;

    const sig = `${lineup.teamId || lineup.teamName || ''}|${missingPlayers
      .map((p) => `${p.id}:${p.name.trim()}`)
      .join(',')}`;
    if (attemptedLineupPhotoSigsRef.current.has(sig)) return;
    attemptedLineupPhotoSigsRef.current.add(sig);

    let cancelled = false;
    fetchLineupPlayerPhotos(missingPlayers, {
      teamId: lineup.teamId,
      teamName: lineup.teamName,
      teamNameEn: lineup.teamNameEn,
    })
      .then((resolvedPhotos) => {
        if (cancelled || Object.keys(resolvedPhotos).length === 0) return;
        setConfig((prev) => {
          if (!isLineupTemplate(prev.template)) return prev;
          const currLineup = resolveExpectedLineup(prev);
          let changed = false;
          const nextPlayers = currLineup.players.map((p) => {
            if (p.photoUrl) return p;
            const url = resolvedPhotos[p.id];
            if (!url) return p;
            changed = true;
            return { ...p, photoUrl: url };
          });
          if (!changed) return prev;
          return {
            ...prev,
            expectedLineup: {
              ...currLineup,
              players: nextPlayers,
            },
          };
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    isExpectedLineupDesign,
    expectedLineupLoading,
    config.template,
    config.expectedLineup,
  ]);

  const computeStandingsFromStudioMatches = (
    matches: MatchItem[],
    title?: string
  ): GoalApiStandingRow[] => {
    if (!matches.length) return [];
    const computed = calculateCompetitionStandings({
      league: { name: title || '' },
      matches: matches.map((m) => ({
        id: m.id,
        round: m.roundLabel || undefined,
        kickoffIso: m.kickoffIso || undefined,
        status:
          typeof m.homeScore === 'number' && typeof m.awayScore === 'number'
            ? 'FINISHED'
            : 'SCHEDULED',
        homeTeam: m.homeTeam,
        homeTeamId: m.homeTeamId,
        homeLogo: m.homeCustomLogo,
        homeScore: m.homeScore ?? null,
        awayTeam: m.awayTeam,
        awayTeamId: m.awayTeamId,
        awayLogo: m.awayCustomLogo,
        awayScore: m.awayScore ?? null,
      })),
    });
    return computed.standings;
  };

  const fetchStandingsForLeague = async (leagueId: string) => {
    if (!leagueId || leagueId === 'league') {
      const localRows = computeStandingsFromStudioMatches(
        config.matches,
        config.tournamentTitle
      );
      if (localRows.length > 0) {
        setConfig((prev) => ({
          ...prev,
          standings: localRows,
          standingsTitle: prev.standingsTitle || tr('جدول الترتيب', 'Classement'),
          standingsGroup: localRows[0]?.groupName || undefined,
          standingsRange: prev.standingsRange || 'all',
          standingsStartRank: prev.standingsStartRank ?? 1,
          standingsEndRank: prev.standingsEndRank ?? 20,
        }));
      }
      return;
    }
    setStandingsLoading(true);
    setStandingsError(null);
    try {
      const res = await fetch(
        `/api/goalapi/league/${encodeURIComponent(leagueId)}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok || !json.leagueCenter) {
        setStandingsError(
          json?.message ||
            tr(
              'تعذر حساب جدول الترتيب لهذا الدوري.',
              'Impossible de calculer le classement.'
            )
        );
        return;
      }
      const lc = json.leagueCenter;
      let rows: GoalApiStandingRow[] = Array.isArray(lc.standings)
        ? lc.standings
        : [];
      if (rows.length === 0 && config.matches.length > 0) {
        rows = computeStandingsFromStudioMatches(
          config.matches,
          pickLocalizedText(lc.league?.name, lc.league?.nameEn, lang) ||
            config.tournamentTitle
        );
      }
      if (rows.length === 0) {
        setStandingsError(
          tr(
            'هذه البطولة لا تملك جدول ترتيب نقاط (يمكنك اختيار دوري آخر من قسم المباريات).',
            'Cette compétition ne dispose pas de classement par points.'
          )
        );
        return;
      }
      const scorersList: GoalApiTopScorer[] = Array.isArray(lc.topScorers)
        ? lc.topScorers
        : [];
      setConfig((prev) => ({
        ...prev,
        leagueId: lc.league?.id || leagueId,
        tournamentTitle:
          pickLocalizedText(lc.league?.name, lc.league?.nameEn, lang) ||
          prev.tournamentTitle,
        leagueLogo: toProxiedLogo(lc.league?.logo) || prev.leagueLogo,
        standings: rows,
        standingsTitle: prev.standingsTitle || tr('جدول الترتيب', 'Classement'),
        standingsGroup: rows[0]?.groupName || undefined,
        standingsRange: prev.standingsRange || 'all',
        standingsStartRank: prev.standingsStartRank ?? 1,
        standingsEndRank: prev.standingsEndRank ?? 20,
        ...(scorersList.length > 0
          ? {
              topScorers: scorersList,
              topScorersTitle:
                prev.topScorersTitle ||
                tr('ترتيب الهدافين', 'Classement Buteurs'),
              topScorersLimit: prev.topScorersLimit ?? 10,
              topScorersShowAssists: prev.topScorersShowAssists ?? true,
            }
          : {}),
      }));
    } catch {
      const localRows = computeStandingsFromStudioMatches(
        config.matches,
        config.tournamentTitle
      );
      if (localRows.length > 0) {
        setConfig((prev) => ({
          ...prev,
          standings: localRows,
          standingsTitle: prev.standingsTitle || tr('جدول الترتيب', 'Classement'),
          standingsGroup: localRows[0]?.groupName || undefined,
          standingsRange: prev.standingsRange || 'all',
          standingsStartRank: prev.standingsStartRank ?? 1,
          standingsEndRank: prev.standingsEndRank ?? 20,
        }));
      } else {
        setStandingsError(
          tr(
            'تعذر الاتصال بالخادم لحساب جدول الترتيب.',
            'Erreur de connexion lors du calcul du classement.'
          )
        );
      }
    } finally {
      setStandingsLoading(false);
    }
  };

  const fetchTopScorersForLeague = async (leagueId: string) => {
    if (!leagueId || leagueId === 'league') {
      setTopScorersError(
        tr(
          'اختر أي بطولة من قسم المباريات ثم اضغط على «تصميم الهدافين».',
          'Choisissez une compétition dans Matchs puis cliquez sur « Design Buteurs ».'
        )
      );
      return;
    }
    setTopScorersLoading(true);
    setTopScorersError(null);
    try {
      const res = await fetch(
        `/api/goalapi/league/${encodeURIComponent(leagueId)}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok || !json.leagueCenter) {
        setTopScorersError(
          json?.message ||
            tr(
              'تعذر جلب قائمة الهدافين لهذه البطولة.',
              'Impossible de charger les buteurs de cette compétition.'
            )
        );
        return;
      }
      const lc = json.leagueCenter;
      const scorersList: GoalApiTopScorer[] = Array.isArray(lc.topScorers)
        ? lc.topScorers
        : [];
      if (scorersList.length === 0) {
        setTopScorersError(
          tr(
            'لا توجد قائمة هدافين متاحة لهذه البطولة حالياً — اختر بطولة أخرى من قسم المباريات.',
            'Aucun buteur disponible pour cette compétition — choisissez-en une autre dans Matchs.'
          )
        );
        return;
      }
      const seasonLabel = lc.standingsMeta?.seasonLabel || '';
      setConfig((prev) => ({
        ...prev,
        leagueId: lc.league?.id || leagueId,
        tournamentTitle:
          pickLocalizedText(lc.league?.name, lc.league?.nameEn, lang) ||
          prev.tournamentTitle,
        leagueLogo: toProxiedLogo(lc.league?.logo) || prev.leagueLogo,
        dateHeading: seasonLabel
          ? `${tr('موسم', 'Saison')} ${seasonLabel}`
          : prev.dateHeading,
        topScorers: scorersList,
        topScorersTitle:
          prev.topScorersTitle ||
          (prev.template === 'top-scorers-gold-cards'
            ? tr('ترتيب هدافي', 'MEILLEURS BUTEURS')
            : tr('ترتيب الهدافين', 'Classement Buteurs')),
        topScorersLimit:
          prev.topScorersLimit ??
          (prev.template === 'top-scorers-gold-cards' ? 5 : 10),
        topScorersShowAssists: prev.topScorersShowAssists ?? true,
      }));
    } catch {
      setTopScorersError(
        tr(
          'تعذر الاتصال بالخادم لجلب ترتيب الهدافين.',
          'Erreur de connexion lors du chargement des buteurs.'
        )
      );
    } finally {
      setTopScorersLoading(false);
    }
  };

  const fetchKnockoutBracketForLeague = async (
    leagueId: string,
    refresh = false
  ) => {
    if (!leagueId || leagueId === 'league') {
      setKnockoutError(
        tr(
          'اختر أي بطولة من الزر أعلاه ليتم حساب شجرة خروج المغلوب تلقائياً.',
          'Choisissez une compétition pour calculer le tableau automatiquement.'
        )
      );
      return;
    }
    setKnockoutLoading(true);
    setKnockoutError(null);
    try {
      const qs = refresh ? '?refresh=1' : '';
      const res = await fetch(
        `/api/goalapi/league/${encodeURIComponent(leagueId)}${qs}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok || !json.leagueCenter) {
        setKnockoutError(
          json?.message ||
            tr(
              'تعذر جلب بيانات البطولة لحساب شجرة خروج المغلوب.',
              'Impossible de charger la compétition pour calculer le tableau.'
            )
        );
        return;
      }
      const lc = json.leagueCenter;
      const computed: GoalApiComputedKnockoutBracket | undefined =
        lc.knockoutBracket;
      if (!computed || computed.source === 'empty') {
        setKnockoutError(
          tr(
            'لا توجد مباريات إقصائية أو جدول ترتيب كافٍ لهذه البطولة حالياً.',
            'Aucun match à élimination directe ni classement suffisant pour cette compétition.'
          )
        );
        return;
      }
      const leagueDisplayName =
        pickLocalizedText(lc.league?.name, lc.league?.nameEn, lang) ||
        config.tournamentTitle;
      setConfig((prev) => ({
        ...prev,
        leagueId: lc.league?.id || leagueId,
        tournamentTitle: leagueDisplayName || prev.tournamentTitle,
        leagueLogo: toProxiedLogo(lc.league?.logo) || prev.leagueLogo,
        knockoutBracket: buildKnockoutConfigFromTournament(
          computed,
          { id: lc.league?.id || leagueId, name: leagueDisplayName },
          prev.knockoutBracket,
          lang
        ),
      }));
    } catch {
      setKnockoutError(
        tr(
          'تعذر الاتصال بالخادم لحساب شجرة البطولة.',
          'Erreur de connexion lors du calcul du tableau.'
        )
      );
    } finally {
      setKnockoutLoading(false);
    }
  };

  const handleSelectTemplate = (tpl: ThemeTemplateId) => {
    setStandingsError(null);
    setTopScorersError(null);
    setConfig((prev) => ({
      ...prev,
      template: tpl,
      aspect:
        tpl === 'afcon-emerald' ||
        tpl === 'matchday-hero' ||
        tpl === 'scores-gold-strip' ||
        tpl === 'neon-matchday-frame' ||
        tpl === 'gold-vs-matchcard'
          ? '1:1'
          : tpl === 'cyan-split-matchday' && prev.aspect === '1:1'
          ? '4:5'
          : (prev.template === 'afcon-emerald' ||
              prev.template === 'matchday-hero' ||
              prev.template === 'scores-gold-strip' ||
              prev.template === 'neon-matchday-frame' ||
              prev.template === 'gold-vs-matchcard') &&
            prev.aspect === '1:1'
          ? '4:5'
          : prev.aspect,
      accentColorOverride: undefined,
      ...(isLineupTemplate(tpl) && !prev.expectedLineup
        ? {
            expectedLineup: prev.matches[0]
              ? {
                  ...createDefaultExpectedLineup(lang),
                  headline: getDefaultLineupHeadline(false, lang),
                  isOfficial: false,
                  ...(tpl === 'official-lineup-blue'
                    ? {
                        jerseyColor: '#D6151C',
                        jerseyTrimColor: '#0A6E38',
                        gkJerseyColor: '#0B63F6',
                        playerDisplayMode: 'photos' as const,
                      }
                    : tpl === 'lineup-ucl-navy'
                    ? {
                        jerseyColor: '#B91C1C',
                        jerseyTrimColor: '#1D4ED8',
                        gkJerseyColor: '#16A34A',
                        playerDisplayMode: 'photos' as const,
                      }
                    : {}),
                  teamName: prev.matches[0].homeTeam,
                  teamNameEn: prev.matches[0].homeTeamEn,
                  teamId: prev.matches[0].homeTeamId,
                  teamLogo: prev.matches[0].homeCustomLogo,
                  opponentName: prev.matches[0].awayTeam,
                  opponentLogo: prev.matches[0].awayCustomLogo,
                  kickoffTime: prev.matches[0].kickoffTime || '20:00',
                  subHeadline:
                    prev.matches[0].leagueName ||
                    prev.tournamentTitle ||
                    createDefaultExpectedLineup(lang).subHeadline,
                  matchMeta: [
                    prev.matches[0].matchDate,
                    prev.matches[0].kickoffTime,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                }
              : {
                  ...createDefaultExpectedLineup(lang),
                  headline: getDefaultLineupHeadline(false, lang),
                  isOfficial: false,
                  ...(tpl === 'official-lineup-blue'
                    ? {
                        opponentName: lang === 'fr' ? 'Niger' : 'النيجر',
                        kickoffTime: '20:00',
                        jerseyColor: '#D6151C',
                        jerseyTrimColor: '#0A6E38',
                        gkJerseyColor: '#0B63F6',
                        playerDisplayMode: 'photos' as const,
                      }
                    : tpl === 'lineup-ucl-navy'
                    ? {
                        opponentName: lang === 'fr' ? 'Adversaire' : 'المنافس',
                        kickoffTime: '20:00',
                        jerseyColor: '#B91C1C',
                        jerseyTrimColor: '#1D4ED8',
                        gkJerseyColor: '#16A34A',
                        playerDisplayMode: 'photos' as const,
                      }
                    : {}),
                },
          }
        : {}),
      ...(tpl === 'fulltime-result-frame' && !prev.fulltimeResult
        ? {
            fulltimeResult: prev.matches[0]
              ? createFulltimeResultFromMatch(prev.matches[0], {
                  tournamentTitle: prev.tournamentTitle,
                  leagueBadgeText: prev.leagueBadgeText,
                  leagueLogo: prev.leagueLogo,
                  lang,
                })
              : createDefaultFulltimeResult(lang),
          }
        : {}),
      ...(tpl === 'knockout-bracket' && !prev.knockoutBracket
        ? {
            knockoutBracket:
              prev.matches.length >= 2
                ? populateKnockoutBracketFromMatches(prev.matches, undefined, lang)
                : createDefaultKnockoutBracket('32', lang),
          }
        : {}),
      ...(tpl === 'top-scorers-gold-cards'
        ? {
            topScorersLimit:
              !prev.topScorersLimit || prev.topScorersLimit >= 10
                ? 5
                : prev.topScorersLimit,
            topScorersTitle:
              !prev.topScorersTitle ||
              prev.topScorersTitle === 'ترتيب الهدافين' ||
              prev.topScorersTitle === 'Classement Buteurs'
                ? tr('ترتيب هدافي', 'MEILLEURS BUTEURS')
                : prev.topScorersTitle,
          }
        : tpl === 'league-top-scorers'
        ? {
            topScorersLimit:
              !prev.topScorersLimit || prev.topScorersLimit === 5
                ? 10
                : prev.topScorersLimit,
            topScorersTitle:
              !prev.topScorersTitle ||
              prev.topScorersTitle === 'ترتيب هدافي' ||
              prev.topScorersTitle === 'MEILLEURS BUTEURS'
                ? tr('ترتيب الهدافين', 'Classement Buteurs')
                : prev.topScorersTitle,
          }
        : tpl === 'standings-yellow-overlay'
        ? {
            ...(prev.standingsRange === 'all' || !prev.standingsRange
              ? {
                  standingsRange: 'custom' as const,
                  standingsStartRank: 1,
                  standingsEndRank: 5,
                }
              : {}),
          }
        : tpl === 'standings-orange-pills'
        ? {
            ...(prev.standingsRange === 'custom' &&
            prev.standingsStartRank === 1 &&
            (prev.standingsEndRank ?? 20) <= 6
              ? {
                  standingsRange: 'all' as const,
                  standingsStartRank: 1,
                  standingsEndRank: 20,
                }
              : {}),
          }
        : {}),
    }));
    if (
      tpl === 'fulltime-result-frame' &&
      !config.fulltimeResult &&
      config.matches[0]?.sourceGoalId
    ) {
      const sourceId = config.matches[0].sourceGoalId;
      fetch(`/api/goalapi/match/${encodeURIComponent(sourceId)}`)
        .then((r) => r.json())
        .then(
          (json: { ok?: boolean; matchCenter?: GoalApiMatchCenterData }) => {
            if (!json?.ok || !json.matchCenter) return;
            const mc = json.matchCenter;
            const mapped = mapMatchEventsToResultScorers(mc.events || []);
            setConfig((prev) => {
              if (
                prev.template !== 'fulltime-result-frame' ||
                !prev.fulltimeResult ||
                prev.fulltimeResult.sourceMatchId !== sourceId
              ) {
                return prev;
              }
              return {
                ...prev,
                fulltimeResult: {
                  ...prev.fulltimeResult,
                  homeScorers: mapped.homeScorers,
                  awayScorers: mapped.awayScorers,
                  ...(typeof mc.fixture?.homeScore === 'number'
                    ? { homeScore: String(mc.fixture.homeScore) }
                    : {}),
                  ...(typeof mc.fixture?.awayScore === 'number'
                    ? { awayScore: String(mc.fixture.awayScore) }
                    : {}),
                },
              };
            });
          }
        )
        .catch(() => {});
    }
    if (
      isLineupTemplate(tpl) &&
      !config.expectedLineup &&
      config.matches[0]?.homeTeamId
    ) {
      const firstM = config.matches[0];
      const autoTeamId = firstM.homeTeamId!;
      const excludeId = firstM.sourceGoalId;
      setExpectedLineupLoading(true);
      fetchTeamExpectedLineup(autoTeamId, {
        excludeFixtureId: excludeId,
        matchId: firstM.sourceGoalId,
        side: 'home',
        matchDate: firstM.kickoffIso,
        teamNameEn: firstM.homeTeamEn,
        teamNameAr: firstM.homeTeam,
        opponentNameEn: firstM.awayTeamEn,
        opponentNameAr: firstM.awayTeam,
        lang,
      })
        .then((resolved) => {
          if (!resolved) return;
          setConfig((prev) => {
            if (
              !isLineupTemplate(prev.template) ||
              !prev.expectedLineup ||
              prev.expectedLineup.teamId !== autoTeamId
            ) {
              return prev;
            }
            const nextHeadline = isGenericLineupHeadline(prev.expectedLineup.headline)
              ? getDefaultLineupHeadline(resolved.isOfficial, lang)
              : prev.expectedLineup.headline;
            return {
              ...prev,
              expectedLineup: {
                ...prev.expectedLineup,
                headline: nextHeadline,
                isOfficial: resolved.isOfficial,
                formation: resolved.formation,
                coachName: prev.expectedLineup.coachName || resolved.coach,
                players: resolved.players,
                teamSquad: resolved.squad,
                sourceLabel: resolved.sourceLabel,
              },
            };
          });
        })
        .catch(() => {})
        .finally(() => {
          setExpectedLineupLoading(false);
        });
    }
    if (
      isStandingsTemplate(tpl) &&
      (!config.standings || config.standings.length === 0)
    ) {
      if (config.leagueId) {
        fetchStandingsForLeague(config.leagueId);
      } else if (config.matches.length > 0) {
        const localRows = computeStandingsFromStudioMatches(
          config.matches,
          config.tournamentTitle
        );
        if (localRows.length > 0) {
          setConfig((prev) => ({
            ...prev,
            standings: localRows,
            standingsTitle: prev.standingsTitle || tr('جدول الترتيب', 'Classement'),
            standingsGroup: localRows[0]?.groupName || undefined,
            standingsRange:
              tpl === 'standings-yellow-overlay'
                ? 'custom'
                : prev.standingsRange || 'all',
            standingsStartRank: prev.standingsStartRank ?? 1,
            standingsEndRank:
              tpl === 'standings-yellow-overlay'
                ? 5
                : prev.standingsEndRank ?? 20,
          }));
        }
      }
    }
    if (
      isTopScorersTemplate(tpl) &&
      (!config.topScorers || config.topScorers.length === 0) &&
      config.leagueId
    ) {
      fetchTopScorersForLeague(config.leagueId);
    }
    if (tpl === 'knockout-bracket') {
      const targetLeagueId = config.leagueId || config.matches[0]?.leagueId;
      if (
        targetLeagueId &&
        targetLeagueId !== 'league' &&
        config.knockoutBracket?.sourceLeagueId !== targetLeagueId
      ) {
        void fetchKnockoutBracketForLeague(targetLeagueId, false);
      }
    }
  };

  const handleUploadHeroPortrait = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setConfig((prev) => {
          if (prev.matches.length === 0) return prev;
          const nextMatches = [...prev.matches];
          nextMatches[0] = {
            ...nextMatches[0],
            portraitSource: 'custom',
            customPortraitUrl: reader.result as string,
          };
          return { ...prev, matches: nextMatches };
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const [heroPlayerPickerOpen, setHeroPlayerPickerOpen] = useState(false);
  const [design1PlayerSide, setDesign1PlayerSide] = useState<'home' | 'away' | null>(null);
  const [design1EditSide, setDesign1EditSide] = useState<'home' | 'away' | null>(null);
  const [teamResultsPlayerPickerOpen, setTeamResultsPlayerPickerOpen] =
    useState(false);

  const handleUploadDesign1Player = (side: 'home' | 'away', file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result as string;
        setConfig((prev) => {
          if (prev.matches.length === 0) return prev;
          const nextMatches = [...prev.matches];
          nextMatches[0] = {
            ...nextMatches[0],
            ...(side === 'home'
              ? { homePlayerUrl: dataUrl }
              : { awayPlayerUrl: dataUrl }),
          };
          return { ...prev, matches: nextMatches };
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const updateDesign1PlayerTransform = (
    side: 'home' | 'away',
    patch: Partial<PlayerTransform>
  ) => {
    setConfig((prev) => {
      if (prev.matches.length === 0) return prev;
      const nextMatches = [...prev.matches];
      const key = side === 'home' ? 'homePlayerTransform' : 'awayPlayerTransform';
      nextMatches[0] = {
        ...nextMatches[0],
        [key]: {
          scale: 1,
          x: 0,
          y: 0,
          flipX: false,
          ...(nextMatches[0][key] || {}),
          ...patch,
        },
      };
      return { ...prev, matches: nextMatches };
    });
  };

  const handleUploadTeamResultsPlayer = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setConfig((prev) => ({
          ...prev,
          teamResultsPlayerUrl: reader.result as string,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const updateTeamResultsPlayerTransform = (patch: Partial<PlayerTransform>) => {
    setConfig((prev) => ({
      ...prev,
      teamResultsPlayerTransform: {
        scale: 1,
        x: 0,
        y: 0,
        flipX: false,
        ...(prev.teamResultsPlayerTransform || {}),
        ...patch,
      },
    }));
  };

  const isCurrentTransparent =
    getTemplateBackgroundConfig(config).colorPreset === 'transparent';

  const handleToggleTransparentBackground = (
    targetTemplate: ThemeTemplateId = config.template
  ) => {
    setConfig((prev) => {
      const current = getTemplateBackgroundConfig(prev, targetTemplate);
      const nextIsTransparent = current.colorPreset !== 'transparent';
      return {
        ...prev,
        templateBackgrounds: {
          ...(prev.templateBackgrounds || {}),
          [targetTemplate]: {
            ...current,
            colorPreset: nextIsTransparent ? 'transparent' : 'default',
            backdropType: nextIsTransparent ? 'none' : 'default',
          },
        },
      };
    });
  };

  // Live-sync Studio match kickoff times, dates, and preset timezone note whenever timezone or language changes
  useEffect(() => {
    const tzPreset = getTimezonePreset(timezoneId);
    const nextPresetNote = lang === 'fr' ? tzPreset.noteFr : tzPreset.noteAr;
    setConfig((prev) => {
      let changed = false;
      const nextMatches = prev.matches.map((m) => {
        if (!m.kickoffIso) return m;
        const nextTime = formatLocalKickoff(m.kickoffIso, m.kickoffTime, timezoneId);
        const nextDate = formatLocalMatchDate(m.kickoffIso, m.matchDate, lang, timezoneId);
        if (nextTime !== m.kickoffTime || nextDate !== m.matchDate) {
          changed = true;
          return { ...m, kickoffTime: nextTime, matchDate: nextDate };
        }
        return m;
      });

      const nextNote = isPresetTimezoneNote(prev.timezoneNote)
        ? nextPresetNote
        : prev.timezoneNote;
      if (nextNote !== prev.timezoneNote) {
        changed = true;
      }

      const nextDateHeading =
        nextMatches[0]?.matchDate && prev.matches[0]?.matchDate === prev.dateHeading
          ? nextMatches[0].matchDate
          : prev.dateHeading;
      if (nextDateHeading !== prev.dateHeading) {
        changed = true;
      }

      let nextExpectedLineup = prev.expectedLineup;
      if (prev.expectedLineup && nextMatches[0]?.kickoffIso) {
        const updatedKo = formatLocalKickoff(
          nextMatches[0].kickoffIso,
          prev.expectedLineup.kickoffTime,
          timezoneId
        );
        if (updatedKo !== prev.expectedLineup.kickoffTime) {
          changed = true;
          nextExpectedLineup = {
            ...prev.expectedLineup,
            kickoffTime: updatedKo,
          };
        }
      }

      if (!changed) return prev;
      return {
        ...prev,
        matches: nextMatches,
        timezoneNote: nextNote,
        dateHeading: nextDateHeading,
        expectedLineup: nextExpectedLineup,
      };
    });
  }, [timezoneId, lang]);

  const posterConfig: PosterConfig = useMemo(
    () => ({ ...config, lang, timezoneId }),
    [config, lang, timezoneId]
  );

  const handleExport = async (overrideTemplate?: ThemeTemplateId) => {
    const tpl = overrideTemplate || config.template;
    if (
      isStandingsTemplate(tpl) &&
      !hasStandingsData &&
      config.leagueId &&
      !standingsLoading
    ) {
      await fetchStandingsForLeague(config.leagueId);
      return;
    }
    if (
      isTopScorersTemplate(tpl) &&
      !hasTopScorersData &&
      config.leagueId &&
      !topScorersLoading
    ) {
      await fetchTopScorersForLeague(config.leagueId);
      return;
    }
    const canExport =
      isLineupTemplate(tpl) ||
      tpl === 'fulltime-result-frame' ||
      tpl === 'knockout-bracket'
        ? true
        : isStandingsTemplate(tpl)
        ? hasStandingsData
        : isTopScorersTemplate(tpl)
        ? hasTopScorersData
        : config.matches.length > 0;
    if (isExporting || !canExport) return;
    setIsExporting(true);
    try {
      const targetConfig: PosterConfig = overrideTemplate
        ? {
            ...posterConfig,
            template: overrideTemplate,
            accentColorOverride: undefined,
          }
        : posterConfig;
      const { exportPosterAsPng } = await import('./utils/exportPosterPng');
      const meta = await exportPosterAsPng(targetConfig, portraits);
      if (meta) {
        setExportResultMeta(meta);
        setExportPostStyle('facebook-pro');
        setExportDraftCaption(meta.postCaption);
        setCopiedExportField(null);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const copyExportText = async (
    text: string,
    field: 'title' | 'caption'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {}
      document.body.removeChild(ta);
    }
    setCopiedExportField(field);
    window.setTimeout(() => {
      setCopiedExportField((cur) => (cur === field ? null : cur));
    }, 2000);
  };

  const handleDesignSingleMatch = (gm: GoalApiMatch) => {
    const mapped = mapGoalMatchToStudioMatch(gm, 0, lang, timezoneId);
    const meta = deriveMetaFromMatches([mapped], lang);
    const tzNote = lang === 'fr' ? timezonePreset.noteFr : timezonePreset.noteAr;
    setConfig((prev) => ({
      ...prev,
      timezoneNote: isPresetTimezoneNote(prev.timezoneNote)
        ? tzNote
        : prev.timezoneNote,
      template:
        prev.template === 'serie-a-fixtures' ||
        isStandingsTemplate(prev.template) ||
        isTopScorersTemplate(prev.template) ||
        prev.template === 'team-results-pro' ||
        prev.template === 'scores-gold-strip'
          ? 'afcon-emerald'
          : prev.template,
      ...meta,
      focusTeam: undefined,
      standings:
        meta.leagueId && meta.leagueId === prev.leagueId
          ? prev.standings
          : undefined,
      topScorers:
        meta.leagueId && meta.leagueId === prev.leagueId
          ? prev.topScorers
          : undefined,
      kickerTitle: tr('مباراة اليوم', 'Match du jour'),
      matches: [mapped],
      ...(prev.template === 'fulltime-result-frame'
        ? {
            fulltimeResult: createFulltimeResultFromMatch(mapped, {
              tournamentTitle: meta.tournamentTitle,
              leagueBadgeText: meta.leagueBadgeText,
              leagueLogo: meta.leagueLogo,
              lang,
            }),
          }
        : {}),
    }));
    if (config.template === 'fulltime-result-frame' && mapped.sourceGoalId) {
      const sourceId = mapped.sourceGoalId;
      fetch(`/api/goalapi/match/${encodeURIComponent(sourceId)}`)
        .then((r) => r.json())
        .then(
          (json: { ok?: boolean; matchCenter?: GoalApiMatchCenterData }) => {
            if (!json?.ok || !json.matchCenter) return;
            const mc = json.matchCenter;
            const mappedScorers = mapMatchEventsToResultScorers(mc.events || []);
            setConfig((prev) => {
              if (
                prev.template !== 'fulltime-result-frame' ||
                !prev.fulltimeResult ||
                prev.fulltimeResult.sourceMatchId !== sourceId
              ) {
                return prev;
              }
              return {
                ...prev,
                fulltimeResult: {
                  ...prev.fulltimeResult,
                  homeScorers: mappedScorers.homeScorers,
                  awayScorers: mappedScorers.awayScorers,
                  ...(typeof mc.fixture?.homeScore === 'number'
                    ? { homeScore: String(mc.fixture.homeScore) }
                    : {}),
                  ...(typeof mc.fixture?.awayScore === 'number'
                    ? { awayScore: String(mc.fixture.awayScore) }
                    : {}),
                },
              };
            });
          }
        )
        .catch(() => {});
    }
    setSection('studio');
    setStudioTab('design');
  };

  const handleAddMatchToStudio = (gm: GoalApiMatch) => {
    setConfig((prev) => {
      const alreadyExists = prev.matches.some(
        (m) => m.sourceGoalId === gm.id
      );
      let nextMatches: MatchItem[];
      if (alreadyExists) {
        nextMatches = prev.matches.filter((m) => m.sourceGoalId !== gm.id);
      } else {
        const mapped = mapGoalMatchToStudioMatch(
          gm,
          prev.matches.length,
          lang,
          timezoneId
        );
        nextMatches =
          prev.matches.length >= 15
            ? [...prev.matches.slice(0, 14), mapped]
            : [...prev.matches, mapped];
      }
      const meta = deriveMetaFromMatches(nextMatches, lang);
      return {
        ...prev,
        ...meta,
        matches: nextMatches,
      };
    });
  };

  const handleDesignLeagueSchedule = (
    leagueName: string,
    leagueMatches: GoalApiMatch[],
    options?: {
      headerLogo?: string;
      roundHeading?: string;
      dateHeading?: string;
      template?: ThemeTemplateId;
      focusTeam?: {
        id?: string;
        name: string;
        logo?: string;
      };
    }
  ) => {
    const mappedList = leagueMatches
      .slice(0, 15)
      .map((m, idx) => mapGoalMatchToStudioMatch(m, idx, lang, timezoneId));
    const first = mappedList[0];
    setConfig((prev) => ({
      ...prev,
      template: options?.template || 'serie-a-fixtures',
      tournamentTitle: leagueName,
      leagueId: first?.leagueId,
      leagueLogo: toProxiedLogo(options?.headerLogo) || first?.leagueLogo,
      leagueBadgeText: leagueName.slice(0, 8).toUpperCase(),
      roundHeading:
        options?.roundHeading ||
        first?.roundLabel ||
        tr('جدول الجولة', 'Programme'),
      dateHeading:
        options?.dateHeading || first?.matchDate || tr('اليوم', "Aujourd'hui"),
      focusTeam: options?.focusTeam
        ? {
            ...options.focusTeam,
            logo: toProxiedLogo(options.focusTeam.logo),
          }
        : undefined,
      showFlags: true,
      standings:
        first?.leagueId && first.leagueId === prev.leagueId
          ? prev.standings
          : undefined,
      matches: mappedList,
    }));
    setSection('studio');
    setStudioTab('design');
  };

  const handleDesignLeagueStandings = (
    league: { id?: string; name: string; logo?: string; country?: string },
    standings: GoalApiStandingRow[]
  ) => {
    setStandingsError(null);
    setConfig((prev) => ({
      ...prev,
      template: 'standings-yellow-overlay',
      leagueId: league.id,
      tournamentTitle: league.name,
      leagueLogo: toProxiedLogo(league.logo),
      leagueBadgeText: league.name.slice(0, 8).toUpperCase(),
      dateHeading: formatLocalMatchDate(new Date().toISOString(), undefined, lang),
      showFlags: true,
      standings,
      standingsTitle: tr('جدول الترتيب', 'Classement'),
      standingsGroup: standings[0]?.groupName || undefined,
      standingsRange: 'custom',
      standingsStartRank: 1,
      standingsEndRank: 5,
    }));
    setSection('studio');
    setStudioTab('design');
  };

  const handleDesignLeagueTopScorers = (
    league: { id?: string; name: string; logo?: string; country?: string },
    topScorers: GoalApiTopScorer[],
    seasonLabel?: string
  ) => {
    setTopScorersError(null);
    setConfig((prev) => ({
      ...prev,
      template: 'top-scorers-gold-cards',
      leagueId: league.id,
      tournamentTitle: league.name,
      leagueLogo: toProxiedLogo(league.logo),
      leagueBadgeText: league.name.slice(0, 8).toUpperCase(),
      dateHeading: seasonLabel
        ? `${tr('موسم', 'Saison')} ${seasonLabel}`
        : formatLocalMatchDate(new Date().toISOString(), undefined, lang),
      showFlags: true,
      topScorers,
      topScorersTitle: tr('ترتيب هدافي', 'MEILLEURS BUTEURS'),
      topScorersLimit: 5,
      topScorersShowAssists: prev.topScorersShowAssists ?? true,
    }));
    setSection('studio');
    setStudioTab('design');
  };

  const handleDesignLeagueKnockoutBracket = (
    league: { id?: string; name: string; logo?: string; country?: string },
    computed: GoalApiComputedKnockoutBracket
  ) => {
    setKnockoutError(null);
    setConfig((prev) => ({
      ...prev,
      template: 'knockout-bracket',
      aspect: '4:5',
      accentColorOverride: undefined,
      leagueId: league.id || prev.leagueId,
      tournamentTitle: league.name || prev.tournamentTitle,
      leagueLogo: toProxiedLogo(league.logo) || prev.leagueLogo,
      knockoutBracket: buildKnockoutConfigFromTournament(
        computed,
        { id: league.id, name: league.name },
        prev.knockoutBracket,
        lang
      ),
    }));
    setSection('studio');
    setStudioTab('design');
  };

  const handleDesignTeamLineup = (payload: {
    fixture: GoalApiMatch;
    side: 'home' | 'away';
    formation?: string;
    coach?: string;
    isOfficial?: boolean;
    sourceLabel?: string;
    squad?: GoalApiSquadPlayer[];
    starting?: Array<{
      id: string;
      name: string;
      number: string;
      positionAr: string;
      photoUrl?: string;
      rating?: string;
      isCaptain?: boolean;
    }>;
  }) => {
    const {
      fixture,
      side,
      formation,
      coach,
      starting = [],
      squad,
      sourceLabel,
    } = payload;
    const isHome = side === 'home';
    const hasProvidedStarting = starting.length > 0;
    const hasOfficialLineup =
      typeof payload.isOfficial === 'boolean'
        ? payload.isOfficial
        : hasProvidedStarting;
    const normFormation = normalizeFormationId(formation || '4-3-3');
    const defSlots = LINEUP_FORMATIONS[normFormation].slots;
    const base = config.expectedLineup || createDefaultExpectedLineup(lang);
    const selectedTeamId = isHome ? fixture.homeTeamId : fixture.awayTeamId;
    const selectedTeamName = isHome
      ? pickLocalizedText(fixture.homeTeam, fixture.homeTeamEn, lang)
      : pickLocalizedText(fixture.awayTeam, fixture.awayTeamEn, lang);

    const mappedPlayers = defSlots.map((slot, idx) => {
      const sp = starting[idx];
      return {
        id: sp?.id || `lineup-p-${idx + 1}`,
        name: sp?.name || `${lang === 'fr' ? 'Joueur' : 'لاعب'} ${idx + 1}`,
        number: sp?.number || String(idx + 1),
        positionCode: slot.positionCode,
        photoUrl: sp?.photoUrl,
        rating: sp?.rating,
        isCaptain: Boolean(sp?.isCaptain),
      };
    });

    const launchToken = `lu-${Date.now()}-${selectedTeamId || selectedTeamName}`;

    setConfig((prev) => ({
      ...prev,
      template:
        prev.template === 'official-lineup-blue' ||
        prev.template === 'lineup-ucl-navy'
          ? prev.template
          : 'expected-lineup',
      aspect: prev.aspect === '1:1' ? '4:5' : prev.aspect,
      expectedLineup: {
        ...base,
        headline: getDefaultLineupHeadline(hasOfficialLineup, lang),
        isOfficial: hasOfficialLineup,
        subHeadline:
          pickLocalizedText(fixture.leagueName, fixture.leagueNameEn, lang) ||
          base.subHeadline,
        teamName: selectedTeamName,
        teamNameEn: isHome ? fixture.homeTeamEn : fixture.awayTeamEn,
        teamId: selectedTeamId,
        teamLogo: toProxiedLogo(isHome ? fixture.homeLogo : fixture.awayLogo),
        opponentName: isHome
          ? pickLocalizedText(fixture.awayTeam, fixture.awayTeamEn, lang)
          : pickLocalizedText(fixture.homeTeam, fixture.homeTeamEn, lang),
        opponentLogo: toProxiedLogo(isHome ? fixture.awayLogo : fixture.homeLogo),
        kickoffTime: formatLocalKickoff(
          fixture.kickoffIso,
          fixture.kickoffTime,
          timezoneId
        ),
        matchMeta: [
          formatLocalMatchDate(
            fixture.kickoffIso,
            fixture.matchDateFormatted,
            lang,
            timezoneId
          ),
          formatLocalKickoff(fixture.kickoffIso, fixture.kickoffTime, timezoneId),
        ]
          .filter(Boolean)
          .join(' · '),
        coachName: coach || '',
        formation: normFormation,
        players: mappedPlayers,
        teamSquad: squad && squad.length > 0 ? squad : undefined,
        sourceLabel:
          sourceLabel ||
          (hasOfficialLineup
            ? tr('التشكيلة الرسمية للمباراة', 'Composition officielle du match')
            : undefined),
      },
    }));
    setSection('studio');
    setStudioTab('design');

    const alreadyHydrated = hasProvidedStarting && Boolean(squad && squad.length > 0);

    // Fetch previous match lineup reconciled with the team's current squad list
    if (selectedTeamId && !alreadyHydrated) {
      if (!hasProvidedStarting) {
        setExpectedLineupLoading(true);
      }
      fetchTeamExpectedLineup(selectedTeamId, {
        excludeFixtureId: fixture.id,
        teamNameEn: isHome ? fixture.homeTeamEn : fixture.awayTeamEn,
        teamNameAr: selectedTeamName,
        opponentNameEn: isHome ? fixture.awayTeamEn : fixture.homeTeamEn,
        opponentNameAr: isHome ? fixture.awayTeam : fixture.homeTeam,
        matchDate: fixture.kickoffIso,
        lang,
      })
        .then((resolved) => {
          if (!resolved) return;

          setConfig((prev) => {
            if (
              !isLineupTemplate(prev.template) ||
              !prev.expectedLineup ||
              prev.expectedLineup.teamId !== selectedTeamId
            ) {
              return prev;
            }

            if (hasOfficialLineup) {
              const enriched = enrichLineupPlayersWithSquad(
                prev.expectedLineup.players,
                resolved.squad
              );
              return {
                ...prev,
                expectedLineup: {
                  ...prev.expectedLineup,
                  isOfficial: true,
                  coachName: prev.expectedLineup.coachName || resolved.coach,
                  players: enriched,
                  teamSquad: resolved.squad,
                  sourceLabel:
                    resolved.squad.length > 0
                      ? tr(
                          'التشكيلة الرسمية · قائمة الفريق متاحة للتبديل',
                          'Compo officielle · Effectif prêt'
                        )
                      : prev.expectedLineup.sourceLabel,
                },
              };
            }

            // Only overwrite players if user hasn't already customized them (still placeholder ids)
            const stillPlaceholder = prev.expectedLineup.players.every((p) =>
              p.id.startsWith('lineup-p-')
            );
            const nextHeadline = isGenericLineupHeadline(prev.expectedLineup.headline)
              ? getDefaultLineupHeadline(resolved.isOfficial, lang)
              : prev.expectedLineup.headline;

            return {
              ...prev,
              expectedLineup: {
                ...prev.expectedLineup,
                headline: nextHeadline,
                isOfficial: resolved.isOfficial,
                formation: stillPlaceholder
                  ? resolved.formation
                  : prev.expectedLineup.formation,
                coachName: prev.expectedLineup.coachName || resolved.coach,
                teamSquad: resolved.squad,
                sourceLabel: resolved.sourceLabel,
                ...(stillPlaceholder && resolved.players.length > 0
                  ? { players: resolved.players }
                  : {}),
              },
            };
          });
        })
        .catch(() => {
          void launchToken;
        })
        .finally(() => {
          setExpectedLineupLoading(false);
        });
    }
  };

  const activeTemplateDef = TEMPLATE_DEFINITIONS.find(
    (t) => t.id === config.template
  );
  const activeTemplateLabel = activeTemplateDef
    ? getTemplateLabel(
        activeTemplateDef.id,
        activeTemplateDef.nameAr,
        activeTemplateDef.subtitleAr,
        lang
      ).name
    : '';

  const exportDims =
    config.aspect === '9:16'
      ? '2160 × 3840'
      : config.aspect === '1:1'
      ? '2160 × 2160'
      : '2160 × 2700';

  const designOneThemes = TEMPLATE_DEFINITIONS.filter(
    (t) =>
      t.id !== 'serie-a-fixtures' &&
      t.id !== 'weekend-schedule-gold' &&
      t.id !== 'matchday-hero' &&
      !isStandingsTemplate(t.id) &&
      !isTopScorersTemplate(t.id) &&
      t.id !== 'team-results-pro' &&
      t.id !== 'purple-gold-matchday' &&
      t.id !== 'emerald-dual-time' &&
      t.id !== 'fulltime-result-frame' &&
      t.id !== 'scores-gold-strip' &&
      t.id !== 'neon-matchday-frame' &&
      t.id !== 'knockout-bracket' &&
      t.id !== 'gold-vs-matchcard' &&
      t.id !== 'cyan-split-matchday' &&
      !isLineupTemplate(t.id)
  );

  return (
    <div
      dir={dir}
      className="min-h-[100dvh] w-full bg-[#050608] text-zinc-100 flex items-center justify-center sm:p-4"
    >
      {/* Mobile-Only Viewport Shell */}
      <div className="relative w-full h-[100dvh] sm:h-[min(860px,calc(100dvh-2rem))] sm:max-w-[430px] sm:rounded-[38px] sm:border-[6px] sm:border-zinc-800/90 sm:shadow-[0_28px_80px_rgba(0,0,0,0.85)] bg-[#090A0D] flex flex-col overflow-hidden">
        {/* Compact Mobile Top App Bar (52px) */}
        <header className="h-[52px] shrink-0 px-3.5 flex items-center justify-between gap-2 bg-[#090A0D]/95 backdrop-blur-md border-b border-zinc-800/80 z-30">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-display font-black text-base tracking-tight text-zinc-100 whitespace-nowrap truncate">
              {studioHidden || section === 'matches'
                ? tr('المباريات', 'Matchs')
                : tr('ستوديو التصاميم', 'Studio Design')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Password-Protected Hide / Unlock Entire Design Studio & All Studio Features */}
            {studioLockStatus.loaded && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleStudioHidden}
                  aria-label={
                    studioHidden
                      ? tr('فتح ستوديو التصميم بكلمة السر', 'Déverrouiller le Studio')
                      : tr('قفل وإخفاء ستوديو التصميم', 'Verrouiller et masquer le Studio')
                  }
                  title={
                    studioHidden
                      ? tr('فتح قسم ستوديو التصميم بكلمة السر', 'Déverrouiller le Studio Design')
                      : tr(
                          'إخفاء وقفل قسم ستوديو التصميم وجميع أزراره',
                          'Verrouiller et masquer le Studio Design'
                        )
                  }
                  className={`h-9 inline-flex items-center gap-1 px-2.5 rounded-xl border text-[11px] font-display font-bold active:scale-95 transition-all whitespace-nowrap shrink-0 ${
                    studioHidden
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {studioHidden ? (
                    <>
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>{tr('فتح الستوديو', 'Studio')}</span>
                    </>
                  ) : (
                    <>
                      <LockOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{tr('قفل الستوديو', 'Verrouiller')}</span>
                    </>
                  )}
                </button>

                {!studioHidden && studioToken && (
                  <button
                    type="button"
                    onClick={() => setSecurityAlertsOpen(true)}
                    aria-label={tr(
                      'سجل محاولات الدخول الخاطئة',
                      'Alertes de tentatives échouées'
                    )}
                    title={tr(
                      'سجل محاولات كلمة السر الخاطئة (5 أخطاء)',
                      'Journal des 5 tentatives échouées'
                    )}
                    className={`relative w-9 h-9 inline-flex items-center justify-center rounded-xl border active:scale-95 transition-all shrink-0 ${
                      securityAlertsCount > 0
                        ? 'border-red-500/50 bg-red-500/15 text-red-300'
                        : 'border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:text-amber-300 hover:border-amber-500/40'
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {securityAlertsCount > 0 && (
                      <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-mono-tabular font-black flex items-center justify-center leading-none">
                        {securityAlertsCount > 9 ? '9+' : securityAlertsCount}
                      </span>
                    )}
                  </button>
                )}

                {!studioHidden &&
                  studioLockStatus.configured &&
                  !studioLockStatus.envManaged && (
                    <button
                      type="button"
                      onClick={() => setStudioLockModal('change')}
                      aria-label={tr('تغيير كلمة سر الستوديو', 'Changer le mot de passe')}
                      title={tr('تغيير كلمة سر الستوديو', 'Changer le mot de passe')}
                      className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 text-zinc-400 hover:text-amber-300 hover:border-amber-500/40 active:scale-95 transition-all shrink-0"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </button>
                  )}
              </div>
            )}

            {/* Notifications & Match Alerts Button */}
            <button
              type="button"
              onClick={() => setNotificationsModalOpen(true)}
              aria-label={tr('التنبيهات وإشعارات المباريات', 'Alertes et notifications')}
              title={tr('التنبيهات وإشعارات المباريات', 'Alertes et notifications')}
              className={`relative w-9 h-9 inline-flex items-center justify-center rounded-xl border active:scale-95 transition-all shrink-0 ${
                notificationsUnreadCount > 0 ||
                (notificationSettings.enabled && watchedAlertMatches.length > 0)
                  ? 'border-amber-500/55 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-amber-500/50'
              }`}
            >
              {notificationSettings.enabled && watchedAlertMatches.length > 0 ? (
                <BellRing className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Bell className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              {notificationsUnreadCount > 0 ? (
                <span className="absolute -top-1 -end-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-mono-tabular font-black flex items-center justify-center leading-none">
                  {notificationsUnreadCount > 9 ? '9+' : notificationsUnreadCount}
                </span>
              ) : watchedAlertMatches.length > 0 ? (
                <span className="absolute -top-1 -end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-amber-500 text-zinc-950 text-[8.5px] font-mono-tabular font-black flex items-center justify-center leading-none">
                  {watchedAlertMatches.length > 9 ? '9+' : watchedAlertMatches.length}
                </span>
              ) : null}
            </button>

            {/* Timezone Selector Button (GMT, Makkah, Morocco, etc.) */}
            <button
              type="button"
              onClick={() => setTimezoneModalOpen(true)}
              aria-label={tr('تحديد التوقيت الزمني', 'Choisir le fuseau horaire')}
              title={
                lang === 'fr' ? timezonePreset.labelFr : timezonePreset.labelAr
              }
              className={`h-9 inline-flex items-center gap-1 px-2 rounded-xl border text-[11px] font-display font-bold active:scale-95 transition-all whitespace-nowrap shrink-0 ${
                timezoneId !== 'local'
                  ? 'border-amber-500/55 bg-amber-500/12 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-amber-500/50'
              }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                {lang === 'fr' ? timezonePreset.shortFr : timezonePreset.shortAr}
              </span>
            </button>

            {/* Language Switcher Button (AR / FR) */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label={tr(
                'تغيير اللغة إلى الفرنسية',
                'Passer la langue en arabe'
              )}
              title={tr('عربي / فرنسي', 'Arabe / Français')}
              className="h-9 inline-flex items-center gap-1 px-2.5 rounded-xl border border-zinc-800 bg-zinc-900/90 text-zinc-200 hover:border-amber-500/50 text-[11px] font-mono-tabular font-bold active:scale-95 transition-all whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{lang === 'ar' ? 'FR' : 'عربي'}</span>
            </button>

            {!studioHidden &&
              (section === 'studio' ? (
                <button
                  type="button"
                  onClick={() => handleExport()}
                  disabled={
                    isExporting ||
                    (isExpectedLineupDesign ||
                    isFulltimeResultDesign ||
                    isKnockoutBracketDesign
                      ? false
                      : isStandingsDesign
                      ? !hasStandingsData
                      : isTopScorersDesign
                      ? !hasTopScorersData
                      : config.matches.length === 0)
                  }
                  className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-amber-500 active:scale-95 disabled:opacity-40 text-zinc-950 font-display font-bold text-xs transition-transform whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {isExporting
                      ? tr('جارٍ التصدير...', 'Export...')
                      : tr('تحميل PNG', 'PNG')}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setSection('studio')}
                  className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 font-display font-bold text-xs active:scale-95 transition-transform whitespace-nowrap shrink-0"
                >
                  <Palette className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {tr('الستوديو', 'Studio')} (
                    {config.matches.length > 0
                      ? config.matches.length
                      : hasStandingsData
                      ? tr('ترتيب', 'Cl.')
                      : hasTopScorersData
                      ? tr('هدافين', 'But.')
                      : 0}
                    )
                  </span>
                </button>
              ))}
          </div>
        </header>

        {/* Scrollable Mobile Content Stage */}
        <main
          className={`flex-1 overflow-y-auto px-4 pt-3 ${
            studioHidden ? 'pb-6' : 'pb-20'
          }`}
        >
          {studioHidden || section === 'matches' ? (
            <MatchesHub
              hideStudio={studioHidden}
              selectedMatchGoalIds={selectedMatchGoalIds}
              externalMatchRequest={externalMatchRequest}
              onDesignSingleMatch={handleDesignSingleMatch}
              onAddMatchToStudio={handleAddMatchToStudio}
              onDesignLeagueSchedule={handleDesignLeagueSchedule}
              onDesignLeagueStandings={handleDesignLeagueStandings}
              onDesignLeagueTopScorers={handleDesignLeagueTopScorers}
              onDesignLeagueKnockoutBracket={handleDesignLeagueKnockoutBracket}
              onDesignTeamLineup={handleDesignTeamLineup}
              onOpenStudio={() => setSection('studio')}
            />
          ) : !hasStudioData ? (
            <div className="h-full min-h-[380px] flex flex-col items-center justify-center text-center px-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                <CalendarDays className="w-7 h-7 text-amber-400" />
              </div>
              <div className="space-y-1.5 max-w-[290px]">
                <h2 className="font-display font-extrabold text-base text-zinc-100">
                  {tr(
                    'اختر مباريات أو ابدأ بتصميم التشكيلة',
                    'Sélectionnez des matchs ou créez une compo'
                  )}
                </h2>
                <p className="font-body text-xs text-zinc-400 leading-relaxed">
                  {tr(
                    'يمكنك تحديد مباريات حقيقية من قسم المباريات، أو البدء مباشرة بتصميم التشكيلة المتوقعة وتعديل اللاعبين والصور.',
                    "Choisissez des matchs depuis l'onglet Matchs, ou créez directement votre composition probable."
                  )}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 w-full max-w-[280px]">
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTemplate('knockout-bracket');
                    setStudioTab('design');
                  }}
                  className="min-h-[46px] px-5 rounded-2xl bg-[#164080] border border-[#E5B84B]/80 text-[#F5D372] font-display font-extrabold text-xs inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <Trophy className="w-4 h-4" />
                  <span>
                    {tr('مباريات خروج المغلوب (شجرة البطولة)', 'Tableau Final (Élimination)')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTemplate('fulltime-result-frame');
                    setStudioTab('design');
                  }}
                  className="min-h-[46px] px-5 rounded-2xl bg-[#DCF41A] text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <Trophy className="w-4 h-4" />
                  <span>
                    {tr('نتيجة المباراة (إطار النتيجة)', 'Score Final (Cadre Match)')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTemplate('official-lineup-blue');
                    setStudioTab('design');
                  }}
                  className="min-h-[46px] px-5 rounded-2xl bg-[#0044B8] border border-yellow-400/70 text-yellow-300 font-display font-extrabold text-xs inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <Users className="w-4 h-4" />
                  <span>
                    {tr('التشكيلة الرسمية (الملعب الأزرق)', 'Compo Officielle (Terrain Bleu)')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSelectTemplate('expected-lineup');
                    setStudioTab('design');
                  }}
                  className="min-h-[46px] px-5 rounded-2xl bg-emerald-500 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <Users className="w-4 h-4" />
                  <span>
                    {tr('تصميم التشكيلة المتوقعة', 'Créer une Compo Probable')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setSection('matches')}
                  className="min-h-[46px] px-5 rounded-2xl bg-amber-500 text-zinc-950 font-display font-bold text-xs inline-flex items-center justify-center gap-2 active:scale-95 transition-transform"
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>
                    {tr('التحديد من قسم المباريات', 'Choisir depuis Matchs')}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Primary Design Selector (Ordered تصميم 1 .. تصميم N) */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                {TEMPLATE_DEFINITIONS.map((tpl, idx) => {
                  const num = idx + 1;
                  const isActive =
                    tpl.id === 'afcon-emerald'
                      ? !isScheduleDesign &&
                        !isHeroDesign &&
                        !isStandingsDesign &&
                        !isTopScorersDesign &&
                        !isTeamResultsDesign &&
                        !isPurpleGoldDesign &&
                        !isEmeraldDualDesign &&
                        !isExpectedLineupDesign &&
                        !isFulltimeResultDesign &&
                        !isScoresGoldStripDesign &&
                        !isNeonMatchdayDesign &&
                        !isKnockoutBracketDesign &&
                        !isGoldVsMatchcardDesign &&
                        !isCyanSplitDesign
                      : config.template === tpl.id;
                  const isLastOdd =
                    idx === TEMPLATE_DEFINITIONS.length - 1 &&
                    TEMPLATE_DEFINITIONS.length % 2 === 1;
                  const hint = getDesignShortHint(tpl.id, lang);

                  const activeStyle =
                    tpl.id === 'afcon-emerald'
                      ? 'bg-amber-500 text-zinc-950'
                      : tpl.id === 'matchday-hero'
                      ? 'bg-cyan-400 text-zinc-950'
                      : tpl.id === 'serie-a-fixtures'
                      ? 'bg-sky-500 text-zinc-950'
                      : tpl.id === 'weekend-schedule-gold'
                      ? 'bg-yellow-400 text-zinc-950'
                      : tpl.id === 'purple-gold-matchday'
                      ? 'bg-purple-500 text-white'
                      : tpl.id === 'team-results-pro'
                      ? 'bg-emerald-400 text-zinc-950'
                      : tpl.id === 'emerald-dual-time'
                      ? 'bg-emerald-500 text-zinc-950'
                      : tpl.id === 'league-standings'
                      ? 'bg-amber-400 text-zinc-950'
                      : tpl.id === 'standings-yellow-overlay'
                      ? 'bg-[#F4EB3B] text-zinc-950'
                      : tpl.id === 'standings-orange-pills'
                      ? 'bg-[#F45B00] text-white'
                      : tpl.id === 'top-scorers-gold-cards'
                      ? 'bg-[#E3C16E] text-zinc-950'
                      : tpl.id === 'league-top-scorers'
                      ? 'bg-amber-500 text-zinc-950'
                      : tpl.id === 'expected-lineup'
                      ? 'bg-emerald-500 text-zinc-950'
                      : tpl.id === 'official-lineup-blue'
                      ? 'bg-[#0044B8] text-yellow-300 border border-yellow-400/70'
                      : tpl.id === 'lineup-ucl-navy'
                      ? 'bg-[#0A1E68] text-[#F2D57B] border border-[#E8C568]/70'
                      : tpl.id === 'scores-gold-strip'
                      ? 'bg-[#FFB800] text-[#081B5B]'
                      : tpl.id === 'neon-matchday-frame'
                      ? 'bg-black text-[#B5FF00] border border-[#B5FF00]'
                      : tpl.id === 'knockout-bracket'
                      ? 'bg-[#164080] text-[#F5D372] border border-[#E5B84B]/80'
                      : tpl.id === 'gold-vs-matchcard'
                      ? 'bg-black text-[#F5B800] border border-[#F5B800]'
                      : tpl.id === 'cyan-split-matchday'
                      ? 'bg-[#061336] text-[#00F0FF] border border-[#00F0FF]'
                      : 'bg-[#DCF41A] text-zinc-950';

                  const IconComp =
                    tpl.id === 'serie-a-fixtures' ||
                    tpl.id === 'weekend-schedule-gold' ||
                    tpl.id === 'team-results-pro' ||
                    tpl.id === 'scores-gold-strip'
                      ? LayoutList
                      : isStandingsTemplate(tpl.id)
                      ? ListOrdered
                      : isTopScorersTemplate(tpl.id)
                      ? Award
                      : isLineupTemplate(tpl.id)
                      ? Users
                      : tpl.id === 'fulltime-result-frame' ||
                        tpl.id === 'knockout-bracket'
                      ? Trophy
                      : Sparkles;

                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        if (tpl.id === 'afcon-emerald') {
                          if (!isActive) handleSelectTemplate('afcon-emerald');
                        } else {
                          handleSelectTemplate(tpl.id);
                        }
                      }}
                      className={`${
                        isLastOdd ? 'col-span-2' : ''
                      } min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 text-xs font-display font-bold transition-colors ${
                        isActive
                          ? activeStyle
                          : 'text-zinc-200 bg-zinc-950/55 hover:text-white border border-zinc-800/70'
                      }`}
                    >
                      <span className="inline-flex items-center justify-center gap-1.5 leading-tight">
                        <IconComp className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr(`تصميم ${num}`, `Design ${num}`)}</span>
                      </span>
                      {hint && (
                        <span
                          className={`text-[10px] font-body font-medium leading-none truncate max-w-full ${
                            isActive ? 'opacity-85' : 'text-zinc-400'
                          }`}
                        >
                          {hint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Studio Sub-Navigation Segmented Bar */}
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                {(
                  [
                    { id: 'design', label: tr('التصميم', 'Design') },
                    {
                      id: 'editor',
                      label: isKnockoutBracketDesign
                        ? tr('شجرة الأدوار', 'Tableau Final')
                        : isFulltimeResultDesign
                        ? tr('النتيجة والهدافون', 'Score & Buteurs')
                        : isExpectedLineupDesign
                        ? `${tr('التشكيلة', 'Compo')} (11)`
                        : isStandingsDesign
                        ? `${tr('الترتيب', 'Classement')} (${config.standings?.length || 0})`
                        : isTopScorersDesign
                        ? `${tr('الهدافون', 'Buteurs')} (${config.topScorers?.length || 0})`
                        : `${tr('المباريات', 'Matchs')} (${config.matches.length})`,
                    },
                    { id: 'templates', label: tr('القوالب', 'Modèles') },
                  ] as { id: StudioSubTab; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStudioTab(tab.id)}
                    className={`min-h-[38px] rounded-lg text-xs font-display font-bold transition-colors whitespace-nowrap ${
                      studioTab === tab.id
                        ? 'bg-zinc-800 text-amber-400'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {studioTab === 'design' && (
                <div className="flex flex-col items-center gap-3.5">
                  <div
                    className={`w-full rounded-2xl overflow-hidden shadow-[0_18px_45px_-12px_rgba(0,0,0,0.85)] border border-zinc-800 ${
                      config.aspect === '9:16' ? 'max-w-[270px]' : 'max-w-[380px]'
                    }`}
                  >
                    <BroadcastPoster config={posterConfig} portraits={portraits} />
                  </div>

                  <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-400 font-body">
                    <span>
                      {`${tr(
                        `تصميم ${getDesignNumber(config.template)}`,
                        `Design ${getDesignNumber(config.template)}`
                      )} · ${
                        getDesignShortHint(config.template, lang) ||
                        activeTemplateLabel
                      }`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular" dir="ltr">
                      {config.aspect}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular" dir="ltr">
                      {exportDims}
                    </span>
                  </div>

                  {/* Standings Quick Status / Action when Standings Design Active */}
                  {isStandingsDesign && (standingsLoading || standingsError || !hasStandingsData) && (
                    <div className="w-full rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-center gap-2 text-amber-200 font-body">
                        {standingsLoading && (
                          <RefreshCw className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {standingsLoading
                            ? tr(
                                'جارٍ تحميل جدول الترتيب الحقيقي...',
                                'Chargement du classement...'
                              )
                            : standingsError ||
                              tr(
                                'اختر أي دوري عبر زر «تحديد الترتيب» في قسم المباريات',
                                'Choisissez une ligue depuis Matchs'
                              )}
                        </span>
                      </div>
                      {!standingsLoading && (
                        <button
                          type="button"
                          onClick={() => setSection('matches')}
                          className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-zinc-950 font-display font-bold text-[11px] shrink-0"
                        >
                          {tr('تحديد الترتيب', 'Choisir ligue')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Standings Quick Rank Selector (5 to 20) */}
                  {isStandingsDesign && hasStandingsData && (
                    <div className="w-full">
                      <Suspense fallback={null}>
                        <StandingsRankControl
                          config={posterConfig}
                          totalRows={getStandingsRenderData(posterConfig).totalGroupRows}
                          compact
                          onChange={setConfig}
                        />
                      </Suspense>
                    </div>
                  )}

                  {/* Quick Formation + Font + Pitch Theme Controls for Expected Lineup */}
                  {isExpectedLineupDesign && (
                    <Suspense fallback={null}>
                      <ExpectedLineupEditor
                        compact
                        config={posterConfig}
                        onChange={setConfig}
                        loadingPreviousLineup={expectedLineupLoading}
                        onOpenFullEditor={() => setStudioTab('editor')}
                      />
                    </Suspense>
                  )}

                  {/* Quick Photo + Score + Scorers Controls for Fulltime Result Frame */}
                  {isFulltimeResultDesign && (
                    <Suspense fallback={null}>
                      <FulltimeResultEditor
                        compact
                        config={posterConfig}
                        onChange={setConfig}
                        onOpenFullEditor={() => setStudioTab('editor')}
                      />
                    </Suspense>
                  )}

                  {/* Quick Mode & Auto-fill Controls for Knockout Bracket */}
                  {isKnockoutBracketDesign && (
                    <Suspense fallback={null}>
                      <KnockoutBracketEditor
                        compact
                        config={posterConfig}
                        onChange={setConfig}
                        onOpenFullEditor={() => setStudioTab('editor')}
                        loadingTournament={knockoutLoading}
                        tournamentError={knockoutError}
                        onSyncFromTournament={fetchKnockoutBracketForLeague}
                      />
                    </Suspense>
                  )}

                  {/* Top Scorers Quick Status / Action when Top Scorers Design Active */}
                  {isTopScorersDesign && (topScorersLoading || topScorersError || !hasTopScorersData) && (
                    <div className="w-full rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex items-center gap-2 text-amber-200 font-body">
                        {topScorersLoading && (
                          <RefreshCw className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
                        )}
                        <span className="truncate">
                          {topScorersLoading
                            ? tr(
                                'جارٍ تحميل قائمة الهدافين وصور اللاعبين...',
                                'Chargement des buteurs et photos...'
                              )
                            : topScorersError ||
                              tr(
                                'اختر أي بطولة من قسم المباريات ثم اضغط على «تصميم الهدافين»',
                                'Choisissez une ligue dans Matchs puis « Design Buteurs »'
                              )}
                        </span>
                      </div>
                      {!topScorersLoading && (
                        <button
                          type="button"
                          onClick={() => setSection('matches')}
                          className="min-h-[36px] px-3 rounded-lg bg-amber-500 text-zinc-950 font-display font-bold text-[11px] shrink-0"
                        >
                          {tr('اختيار بطولة', 'Choisir ligue')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick Count + Assists + Player Photos Controls for Top Scorers */}
                  {isTopScorersDesign && hasTopScorersData && (
                    <Suspense fallback={null}>
                      <TopScorersEditor
                        compact
                        config={posterConfig}
                        onChange={setConfig}
                        onOpenFullEditor={() => setStudioTab('editor')}
                      />
                    </Suspense>
                  )}

                  {/* Quick Theme Chips for Design 1 */}
                  {designOneThemes.length > 1 &&
                    !isScheduleDesign &&
                    !isHeroDesign &&
                    !isStandingsDesign &&
                    !isTopScorersDesign &&
                    !isTeamResultsDesign &&
                    !isPurpleGoldDesign &&
                    !isEmeraldDualDesign &&
                    !isExpectedLineupDesign &&
                    !isFulltimeResultDesign &&
                    !isScoresGoldStripDesign &&
                    !isNeonMatchdayDesign &&
                    !isKnockoutBracketDesign &&
                    !isGoldVsMatchcardDesign &&
                    !isCyanSplitDesign && (
                    <div className="w-full overflow-x-auto pb-1">
                      <div className="flex items-center gap-2 w-max">
                        {designOneThemes.map((tpl) => {
                          const active = config.template === tpl.id;
                          const { name: tName } = getTemplateLabel(
                            tpl.id,
                            tpl.nameAr,
                            tpl.subtitleAr,
                            lang
                          );
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => handleSelectTemplate(tpl.id)}
                              className={`min-h-[42px] inline-flex items-center gap-2 px-3 rounded-xl border text-xs font-display font-bold transition-colors whitespace-nowrap shrink-0 ${
                                active
                                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                                  : 'border-zinc-800 bg-zinc-900/70 text-zinc-300'
                              }`}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: tpl.defaultAccent }}
                              />
                              <span>{tName}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Quick Optional Corner Brand Badge Picker (None / 433 / Lkooora-one) for ALL Designs */}
                  {(() => {
                    const activeBadge = resolveCornerBrandBadge(config);
                    const setBadge = (next: CornerBrandBadgeId) =>
                      setConfig((prev) => ({
                        ...prev,
                        cornerBrandBadge: next,
                        cyanSplitShow433: next === '433',
                      }));
                    return (
                      <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 px-3.5 py-2.5 space-y-2 select-none">
                        <div className="min-w-0">
                          <div className="font-display font-bold text-xs text-zinc-100 truncate">
                            {tr(
                              'شعار العلامة أعلى اليسار (اختياري)',
                              'Badge de marque en haut à gauche (optionnel)'
                            )}
                          </div>
                          <div className="font-body text-[10.5px] text-zinc-400 truncate">
                            {tr(
                              'اختر الشعار المناسب ليظهر في جميع التصاميم',
                              'Choisissez le logo à afficher sur tous les designs'
                            )}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBadge('none')}
                            className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                              activeBadge === 'none'
                                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            <span>{tr('بدون', 'Aucun')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setBadge('433')}
                            className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                              activeBadge === '433'
                                ? 'border-[#E2FA1C] bg-[#E2FA1C]/15 text-[#E2FA1C]'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <span className="w-6 h-6 rounded-full bg-[#E2FA1C] text-[#07090C] flex flex-col items-center justify-center shrink-0">
                              <span className="font-display font-black italic text-[8px] leading-none">
                                433
                              </span>
                              <span className="font-display font-black text-[3.5px] leading-none">
                                SCORES
                              </span>
                            </span>
                            <span>433</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setBadge('lkooora-one')}
                            className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                              activeBadge === 'lkooora-one'
                                ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                            }`}
                          >
                            <span className="w-6 h-6 rounded-full bg-[#040507] border border-white/25 relative overflow-hidden shrink-0">
                              <img
                                src={LKOOORA_ONE_BADGE_URL}
                                alt="Lkooora-one"
                                referrerPolicy="no-referrer"
                                className="absolute max-w-none pointer-events-none"
                                style={{
                                  width: `${LKOOORA_ONE_BADGE_CROP.widthPct}%`,
                                  height: `${LKOOORA_ONE_BADGE_CROP.heightPct}%`,
                                  left: `${LKOOORA_ONE_BADGE_CROP.leftPct}%`,
                                  top: `${LKOOORA_ONE_BADGE_CROP.topPct}%`,
                                }}
                              />
                            </span>
                            <span className="truncate">Lkooora-one</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Optional Logos, Time & Date Horizontal Alignment (All Designs) */}
                  <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/80 px-3 py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-display font-bold text-xs text-zinc-100 truncate">
                          {tr(
                            'موضع الشعارات والتوقيت والتاريخ (اختياري)',
                            'Position logos, heure & date (optionnel)'
                          )}
                        </div>
                        <div className="font-body text-[10.5px] text-zinc-400 truncate">
                          {tr(
                            'تحويل المحتوى إلى اليسار أو الوسط أو اليمين في جميع التصاميم',
                            'Aligner à gauche, au centre ou à droite sur tous les designs'
                          )}
                        </div>
                      </div>
                      {(config.contentAlign && config.contentAlign !== 'default') && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              contentAlign: 'default',
                            }))
                          }
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-700 bg-zinc-950 text-[10.5px] font-display font-bold text-zinc-300 hover:text-amber-300 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{tr('افتراضي', 'Auto')}</span>
                        </button>
                      )}
                    </div>
                    <div dir="ltr" className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          {
                            id: 'left' as const,
                            label: tr('يسار', 'Gauche'),
                            Icon: AlignLeft,
                          },
                          {
                            id: 'center' as const,
                            label: tr('وسط', 'Centre'),
                            Icon: AlignCenter,
                          },
                          {
                            id: 'right' as const,
                            label: tr('يمين', 'Droite'),
                            Icon: AlignRight,
                          },
                        ] as const
                      ).map(({ id, label, Icon }) => {
                        const active = config.contentAlign === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              setConfig((prev) => ({
                                ...prev,
                                contentAlign: prev.contentAlign === id ? 'default' : id,
                              }))
                            }
                            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-display font-bold transition-all active:scale-[0.98] ${
                              active
                                ? 'border-amber-400 bg-amber-400/15 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.18)]'
                                : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Player Cutout Fetch / Upload / Transform for Team Results Pro */}
                  {isTeamResultsDesign && (() => {
                    const rawPt = config.teamResultsPlayerTransform;
                    const pt = {
                      scale: rawPt?.scale ?? 1,
                      x: rawPt?.x ?? 0,
                      y: rawPt?.y ?? 0,
                      flipX: Boolean(rawPt?.flipX),
                    };
                    const isModified =
                      pt.scale !== 1 || pt.x !== 0 || pt.y !== 0 || pt.flipX;
                    return (
                      <div className="w-full space-y-2">
                        <div className="w-full flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setTeamResultsPlayerPickerOpen(true)}
                            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 text-xs font-display font-bold text-emerald-300 active:scale-[0.98] transition-transform"
                          >
                            <UserSearch className="w-4 h-4 shrink-0" />
                            <span>
                              {config.teamResultsPlayerUrl
                                ? tr('تغيير صورة اللاعب', 'Changer de joueur')
                                : tr(
                                    'إضافة لاعب على اليمين',
                                    'Ajouter un joueur à droite'
                                  )}
                            </span>
                          </button>
                          <label
                            title={tr(
                              'رفع صورة من جهازك',
                              'Importer depuis l’appareil'
                            )}
                            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-200 cursor-pointer active:scale-[0.98] transition-transform shrink-0"
                          >
                            <ImagePlus className="w-4 h-4 shrink-0" />
                            <span className="hidden sm:inline">
                              {tr('رفع', 'Importer')}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                handleUploadTeamResultsPlayer(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {config.teamResultsPlayerUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setConfig((prev) => ({
                                  ...prev,
                                  teamResultsPlayerUrl: undefined,
                                  teamResultsPlayerTransform: undefined,
                                }))
                              }
                              className="min-h-[44px] px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-300 shrink-0"
                            >
                              {tr('إزالة', 'Retirer')}
                            </button>
                          )}
                        </div>

                        {config.teamResultsPlayerUrl && (
                          <div className="rounded-2xl border border-emerald-500/25 bg-zinc-900/90 p-3 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-display font-bold text-emerald-300">
                                <ZoomIn className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {tr(
                                    'تحكم بحجم وموضع اللاعب',
                                    'Taille & position du joueur'
                                  )}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTeamResultsPlayerTransform({
                                      flipX: !pt.flipX,
                                    })
                                  }
                                  className={`min-h-[28px] inline-flex items-center gap-1 px-2 rounded-lg border text-[10.5px] font-display font-bold ${
                                    pt.flipX
                                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                      : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                                  }`}
                                >
                                  <FlipHorizontal className="w-3 h-3" />
                                  <span>{tr('عكس', 'Miroir')}</span>
                                </button>
                                {isModified && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateTeamResultsPlayerTransform({
                                        scale: 1,
                                        x: 0,
                                        y: 0,
                                        flipX: false,
                                      })
                                    }
                                    title={tr('إعادة ضبط', 'Réinitialiser')}
                                    className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <span className="text-[10.5px] font-display font-bold text-zinc-400 w-12 shrink-0">
                                {tr('الحجم', 'Taille')}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateTeamResultsPlayerTransform({
                                    scale: Math.max(
                                      0.6,
                                      Number((pt.scale - 0.1).toFixed(2))
                                    ),
                                  })
                                }
                                className="min-w-[30px] min-h-[30px] rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-xs"
                              >
                                -
                              </button>
                              <input
                                type="range"
                                min={0.6}
                                max={2.2}
                                step={0.05}
                                value={pt.scale}
                                onChange={(e) =>
                                  updateTeamResultsPlayerTransform({
                                    scale: Number(e.target.value),
                                  })
                                }
                                className="flex-1 accent-emerald-400 cursor-pointer"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateTeamResultsPlayerTransform({
                                    scale: Math.min(
                                      2.2,
                                      Number((pt.scale + 0.1).toFixed(2))
                                    ),
                                  })
                                }
                                className="min-w-[30px] min-h-[30px] rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-xs"
                              >
                                +
                              </button>
                              <span className="font-mono-tabular text-[10.5px] font-bold text-emerald-300 w-10 text-left">
                                {Math.round(pt.scale * 100)}%
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-display font-bold text-zinc-400 shrink-0">
                                  {tr('أفقي', 'X')}
                                </span>
                                <input
                                  type="range"
                                  min={-80}
                                  max={80}
                                  step={2}
                                  value={pt.x}
                                  onChange={(e) =>
                                    updateTeamResultsPlayerTransform({
                                      x: Number(e.target.value),
                                    })
                                  }
                                  className="flex-1 accent-emerald-400 cursor-pointer"
                                />
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-display font-bold text-zinc-400 shrink-0">
                                  {tr('عمودي', 'Y')}
                                </span>
                                <input
                                  type="range"
                                  min={-80}
                                  max={80}
                                  step={2}
                                  value={pt.y}
                                  onChange={(e) =>
                                    updateTeamResultsPlayerTransform({
                                      y: Number(e.target.value),
                                    })
                                  }
                                  className="flex-1 accent-emerald-400 cursor-pointer"
                                />
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Quick Dual Player Cutout Bar (Left & Right Stars) for Design #1 */}
                  {config.template === 'afcon-emerald' &&
                    config.matches[0] &&
                    (() => {
                      const m0 = config.matches[0];
                      const hasLeft = Boolean(
                        m0.homePlayerUrl ||
                          (m0.portraitSource === 'custom' && m0.customPortraitUrl)
                      );
                      const hasRight = Boolean(m0.awayPlayerUrl);
                      const activeSide = design1EditSide;
                      const activeT: Required<PlayerTransform> =
                        activeSide === 'away'
                          ? {
                              scale: m0.awayPlayerTransform?.scale ?? 1,
                              x: m0.awayPlayerTransform?.x ?? 0,
                              y: m0.awayPlayerTransform?.y ?? 0,
                              flipX: Boolean(m0.awayPlayerTransform?.flipX),
                            }
                          : {
                              scale: m0.homePlayerTransform?.scale ?? 1,
                              x: m0.homePlayerTransform?.x ?? 0,
                              y: m0.homePlayerTransform?.y ?? 0,
                              flipX: Boolean(m0.homePlayerTransform?.flipX),
                            };

                      return (
                        <div className="w-full space-y-2">
                          <div className="grid grid-cols-2 gap-2 w-full">
                            {/* Left Player (Home Team) */}
                            <div className="flex items-center gap-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => setDesign1PlayerSide('home')}
                                className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-2xl border text-[11px] font-display font-bold active:scale-[0.98] transition-transform min-w-0 ${
                                  hasLeft
                                    ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                                    : 'border-zinc-800 bg-zinc-900 text-zinc-200'
                                }`}
                              >
                                <UserSearch className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {hasLeft
                                    ? tr('لاعب اليسار ✓', 'Joueur gauche ✓')
                                    : tr('لاعب اليسار', 'Joueur gauche')}
                                </span>
                              </button>
                              <label
                                title={tr('رفع صورة لاعب اليسار', 'Importer joueur gauche')}
                                className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-300 cursor-pointer shrink-0"
                              >
                                <ImagePlus className="w-3.5 h-3.5" />
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleUploadDesign1Player('home', e.target.files?.[0])
                                  }
                                />
                              </label>
                            </div>

                            {/* Right Player (Away Team) */}
                            <div className="flex items-center gap-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => setDesign1PlayerSide('away')}
                                className={`flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-2.5 rounded-2xl border text-[11px] font-display font-bold active:scale-[0.98] transition-transform min-w-0 ${
                                  hasRight
                                    ? 'border-amber-400/60 bg-amber-400/15 text-amber-300'
                                    : 'border-zinc-800 bg-zinc-900 text-zinc-200'
                                }`}
                              >
                                <UserSearch className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {hasRight
                                    ? tr('لاعب اليمين ✓', 'Joueur droite ✓')
                                    : tr('لاعب اليمين', 'Joueur droite')}
                                </span>
                              </button>
                              <label
                                title={tr('رفع صورة لاعب اليمين', 'Importer joueur droite')}
                                className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-300 cursor-pointer shrink-0"
                              >
                                <ImagePlus className="w-3.5 h-3.5" />
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) =>
                                    handleUploadDesign1Player('away', e.target.files?.[0])
                                  }
                                />
                              </label>
                            </div>
                          </div>

                          {(hasLeft || hasRight) && (
                            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  {hasLeft && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDesign1EditSide(
                                          activeSide === 'home' ? null : 'home'
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold border ${
                                        activeSide === 'home'
                                          ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                                          : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                                      }`}
                                    >
                                      {tr('ضبط اليسار', 'Régler gauche')}
                                    </button>
                                  )}
                                  {hasRight && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDesign1EditSide(
                                          activeSide === 'away' ? null : 'away'
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold border ${
                                        activeSide === 'away'
                                          ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                                          : 'border-zinc-700 bg-zinc-950 text-zinc-300'
                                      }`}
                                    >
                                      {tr('ضبط اليمين', 'Régler droite')}
                                    </button>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDesign1EditSide(null);
                                    setConfig((prev) => {
                                      const nextMatches = [...prev.matches];
                                      if (!nextMatches[0]) return prev;
                                      nextMatches[0] = {
                                        ...nextMatches[0],
                                        portraitSource: 'none',
                                        customPortraitUrl: undefined,
                                        homePlayerUrl: undefined,
                                        awayPlayerUrl: undefined,
                                        homePlayerTransform: undefined,
                                        awayPlayerTransform: undefined,
                                      };
                                      return { ...prev, matches: nextMatches };
                                    });
                                  }}
                                  className="px-2 py-1 rounded-lg text-[10px] font-display font-bold text-zinc-400 hover:text-red-300"
                                >
                                  {tr('إزالة الصور', 'Retirer')}
                                </button>
                              </div>

                              {activeSide && (
                                <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-zinc-400 w-10">
                                      {tr('الحجم', 'Taille')}
                                    </span>
                                    <input
                                      type="range"
                                      min={0.6}
                                      max={2.2}
                                      step={0.05}
                                      value={activeT.scale}
                                      onChange={(e) =>
                                        updateDesign1PlayerTransform(activeSide, {
                                          scale: Number(e.target.value),
                                        })
                                      }
                                      className="flex-1 accent-amber-400"
                                    />
                                    <span className="text-[10px] font-mono-tabular text-amber-300 w-9 text-left">
                                      {Math.round(activeT.scale * 100)}%
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-[10px] text-zinc-400 w-10">
                                      {tr('أفقي', 'X')}
                                    </span>
                                    <input
                                      type="range"
                                      min={-80}
                                      max={80}
                                      step={2}
                                      value={activeT.x}
                                      onChange={(e) =>
                                        updateDesign1PlayerTransform(activeSide, {
                                          x: Number(e.target.value),
                                        })
                                      }
                                      className="flex-1 accent-amber-400"
                                    />
                                    <span className="text-[10px] text-zinc-400 w-6">
                                      {tr('عمودي', 'Y')}
                                    </span>
                                    <input
                                      type="range"
                                      min={-80}
                                      max={80}
                                      step={2}
                                      value={activeT.y}
                                      onChange={(e) =>
                                        updateDesign1PlayerTransform(activeSide, {
                                          y: Number(e.target.value),
                                        })
                                      }
                                      className="flex-1 accent-amber-400"
                                    />
                                  </div>
                                  <div className="flex items-center justify-between pt-0.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDesign1PlayerTransform(activeSide, {
                                          flipX: !activeT.flipX,
                                        })
                                      }
                                      className="px-2.5 py-1 rounded-lg border border-zinc-700 bg-zinc-950 text-[10px] font-display font-bold text-zinc-200"
                                    >
                                      {tr('عكس الاتجاه', 'Miroir')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateDesign1PlayerTransform(activeSide, {
                                          scale: 1,
                                          x: 0,
                                          y: 0,
                                          flipX: false,
                                        })
                                      }
                                      className="px-2.5 py-1 rounded-lg border border-zinc-700 bg-zinc-950 text-[10px] font-display font-bold text-zinc-400"
                                    >
                                      {tr('إعادة ضبط', 'Réinitialiser')}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                  {/* Quick Player Cutout Fetch / Upload for Matchday Hero */}
                  {isHeroDesign && config.matches[0] && (
                    <div className="w-full flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHeroPlayerPickerOpen(true)}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 text-xs font-display font-bold text-cyan-300 active:scale-[0.98] transition-transform"
                      >
                        <UserSearch className="w-4 h-4 shrink-0" />
                        <span>
                          {(config.matches[0].portraitSource === 'custom' &&
                            config.matches[0].customPortraitUrl) ||
                          config.matches[0].awayPlayerUrl ||
                          config.matches[0].homePlayerUrl
                            ? tr('تغيير صورة اللاعب', 'Changer de joueur')
                            : tr(
                                'جلب صورة لاعب للتصميم',
                                'Photo d’un joueur'
                              )}
                        </span>
                      </button>
                      <label
                        title={tr('رفع صورة من جهازك', 'Importer depuis l’appareil')}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-200 cursor-pointer active:scale-[0.98] transition-transform shrink-0"
                      >
                        <ImagePlus className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">
                          {tr('رفع', 'Importer')}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleUploadHeroPortrait(e.target.files?.[0])
                          }
                        />
                      </label>
                      {((config.matches[0].portraitSource === 'custom' &&
                        config.matches[0].customPortraitUrl) ||
                        config.matches[0].awayPlayerUrl ||
                        config.matches[0].homePlayerUrl) && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => {
                              const nextMatches = [...prev.matches];
                              nextMatches[0] = {
                                ...nextMatches[0],
                                portraitSource: 'none',
                                customPortraitUrl: undefined,
                                homePlayerUrl: undefined,
                                awayPlayerUrl: undefined,
                              };
                              return { ...prev, matches: nextMatches };
                            })
                          }
                          className="min-h-[44px] px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-300 shrink-0"
                        >
                          {tr('إزالة', 'Retirer')}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Thumb-Zone Actions: PNG + Transparent PNG + Background + Selection */}
                  <div className="grid grid-cols-2 gap-2.5 w-full">
                    <button
                      type="button"
                      onClick={() => handleToggleTransparentBackground(config.template)}
                      className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl border text-xs font-display font-bold active:scale-[0.98] transition-all ${
                        isCurrentTransparent
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-100'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full border border-white/30 bg-[conic-gradient(#52525b_90deg,#18181b_90deg_180deg,#52525b_180deg_270deg,#18181b_270deg)] shrink-0" />
                      <span>
                        {isCurrentTransparent
                          ? tr('خلفية PNG شفافة ✓', 'Fond PNG transparent ✓')
                          : tr('خلفية شفافة PNG', 'Fond PNG transparent')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport()}
                      disabled={
                        isExporting ||
                        (isExpectedLineupDesign ||
                        isFulltimeResultDesign ||
                        isKnockoutBracketDesign
                          ? false
                          : isStandingsDesign
                          ? !hasStandingsData
                          : isTopScorersDesign
                          ? !hasTopScorersData
                          : config.matches.length === 0)
                      }
                      className="min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl bg-amber-500 disabled:opacity-40 text-zinc-950 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                    >
                      <Download className="w-4 h-4 shrink-0" />
                      <span>
                        {isExporting
                          ? tr('جارٍ التصدير...', 'Export...')
                          : tr('تحميل PNG', 'Télécharger PNG')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const target = config.template;
                        if (
                          isStandingsTemplate(target) &&
                          !hasStandingsData &&
                          config.leagueId
                        ) {
                          fetchStandingsForLeague(config.leagueId);
                        }
                        if (
                          isTopScorersTemplate(target) &&
                          !hasTopScorersData &&
                          config.leagueId
                        ) {
                          fetchTopScorersForLeague(config.leagueId);
                        }
                        setReelsTargetTemplate(target);
                      }}
                      disabled={
                        isExpectedLineupDesign ||
                        isFulltimeResultDesign ||
                        isKnockoutBracketDesign
                          ? false
                          : isStandingsDesign
                          ? !hasStandingsData
                          : isTopScorersDesign
                          ? !hasTopScorersData
                          : config.matches.length === 0
                      }
                      className="col-span-2 min-h-[48px] inline-flex items-center justify-center gap-2 px-4 rounded-2xl border border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 disabled:opacity-40 text-amber-200 text-xs font-display font-extrabold active:scale-[0.98] transition-all shadow-sm"
                    >
                      <Film className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        {tr(
                          'تحويل التصميم إلى فيديو ريلز (Reels 9:16)',
                          'Créer une vidéo Reels (9:16)'
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStyleSheetOpen(true)}
                      className="min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-100 active:scale-[0.98] transition-transform"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                      <span>{tr('الخلفية والإضاءة', 'Fond & Lumière')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('matches')}
                      className="min-h-[48px] inline-flex items-center justify-center gap-2 px-3 rounded-2xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-100 active:scale-[0.98] transition-transform"
                    >
                      {isStandingsDesign ? (
                        <>
                          <ListOrdered className="w-4 h-4 text-amber-400" />
                          <span>{tr('تحديد الترتيب', 'Classement')}</span>
                        </>
                      ) : isTopScorersDesign ? (
                        <>
                          <Award className="w-4 h-4 text-amber-400" />
                          <span>{tr('اختيار بطولة', 'Compétition')}</span>
                        </>
                      ) : (
                        <>
                          <CalendarDays className="w-4 h-4 text-sky-400" />
                          <span>
                            {tr('تحديد مباريات', 'Matchs')} ({config.matches.length})
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {studioTab === 'editor' && (
                <Suspense
                  fallback={
                    <div className="h-64 rounded-2xl border border-zinc-800 bg-zinc-900/50 animate-pulse" />
                  }
                >
                  <EditorPanel
                    mode="matches"
                    config={posterConfig}
                    onChange={setConfig}
                    onSelectTemplate={handleSelectTemplate}
                    onReset={() => setConfig(EMPTY_STUDIO_CONFIG)}
                    onGoToMatches={() => setSection('matches')}
                    loadingPreviousLineup={expectedLineupLoading}
                    knockoutLoading={knockoutLoading}
                    knockoutError={knockoutError}
                    onSyncKnockoutTournament={fetchKnockoutBracketForLeague}
                  />
                </Suspense>
              )}

              {studioTab === 'templates' && (
                <Suspense
                  fallback={
                    <div className="h-64 rounded-2xl border border-zinc-800 bg-zinc-900/50 animate-pulse" />
                  }
                >
                  <TemplatesGallery
                    config={posterConfig}
                    portraits={portraits}
                    onSelectTemplate={(tpl) => {
                      handleSelectTemplate(tpl);
                      setStudioTab('design');
                    }}
                    onExportTemplate={(tpl) => handleExport(tpl)}
                    onToggleTransparentTemplate={(tpl) =>
                      handleToggleTransparentBackground(tpl)
                    }
                    onOpenReelsTemplate={(tpl) => {
                      if (
                        isStandingsTemplate(tpl) &&
                        !hasStandingsData &&
                        config.leagueId
                      ) {
                        fetchStandingsForLeague(config.leagueId);
                      }
                      if (
                        isTopScorersTemplate(tpl) &&
                        !hasTopScorersData &&
                        config.leagueId
                      ) {
                        fetchTopScorersForLeague(config.leagueId);
                      }
                      setReelsTargetTemplate(tpl);
                    }}
                  />
                </Suspense>
              )}
            </div>
          )}
        </main>

        {/* Primary 2-Section Mobile Bottom Navigation Bar (58px) */}
        {!studioHidden && (
          <nav
            aria-label={tr('أقسام التطبيق', "Sections de l'application")}
            className="h-[58px] shrink-0 grid grid-cols-2 items-center bg-[#0D0F14]/95 backdrop-blur-md border-t border-zinc-800/90 z-30"
          >
            <button
              type="button"
              onClick={() => {
                setStyleSheetOpen(false);
                setSection('matches');
              }}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                section === 'matches'
                  ? 'text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <CalendarDays className="w-5 h-5" />
              <span className="font-display font-bold text-xs leading-none">
                {tr('المباريات', 'Matchs')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSection('studio')}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
                section === 'studio'
                  ? 'text-amber-400'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Palette className="w-5 h-5" />
              <span className="font-display font-bold text-xs leading-none">
                {tr('ستوديو التصاميم', 'Studio Design')}
              </span>
            </button>
          </nav>
        )}

        {/* Slide-Up Mobile Bottom Sheet for Style & Branding Customization */}
        {styleSheetOpen && (
          <Suspense fallback={null}>
            <MobileBottomSheet
              open={styleSheetOpen}
              title={tr(
                'تخصيص الخلفية والإضاءة والهوية',
                'Fond, Lumière & Identité'
              )}
              onClose={() => setStyleSheetOpen(false)}
            >
              <EditorPanel
                mode="style"
                config={posterConfig}
                onChange={setConfig}
                onSelectTemplate={handleSelectTemplate}
                onReset={() => {
                  setStyleSheetOpen(false);
                  setConfig(EMPTY_STUDIO_CONFIG);
                }}
                onGoToMatches={() => {
                  setStyleSheetOpen(false);
                  setSection('matches');
                }}
              />
            </MobileBottomSheet>
          </Suspense>
        )}

        {heroPlayerPickerOpen && Boolean(config.matches[0]) && (
          <Suspense fallback={null}>
            <PlayerPhotoPickerModal
              open
              homeTeamName={config.matches[0]?.homeTeam}
              homeTeamNameEn={config.matches[0]?.homeTeamEn}
              homeTeamId={config.matches[0]?.homeTeamId}
              awayTeamName={config.matches[0]?.awayTeam}
              awayTeamNameEn={config.matches[0]?.awayTeamEn}
              awayTeamId={config.matches[0]?.awayTeamId}
              onClose={() => setHeroPlayerPickerOpen(false)}
              onSelect={(proxiedPhotoUrl) => {
                setConfig((prev) => {
                  if (prev.matches.length === 0) return prev;
                  const nextMatches = [...prev.matches];
                  nextMatches[0] = {
                    ...nextMatches[0],
                    portraitSource: 'custom',
                    customPortraitUrl: proxiedPhotoUrl,
                  };
                  return { ...prev, matches: nextMatches };
                });
              }}
            />
          </Suspense>
        )}

        {Boolean(design1PlayerSide) && Boolean(config.matches[0]) && (
          <Suspense fallback={null}>
            <PlayerPhotoPickerModal
              open
              initialSide={design1PlayerSide || 'home'}
              homeTeamName={config.matches[0]?.homeTeam}
              homeTeamNameEn={config.matches[0]?.homeTeamEn}
              homeTeamId={config.matches[0]?.homeTeamId}
              awayTeamName={config.matches[0]?.awayTeam}
              awayTeamNameEn={config.matches[0]?.awayTeamEn}
              awayTeamId={config.matches[0]?.awayTeamId}
              onClose={() => setDesign1PlayerSide(null)}
              onSelect={(proxiedPhotoUrl) => {
                const side = design1PlayerSide;
                setConfig((prev) => {
                  if (prev.matches.length === 0) return prev;
                  const nextMatches = [...prev.matches];
                  nextMatches[0] = {
                    ...nextMatches[0],
                    ...(side === 'away'
                      ? { awayPlayerUrl: proxiedPhotoUrl }
                      : { homePlayerUrl: proxiedPhotoUrl }),
                  };
                  return { ...prev, matches: nextMatches };
                });
              }}
            />
          </Suspense>
        )}

        {teamResultsPlayerPickerOpen && (() => {
          const focusTeam = resolveFocusTeam(config);
          return (
            <Suspense fallback={null}>
              <PlayerPhotoPickerModal
                open
                homeTeamName={focusTeam.name || config.matches[0]?.homeTeam}
                homeTeamId={focusTeam.id || config.matches[0]?.homeTeamId}
                onClose={() => setTeamResultsPlayerPickerOpen(false)}
                onSelect={(proxiedPhotoUrl) => {
                  setConfig((prev) => ({
                    ...prev,
                    teamResultsPlayerUrl: proxiedPhotoUrl,
                  }));
                }}
              />
            </Suspense>
          );
        })()}

        {Boolean(reelsTargetTemplate) && (
          <Suspense fallback={null}>
            <ReelsStudioModal
              open
              config={posterConfig}
              portraits={portraits}
              initialTemplate={reelsTargetTemplate}
              onClose={() => setReelsTargetTemplate(null)}
            />
          </Suspense>
        )}

        {Boolean(studioLockModal) && (
          <Suspense fallback={null}>
            <StudioLockModal
              open
              mode={studioLockModal || 'unlock'}
              studioToken={studioToken}
              onClose={() => setStudioLockModal(null)}
              onSetupSuccess={(envManaged) => {
                setStudioLockStatus((prev) => ({
                  ...prev,
                  loaded: true,
                  configured: true,
                  envManaged: envManaged ?? prev.envManaged,
                }));
                setStudioLockModal(null);
                lockAndHideStudio();
              }}
              onUnlockSuccess={(token) => {
                setStudioToken(token);
                setStudioHidden(false);
                setStudioLockModal(null);
                fetchSecurityAlertCount(token);
              }}
              onChangeSuccess={(token) => {
                setStudioToken(token);
                setStudioLockModal(null);
              }}
            />
          </Suspense>
        )}

        {securityAlertsOpen && !studioHidden && Boolean(studioToken) && (
          <Suspense fallback={null}>
            <StudioSecurityAlertsModal
              open
              studioToken={studioToken}
              onClose={() => setSecurityAlertsOpen(false)}
              onCountChange={setSecurityAlertsCount}
            />
          </Suspense>
        )}
        {exportResultMeta && (() => {
          const activeVariant =
            exportResultMeta.variants.find((v) => v.id === exportPostStyle) ||
            exportResultMeta.variants[0];
          const displayCaption = exportDraftCaption || activeVariant.caption;
          return (
            <div
              dir={lang === 'fr' ? 'ltr' : 'rtl'}
              className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(95vw,490px)] rounded-2xl border border-emerald-500/40 bg-zinc-950/96 backdrop-blur-xl shadow-2xl shadow-black/75 p-3.5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-display font-extrabold text-emerald-400">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {tr(
                        `منشور فيسبوك جاهز • تصميم #${exportResultMeta.designNumber}`,
                        `Post Facebook prêt • Design #${exportResultMeta.designNumber}`
                      )}
                    </span>
                  </div>
                  <p
                    dir="ltr"
                    className="text-[10px] text-zinc-400 font-mono truncate mt-0.5"
                    title={exportResultMeta.pngFilename}
                  >
                    {exportResultMeta.pngFilename}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExportResultMeta(null)}
                  aria-label={tr('إغلاق', 'Fermer')}
                  className="w-7 h-7 rounded-lg border border-zinc-800 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 3 Professional Facebook Tone Switchers */}
              <div className="grid grid-cols-3 gap-1.5">
                {exportResultMeta.variants.map((variant) => {
                  const isActive = variant.id === activeVariant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      onClick={() => {
                        setExportPostStyle(variant.id);
                        setExportDraftCaption(variant.caption);
                        setCopiedExportField(null);
                      }}
                      className={`min-h-[32px] px-2 rounded-xl text-[11px] font-display font-bold border transition-colors ${
                        isActive
                          ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                          : 'border-zinc-800 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      {lang === 'fr' ? variant.labelFr : variant.labelAr}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-display font-bold text-amber-400">
                    {tr('نص جاهز للنشر على فيسبوك (قابل للتعديل)', 'Texte prêt pour Facebook (modifiable)')}
                  </span>
                </div>
                <textarea
                  value={displayCaption}
                  onChange={(e) => setExportDraftCaption(e.target.value)}
                  rows={6}
                  className="w-full rounded-lg bg-zinc-950/90 border border-zinc-800/90 px-2.5 py-2 text-xs font-body text-zinc-100 leading-relaxed resize-none focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyExportText(displayCaption, 'caption')}
                  className={`flex-[1.35] min-h-[40px] px-3 rounded-xl text-xs font-display font-extrabold flex items-center justify-center gap-1.5 border transition-colors ${
                    copiedExportField === 'caption'
                      ? 'border-emerald-500 bg-emerald-500/25 text-emerald-200'
                      : 'border-blue-500/60 bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/25'
                  }`}
                >
                  {copiedExportField === 'caption' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedExportField === 'caption'
                      ? tr('تم نسخ منشور فيسبوك', 'Post Facebook copié')
                      : tr('نسخ منشور فيسبوك جاهز', 'Copier le post Facebook')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => copyExportText(activeVariant.title, 'title')}
                  className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-display font-bold flex items-center justify-center gap-1.5 border transition-colors ${
                    copiedExportField === 'title'
                      ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                      : 'border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200'
                  }`}
                >
                  {copiedExportField === 'title' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedExportField === 'title'
                      ? tr('تم النسخ', 'Copié')
                      : tr('العنوان فقط', 'Titre seul')}
                  </span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Floating Live Match Alert Toast */}
        {activeNotificationToast && (
          <div
            dir={dir}
            className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,420px)] rounded-2xl border border-amber-500/50 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/60 p-3 flex items-start gap-2.5"
          >
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
              <BellRing className="w-4 h-4" />
            </div>
            <button
              type="button"
              onClick={() => {
                markAlertRead(activeNotificationToast.id);
                if (activeNotificationToast.matchSnapshot) {
                  setSection('matches');
                  setExternalMatchRequest({
                    match: activeNotificationToast.matchSnapshot,
                    nonce: Date.now(),
                  });
                }
                dismissNotificationToast();
              }}
              className="flex-1 min-w-0 text-start space-y-0.5"
            >
              <div className="font-display font-extrabold text-xs text-amber-300 leading-snug">
                {activeNotificationToast.title}
              </div>
              <p className="font-body text-[11px] text-zinc-200 leading-relaxed line-clamp-2">
                {activeNotificationToast.body}
              </p>
            </button>
            <button
              type="button"
              onClick={dismissNotificationToast}
              aria-label={tr('إغلاق', 'Fermer')}
              className="w-7 h-7 rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <NotificationsModal
          open={notificationsModalOpen}
          onClose={() => setNotificationsModalOpen(false)}
          onOpenMatch={(m) => {
            setSection('matches');
            setExternalMatchRequest({ match: m, nonce: Date.now() });
          }}
        />

        <TimezonePickerModal
          open={timezoneModalOpen}
          onClose={() => setTimezoneModalOpen(false)}
        />
      </div>
    </div>
  );
}
