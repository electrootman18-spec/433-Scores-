import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellRing,
  Check,
  CircleDot,
  LayoutList,
  ListOrdered,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  Tv,
  Users,
} from 'lucide-react';
import {
  GoalApiLeagueCenterData,
  GoalApiMatch,
  GoalApiMatchCenterData,
  GoalApiMatchEvent,
  GoalApiSquadPlayer,
  GoalApiStandingRow,
  GoalApiStatRow,
  ThemeTemplateId,
} from '../types/poster';
import {
  formatIsoDateForLang,
  pickLocalizedText,
  translateMatchStatus,
  translatePositionLabel,
  translateStatLabel,
  useLanguage,
} from '../i18n';
import { useTimezone } from '../timezone';
import { useNotifications } from '../notifications';
import { isCircularFlagUrl } from './TeamFlag';
import {
  LINEUP_FORMATIONS,
  normalizeFormationId,
} from '../data/lineupFormations';
import {
  fetchTeamExpectedLineup,
  ResolvedTeamExpectedLineup,
} from '../utils/expectedLineupFetcher';

interface MatchCenterViewProps {
  fixtureId: string;
  initialMatch?: GoalApiMatch;
  selectedMatchGoalIds?: string[];
  onBack: () => void;
  onOpenMatch: (match: GoalApiMatch) => void;
  onOpenTeam: (teamId: string, teamName?: string, teamLogo?: string) => void;
  onOpenLeague: (leagueId: string, leagueName?: string, leagueLogo?: string) => void;
  onDesignSingleMatch: (match: GoalApiMatch) => void;
  onAddMatchToStudio: (match: GoalApiMatch) => void;
  onDesignSchedule?: (
    title: string,
    matches: GoalApiMatch[],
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
  ) => void;
  onDesignLeagueStandings?: (
    league: { id?: string; name: string; logo?: string; country?: string },
    standings: GoalApiStandingRow[]
  ) => void;
  onDesignTeamLineup?: (payload: {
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
  }) => void;
  hideStudio?: boolean;
}

type MatchTab = 'events' | 'stats' | 'h2h' | 'lineups' | 'standings';
type StatPeriod = 'fullTime' | 'firstHalf' | 'secondHalf';

const MAX_H2H_DESIGN_SELECTION = 15;

const proxyUrl = (url?: string) =>
  url ? `/api/image-proxy?url=${encodeURIComponent(url)}` : '';

export const MatchCenterView: React.FC<MatchCenterViewProps> = ({
  fixtureId,
  initialMatch,
  selectedMatchGoalIds = [],
  onBack,
  onOpenMatch,
  onOpenTeam,
  onOpenLeague,
  onDesignSingleMatch,
  onAddMatchToStudio,
  onDesignSchedule,
  onDesignLeagueStandings,
  onDesignTeamLineup,
  hideStudio = false,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const { formatKickoff } = useTimezone();
  const { isMatchWatched, toggleWatchMatch } = useNotifications();
  const [data, setData] = useState<GoalApiMatchCenterData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MatchTab>('events');
  const [statPeriod, setStatPeriod] = useState<StatPeriod>('fullTime');
  const [lineupSide, setLineupSide] = useState<'home' | 'away'>('home');
  const [addedFeedback, setAddedFeedback] = useState<boolean>(false);
  const [activeChannelIdx, setActiveChannelIdx] = useState<number | null>(null);

  // H2H selection, filtering & pagination state
  const [selectedH2hIds, setSelectedH2hIds] = useState<string[]>([]);
  const [h2hLeagueFilter, setH2hLeagueFilter] = useState<string>('ALL');
  const [h2hFocusSide, setH2hFocusSide] = useState<'home' | 'away'>('home');
  const [h2hVisibleCount, setH2hVisibleCount] = useState<number>(20);
  const [addedH2hId, setAddedH2hId] = useState<string | null>(null);

  // League standings state for the "الترتيب" tab
  const [leagueCenter, setLeagueCenter] = useState<GoalApiLeagueCenterData | null>(null);
  const [standingsLoading, setStandingsLoading] = useState<boolean>(false);
  const [standingsError, setStandingsError] = useState<string | null>(null);
  const [loadedLeagueId, setLoadedLeagueId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string>('AUTO');
  const [useLiveStandings, setUseLiveStandings] = useState<boolean>(false);

  // Automatic official / expected lineups for both teams when GoalAPI official lineups are absent
  const [resolvedLineups, setResolvedLineups] = useState<{
    home: ResolvedTeamExpectedLineup | null;
    away: ResolvedTeamExpectedLineup | null;
  }>({ home: null, away: null });
  const [lineupsFetching, setLineupsFetching] = useState<boolean>(false);
  const [failedPhotoIds, setFailedPhotoIds] = useState<Record<string, boolean>>({});

  const fetchMatchCenter = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (initialMatch?.homeTeamId) params.set('homeTeamId', initialMatch.homeTeamId);
      if (initialMatch?.awayTeamId) params.set('awayTeamId', initialMatch.awayTeamId);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await fetch(`/api/goalapi/match/${encodeURIComponent(fixtureId)}${qs}`);
      const json = await res.json();
      if (!res.ok || !json.ok || !json.matchCenter) {
        setError(
          json?.message ||
            tr(
              'تعذر جلب تفاصيل المباراة من Goalapi.com',
              'Impossible de charger les détails du match depuis Goalapi.com'
            )
        );
        return;
      }
      const mc = json.matchCenter as GoalApiMatchCenterData;
      setData(mc);

      // Default to smartest non-empty tab (upcoming matches open directly on lineups)
      if (mc.events.length > 0) setActiveTab('events');
      else if (mc.statistics.fullTime.length > 0) setActiveTab('stats');
      else setActiveTab('lineups');
    } catch {
      setError(
        tr(
          'تعذر الاتصال بالخادم المحلي لجلب مركز المباراة.',
          'Impossible de contacter le serveur local.'
        )
      );
    } finally {
      setLoading(false);
    }
  }, [fixtureId, initialMatch?.homeTeamId, initialMatch?.awayTeamId, tr]);

  useEffect(() => {
    setSelectedH2hIds([]);
    setH2hLeagueFilter('ALL');
    setH2hFocusSide('home');
    setH2hVisibleCount(20);
    setResolvedLineups({ home: null, away: null });
    setFailedPhotoIds({});
    setActiveChannelIdx(null);
    fetchMatchCenter();
  }, [fetchMatchCenter]);

  const loadSupplementalLineups = useCallback(
    async (mc: GoalApiMatchCenterData) => {
      const hasHomeOfficial = Boolean(
        mc.lineups?.home?.starting && mc.lineups.home.starting.length > 0
      );
      const hasAwayOfficial = Boolean(
        mc.lineups?.away?.starting && mc.lineups.away.starting.length > 0
      );
      if (hasHomeOfficial && hasAwayOfficial) {
        setResolvedLineups({ home: null, away: null });
        setLineupsFetching(false);
        return;
      }

      const fx = mc.fixture;
      const needHome = !hasHomeOfficial && Boolean(fx.homeTeamId);
      const needAway = !hasAwayOfficial && Boolean(fx.awayTeamId);
      if (!needHome && !needAway) {
        setLineupsFetching(false);
        return;
      }

      setLineupsFetching(true);
      try {
        const [homeRes, awayRes] = await Promise.all([
          needHome && fx.homeTeamId
            ? fetchTeamExpectedLineup(fx.homeTeamId, {
                excludeFixtureId: fx.id,
                teamNameEn: fx.homeTeamEn,
                teamNameAr: fx.homeTeam,
                opponentNameEn: fx.awayTeamEn,
                opponentNameAr: fx.awayTeam,
                matchDate: fx.kickoffIso,
                lang,
              }).catch(() => null)
            : Promise.resolve(null),
          needAway && fx.awayTeamId
            ? fetchTeamExpectedLineup(fx.awayTeamId, {
                excludeFixtureId: fx.id,
                teamNameEn: fx.awayTeamEn,
                teamNameAr: fx.awayTeam,
                opponentNameEn: fx.homeTeamEn,
                opponentNameAr: fx.homeTeam,
                matchDate: fx.kickoffIso,
                lang,
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
        setResolvedLineups({ home: homeRes, away: awayRes });
      } finally {
        setLineupsFetching(false);
      }
    },
    [lang]
  );

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    const run = async () => {
      const hasHomeOfficial = Boolean(
        data.lineups?.home?.starting && data.lineups.home.starting.length > 0
      );
      const hasAwayOfficial = Boolean(
        data.lineups?.away?.starting && data.lineups.away.starting.length > 0
      );
      if (hasHomeOfficial && hasAwayOfficial) {
        setResolvedLineups({ home: null, away: null });
        setLineupsFetching(false);
        return;
      }

      const fx = data.fixture;
      const needHome = !hasHomeOfficial && Boolean(fx.homeTeamId);
      const needAway = !hasAwayOfficial && Boolean(fx.awayTeamId);
      if (!needHome && !needAway) {
        setLineupsFetching(false);
        return;
      }

      setLineupsFetching(true);
      try {
        const [homeRes, awayRes] = await Promise.all([
          needHome && fx.homeTeamId
            ? fetchTeamExpectedLineup(fx.homeTeamId, {
                excludeFixtureId: fx.id,
                teamNameEn: fx.homeTeamEn,
                teamNameAr: fx.homeTeam,
                opponentNameEn: fx.awayTeamEn,
                opponentNameAr: fx.awayTeam,
                matchDate: fx.kickoffIso,
                lang,
              }).catch(() => null)
            : Promise.resolve(null),
          needAway && fx.awayTeamId
            ? fetchTeamExpectedLineup(fx.awayTeamId, {
                excludeFixtureId: fx.id,
                teamNameEn: fx.awayTeamEn,
                teamNameAr: fx.awayTeam,
                opponentNameEn: fx.homeTeamEn,
                opponentNameAr: fx.homeTeam,
                matchDate: fx.kickoffIso,
                lang,
              }).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (!cancelled) {
          setResolvedLineups({ home: homeRes, away: awayRes });
        }
      } finally {
        if (!cancelled) {
          setLineupsFetching(false);
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [data, lang]);

  const effectiveLineups = useMemo(() => {
    const buildSide = (side: 'home' | 'away') => {
      const official = data?.lineups?.[side];
      if (official && official.starting.length > 0) {
        return {
          isOfficial: true,
          formation: official.formation || '4-3-3',
          coach: official.coach || '',
          sourceLabel: tr(
            'التشكيلة الرسمية للمباراة',
            'Composition officielle du match'
          ),
          starting: official.starting.map((p) => ({
            id: p.id,
            name: p.name,
            number: p.number,
            positionAr: p.positionAr,
            photoUrl: undefined as string | undefined,
            rating: undefined as string | undefined,
            isCaptain: Boolean(p.isCaptain),
          })),
          substitutes: official.substitutes || [],
          squad: undefined as GoalApiSquadPlayer[] | undefined,
        };
      }
      const fallback = resolvedLineups[side];
      if (fallback && fallback.players.length > 0) {
        return {
          isOfficial: fallback.isOfficial,
          formation: fallback.formation || '4-3-3',
          coach: fallback.coach || '',
          sourceLabel:
            fallback.sourceLabel ||
            (fallback.isOfficial
              ? tr('التشكيلة الرسمية للمباراة', 'Composition officielle du match')
              : tr('التشكيلة المتوقعة', 'Composition probable')),
          starting: fallback.players.map((p) => ({
            id: p.id,
            name: p.name,
            number: p.number,
            positionAr: p.positionCode,
            photoUrl: p.photoUrl,
            rating: p.rating,
            isCaptain: Boolean(p.isCaptain),
          })),
          substitutes: [] as Array<{
            id: string;
            name: string;
            number: string;
            positionAr: string;
            isCaptain?: boolean;
          }>,
          squad: fallback.squad,
        };
      }
      return null;
    };
    return {
      home: buildSide('home'),
      away: buildSide('away'),
    };
  }, [data?.lineups, resolvedLineups, tr]);

  const h2hAllMatches = useMemo(
    () => data?.h2h?.recentMatches || [],
    [data?.h2h?.recentMatches]
  );

  const h2hLeagues = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of h2hAllMatches) {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [h2hAllMatches, lang, tr]);

  const filteredH2hMatches = useMemo(() => {
    if (h2hLeagueFilter === 'ALL') return h2hAllMatches;
    return h2hAllMatches.filter((m) => {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      return label === h2hLeagueFilter;
    });
  }, [h2hAllMatches, h2hLeagueFilter, lang, tr]);

  const toggleH2hSelection = useCallback((matchId: string) => {
    setSelectedH2hIds((prev) => {
      if (prev.includes(matchId)) return prev.filter((id) => id !== matchId);
      if (prev.length >= MAX_H2H_DESIGN_SELECTION) return prev;
      return [...prev, matchId];
    });
  }, []);

  const selectFirstNH2h = useCallback(
    (count: number) => {
      const limit = Math.min(count, MAX_H2H_DESIGN_SELECTION);
      setSelectedH2hIds(filteredH2hMatches.slice(0, limit).map((m) => m.id));
    },
    [filteredH2hMatches]
  );

  const handleDesignSelectedH2h = useCallback(() => {
    if (!onDesignSchedule || !data) return;
    const chosen =
      selectedH2hIds.length > 0
        ? h2hAllMatches.filter((m) => selectedH2hIds.includes(m.id))
        : filteredH2hMatches.slice(0, Math.min(10, filteredH2hMatches.length));
    if (chosen.length === 0) return;

    const homeLabel = pickLocalizedText(data.fixture.homeTeam, data.fixture.homeTeamEn, lang);
    const awayLabel = pickLocalizedText(data.fixture.awayTeam, data.fixture.awayTeamEn, lang);
    const focusTeam =
      h2hFocusSide === 'home'
        ? {
            id: data.fixture.homeTeamId,
            name: homeLabel,
            logo: data.fixture.homeLogo,
          }
        : {
            id: data.fixture.awayTeamId,
            name: awayLabel,
            logo: data.fixture.awayLogo,
          };

    onDesignSchedule(
      `${tr('المواجهات المباشرة', 'Confrontations directes')} · ${homeLabel} × ${awayLabel}`,
      chosen,
      {
        headerLogo: focusTeam.logo || data.fixture.leagueLogo,
        roundHeading:
          selectedH2hIds.length > 0
            ? `${tr('مواجهات مباشرة مختارة', 'Confrontations choisies')} (${chosen.length})`
            : `${tr('آخر المواجهات المباشرة', 'Dernières confrontations')} (${chosen.length})`,
        dateHeading: `${homeLabel} × ${awayLabel}`,
        template: 'team-results-pro',
        focusTeam,
      }
    );
  }, [
    data,
    filteredH2hMatches,
    h2hAllMatches,
    h2hFocusSide,
    lang,
    onDesignSchedule,
    selectedH2hIds,
    tr,
  ]);

  const fixture = data?.fixture || initialMatch;
  const fixtureLeagueId =
    fixture?.leagueId && fixture.leagueId !== 'league' ? fixture.leagueId : '';

  const fetchLeagueStandings = useCallback(
    async (leagueIdToLoad: string, opts?: { refresh?: boolean }) => {
      if (!leagueIdToLoad) return;
      setStandingsLoading(true);
      setStandingsError(null);
      try {
        const qs = opts?.refresh ? '?refresh=1' : '';
        const res = await fetch(
          `/api/goalapi/league/${encodeURIComponent(leagueIdToLoad)}${qs}`
        );
        const json = await res.json();
        if (!res.ok || !json.ok || !json.leagueCenter) {
          setStandingsError(
            json?.message ||
              tr(
                'تعذر جلب جدول الترتيب لهذه البطولة.',
                'Impossible de charger le classement de cette compétition.'
              )
          );
          return;
        }
        setLeagueCenter(json.leagueCenter as GoalApiLeagueCenterData);
        setLoadedLeagueId(leagueIdToLoad);
      } catch {
        setStandingsError(
          tr(
            'تعذر الاتصال بالخادم لجلب جدول الترتيب.',
            'Impossible de contacter le serveur pour le classement.'
          )
        );
      } finally {
        setStandingsLoading(false);
      }
    },
    [tr]
  );

  // Reset standings state if fixture switches to a different league
  useEffect(() => {
    if (loadedLeagueId && fixtureLeagueId && loadedLeagueId !== fixtureLeagueId) {
      setLeagueCenter(null);
      setLoadedLeagueId(null);
      setSelectedGroup('AUTO');
      setUseLiveStandings(false);
    }
  }, [fixtureLeagueId, loadedLeagueId]);

  // Lazy-fetch standings when the user opens the "الترتيب" tab
  useEffect(() => {
    if (
      activeTab === 'standings' &&
      fixtureLeagueId &&
      loadedLeagueId !== fixtureLeagueId &&
      !standingsLoading
    ) {
      fetchLeagueStandings(fixtureLeagueId);
    }
  }, [
    activeTab,
    fixtureLeagueId,
    loadedLeagueId,
    standingsLoading,
    fetchLeagueStandings,
  ]);

  const isHomeRow = useCallback(
    (r: GoalApiStandingRow) => {
      if (!fixture) return false;
      if (fixture.homeTeamId && r.teamId && r.teamId === fixture.homeTeamId) {
        return true;
      }
      const norm = (s?: string) => String(s || '').trim().toLowerCase();
      return Boolean(
        (fixture.homeTeam && norm(r.teamName) === norm(fixture.homeTeam)) ||
          (fixture.homeTeamEn && norm(r.teamNameEn) === norm(fixture.homeTeamEn))
      );
    },
    [fixture]
  );

  const isAwayRow = useCallback(
    (r: GoalApiStandingRow) => {
      if (!fixture) return false;
      if (fixture.awayTeamId && r.teamId && r.teamId === fixture.awayTeamId) {
        return true;
      }
      const norm = (s?: string) => String(s || '').trim().toLowerCase();
      return Boolean(
        (fixture.awayTeam && norm(r.teamName) === norm(fixture.awayTeam)) ||
          (fixture.awayTeamEn && norm(r.teamNameEn) === norm(fixture.awayTeamEn))
      );
    },
    [fixture]
  );

  const hasLiveStandings = Boolean(
    leagueCenter?.liveStandings && leagueCenter.liveStandings.length > 0
  );
  const activeStandingsRows = useMemo<GoalApiStandingRow[]>(() => {
    if (!leagueCenter) return [];
    if (useLiveStandings && leagueCenter.liveStandings?.length) {
      return leagueCenter.liveStandings;
    }
    return leagueCenter.standings || [];
  }, [leagueCenter, useLiveStandings]);

  const groupedStandings = useMemo(() => {
    const groups = new Map<string, GoalApiStandingRow[]>();
    for (const row of activeStandingsRows) {
      const gKey = row.groupName || '';
      const arr = groups.get(gKey);
      if (arr) arr.push(row);
      else groups.set(gKey, [row]);
    }
    return Array.from(groups.entries());
  }, [activeStandingsRows]);

  const effectiveGroup = useMemo(() => {
    if (groupedStandings.length <= 1) return 'ALL';
    if (selectedGroup !== 'AUTO') return selectedGroup;
    // Auto-focus the group containing either match team if available
    const matchGroup = groupedStandings.find(([, rows]) =>
      rows.some((r) => isHomeRow(r) || isAwayRow(r))
    );
    return matchGroup && matchGroup[0] ? matchGroup[0] : 'ALL';
  }, [groupedStandings, selectedGroup, isHomeRow, isAwayRow]);

  const visibleGroupedStandings = useMemo(() => {
    if (effectiveGroup === 'ALL') return groupedStandings;
    const filtered = groupedStandings.filter(([g]) => g === effectiveGroup);
    return filtered.length > 0 ? filtered : groupedStandings;
  }, [groupedStandings, effectiveGroup]);

  const zoneBarColor = (zone?: GoalApiStandingRow['zoneType']) => {
    if (zone === 'champions') return 'bg-emerald-500';
    if (zone === 'europa') return 'bg-sky-500';
    if (zone === 'conference') return 'bg-amber-400';
    if (zone === 'relegation') return 'bg-rose-500';
    return 'bg-transparent';
  };

  const fixtureHomeName = fixture
    ? pickLocalizedText(fixture.homeTeam, fixture.homeTeamEn, lang)
    : '';
  const fixtureAwayName = fixture
    ? pickLocalizedText(fixture.awayTeam, fixture.awayTeamEn, lang)
    : '';
  const fixtureLeagueName = fixture
    ? pickLocalizedText(fixture.leagueName, fixture.leagueNameEn, lang)
    : '';
  const fixtureDateText = fixture?.kickoffIso
    ? formatIsoDateForLang(fixture.kickoffIso.slice(0, 10), lang)
    : fixture?.matchDateFormatted || '';

  const renderEventIcon = (type: GoalApiMatchEvent['type']) => {
    if (type === 'goal' || type === 'penalty_goal') {
      return <CircleDot className="w-4 h-4 text-emerald-400 shrink-0" />;
    }
    if (type === 'own_goal') {
      return <CircleDot className="w-4 h-4 text-rose-400 shrink-0" />;
    }
    if (type === 'missed_penalty') {
      return <CircleDot className="w-4 h-4 text-zinc-500 shrink-0" />;
    }
    if (type === 'yellow_card') {
      return <span className="inline-block w-2.5 h-3.5 rounded-[2px] bg-amber-400 shrink-0" />;
    }
    if (type === 'red_card') {
      return <span className="inline-block w-2.5 h-3.5 rounded-[2px] bg-rose-500 shrink-0" />;
    }
    if (type === 'substitution') {
      return <ArrowLeftRight className="w-4 h-4 text-sky-400 shrink-0" />;
    }
    return <Trophy className="w-3.5 h-3.5 text-zinc-400 shrink-0" />;
  };

  const renderStatRow = (row: GoalApiStatRow) => {
    const total = row.homeValue + row.awayValue;
    const homePct = total > 0 ? Math.round((row.homeValue / total) * 100) : 50;
    const awayPct = total > 0 ? 100 - homePct : 50;
    const homeWinsStat = row.homeValue > row.awayValue;
    const awayWinsStat = row.awayValue > row.homeValue;

    return (
      <div key={row.key} className="py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span
            dir="ltr"
            className={`font-numeric w-12 font-bold text-left ${
              homeWinsStat ? 'text-amber-400' : 'text-zinc-200'
            }`}
          >
            {row.homeDisplay}
          </span>
          <span className="font-display font-medium text-[11px] text-zinc-300 text-center flex-1 truncate">
            {translateStatLabel(row.labelAr, lang)}
          </span>
          <span
            dir="ltr"
            className={`font-numeric w-12 font-bold text-right ${
              awayWinsStat ? 'text-sky-400' : 'text-zinc-200'
            }`}
          >
            {row.awayDisplay}
          </span>
        </div>

        {/* Dual comparative bar from center */}
        <div className="grid grid-cols-2 gap-1 h-1.5">
          <div className="bg-zinc-800 rounded-r-full overflow-hidden flex justify-start">
            <div
              className={`h-full rounded-r-full transition-all ${
                homeWinsStat ? 'bg-amber-400' : 'bg-zinc-500'
              }`}
              style={{ width: `${homePct}%` }}
            />
          </div>
          <div className="bg-zinc-800 rounded-l-full overflow-hidden flex justify-end">
            <div
              className={`h-full rounded-l-full transition-all ${
                awayWinsStat ? 'bg-sky-400' : 'bg-zinc-500'
              }`}
              style={{ width: `${awayPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  };

  const activeStatsList = data?.statistics?.[statPeriod] || [];
  const hasHalfStats =
    (data?.statistics?.firstHalf?.length || 0) > 0 ||
    (data?.statistics?.secondHalf?.length || 0) > 0;

  return (
    <div className="space-y-3.5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-200 active:scale-95 transition-transform shrink-0"
        >
          <ArrowRight className="w-4 h-4 rotate-180" />
          <span>{tr('رجوع', 'Retour')}</span>
        </button>

        {fixture && (
          <button
            type="button"
            onClick={() => toggleWatchMatch(fixture)}
            aria-label={
              isMatchWatched(fixture.id)
                ? tr('إلغاء تنبيه المباراة', 'Désactiver l’alerte')
                : tr('تفعيل تنبيه المباراة', 'Activer l’alerte')
            }
            title={
              isMatchWatched(fixture.id)
                ? tr('التنبيه مفعّل لهذه المباراة', 'Alerte activée')
                : tr('تفعيل التنبيه لهذه المباراة', 'Activer l’alerte')
            }
            className={`w-11 h-11 rounded-xl border inline-flex items-center justify-center active:scale-95 transition-all shrink-0 ${
              isMatchWatched(fixture.id)
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-amber-500/40'
            }`}
          >
            {isMatchWatched(fixture.id) ? (
              <BellRing className="w-4 h-4 shrink-0" />
            ) : (
              <Bell className="w-4 h-4 text-amber-400 shrink-0" />
            )}
          </button>
        )}

        {fixture?.leagueId && fixture.leagueId !== 'league' && (
          <button
            type="button"
            onClick={() =>
              onOpenLeague(fixture.leagueId, fixtureLeagueName, fixture.leagueLogo)
            }
            className="min-h-[44px] flex-1 min-w-0 inline-flex items-center justify-end gap-2 px-3 rounded-xl bg-zinc-900/70 border border-zinc-800/80 text-left active:bg-zinc-800 transition-colors"
          >
            <div className="min-w-0">
              <div className="font-display font-bold text-xs text-zinc-100 truncate">
                {fixtureLeagueName}
              </div>
              {fixture.round && (
                <div className="font-body text-[10px] text-zinc-400 truncate">
                  {fixture.round}
                </div>
              )}
            </div>
            {fixture.leagueLogo ? (
              <img
                src={proxyUrl(fixture.leagueLogo)}
                alt=""
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-contain bg-white p-1 shrink-0 shadow-xs"
              />
            ) : (
              <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
            )}
          </button>
        )}
      </div>

      {/* Match Scoreboard Hero Card */}
      {fixture && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            {/* Home Team Column */}
            <div className="flex-1 flex flex-col items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() =>
                  fixture.homeTeamId &&
                  onOpenTeam(fixture.homeTeamId, fixtureHomeName, fixture.homeLogo)
                }
                disabled={!fixture.homeTeamId}
                className="w-full flex flex-col items-center gap-2 min-w-0 active:scale-95 transition-transform disabled:opacity-100"
              >
                {fixture.homeLogo ? (
                  <img
                    src={proxyUrl(fixture.homeLogo)}
                    alt={fixtureHomeName}
                    referrerPolicy="no-referrer"
                    className={
                      isCircularFlagUrl(fixture.homeLogo)
                        ? 'w-14 h-14 rounded-full object-cover border border-zinc-700 shadow-sm'
                        : 'w-14 h-14 rounded-2xl object-contain bg-white p-1.5 border border-zinc-700'
                    }
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                    <Shield className="w-6 h-6 text-zinc-400" />
                  </div>
                )}
                <span className="font-display font-bold text-xs text-zinc-100 text-center leading-snug line-clamp-2">
                  {fixtureHomeName}
                </span>
              </button>

              {!hideStudio && onDesignTeamLineup && (
                <button
                  type="button"
                  onClick={() =>
                    onDesignTeamLineup({
                      fixture,
                      side: 'home',
                      formation: effectiveLineups.home?.formation,
                      coach: effectiveLineups.home?.coach,
                      isOfficial: effectiveLineups.home?.isOfficial,
                      sourceLabel: effectiveLineups.home?.sourceLabel,
                      squad: effectiveLineups.home?.squad,
                      starting: effectiveLineups.home?.starting,
                    })
                  }
                  className="min-h-[34px] px-2.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 font-display font-bold text-[10.5px] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
                >
                  <Palette className="w-3 h-3 shrink-0" />
                  <span>{tr('تصميم التشكيلة', 'Compo')}</span>
                </button>
              )}
            </div>

            {/* Score / Time Center */}
            <div className="w-[104px] pt-2 flex flex-col items-center justify-center shrink-0 text-center">
              {typeof fixture.homeScore === 'number' && typeof fixture.awayScore === 'number' ? (
                <div
                  dir="ltr"
                  className="font-numeric font-extrabold text-3xl text-zinc-100 leading-none tracking-tight"
                >
                  {fixture.homeScore} - {fixture.awayScore}
                </div>
              ) : (
                <div
                  dir="ltr"
                  className="font-numeric font-extrabold text-2xl text-amber-400 leading-none"
                >
                  {formatKickoff(fixture.kickoffIso, fixture.kickoffTime)}
                </div>
              )}

              <span
                className={`font-display text-xs font-bold mt-1.5 ${
                  fixture.status === 'LIVE' ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              >
                {translateMatchStatus(fixture, lang)}
              </span>

              {typeof fixture.homeHalftimeScore === 'number' &&
                typeof fixture.awayHalftimeScore === 'number' && (
                  <span dir="ltr" className="font-numeric text-[11px] text-zinc-500 mt-0.5">
                    HT {fixture.homeHalftimeScore} - {fixture.awayHalftimeScore}
                  </span>
                )}
            </div>

            {/* Away Team Column */}
            <div className="flex-1 flex flex-col items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() =>
                  fixture.awayTeamId &&
                  onOpenTeam(fixture.awayTeamId, fixtureAwayName, fixture.awayLogo)
                }
                disabled={!fixture.awayTeamId}
                className="w-full flex flex-col items-center gap-2 min-w-0 active:scale-95 transition-transform disabled:opacity-100"
              >
                {fixture.awayLogo ? (
                  <img
                    src={proxyUrl(fixture.awayLogo)}
                    alt={fixtureAwayName}
                    referrerPolicy="no-referrer"
                    className={
                      isCircularFlagUrl(fixture.awayLogo)
                        ? 'w-14 h-14 rounded-full object-cover border border-zinc-700 shadow-sm'
                        : 'w-14 h-14 rounded-2xl object-contain bg-white p-1.5 border border-zinc-700'
                    }
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                    <Shield className="w-6 h-6 text-zinc-400" />
                  </div>
                )}
                <span className="font-display font-bold text-xs text-zinc-100 text-center leading-snug line-clamp-2">
                  {fixtureAwayName}
                </span>
              </button>

              {!hideStudio && onDesignTeamLineup && (
                <button
                  type="button"
                  onClick={() =>
                    onDesignTeamLineup({
                      fixture,
                      side: 'away',
                      formation: effectiveLineups.away?.formation,
                      coach: effectiveLineups.away?.coach,
                      isOfficial: effectiveLineups.away?.isOfficial,
                      sourceLabel: effectiveLineups.away?.sourceLabel,
                      squad: effectiveLineups.away?.squad,
                      starting: effectiveLineups.away?.starting,
                    })
                  }
                  className="min-h-[34px] px-2.5 rounded-xl border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 font-display font-bold text-[10.5px] inline-flex items-center justify-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
                >
                  <Palette className="w-3 h-3 shrink-0" />
                  <span>{tr('تصميم التشكيلة', 'Compo')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Unboxed Metadata Line */}
          {(fixtureDateText || fixture.venue || fixture.referee) && (
            <div className="pt-2.5 border-t border-zinc-800/80 text-center font-body text-[11px] text-zinc-400 leading-relaxed">
              {[
                fixtureDateText,
                fixture.venue ? `${tr('ملعب', 'Stade')} ${fixture.venue}` : '',
                fixture.referee ? `${tr('الحكم:', 'Arbitre :')} ${fixture.referee}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}

          {/* Broadcasting TV Channels (القنوات الناقلة) */}
          {fixture.tvChannels && fixture.tvChannels.length > 0 && (
            <div className="pt-2.5 border-t border-zinc-800/80 flex flex-col items-center gap-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-display font-bold text-zinc-300">
                <Tv className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{tr('القنوات الناقلة', 'Chaînes TV')}</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {fixture.tvChannels.map((ch, idx) => {
                  const isActive = activeChannelIdx === idx;
                  const dotClass =
                    ch.network === 'beIN SPORTS'
                      ? 'bg-violet-400'
                      : ch.network === 'Arryadia'
                      ? 'bg-red-500'
                      : ch.network === 'SSC'
                      ? 'bg-emerald-400'
                      : ch.network === 'ON Sport'
                      ? 'bg-sky-400'
                      : ch.network === 'AD Sports'
                      ? 'bg-amber-400'
                      : ch.network === 'Alkass'
                      ? 'bg-cyan-400'
                      : ch.network === 'Dubai Sports'
                      ? 'bg-blue-400'
                      : ch.network === 'MBC'
                      ? 'bg-pink-400'
                      : ch.network === 'Shahid'
                      ? 'bg-teal-400'
                      : ch.network === 'STARZPLAY'
                      ? 'bg-orange-400'
                      : 'bg-amber-400';
                  return (
                    <button
                      key={`${ch.name}-${idx}`}
                      type="button"
                      onClick={() =>
                        setActiveChannelIdx((prev) => (prev === idx ? null : idx))
                      }
                      aria-expanded={isActive}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-display font-bold transition-all active:scale-95 ${
                        isActive
                          ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-950/85 text-zinc-100 hover:border-zinc-700'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                      <span dir="auto">{pickLocalizedText(ch.name, ch.nameEn, lang)}</span>
                    </button>
                  );
                })}
              </div>

              {activeChannelIdx !== null && fixture.tvChannels[activeChannelIdx] && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800/90 bg-zinc-950/90 text-[11px] font-display">
                  {fixture.tvChannels[activeChannelIdx].commentator ? (
                    <>
                      <Mic className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="text-zinc-400 font-semibold">
                        {tr('المعلق:', 'Commentateur :')}
                      </span>
                      <span className="text-zinc-100 font-bold">
                        {fixture.tvChannels[activeChannelIdx].commentator}
                      </span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="text-zinc-400 font-medium">
                        {tr('اسم المعلق غير متوفر حالياً', 'Commentateur non disponible')}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Direct Studio CTA Actions */}
          {!hideStudio && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onDesignSingleMatch(fixture)}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-extrabold active:scale-[0.98] transition-transform"
              >
                <Sparkles className="w-4 h-4" />
                <span>{tr('تصميم بوستر المباراة', "Créer l'affiche")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddMatchToStudio(fixture);
                  setAddedFeedback(true);
                  setTimeout(() => setAddedFeedback(false), 1500);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 text-xs font-display font-bold active:scale-[0.98] transition-transform"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {addedFeedback
                    ? tr('تمت الإضافة', 'Ajouté')
                    : tr('إضافة للجدول', 'Ajouter au tableau')}
                </span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Segmented Tabs */}
      <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
        {(
          [
            { id: 'events', label: tr('الأحداث', 'Temps forts') },
            { id: 'stats', label: tr('الإحصائيات', 'Stats') },
            { id: 'h2h', label: tr('المواجهات', 'H2H') },
            { id: 'lineups', label: tr('التشكيلة', 'Compos') },
            { id: 'standings', label: tr('الترتيب', 'Class.') },
          ] as { id: MatchTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[40px] px-1 rounded-lg text-[10.5px] font-display font-bold transition-colors truncate ${
              activeTab === t.id
                ? 'bg-zinc-800 text-amber-400'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Loading State */}
      {loading && (
        <div className="space-y-2.5" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-14 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Error State */}
      {!loading && error && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-amber-400">
            <AlertCircle className="w-5 h-5" />
            <span className="font-display font-bold text-sm">
              {tr('تعذر جلب مركز المباراة', 'Impossible de charger le match')}
            </span>
          </div>
          <p className="font-body text-xs text-zinc-400">{error}</p>
          <button
            type="button"
            onClick={fetchMatchCenter}
            className="min-h-[44px] px-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
          </button>
        </div>
      )}

      {/* TAB 1: MATCH EVENTS TIMELINE */}
      {!loading && !error && data && activeTab === 'events' && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          {data.events.length === 0 ? (
            <div className="p-6 text-center space-y-2.5">
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا توجد أحداث مسجلة لهذه المباراة حتى الآن',
                  'Aucun événement enregistré pour ce match'
                )}
              </p>
              <p className="font-body text-[11px] text-zinc-500">
                {tr(
                  'ستظهر الأهداف والبطاقات والتبديلات فور توفرها من المصدر.',
                  'Les buts, cartons et remplacements apparaîtront dès qu’ils seront disponibles.'
                )}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('lineups')}
                className="min-h-[38px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-300 text-xs font-display font-bold active:scale-95 transition-transform"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {effectiveLineups.home?.isOfficial || effectiveLineups.away?.isOfficial
                    ? tr('عرض التشكيلة الرسمية', 'Voir la composition officielle')
                    : tr('عرض التشكيلة المتوقعة', 'Voir la composition probable')}
                </span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/70">
              {data.events.map((ev) => {
                const isHome = ev.teamSide === 'home';
                const eventLabelFr =
                  ev.type === 'goal'
                    ? 'But'
                    : ev.type === 'penalty_goal'
                    ? 'But (Pén.)'
                    : ev.type === 'own_goal'
                    ? 'But c.s.c.'
                    : ev.type === 'missed_penalty'
                    ? 'Pénalty manqué'
                    : ev.type === 'yellow_card'
                    ? 'Carton jaune'
                    : ev.type === 'red_card'
                    ? 'Carton rouge'
                    : ev.type === 'substitution'
                    ? 'Remplacement'
                    : ev.detailAr;
                return (
                  <div
                    key={ev.id}
                    className={`px-3.5 py-2.5 flex items-center gap-3 ${
                      isHome ? 'flex-row' : 'flex-row-reverse'
                    }`}
                  >
                    <div className="w-10 text-center shrink-0">
                      <span
                        dir="ltr"
                        className="font-numeric font-bold text-xs text-amber-400"
                      >
                        {ev.minute || '—'}
                      </span>
                    </div>

                    {renderEventIcon(ev.type)}

                    <div
                      className={`flex-1 min-w-0 ${
                        isHome ? 'text-left' : 'text-right'
                      }`}
                    >
                      <div className="font-display font-bold text-xs text-zinc-100 leading-snug break-words">
                        {ev.playerName}
                      </div>
                      <div className="font-body text-[11px] text-zinc-400 leading-snug break-words">
                        {isFr ? eventLabelFr : ev.detailAr}
                        {ev.assistOrOutName
                          ? ev.type === 'substitution'
                            ? ` · ${tr('بدلاً من', 'Remplace')} ${ev.assistOrOutName}`
                            : ` · ${tr('صناعة:', 'Passe :')} ${ev.assistOrOutName}`
                          : ''}
                      </div>
                    </div>

                    {ev.scoreText && (
                      <span
                        dir="ltr"
                        className="font-numeric font-extrabold text-xs text-zinc-300 shrink-0"
                      >
                        {ev.scoreText}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MATCH STATISTICS */}
      {!loading && !error && data && activeTab === 'stats' && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-3.5 space-y-3">
          {hasHalfStats && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
              {(
                [
                  { id: 'fullTime', label: tr('المباراة كاملة', 'Match entier') },
                  { id: 'firstHalf', label: tr('الشوط الأول', '1re MT') },
                  { id: 'secondHalf', label: tr('الشوط الثاني', '2e MT') },
                ] as { id: StatPeriod; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setStatPeriod(p.id)}
                  className={`min-h-[36px] rounded-lg text-[11px] font-display font-bold transition-colors ${
                    statPeriod === p.id ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}

          {activeStatsList.length === 0 ? (
            <div className="py-6 text-center space-y-1.5">
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا تتوفر إحصائيات تفصيلية لهذه المباراة',
                  'Statistiques détaillées indisponibles'
                )}
              </p>
              <p className="font-body text-[11px] text-zinc-500">
                {tr(
                  'تتوفر الإحصائيات التفصيلية عادةً أثناء وبعد المباريات الكبرى.',
                  'Les statistiques détaillées sont disponibles pendant et après les grands matchs.'
                )}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {activeStatsList.map(renderStatRow)}
            </div>
          )}
        </section>
      )}

      {/* TAB 3: HEAD TO HEAD (H2H) */}
      {!loading && !error && data && activeTab === 'h2h' && (
        <div className="space-y-3">
          {!data.h2h || (data.h2h.totalMatches === 0 && h2hAllMatches.length === 0) ? (
            <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center space-y-1.5">
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا توجد مواجهات مباشرة سابقة مسجلة بين الفريقين',
                  'Aucune confrontation directe enregistrée'
                )}
              </p>
            </div>
          ) : (
            <>
              {/* Summary Bar Card */}
              <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs font-display font-bold text-zinc-300">
                  <span>{tr('ملخص المواجهات المباشرة', 'Bilan des confrontations')}</span>
                  <span className="font-numeric text-zinc-400">
                    {Math.max(data.h2h.totalMatches, h2hAllMatches.length)}{' '}
                    {tr('مباراة', data.h2h.totalMatches > 1 ? 'matchs' : 'match')}
                  </span>
                </div>

                {/* Proportional Bar */}
                {(() => {
                  const tot = Math.max(
                    1,
                    data.h2h.homeWins + data.h2h.draws + data.h2h.awayWins
                  );
                  const wHome = (data.h2h.homeWins / tot) * 100;
                  const wDraw = (data.h2h.draws / tot) * 100;
                  const wAway = (data.h2h.awayWins / tot) * 100;
                  return (
                    <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-zinc-800">
                      <div className="bg-amber-400 h-full" style={{ width: `${wHome}%` }} />
                      <div className="bg-zinc-500 h-full" style={{ width: `${wDraw}%` }} />
                      <div className="bg-sky-400 h-full" style={{ width: `${wAway}%` }} />
                    </div>
                  );
                })()}

                <div className="grid grid-cols-3 gap-2 text-center pt-1">
                  <div className="rounded-xl bg-zinc-950/70 p-2.5">
                    <div className="font-numeric font-extrabold text-xl text-amber-400">
                      {data.h2h.homeWins}
                    </div>
                    <div className="font-display text-[10px] text-zinc-400 truncate mt-0.5">
                      {tr('فوز', 'Victoires')}{' '}
                      {pickLocalizedText(
                        data.fixture.homeTeam,
                        data.fixture.homeTeamEn,
                        lang
                      )}
                    </div>
                    <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                      {data.h2h.homeGoals}{' '}
                      {tr('هدف', data.h2h.homeGoals > 1 ? 'buts' : 'but')}
                    </div>
                  </div>

                  <div className="rounded-xl bg-zinc-950/70 p-2.5">
                    <div className="font-numeric font-extrabold text-xl text-zinc-200">
                      {data.h2h.draws}
                    </div>
                    <div className="font-display text-[10px] text-zinc-400 mt-0.5">
                      {tr('تعادل', 'Nuls')}
                    </div>
                    <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                      {h2hAllMatches.length} {tr('مواجهة مجلوبة', 'matchs chargés')}
                    </div>
                  </div>

                  <div className="rounded-xl bg-zinc-950/70 p-2.5">
                    <div className="font-numeric font-extrabold text-xl text-sky-400">
                      {data.h2h.awayWins}
                    </div>
                    <div className="font-display text-[10px] text-zinc-400 truncate mt-0.5">
                      {tr('فوز', 'Victoires')}{' '}
                      {pickLocalizedText(
                        data.fixture.awayTeam,
                        data.fixture.awayTeamEn,
                        lang
                      )}
                    </div>
                    <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                      {data.h2h.awayGoals}{' '}
                      {tr('هدف', data.h2h.awayGoals > 1 ? 'buts' : 'but')}
                    </div>
                  </div>
                </div>
              </section>

              {/* All Head-to-Head Meetings + Multi-Selection Controls */}
              {h2hAllMatches.length > 0 && (
                <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
                  {/* Header + Selection Toolbar */}
                  <div className="p-3 bg-zinc-900/85 border-b border-zinc-800/80 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <LayoutList className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="font-display font-bold text-xs text-zinc-200 truncate">
                          {tr('جميع المواجهات المباشرة', 'Toutes les confrontations')} (
                          {filteredH2hMatches.length})
                        </span>
                      </div>
                      {!hideStudio && onDesignSchedule && (
                        <span className="font-numeric text-[11px] font-bold text-amber-300 shrink-0">
                          {tr('المحدد:', 'Sélection :')} {selectedH2hIds.length} /{' '}
                          {MAX_H2H_DESIGN_SELECTION}
                        </span>
                      )}
                    </div>

                    {/* Competition Filter Pills */}
                    {h2hLeagues.length > 1 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                        <button
                          type="button"
                          onClick={() => {
                            setH2hLeagueFilter('ALL');
                            setH2hVisibleCount(20);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                            h2hLeagueFilter === 'ALL'
                              ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                              : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {tr('كل البطولات', 'Toutes')} ({h2hAllMatches.length})
                        </button>
                        {h2hLeagues.map(([leagueLabel, count]) => (
                          <button
                            key={leagueLabel}
                            type="button"
                            onClick={() => {
                              setH2hLeagueFilter(leagueLabel);
                              setH2hVisibleCount(20);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                              h2hLeagueFilter === leagueLabel
                                ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                                : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {leagueLabel} ({count})
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Multi-Select Presets + Perspective + Design CTA */}
                    {!hideStudio && onDesignSchedule && (
                      <div className="space-y-2 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[5, 8, 10, 15]
                            .filter((n) => n <= Math.max(5, filteredH2hMatches.length))
                            .map((n) => (
                              <button
                                key={n}
                                type="button"
                                onClick={() => selectFirstNH2h(n)}
                                className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-amber-400/40 text-[10px] font-display font-bold text-zinc-200 active:scale-95 transition-transform"
                              >
                                {tr(`آخر ${n}`, `${n} derniers`)}
                              </button>
                            ))}
                          <button
                            type="button"
                            onClick={() =>
                              selectFirstNH2h(
                                Math.min(filteredH2hMatches.length, MAX_H2H_DESIGN_SELECTION)
                              )
                            }
                            className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-emerald-400/40 text-[10px] font-display font-bold text-emerald-300 active:scale-95 transition-transform"
                          >
                            {tr('تحديد الكل', 'Tout sélectionner')}
                          </button>
                          {selectedH2hIds.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setSelectedH2hIds([])}
                              className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[10px] font-display font-bold text-rose-300 active:scale-95 transition-transform"
                            >
                              {tr('إلغاء التحديد', 'Effacer')}
                            </button>
                          )}
                        </div>

                        {/* Focus Team Toggle + Primary Design Button */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1 rounded-xl bg-zinc-950/80 border border-zinc-800 p-0.5">
                            <button
                              type="button"
                              onClick={() => setH2hFocusSide('home')}
                              className={`px-2 py-1 rounded-lg text-[10px] font-display font-bold truncate max-w-[110px] transition-colors ${
                                h2hFocusSide === 'home'
                                  ? 'bg-amber-400/20 text-amber-300'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {pickLocalizedText(
                                data.fixture.homeTeam,
                                data.fixture.homeTeamEn,
                                lang
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setH2hFocusSide('away')}
                              className={`px-2 py-1 rounded-lg text-[10px] font-display font-bold truncate max-w-[110px] transition-colors ${
                                h2hFocusSide === 'away'
                                  ? 'bg-sky-400/20 text-sky-300'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {pickLocalizedText(
                                data.fixture.awayTeam,
                                data.fixture.awayTeamEn,
                                lang
                              )}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={handleDesignSelectedH2h}
                            className="flex-1 min-w-[160px] min-h-[38px] px-3 rounded-xl bg-emerald-500 text-zinc-950 font-display font-extrabold text-[11px] inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
                          >
                            <Palette className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {selectedH2hIds.length > 0
                                ? `${tr('تصميم المواجهات المحددة', 'Créer affiche')} (${selectedH2hIds.length})`
                                : tr('تصميم المواجهات المباشرة', 'Design confrontations')}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* H2H Match List */}
                  <div className="divide-y divide-zinc-800/70">
                    {filteredH2hMatches.slice(0, h2hVisibleCount).map((m) => {
                      const isChecked = selectedH2hIds.includes(m.id);
                      const isInStudio =
                        selectedMatchGoalIds.includes(m.id) || addedH2hId === m.id;
                      const homeName = pickLocalizedText(m.homeTeam, m.homeTeamEn, lang);
                      const awayName = pickLocalizedText(m.awayTeam, m.awayTeamEn, lang);
                      const leagueLabel = pickLocalizedText(m.leagueName, m.leagueNameEn, lang);
                      const dateLabel = m.kickoffIso
                        ? formatIsoDateForLang(m.kickoffIso.slice(0, 10), lang)
                        : m.matchDateFormatted;
                      const limitReached =
                        !isChecked && selectedH2hIds.length >= MAX_H2H_DESIGN_SELECTION;

                      return (
                        <div
                          key={m.id}
                          className={`p-3 space-y-2 transition-colors ${
                            isChecked ? 'bg-emerald-500/8' : 'hover:bg-zinc-900/60'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            {!hideStudio && onDesignSchedule && (
                              <button
                                type="button"
                                onClick={() => toggleH2hSelection(m.id)}
                                disabled={limitReached}
                                aria-label={
                                  isChecked
                                    ? tr('إلغاء تحديد المواجهة', 'Désélectionner')
                                    : tr('تحديد المواجهة للتصميم', 'Sélectionner')
                                }
                                className={`mt-1 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-all active:scale-95 ${
                                  isChecked
                                    ? 'bg-emerald-500 border-emerald-400 text-zinc-950'
                                    : limitReached
                                      ? 'bg-zinc-950/40 border-zinc-800/60 text-zinc-700 cursor-not-allowed'
                                      : 'bg-zinc-950/80 border-zinc-700 text-transparent hover:border-amber-400/60'
                                }`}
                              >
                                <Check className="w-4 h-4 stroke-[3]" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onOpenMatch(m)}
                              className="flex-1 min-w-0 text-left space-y-1.5 active:opacity-80 transition-opacity"
                            >
                              <div className="flex items-center justify-between gap-2 text-[10px] font-body text-zinc-500">
                                <span className="truncate">{leagueLabel}</span>
                                <span className="shrink-0">{dateLabel}</span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex-1 flex items-center justify-end gap-1.5 min-w-0">
                                  <span className="font-display font-bold text-xs text-zinc-100 truncate text-right">
                                    {homeName}
                                  </span>
                                  {m.homeLogo ? (
                                    <img
                                      src={proxyUrl(m.homeLogo)}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className={
                                        isCircularFlagUrl(m.homeLogo)
                                          ? 'w-6 h-6 rounded-full object-cover shrink-0 border border-zinc-700/80'
                                          : 'w-6 h-6 rounded-full object-contain bg-white p-0.5 shrink-0 border border-zinc-700/80'
                                      }
                                    />
                                  ) : (
                                    <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                                      <Shield className="w-3 h-3 text-zinc-400" />
                                    </div>
                                  )}
                                </div>

                                <span
                                  dir="ltr"
                                  className="font-numeric font-extrabold text-sm text-zinc-100 px-2 shrink-0"
                                >
                                  {typeof m.homeScore === 'number' &&
                                  typeof m.awayScore === 'number'
                                    ? `${m.homeScore} - ${m.awayScore}`
                                    : 'vs'}
                                </span>

                                <div className="flex-1 flex items-center justify-start gap-1.5 min-w-0">
                                  {m.awayLogo ? (
                                    <img
                                      src={proxyUrl(m.awayLogo)}
                                      alt=""
                                      referrerPolicy="no-referrer"
                                      className={
                                        isCircularFlagUrl(m.awayLogo)
                                          ? 'w-6 h-6 rounded-full object-cover shrink-0 border border-zinc-700/80'
                                          : 'w-6 h-6 rounded-full object-contain bg-white p-0.5 shrink-0 border border-zinc-700/80'
                                      }
                                    />
                                  ) : (
                                    <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                                      <Shield className="w-3 h-3 text-zinc-400" />
                                    </div>
                                  )}
                                  <span className="font-display font-bold text-xs text-zinc-100 truncate text-left">
                                    {awayName}
                                  </span>
                                </div>
                              </div>
                            </button>
                          </div>

                          {!hideStudio && (
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => onDesignSingleMatch(m)}
                                className="flex-1 min-h-[34px] px-2.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-800 text-amber-300 text-[11px] font-display font-bold active:scale-[0.98] transition-transform"
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>{tr('تصميم بوستر', 'Créer affiche')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onAddMatchToStudio(m);
                                  setAddedH2hId(m.id);
                                  setTimeout(() => setAddedH2hId(null), 1500);
                                }}
                                className={`min-h-[34px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap active:scale-[0.98] transition-all ${
                                  isInStudio
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                                    : 'border-zinc-800 bg-zinc-950/80 text-zinc-300 hover:border-zinc-700'
                                }`}
                              >
                                {isInStudio ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Plus className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {isInStudio
                                    ? tr('في التصميم', 'Ajouté')
                                    : tr('إضافة للتصميم', 'Ajouter')}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination Footer */}
                  {filteredH2hMatches.length > h2hVisibleCount && (
                    <div className="p-3 bg-zinc-900/70 border-t border-zinc-800/80 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setH2hVisibleCount((prev) => prev + 20)}
                        className="flex-1 min-h-[38px] rounded-xl bg-zinc-800 text-zinc-100 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                      >
                        {tr('عرض المزيد', 'Afficher plus')} (+
                        {Math.min(20, filteredH2hMatches.length - h2hVisibleCount)})
                      </button>
                      <button
                        type="button"
                        onClick={() => setH2hVisibleCount(filteredH2hMatches.length)}
                        className="min-h-[38px] px-3.5 rounded-xl border border-zinc-700 bg-zinc-950 text-amber-300 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                      >
                        {tr('عرض الكل', 'Tout voir')} ({filteredH2hMatches.length})
                      </button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 4: LINEUPS (OFFICIAL & EXPECTED) */}
      {!loading && !error && data && activeTab === 'lineups' && (() => {
        const homeLineup = effectiveLineups.home;
        const awayLineup = effectiveLineups.away;
        const anyOfficial = Boolean(homeLineup?.isOfficial || awayLineup?.isOfficial);
        const anyLineupAvailable = Boolean(homeLineup || awayLineup);
        const current = lineupSide === 'home' ? homeLineup : awayLineup;
        const currentTeamName =
          lineupSide === 'home'
            ? pickLocalizedText(data.fixture.homeTeam, data.fixture.homeTeamEn, lang)
            : pickLocalizedText(data.fixture.awayTeam, data.fixture.awayTeamEn, lang);
        const normFormation = normalizeFormationId(current?.formation || '4-3-3');
        const formationSlots = LINEUP_FORMATIONS[normFormation].slots;

        return (
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-3.5 space-y-3.5">
            {/* Official vs Expected Status Header */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {current ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-display font-extrabold shrink-0 ${
                      current.isOfficial
                        ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-500/45 bg-amber-500/15 text-amber-300'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {current.isOfficial
                        ? tr('التشكيلة الرسمية', 'COMPOSITION OFFICIELLE')
                        : tr('التشكيلة المتوقعة', 'COMPOSITION PROBABLE')}
                    </span>
                  </span>
                ) : (
                  <span className="font-display font-bold text-xs text-zinc-200">
                    {tr('التشكيلة الرسمية والمتوقعة', 'Compositions officielle & probable')}
                  </span>
                )}
                {current?.formation && (
                  <span
                    dir="ltr"
                    className="px-2 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 font-numeric font-bold text-[11px] text-zinc-300 shrink-0"
                  >
                    {current.formation}
                  </span>
                )}
              </div>

              {!data.lineups && (
                <button
                  type="button"
                  disabled={lineupsFetching}
                  onClick={() => void loadSupplementalLineups(data)}
                  className="h-8 px-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-amber-500/50 text-[10.5px] font-display font-bold inline-flex items-center gap-1 active:scale-95 transition-all disabled:opacity-50 shrink-0"
                >
                  <RefreshCw
                    className={`w-3 h-3 shrink-0 ${lineupsFetching ? 'animate-spin' : ''}`}
                  />
                  <span>{tr('تحديث', 'Actualiser')}</span>
                </button>
              )}
            </div>

            {/* Always-Visible Per-Team Design Lineup Rows (Hidden when hideStudio is active) */}
            {!hideStudio && onDesignTeamLineup && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="font-display font-bold text-[11px] text-zinc-300">
                    {anyOfficial
                      ? tr('تصميم تشكيلة أحد الفريقين', 'Créer une affiche de composition')
                      : tr(
                          'تصميم التشكيلة المتوقعة للفريقين',
                          'Créer la composition probable'
                        )}
                  </span>
                  {!anyOfficial && (
                    <span className="font-body text-[10px] text-zinc-500">
                      {tr('قبل إعلان الرسمية', 'Avant l’officielle')}
                    </span>
                  )}
                </div>

                <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-zinc-950/70 overflow-hidden">
                  {(
                    [
                      {
                        side: 'home' as const,
                        name: pickLocalizedText(
                          data.fixture.homeTeam,
                          data.fixture.homeTeamEn,
                          lang
                        ),
                        logo: data.fixture.homeLogo,
                        teamLineup: homeLineup,
                      },
                      {
                        side: 'away' as const,
                        name: pickLocalizedText(
                          data.fixture.awayTeam,
                          data.fixture.awayTeamEn,
                          lang
                        ),
                        logo: data.fixture.awayLogo,
                        teamLineup: awayLineup,
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.side}
                      className="px-3 py-2.5 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.logo ? (
                          <img
                            src={proxyUrl(item.logo)}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className={
                              isCircularFlagUrl(item.logo)
                                ? 'w-8 h-8 rounded-full object-cover border border-zinc-700 shrink-0'
                                : 'w-8 h-8 rounded-lg object-contain bg-white p-0.5 border border-zinc-700 shrink-0'
                            }
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                            <Shield className="w-4 h-4 text-zinc-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-bold text-xs text-zinc-100 truncate">
                            {item.name}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            {item.teamLineup && (
                              <span
                                className={`font-display font-bold text-[10px] ${
                                  item.teamLineup.isOfficial
                                    ? 'text-emerald-400'
                                    : 'text-amber-400'
                                }`}
                              >
                                {item.teamLineup.isOfficial
                                  ? tr('التشكيلة الرسمية', 'Officielle')
                                  : tr('التشكيلة المتوقعة', 'Probable')}
                              </span>
                            )}
                            {item.teamLineup?.formation && (
                              <span
                                dir="ltr"
                                className="font-numeric text-[10px] text-zinc-400"
                              >
                                · {item.teamLineup.formation}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          onDesignTeamLineup({
                            fixture: data.fixture,
                            side: item.side,
                            formation: item.teamLineup?.formation,
                            coach: item.teamLineup?.coach,
                            isOfficial: item.teamLineup?.isOfficial,
                            sourceLabel: item.teamLineup?.sourceLabel,
                            squad: item.teamLineup?.squad,
                            starting: item.teamLineup?.starting,
                          })
                        }
                        className="min-h-[38px] px-3 rounded-xl bg-emerald-500 text-zinc-950 font-display font-extrabold text-[11px] inline-flex items-center gap-1.5 active:scale-95 transition-transform shrink-0"
                      >
                        <Palette className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr('تصميم التشكيلة', 'Créer compo')}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Team Side Switcher */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
              <button
                type="button"
                onClick={() => setLineupSide('home')}
                className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-display font-bold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  lineupSide === 'home' ? 'bg-zinc-800 text-amber-400' : 'text-zinc-400'
                }`}
              >
                <span className="truncate max-w-full">
                  {pickLocalizedText(
                    data.fixture.homeTeam,
                    data.fixture.homeTeamEn,
                    lang
                  )}
                </span>
                <span className="flex items-center gap-1 text-[9.5px] font-display font-bold">
                  {homeLineup ? (
                    <>
                      <span
                        className={
                          homeLineup.isOfficial ? 'text-emerald-400' : 'text-amber-300/90'
                        }
                      >
                        {homeLineup.isOfficial
                          ? tr('رسمية', 'Officielle')
                          : tr('متوقعة', 'Probable')}
                      </span>
                      {homeLineup.formation && (
                        <span dir="ltr" className="font-numeric text-zinc-400">
                          · {homeLineup.formation}
                        </span>
                      )}
                    </>
                  ) : lineupsFetching ? (
                    <span className="text-zinc-500">{tr('جارٍ التحميل...', '...')}</span>
                  ) : (
                    <span className="text-zinc-500">—</span>
                  )}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setLineupSide('away')}
                className={`min-h-[44px] px-2 py-1.5 rounded-lg text-xs font-display font-bold flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  lineupSide === 'away' ? 'bg-zinc-800 text-sky-400' : 'text-zinc-400'
                }`}
              >
                <span className="truncate max-w-full">
                  {pickLocalizedText(
                    data.fixture.awayTeam,
                    data.fixture.awayTeamEn,
                    lang
                  )}
                </span>
                <span className="flex items-center gap-1 text-[9.5px] font-display font-bold">
                  {awayLineup ? (
                    <>
                      <span
                        className={
                          awayLineup.isOfficial ? 'text-emerald-400' : 'text-amber-300/90'
                        }
                      >
                        {awayLineup.isOfficial
                          ? tr('رسمية', 'Officielle')
                          : tr('متوقعة', 'Probable')}
                      </span>
                      {awayLineup.formation && (
                        <span dir="ltr" className="font-numeric text-zinc-400">
                          · {awayLineup.formation}
                        </span>
                      )}
                    </>
                  ) : lineupsFetching ? (
                    <span className="text-zinc-500">{tr('جارٍ التحميل...', '...')}</span>
                  ) : (
                    <span className="text-zinc-500">—</span>
                  )}
                </span>
              </button>
            </div>

            {lineupsFetching && !current ? (
              <div className="space-y-2.5 py-2" aria-busy="true">
                <div className="h-[260px] rounded-2xl border border-emerald-500/20 bg-emerald-950/25 animate-pulse flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="w-5 h-5 text-emerald-400 animate-spin" />
                  <span className="font-display font-bold text-xs text-emerald-200">
                    {tr(
                      'جارٍ جلب التشكيلة الرسمية والمتوقعة للمباراة...',
                      'Chargement des compositions officielle et probable...'
                    )}
                  </span>
                </div>
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-10 rounded-xl border border-zinc-800/80 bg-zinc-950/50 animate-pulse"
                  />
                ))}
              </div>
            ) : !current ? (
              <div
                className={`py-5 text-center space-y-1.5 ${
                  !hideStudio && onDesignTeamLineup ? 'border-t border-zinc-800/70' : ''
                }`}
              >
                <Users className="w-5 h-5 text-zinc-500 mx-auto" />
                <p className="font-display font-bold text-xs text-zinc-300">
                  {anyLineupAvailable
                    ? tr(
                        `لا تتوفر تشكيلة حالياً لفريق ${currentTeamName}`,
                        `Composition indisponible pour ${currentTeamName}`
                      )
                    : tr(
                        'التشكيلة الرسمية والمتوقعة غير متاحة حالياً',
                        'Compositions indisponibles pour le moment'
                      )}
                </p>
                {!hideStudio && (
                  <p className="font-body text-[11px] text-zinc-500">
                    {tr(
                      'يمكنك الضغط على «تصميم التشكيلة» أمام أي فريق أعلاه لتعديل التشكيلة مباشرة في الستوديو.',
                      'Cliquez sur « Créer compo » face à une équipe pour modifier sa composition.'
                    )}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Tactical Mini-Pitch Visualization */}
                <div className="relative w-full aspect-[4/4.6] max-h-[380px] rounded-2xl overflow-hidden border border-emerald-500/30 bg-gradient-to-b from-[#0a3622] via-[#0c4429] to-[#082d1c] select-none">
                  {/* Subtle grass stripes */}
                  <div
                    className="absolute inset-0 opacity-20 pointer-events-none"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(to bottom, rgba(255,255,255,0.08) 0px, rgba(255,255,255,0.08) 28px, transparent 28px, transparent 56px)',
                    }}
                  />
                  {/* Pitch markings */}
                  <div className="absolute inset-3 border border-white/20 rounded-xl pointer-events-none" />
                  <div className="absolute left-3 right-3 top-1/2 h-px bg-white/20 pointer-events-none" />
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full border border-white/20 pointer-events-none" />
                  <div className="absolute left-1/2 top-3 -translate-x-1/2 w-36 h-12 border-x border-b border-white/20 rounded-b-lg pointer-events-none" />
                  <div className="absolute left-1/2 bottom-3 -translate-x-1/2 w-36 h-12 border-x border-t border-white/20 rounded-t-lg pointer-events-none" />

                  {/* Top overlay pill inside pitch */}
                  <div className="absolute top-2 left-2.5 right-2.5 flex items-center justify-between gap-2 z-10 pointer-events-none">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-display font-extrabold backdrop-blur-sm ${
                        current.isOfficial
                          ? 'bg-emerald-500/90 text-zinc-950'
                          : 'bg-amber-400/90 text-zinc-950'
                      }`}
                    >
                      {current.isOfficial
                        ? tr('التشكيلة الرسمية', 'OFFICIELLE')
                        : tr('التشكيلة المتوقعة', 'PROBABLE')}
                    </span>
                    <span
                      dir="ltr"
                      className="px-2 py-0.5 rounded-md bg-zinc-950/75 border border-white/15 font-numeric font-bold text-[10px] text-white backdrop-blur-sm"
                    >
                      {current.formation}
                    </span>
                  </div>

                  {/* 11 Formation Player Nodes */}
                  {current.starting.slice(0, 11).map((p, idx) => {
                    const slot = formationSlots[idx] || { x: 50, y: 50, positionCode: 'MID' };
                    const photoKey = `${lineupSide}-${p.id}-${idx}`;
                    const showPhoto = Boolean(p.photoUrl) && !failedPhotoIds[photoKey];
                    const shortName = p.name
                      .trim()
                      .split(/\s+/)
                      .slice(-1)[0] || p.name;
                    const displayShort =
                      p.name.trim().length <= 13 ? p.name.trim() : shortName;
                    const isGk = idx === 0;
                    const yPct = 13 + (slot.y / 100) * 78;

                    return (
                      <div
                        key={photoKey}
                        style={{
                          left: `${slot.x}%`,
                          top: `${yPct}%`,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center w-[72px] z-10"
                      >
                        <div className="relative">
                          {showPhoto ? (
                            <img
                              src={p.photoUrl}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setFailedPhotoIds((prev) => ({
                                  ...prev,
                                  [photoKey]: true,
                                }))
                              }
                              className={`w-9 h-9 rounded-full object-cover object-top bg-zinc-900 border-2 shadow-md ${
                                isGk
                                  ? 'border-amber-400'
                                  : lineupSide === 'home'
                                  ? 'border-emerald-300'
                                  : 'border-sky-300'
                              }`}
                            />
                          ) : (
                            <div
                              dir="ltr"
                              className={`w-9 h-9 rounded-full border-2 shadow-md flex items-center justify-center font-numeric font-extrabold text-xs ${
                                isGk
                                  ? 'bg-amber-400 border-amber-200 text-zinc-950'
                                  : lineupSide === 'home'
                                  ? 'bg-zinc-950/90 border-emerald-400 text-white'
                                  : 'bg-zinc-950/90 border-sky-400 text-white'
                              }`}
                            >
                              {p.number || idx + 1}
                            </div>
                          )}
                          {showPhoto && p.number && (
                            <span
                              dir="ltr"
                              className="absolute -bottom-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-zinc-950 border border-white/30 font-numeric font-bold text-[9px] text-amber-300 flex items-center justify-center leading-none"
                            >
                              {p.number}
                            </span>
                          )}
                          {p.isCaptain && (
                            <span
                              dir="ltr"
                              className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-amber-400 text-zinc-950 font-numeric font-black text-[9px] flex items-center justify-center shadow"
                            >
                              C
                            </span>
                          )}
                        </div>
                        <span className="mt-1 px-1.5 py-0.5 rounded bg-zinc-950/85 text-white font-display font-bold text-[9.5px] leading-tight text-center max-w-[74px] truncate shadow">
                          {displayShort}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Coach & Source Bar */}
                {(current.coach || current.sourceLabel) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-body text-zinc-400">
                    {current.coach ? (
                      <div>
                        {tr('المدرب:', 'Entraîneur :')}{' '}
                        <span className="font-display font-bold text-zinc-200">
                          {current.coach}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}
                    {current.sourceLabel && (
                      <span className="text-[10.5px] text-zinc-500">
                        {current.sourceLabel}
                      </span>
                    )}
                  </div>
                )}

                {/* Starting XI List */}
                <div className="space-y-1">
                  <h4 className="font-display font-bold text-[11px] text-zinc-400 px-1 flex items-center justify-between">
                    <span>
                      {current.isOfficial
                        ? tr('التشكيلة الأساسية الرسمية', 'Titulaires officiels')
                        : tr('التشكيلة الأساسية المتوقعة', 'Titulaires probables')}{' '}
                      ({current.starting.length})
                    </span>
                  </h4>
                  <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800/80 bg-zinc-950/50 overflow-hidden">
                    {current.starting.map((p, idx) => {
                      const listPhotoKey = `list-${lineupSide}-${p.id}-${idx}`;
                      const showListPhoto =
                        Boolean(p.photoUrl) && !failedPhotoIds[listPhotoKey];
                      return (
                        <div
                          key={`${p.id}-${idx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {showListPhoto ? (
                              <img
                                src={p.photoUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedPhotoIds((prev) => ({
                                    ...prev,
                                    [listPhotoKey]: true,
                                  }))
                                }
                                className="w-7 h-7 rounded-full object-cover object-top bg-zinc-900 border border-zinc-700 shrink-0"
                              />
                            ) : (
                              <span
                                dir="ltr"
                                className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center font-numeric font-bold text-xs text-amber-400 shrink-0"
                              >
                                {p.number || '—'}
                              </span>
                            )}
                            <div className="min-w-0 flex items-center gap-1.5">
                              {showListPhoto && p.number && (
                                <span
                                  dir="ltr"
                                  className="font-numeric font-bold text-[11px] text-amber-400 shrink-0"
                                >
                                  #{p.number}
                                </span>
                              )}
                              <span className="font-display font-bold text-xs text-zinc-100 leading-snug break-words">
                                {p.name}
                                {p.isCaptain ? ` (${tr('القائد', 'Cap.')})` : ''}
                              </span>
                            </div>
                          </div>
                          <span className="font-body text-[11px] text-zinc-500 shrink-0">
                            {translatePositionLabel(p.positionAr, lang)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Substitutes (when official GoalAPI subs are available) */}
                {current.substitutes.length > 0 && (
                  <div className="space-y-1">
                    <h4 className="font-display font-bold text-[11px] text-zinc-400 px-1">
                      {tr('مقاعد البدلاء', 'Remplaçants')} ({current.substitutes.length})
                    </h4>
                    <div className="divide-y divide-zinc-800/70 rounded-xl border border-zinc-800/80 bg-zinc-950/30 overflow-hidden">
                      {current.substitutes.map((p, idx) => (
                        <div
                          key={`${p.id}-${idx}`}
                          className="px-3 py-2 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              dir="ltr"
                              className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center font-numeric font-bold text-xs text-zinc-400 shrink-0"
                            >
                              {p.number || '—'}
                            </span>
                            <span className="font-display font-medium text-xs text-zinc-300 leading-snug break-words">
                              {p.name}
                            </span>
                          </div>
                          <span className="font-body text-[11px] text-zinc-500 shrink-0">
                            {translatePositionLabel(p.positionAr, lang)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        );
      })()}

      {/* TAB 5: LEAGUE STANDINGS */}
      {activeTab === 'standings' && (
        <div className="space-y-3">
          {!fixtureLeagueId ? (
            <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center space-y-1.5">
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا يتوفر جدول ترتيب لهذه المباراة',
                  'Aucun classement disponible pour ce match'
                )}
              </p>
            </div>
          ) : standingsLoading ? (
            <div className="space-y-2" aria-busy="true">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div
                  key={i}
                  className="h-11 rounded-xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse"
                />
              ))}
            </div>
          ) : standingsError ? (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-center space-y-3">
              <div className="flex items-center justify-center gap-2 text-amber-400">
                <AlertCircle className="w-5 h-5" />
                <span className="font-display font-bold text-xs">
                  {standingsError}
                </span>
              </div>
              <button
                type="button"
                onClick={() => fetchLeagueStandings(fixtureLeagueId, { refresh: true })}
                className="min-h-[40px] px-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
              </button>
            </div>
          ) : activeStandingsRows.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center space-y-1.5">
              <p className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'لا يتوفر جدول ترتيب لهذه البطولة',
                  'Aucun classement disponible pour cette compétition'
                )}
              </p>
              <p className="font-body text-[11px] text-zinc-500">
                {tr(
                  'بعض البطولات بنظام خروج المغلوب لا تملك جدول نقاط.',
                  'Les compétitions à élimination directe ne disposent pas de classement.'
                )}
              </p>
            </div>
          ) : (
            <>
              {/* Quick Actions Bar (Refresh + Design Standings Poster) */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-display font-bold text-xs text-zinc-200 truncate">
                    {fixtureLeagueName || leagueCenter?.league?.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {!hideStudio && onDesignLeagueStandings && leagueCenter?.league && (
                    <button
                      type="button"
                      onClick={() => {
                        const payload =
                          effectiveGroup !== 'ALL'
                            ? activeStandingsRows.filter(
                                (r) => r.groupName === effectiveGroup
                              )
                            : activeStandingsRows;
                        onDesignLeagueStandings(
                          {
                            id: fixtureLeagueId,
                            name: fixtureLeagueName || leagueCenter.league.name,
                            logo: fixture?.leagueLogo || leagueCenter.league.logo,
                            country: leagueCenter.league.country,
                          },
                          payload.length > 0 ? payload : activeStandingsRows
                        );
                      }}
                      className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[10.5px] font-display font-bold active:scale-95 transition-transform"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      <span>{tr('تصميم الترتيب', 'Design')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      fetchLeagueStandings(fixtureLeagueId, { refresh: true })
                    }
                    title={tr('تحديث الترتيب', 'Actualiser le classement')}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-amber-300 active:scale-95 transition-transform"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {hasLiveStandings && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900/90 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setUseLiveStandings(false)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-display font-bold transition-colors ${
                      !useLiveStandings
                        ? 'bg-zinc-800 text-amber-400'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('الترتيب الرسمي', 'Classement officiel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLiveStandings(true)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-display font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      useLiveStandings
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{tr('الترتيب المباشر', 'Classement en direct')}</span>
                  </button>
                </div>
              )}

              {groupedStandings.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setSelectedGroup('ALL')}
                    className={`shrink-0 h-8 px-3 rounded-lg text-[11px] font-display font-bold border transition-colors ${
                      effectiveGroup === 'ALL'
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('كل المجموعات', 'Tous les groupes')}
                  </button>
                  {groupedStandings.map(([gName]) => {
                    if (!gName) return null;
                    const isSel = effectiveGroup === gName;
                    return (
                      <button
                        key={gName}
                        type="button"
                        onClick={() => setSelectedGroup(gName)}
                        className={`shrink-0 h-8 px-3 rounded-lg text-[11px] font-display font-bold border transition-colors ${
                          isSel
                            ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {gName}
                      </button>
                    );
                  })}
                </div>
              )}

              {visibleGroupedStandings.map(([groupName, rows]) => (
                <section
                  key={groupName || 'main'}
                  className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden"
                >
                  {groupName && (
                    <div className="px-3.5 py-2 bg-zinc-900/80 border-b border-zinc-800/80 font-display font-bold text-xs text-amber-400">
                      {groupName}
                    </div>
                  )}

                  {/* Table Column Headers */}
                  <div className="px-2.5 py-2 bg-zinc-900/70 border-b border-zinc-800/80 grid grid-cols-[24px_1fr_24px_24px_24px_24px_28px_30px] items-center gap-1 text-[10px] font-display font-bold text-zinc-400 text-center">
                    <span>#</span>
                    <span className="text-left pl-1">
                      {tr('الفريق', 'Équipe')}
                    </span>
                    <span>{tr('ل', 'J')}</span>
                    <span>{tr('ف', 'G')}</span>
                    <span>{tr('ت', 'N')}</span>
                    <span>{tr('خ', 'P')}</span>
                    <span>+/-</span>
                    <span className="text-zinc-200">{tr('ن', 'Pts')}</span>
                  </div>

                  <div className="divide-y divide-zinc-800/60">
                    {rows.map((r) => {
                      const teamDisplay = pickLocalizedText(
                        r.teamName,
                        r.teamNameEn,
                        lang
                      );
                      const homeHighlight = isHomeRow(r);
                      const awayHighlight = isAwayRow(r);
                      return (
                        <button
                          key={`${r.teamId}-${r.rank}`}
                          type="button"
                          onClick={() =>
                            r.teamId &&
                            onOpenTeam(r.teamId, teamDisplay, r.teamLogo)
                          }
                          disabled={!r.teamId}
                          className={`w-full min-h-[44px] px-2.5 py-2 grid grid-cols-[24px_1fr_24px_24px_24px_24px_28px_30px] items-center gap-1 text-center transition-colors relative ${
                            homeHighlight
                              ? 'bg-amber-500/12 hover:bg-amber-500/18'
                              : awayHighlight
                              ? 'bg-sky-500/12 hover:bg-sky-500/18'
                              : 'hover:bg-zinc-900/80 active:bg-zinc-800/70'
                          }`}
                        >
                          <span
                            className={`w-1 h-5 rounded-full absolute left-1 top-1/2 -translate-y-1/2 ${zoneBarColor(
                              r.zoneType
                            )}`}
                          />
                          <span
                            className={`font-numeric font-bold text-[11px] pl-1 ${
                              homeHighlight
                                ? 'text-amber-300'
                                : awayHighlight
                                ? 'text-sky-300'
                                : 'text-zinc-300'
                            }`}
                          >
                            {r.rank}
                          </span>
                          <div className="flex items-center gap-1.5 min-w-0 pl-1 text-left">
                            {r.teamLogo ? (
                              <img
                                src={proxyUrl(r.teamLogo)}
                                alt=""
                                referrerPolicy="no-referrer"
                                className={
                                  isCircularFlagUrl(r.teamLogo)
                                    ? 'w-5 h-5 rounded-full object-cover shrink-0'
                                    : 'w-5 h-5 rounded-full object-contain bg-white p-0.5 shrink-0'
                                }
                              />
                            ) : (
                              <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                            )}
                            <span
                              className={`font-display font-bold text-[11px] truncate ${
                                homeHighlight
                                  ? 'text-amber-200'
                                  : awayHighlight
                                  ? 'text-sky-200'
                                  : 'text-zinc-100'
                              }`}
                            >
                              {teamDisplay}
                            </span>
                          </div>
                          <span className="font-numeric text-[11px] text-zinc-300">
                            {r.played}
                          </span>
                          <span className="font-numeric text-[11px] text-emerald-400">
                            {r.won}
                          </span>
                          <span className="font-numeric text-[11px] text-zinc-400">
                            {r.drawn}
                          </span>
                          <span className="font-numeric text-[11px] text-rose-400">
                            {r.lost}
                          </span>
                          <span
                            dir="ltr"
                            className="font-numeric text-[11px] text-zinc-300"
                          >
                            {r.goalDiff > 0 ? `+${r.goalDiff}` : r.goalDiff}
                          </span>
                          <span className="font-numeric font-extrabold text-xs text-amber-400">
                            {r.points}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
};
