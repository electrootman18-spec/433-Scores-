import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  Check,
  LayoutList,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import {
  GoalApiMatch,
  GoalApiMatchCenterData,
  GoalApiSquadPlayer,
  GoalApiTeamProfileData,
  ThemeTemplateId,
} from '../types/poster';
import {
  formatIsoDateForLang,
  pickLocalizedText,
  translateMatchStatus,
  translatePositionLabel,
  useLanguage,
} from '../i18n';
import { useTimezone } from '../timezone';
import { isCircularFlagUrl } from './TeamFlag';

interface TeamProfileViewProps {
  teamId: string;
  initialTeam?: { id: string; name?: string; logo?: string };
  selectedMatchGoalIds?: string[];
  onBack: () => void;
  onOpenMatch: (match: GoalApiMatch) => void;
  onDesignSingleMatch: (match: GoalApiMatch) => void;
  onAddMatchToStudio: (match: GoalApiMatch) => void;
  onDesignTeamSchedule?: (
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
  hideStudio?: boolean;
}

type TeamTab = 'results' | 'h2h' | 'upcoming' | 'squad';
type OutcomeFilter = 'ALL' | 'W' | 'D' | 'L';
type TeamH2HPayload = NonNullable<GoalApiMatchCenterData['h2h']>;

interface OpponentOption {
  id: string;
  name: string;
  nameEn?: string;
  logo?: string;
  count: number;
  isUpcoming: boolean;
}

const MAX_DESIGN_SELECTION = 15;
const PAGE_STEP = 25;

const proxyUrl = (url?: string) =>
  url ? `/api/image-proxy?url=${encodeURIComponent(url)}` : '';

const POSITION_GROUP_ORDER = ['حارس مرمى', 'مدافع', 'وسط', 'مهاجم'];

const normalizeName = (value?: string) =>
  String(value || '')
    .trim()
    .toLowerCase();

export const TeamProfileView: React.FC<TeamProfileViewProps> = ({
  teamId,
  initialTeam,
  selectedMatchGoalIds = [],
  onBack,
  onOpenMatch,
  onDesignSingleMatch,
  onAddMatchToStudio,
  onDesignTeamSchedule,
  hideStudio = false,
}) => {
  const { lang, tr } = useLanguage();
  const { formatKickoff } = useTimezone();
  const [data, setData] = useState<GoalApiTeamProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TeamTab>('results');
  const [addedId, setAddedId] = useState<string | null>(null);

  // Filters & pagination for Results & Upcoming
  const [resultsSearch, setResultsSearch] = useState<string>('');
  const [resultsLeague, setResultsLeague] = useState<string>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('ALL');
  const [resultsVisible, setResultsVisible] = useState<number>(PAGE_STEP);

  const [upcomingSearch, setUpcomingSearch] = useState<string>('');
  const [upcomingLeague, setUpcomingLeague] = useState<string>('ALL');
  const [upcomingVisible, setUpcomingVisible] = useState<number>(PAGE_STEP);

  // Explicit multi-selection state (up to 15 per section)
  const [pickedResultIds, setPickedResultIds] = useState<string[]>([]);
  const [pickedUpcomingIds, setPickedUpcomingIds] = useState<string[]>([]);
  const [pickedH2hIds, setPickedH2hIds] = useState<string[]>([]);

  // Direct H2H tab state
  const [opponentSearch, setOpponentSearch] = useState<string>('');
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>('');
  const [h2hData, setH2hData] = useState<TeamH2HPayload | null>(null);
  const [h2hLoading, setH2hLoading] = useState<boolean>(false);
  const [h2hError, setH2hError] = useState<string | null>(null);
  const [h2hLeague, setH2hLeague] = useState<string>('ALL');
  const [h2hVisible, setH2hVisible] = useState<number>(PAGE_STEP);

  const fetchTeamProfile = useCallback(
    async (opts?: { refresh?: boolean }) => {
      if (opts?.refresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const qs = opts?.refresh ? '?refresh=1' : '';
        const res = await fetch(`/api/goalapi/team/${encodeURIComponent(teamId)}${qs}`);
        const json = await res.json();
        if (!res.ok || !json.ok || !json.teamProfile) {
          setError(
            json?.message ||
              tr(
                'تعذر جلب ملف الفريق من Goalapi.com',
                "Impossible de charger le profil de l'équipe depuis Goalapi.com"
              )
          );
          return;
        }
        const tp = json.teamProfile as GoalApiTeamProfileData;
        setData(tp);
        if (!opts?.refresh) {
          if (tp.recentResults.length > 0) setActiveTab('results');
          else if (tp.upcomingFixtures.length > 0) setActiveTab('upcoming');
          else if (tp.squad.length > 0) setActiveTab('squad');
        }
      } catch {
        setError(
          tr(
            'تعذر الاتصال بالخادم المحلي لجلب ملف الفريق.',
            'Impossible de contacter le serveur local.'
          )
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [teamId, tr]
  );

  useEffect(() => {
    setPickedResultIds([]);
    setPickedUpcomingIds([]);
    setPickedH2hIds([]);
    setResultsSearch('');
    setResultsLeague('ALL');
    setOutcomeFilter('ALL');
    setResultsVisible(PAGE_STEP);
    setUpcomingSearch('');
    setUpcomingLeague('ALL');
    setUpcomingVisible(PAGE_STEP);
    setSelectedOpponentId('');
    setOpponentSearch('');
    setH2hData(null);
    setH2hError(null);
    setH2hLeague('ALL');
    setH2hVisible(PAGE_STEP);
    fetchTeamProfile();
  }, [fetchTeamProfile]);

  const teamInfo = useMemo(
    () =>
      data?.team || {
        id: teamId,
        name: initialTeam?.name || tr('الفريق', 'Équipe'),
        logo: initialTeam?.logo || '',
        country: '',
        venue: '',
        coach: '',
      },
    [data?.team, initialTeam?.logo, initialTeam?.name, teamId, tr]
  );

  // Determine if this team is Home or Away in a given match
  const getTeamSide = useCallback(
    (m: GoalApiMatch): 'home' | 'away' | null => {
      if (m.homeTeamId && m.homeTeamId === teamId) return 'home';
      if (m.awayTeamId && m.awayTeamId === teamId) return 'away';
      const target = normalizeName(teamInfo.name);
      if (!target) return null;
      if (
        normalizeName(m.homeTeam) === target ||
        normalizeName(m.homeTeamEn) === target
      ) {
        return 'home';
      }
      if (
        normalizeName(m.awayTeam) === target ||
        normalizeName(m.awayTeamEn) === target
      ) {
        return 'away';
      }
      return null;
    },
    [teamId, teamInfo.name]
  );

  const getTeamOutcome = useCallback(
    (m: GoalApiMatch): 'W' | 'D' | 'L' | null => {
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') {
        return null;
      }
      const side = getTeamSide(m);
      if (!side) return null;
      const gf = side === 'home' ? m.homeScore : m.awayScore;
      const ga = side === 'home' ? m.awayScore : m.homeScore;
      if (gf > ga) return 'W';
      if (gf < ga) return 'L';
      return 'D';
    },
    [getTeamSide]
  );

  // League lists for filters
  const resultsLeagues = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of data?.recentResults || []) {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [data?.recentResults, lang, tr]);

  const upcomingLeagues = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of data?.upcomingFixtures || []) {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [data?.upcomingFixtures, lang, tr]);

  const filteredResults = useMemo(() => {
    const list = data?.recentResults || [];
    const q = normalizeName(resultsSearch);
    return list.filter((m) => {
      if (resultsLeague !== 'ALL') {
        const label =
          pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
        if (label !== resultsLeague) return false;
      }
      if (outcomeFilter !== 'ALL') {
        if (getTeamOutcome(m) !== outcomeFilter) return false;
      }
      if (q) {
        const hay = [
          m.homeTeam,
          m.homeTeamEn,
          m.awayTeam,
          m.awayTeamEn,
          m.leagueName,
          m.leagueNameEn,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.recentResults, getTeamOutcome, lang, outcomeFilter, resultsLeague, resultsSearch, tr]);

  const filteredUpcoming = useMemo(() => {
    const list = data?.upcomingFixtures || [];
    const q = normalizeName(upcomingSearch);
    return list.filter((m) => {
      if (upcomingLeague !== 'ALL') {
        const label =
          pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
        if (label !== upcomingLeague) return false;
      }
      if (q) {
        const hay = [
          m.homeTeam,
          m.homeTeamEn,
          m.awayTeam,
          m.awayTeamEn,
          m.leagueName,
          m.leagueNameEn,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data?.upcomingFixtures, lang, tr, upcomingLeague, upcomingSearch]);

  // Unique opponents derived from upcoming fixtures + full team results
  const opponentsList = useMemo<OpponentOption[]>(() => {
    const map = new Map<string, OpponentOption>();

    const register = (m: GoalApiMatch, isUpcoming: boolean) => {
      const side = getTeamSide(m);
      if (!side) return;
      const oppId = side === 'home' ? m.awayTeamId : m.homeTeamId;
      const oppName = side === 'home' ? m.awayTeam : m.homeTeam;
      const oppNameEn = side === 'home' ? m.awayTeamEn : m.homeTeamEn;
      const oppLogo = side === 'home' ? m.awayLogo : m.homeLogo;
      if (!oppId || oppId === teamId) return;

      const existing = map.get(oppId);
      if (existing) {
        existing.count += 1;
        if (isUpcoming) existing.isUpcoming = true;
        if (!existing.logo && oppLogo) existing.logo = oppLogo;
      } else {
        map.set(oppId, {
          id: oppId,
          name: oppName || oppNameEn || oppId,
          nameEn: oppNameEn,
          logo: oppLogo,
          count: 1,
          isUpcoming,
        });
      }
    };

    for (const m of data?.upcomingFixtures || []) register(m, true);
    for (const m of data?.recentResults || []) register(m, false);

    return Array.from(map.values()).sort((a, b) => {
      if (a.isUpcoming !== b.isUpcoming) return a.isUpcoming ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name, lang === 'fr' ? 'fr' : 'ar');
    });
  }, [data?.recentResults, data?.upcomingFixtures, getTeamSide, lang, teamId]);

  const filteredOpponents = useMemo(() => {
    const q = normalizeName(opponentSearch);
    if (!q) return opponentsList;
    return opponentsList.filter(
      (opp) =>
        normalizeName(opp.name).includes(q) || normalizeName(opp.nameEn).includes(q)
    );
  }, [opponentSearch, opponentsList]);

  const selectedOpponent = useMemo(
    () => opponentsList.find((o) => o.id === selectedOpponentId) || null,
    [opponentsList, selectedOpponentId]
  );

  // Auto-select first opponent when opponents list arrives
  useEffect(() => {
    if (!selectedOpponentId && opponentsList.length > 0) {
      setSelectedOpponentId(opponentsList[0].id);
    }
  }, [opponentsList, selectedOpponentId]);

  // Build local fallback H2H from team's fetched results if remote H2H has no rows
  const buildLocalH2hFallback = useCallback(
    (oppId: string): TeamH2HPayload => {
      const matches = (data?.recentResults || []).filter(
        (m) =>
          (m.homeTeamId === teamId && m.awayTeamId === oppId) ||
          (m.homeTeamId === oppId && m.awayTeamId === teamId)
      );
      let homeWins = 0;
      let draws = 0;
      let awayWins = 0;
      let homeGoals = 0;
      let awayGoals = 0;
      for (const m of matches) {
        if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') continue;
        const isTeamHome = m.homeTeamId === teamId;
        const gf = isTeamHome ? m.homeScore : m.awayScore;
        const ga = isTeamHome ? m.awayScore : m.homeScore;
        homeGoals += gf;
        awayGoals += ga;
        if (gf > ga) homeWins++;
        else if (gf < ga) awayWins++;
        else draws++;
      }
      return {
        totalMatches: matches.length,
        homeWins,
        draws,
        awayWins,
        homeGoals,
        awayGoals,
        recentMatches: matches,
      };
    },
    [data?.recentResults, teamId]
  );

  const fetchDirectH2H = useCallback(
    async (oppId: string, opts?: { refresh?: boolean }) => {
      if (!oppId) return;
      setH2hLoading(true);
      setH2hError(null);
      setPickedH2hIds([]);
      setH2hLeague('ALL');
      setH2hVisible(PAGE_STEP);
      try {
        const params = new URLSearchParams();
        if (teamInfo.name) params.set('team1Name', teamInfo.name);
        if (opts?.refresh) params.set('refresh', '1');
        const qs = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(
          `/api/goalapi/h2h/${encodeURIComponent(teamId)}/${encodeURIComponent(oppId)}${qs}`
        );
        const json = await res.json();
        if (res.ok && json.ok && json.h2h) {
          const remote = json.h2h as TeamH2HPayload;
          if (remote.recentMatches.length > 0 || remote.totalMatches > 0) {
            setH2hData(remote);
          } else {
            setH2hData(buildLocalH2hFallback(oppId));
          }
        } else {
          const fallback = buildLocalH2hFallback(oppId);
          if (fallback.recentMatches.length > 0) {
            setH2hData(fallback);
          } else {
            setH2hData(null);
            setH2hError(
              json?.message ||
                tr(
                  'تعذر جلب المواجهات المباشرة بين الفريقين.',
                  'Impossible de charger les confrontations directes.'
                )
            );
          }
        }
      } catch {
        const fallback = buildLocalH2hFallback(oppId);
        if (fallback.recentMatches.length > 0) {
          setH2hData(fallback);
        } else {
          setH2hData(null);
          setH2hError(
            tr(
              'تعذر الاتصال بالخادم لجلب المواجهات المباشرة.',
              'Impossible de contacter le serveur pour les confrontations.'
            )
          );
        }
      } finally {
        setH2hLoading(false);
      }
    },
    [buildLocalH2hFallback, teamId, teamInfo.name, tr]
  );

  useEffect(() => {
    if (activeTab === 'h2h' && selectedOpponentId) {
      fetchDirectH2H(selectedOpponentId);
    }
  }, [activeTab, selectedOpponentId, fetchDirectH2H]);

  const h2hAllMatches = useMemo(() => h2hData?.recentMatches || [], [h2hData?.recentMatches]);

  const h2hLeagues = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of h2hAllMatches) {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [h2hAllMatches, lang, tr]);

  const filteredH2hMatches = useMemo(() => {
    if (h2hLeague === 'ALL') return h2hAllMatches;
    return h2hAllMatches.filter((m) => {
      const label = pickLocalizedText(m.leagueName, m.leagueNameEn, lang) || tr('أخرى', 'Autre');
      return label === h2hLeague;
    });
  }, [h2hAllMatches, h2hLeague, lang, tr]);

  // Selection toggles
  const makeToggle = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) => {
    setter((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= MAX_DESIGN_SELECTION) return prev;
      return [...prev, id];
    });
  };

  const toggleResultPick = useMemo(() => makeToggle(setPickedResultIds), []);
  const toggleUpcomingPick = useMemo(() => makeToggle(setPickedUpcomingIds), []);
  const toggleH2hPick = useMemo(() => makeToggle(setPickedH2hIds), []);

  // Batch design launchers
  const handleDesignResults = useCallback(() => {
    if (!onDesignTeamSchedule || !data) return;
    const chosen =
      pickedResultIds.length > 0
        ? data.recentResults.filter((m) => pickedResultIds.includes(m.id))
        : filteredResults.slice(0, Math.min(10, filteredResults.length));
    if (chosen.length === 0) return;
    onDesignTeamSchedule(`${tr('نتائج', 'Résultats')} ${teamInfo.name}`, chosen, {
      headerLogo: teamInfo.logo,
      roundHeading:
        pickedResultIds.length > 0
          ? `${tr('نتائج مختارة', 'Résultats choisis')} (${chosen.length})`
          : `${tr('آخر النتائج', 'Derniers résultats')} (${chosen.length})`,
      dateHeading: teamInfo.name,
      template: 'team-results-pro',
      focusTeam: { id: teamId, name: teamInfo.name, logo: teamInfo.logo },
    });
  }, [data, filteredResults, onDesignTeamSchedule, pickedResultIds, teamId, teamInfo, tr]);

  const handleDesignUpcoming = useCallback(() => {
    if (!onDesignTeamSchedule || !data) return;
    const chosen =
      pickedUpcomingIds.length > 0
        ? data.upcomingFixtures.filter((m) => pickedUpcomingIds.includes(m.id))
        : filteredUpcoming.slice(0, Math.min(10, filteredUpcoming.length));
    if (chosen.length === 0) return;
    onDesignTeamSchedule(`${tr('مباريات', 'Matchs')} ${teamInfo.name}`, chosen, {
      headerLogo: teamInfo.logo,
      roundHeading:
        pickedUpcomingIds.length > 0
          ? `${tr('مباريات مختارة', 'Matchs choisis')} (${chosen.length})`
          : `${tr('المباريات القادمة', 'Prochains matchs')} (${chosen.length})`,
      dateHeading: teamInfo.name,
      template: 'serie-a-fixtures',
    });
  }, [data, filteredUpcoming, onDesignTeamSchedule, pickedUpcomingIds, teamInfo, tr]);

  const handleDesignH2h = useCallback(() => {
    if (!onDesignTeamSchedule || !selectedOpponent) return;
    const chosen =
      pickedH2hIds.length > 0
        ? h2hAllMatches.filter((m) => pickedH2hIds.includes(m.id))
        : filteredH2hMatches.slice(0, Math.min(10, filteredH2hMatches.length));
    if (chosen.length === 0) return;
    const oppLabel = pickLocalizedText(selectedOpponent.name, selectedOpponent.nameEn, lang);
    onDesignTeamSchedule(
      `${tr('المواجهات المباشرة', 'Confrontations')} · ${teamInfo.name} × ${oppLabel}`,
      chosen,
      {
        headerLogo: teamInfo.logo,
        roundHeading:
          pickedH2hIds.length > 0
            ? `${tr('مواجهات مباشرة مختارة', 'Confrontations choisies')} (${chosen.length})`
            : `${tr('آخر المواجهات المباشرة', 'Dernières confrontations')} (${chosen.length})`,
        dateHeading: `${teamInfo.name} × ${oppLabel}`,
        template: 'team-results-pro',
        focusTeam: { id: teamId, name: teamInfo.name, logo: teamInfo.logo },
      }
    );
  }, [
    filteredH2hMatches,
    h2hAllMatches,
    lang,
    onDesignTeamSchedule,
    pickedH2hIds,
    selectedOpponent,
    teamId,
    teamInfo,
    tr,
  ]);

  const groupedSquad = useMemo(() => {
    const squad = data?.squad || [];
    const groups = new Map<string, GoalApiSquadPlayer[]>();
    for (const pl of squad) {
      const k = pl.positionAr || 'لاعبون';
      const arr = groups.get(k) || [];
      arr.push(pl);
      groups.set(k, arr);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => {
      const idxA = POSITION_GROUP_ORDER.indexOf(a);
      const idxB = POSITION_GROUP_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b, lang === 'fr' ? 'fr' : 'ar');
    });
  }, [data?.squad, lang]);

  const renderFormLetter = (res: 'W' | 'D' | 'L', idx: number) => {
    if (res === 'W') {
      return (
        <span
          key={idx}
          title={tr('فوز', 'Victoire')}
          className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 font-display font-extrabold text-xs flex items-center justify-center"
        >
          {tr('ف', 'V')}
        </span>
      );
    }
    if (res === 'D') {
      return (
        <span
          key={idx}
          title={tr('تعادل', 'Nul')}
          className="w-7 h-7 rounded-lg bg-zinc-700/60 text-zinc-300 font-display font-extrabold text-xs flex items-center justify-center"
        >
          {tr('ت', 'N')}
        </span>
      );
    }
    return (
      <span
        key={idx}
        title={tr('خسارة', 'Défaite')}
        className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-400 font-display font-extrabold text-xs flex items-center justify-center"
      >
        {tr('خ', 'D')}
      </span>
    );
  };

  const renderOutcomeChip = (outcome: 'W' | 'D' | 'L' | null) => {
    if (!outcome) return null;
    if (outcome === 'W') {
      return (
        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 font-display font-extrabold text-[10px]">
          {tr('فوز', 'V')}
        </span>
      );
    }
    if (outcome === 'D') {
      return (
        <span className="px-1.5 py-0.5 rounded-md bg-zinc-700/70 text-zinc-200 font-display font-extrabold text-[10px]">
          {tr('تعادل', 'N')}
        </span>
      );
    }
    return (
      <span className="px-1.5 py-0.5 rounded-md bg-rose-500/20 text-rose-300 font-display font-extrabold text-[10px]">
        {tr('خسارة', 'D')}
      </span>
    );
  };

  const renderFixtureRow = (
    m: GoalApiMatch,
    opts: {
      checkedIds: string[];
      onToggleCheck: (id: string) => void;
      showOutcome?: boolean;
    }
  ) => {
    const hasScore = typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
    const isLive = m.status === 'LIVE';
    const isInStudio = selectedMatchGoalIds.includes(m.id) || addedId === m.id;
    const isChecked = opts.checkedIds.includes(m.id);
    const limitReached = !isChecked && opts.checkedIds.length >= MAX_DESIGN_SELECTION;
    const outcome = opts.showOutcome ? getTeamOutcome(m) : null;

    const homeName = pickLocalizedText(m.homeTeam, m.homeTeamEn, lang);
    const awayName = pickLocalizedText(m.awayTeam, m.awayTeamEn, lang);
    const leagueName = pickLocalizedText(m.leagueName, m.leagueNameEn, lang);
    const dateText = m.kickoffIso
      ? formatIsoDateForLang(m.kickoffIso.slice(0, 10), lang)
      : m.matchDateFormatted;

    return (
      <div
        key={m.id}
        className={`p-3 space-y-2 transition-colors ${
          isChecked ? 'bg-emerald-500/8' : 'hover:bg-zinc-900/50'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {!hideStudio && onDesignTeamSchedule && (
            <button
              type="button"
              onClick={() => opts.onToggleCheck(m.id)}
              disabled={limitReached}
              aria-label={
                isChecked
                  ? tr('إلغاء تحديد المباراة', 'Désélectionner')
                  : tr('تحديد المباراة للتصميم', 'Sélectionner')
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
            className="flex-1 min-w-0 space-y-1.5 text-left active:opacity-80 transition-opacity"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-body text-zinc-500">
              <div className="flex items-center gap-1.5 min-w-0">
                {renderOutcomeChip(outcome)}
                <span className="truncate">{leagueName}</span>
              </div>
              <span className="shrink-0">{dateText}</span>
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
                        ? 'w-7 h-7 rounded-full object-cover shrink-0 border border-zinc-700/80 shadow-xs'
                        : 'w-7 h-7 rounded-full object-contain bg-white p-0.5 shrink-0 border border-zinc-700/80 shadow-xs'
                    }
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                    <Shield className="w-3.5 h-3.5 text-zinc-400" />
                  </div>
                )}
              </div>
              <div className="w-[62px] flex flex-col items-center shrink-0">
                {hasScore ? (
                  <span dir="ltr" className="font-numeric font-extrabold text-sm text-zinc-100">
                    {m.homeScore} - {m.awayScore}
                  </span>
                ) : (
                  <span dir="ltr" className="font-numeric font-extrabold text-sm text-amber-400">
                    {formatKickoff(m.kickoffIso, m.kickoffTime)}
                  </span>
                )}
                <span
                  className={`font-body text-[10px] ${
                    isLive ? 'text-emerald-400 font-bold' : 'text-zinc-500'
                  }`}
                >
                  {translateMatchStatus(m, lang)}
                </span>
              </div>
              <div className="flex-1 flex items-center justify-start gap-1.5 min-w-0">
                {m.awayLogo ? (
                  <img
                    src={proxyUrl(m.awayLogo)}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={
                      isCircularFlagUrl(m.awayLogo)
                        ? 'w-7 h-7 rounded-full object-cover shrink-0 border border-zinc-700/80 shadow-xs'
                        : 'w-7 h-7 rounded-full object-contain bg-white p-0.5 shrink-0 border border-zinc-700/80 shadow-xs'
                    }
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                    <Shield className="w-3.5 h-3.5 text-zinc-400" />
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
          <div className="flex items-center gap-1.5">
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
                setAddedId(m.id);
                setTimeout(() => setAddedId(null), 1500);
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
                  : tr('إضافة للتصميم', 'Ajouter au design')}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  };

  const stats = data?.statistics;

  // Dynamic top-bar quick design CTA synced with active tab and checked matches
  const topBarAction = useMemo(() => {
    if (hideStudio || !data || !onDesignTeamSchedule) return null;
    if (activeTab === 'h2h' && selectedOpponent && filteredH2hMatches.length > 0) {
      return {
        label:
          pickedH2hIds.length > 0
            ? `${tr('تصميم المواجهات', 'Design H2H')} (${pickedH2hIds.length})`
            : tr('تصميم المواجهات', 'Design H2H'),
        tone: 'amber' as const,
        onClick: handleDesignH2h,
      };
    }
    if (activeTab === 'upcoming' && data.upcomingFixtures.length > 0) {
      return {
        label:
          pickedUpcomingIds.length > 0
            ? `${tr('تصميم المحدد', 'Design sélection')} (${pickedUpcomingIds.length})`
            : tr('تصميم جدول المباريات', 'Design Programme'),
        tone: 'sky' as const,
        onClick: handleDesignUpcoming,
      };
    }
    if (data.recentResults.length > 0) {
      return {
        label:
          pickedResultIds.length > 0
            ? `${tr('تصميم المحدد', 'Design sélection')} (${pickedResultIds.length})`
            : tr('تصميم نتائج الفريق', 'Design Résultats'),
        tone: 'emerald' as const,
        onClick: handleDesignResults,
      };
    }
    if (data.upcomingFixtures.length > 0) {
      return {
        label: tr('تصميم جدول المباريات', 'Design Programme'),
        tone: 'sky' as const,
        onClick: handleDesignUpcoming,
      };
    }
    return null;
  }, [
    activeTab,
    data,
    filteredH2hMatches.length,
    handleDesignH2h,
    handleDesignResults,
    handleDesignUpcoming,
    hideStudio,
    onDesignTeamSchedule,
    pickedH2hIds.length,
    pickedResultIds.length,
    pickedUpcomingIds.length,
    selectedOpponent,
    tr,
  ]);

  return (
    <div className="space-y-3.5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-200 active:scale-95 transition-transform"
          >
            <ArrowRight className="w-4 h-4 rotate-180" />
            <span>{tr('رجوع', 'Retour')}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchTeamProfile({ refresh: true })}
            disabled={loading || refreshing}
            title={tr('تحديث كل النتائج والمباريات', 'Actualiser')}
            className="min-h-[40px] w-10 inline-flex items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-amber-300 active:scale-95 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>

        {topBarAction && (
          <button
            type="button"
            onClick={topBarAction.onClick}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-[11px] font-display font-bold active:scale-95 transition-transform ${
              topBarAction.tone === 'emerald'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : topBarAction.tone === 'amber'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-sky-500/12 border-sky-500/35 text-sky-300'
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" />
            <span>{topBarAction.label}</span>
          </button>
        )}
      </div>

      {/* Team Identity Card */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 flex items-center gap-3.5">
        {teamInfo.logo ? (
          <img
            src={proxyUrl(teamInfo.logo)}
            alt={teamInfo.name}
            referrerPolicy="no-referrer"
            className={
              isCircularFlagUrl(teamInfo.logo)
                ? 'w-16 h-16 rounded-full object-cover shrink-0 border border-zinc-700 shadow-sm'
                : 'w-16 h-16 rounded-2xl object-contain bg-white p-1.5 shrink-0 border border-zinc-700'
            }
          />
        ) : (
          <div className="w-16 h-16 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
            <Shield className="w-7 h-7 text-zinc-400" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="font-display font-extrabold text-base text-zinc-100 truncate">
            {teamInfo.name}
          </h2>
          <p className="font-body text-[11px] text-zinc-400 leading-relaxed">
            {[
              teamInfo.country,
              teamInfo.venue ? `${tr('ملعب', 'Stade')} ${teamInfo.venue}` : '',
              teamInfo.coach ? `${tr('المدرب:', 'Entraîneur :')} ${teamInfo.coach}` : '',
              teamInfo.founded ? `${tr('تأسس', 'Fondé en')} ${teamInfo.founded}` : '',
            ]
              .filter(Boolean)
              .join(' · ') || tr('ملف الفريق والإحصائيات', "Profil et statistiques de l'équipe")}
          </p>
        </div>
      </section>

      {/* Team Statistics & Recent Form */}
      {!loading && stats && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-display font-bold text-xs text-zinc-300">
              {tr('إحصائيات الفريق الإجمالية', 'Statistiques globales')}
            </span>
            {stats.form.length > 0 && (
              <div className="flex items-center gap-1" dir="ltr">
                {stats.form.map(renderFormLetter)}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div className="font-numeric font-extrabold text-lg text-zinc-100">
                {stats.played}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {tr('مباريات', 'Matchs')}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div className="font-numeric font-extrabold text-lg text-emerald-400">
                {stats.wins}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {tr('انتصارات', 'Victoires')}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div className="font-numeric font-extrabold text-lg text-zinc-300">
                {stats.draws} / {stats.losses}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {tr('تعادل / خسارة', 'Nuls / Défaites')}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div className="font-numeric font-extrabold text-lg text-amber-400">
                {stats.goalsFor}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {tr('أهداف مسجلة', 'Buts marqués')}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div className="font-numeric font-extrabold text-lg text-rose-400">
                {stats.goalsAgainst}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {tr('أهداف مستقبلة', 'Buts encaissés')}
              </div>
            </div>
            <div className="rounded-xl bg-zinc-950/70 p-2.5">
              <div dir="ltr" className="font-numeric font-extrabold text-lg text-sky-400">
                {stats.winPercentage !== undefined
                  ? `${Math.round(stats.winPercentage)}%`
                  : stats.cleanSheets}
              </div>
              <div className="font-body text-[10px] text-zinc-400">
                {stats.winPercentage !== undefined
                  ? tr('نسبة الفوز', '% Victoires')
                  : tr('شباك نظيفة', 'Clean sheets')}
              </div>
            </div>
          </div>

          {(stats.avgGoalsScored !== undefined || stats.homeWins !== undefined) && (
            <div className="pt-2 border-t border-zinc-800/70 flex items-center justify-between text-[11px] font-body text-zinc-400">
              {stats.homeWins !== undefined && stats.awayWins !== undefined && (
                <span>
                  {tr('فوز داخل الديار:', 'Victoires dom. :')}{' '}
                  <strong className="font-numeric text-zinc-200">{stats.homeWins}</strong> ·{' '}
                  {tr('خارجها:', 'Ext. :')}{' '}
                  <strong className="font-numeric text-zinc-200">{stats.awayWins}</strong>
                </span>
              )}
              {stats.avgGoalsScored !== undefined && (
                <span className="font-numeric">
                  {tr('المعدل:', 'Moy. :')} {stats.avgGoalsScored}{' '}
                  {tr('هدف/مباراة', 'buts/match')}
                </span>
              )}
            </div>
          )}
        </section>
      )}

      {/* 4-Column Segmented Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
        {(
          [
            {
              id: 'results',
              label: tr('النتائج', 'Résultats'),
              count: data?.recentResults.length,
            },
            {
              id: 'h2h',
              label: tr('المواجهات', 'H2H'),
              count: opponentsList.length > 0 ? opponentsList.length : undefined,
            },
            {
              id: 'upcoming',
              label: tr('القادمة', 'À venir'),
              count: data?.upcomingFixtures.length,
            },
            {
              id: 'squad',
              label: tr('اللاعبين', 'Effectif'),
              count: data?.squad.length,
            },
          ] as { id: TeamTab; label: string; count?: number }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[42px] px-1 rounded-lg text-[11px] font-display font-bold transition-colors flex flex-col items-center justify-center leading-tight ${
              activeTab === t.id
                ? 'bg-zinc-800 text-amber-400'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>{t.label}</span>
            {typeof t.count === 'number' && t.count > 0 && (
              <span className="font-numeric text-[9px] opacity-80">{t.count}</span>
            )}
          </button>
        ))}
      </div>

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

      {!loading && error && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-amber-400">
            <AlertCircle className="w-5 h-5" />
            <span className="font-display font-bold text-sm">
              {tr('تعذر جلب ملف الفريق', "Impossible de charger l'équipe")}
            </span>
          </div>
          <p className="font-body text-xs text-zinc-400">{error}</p>
          <button
            type="button"
            onClick={() => fetchTeamProfile({ refresh: true })}
            className="min-h-[44px] px-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
          </button>
        </div>
      )}

      {/* TAB 1: ALL TEAM RESULTS WITH FILTERS & MULTI-SELECT */}
      {!loading && !error && data && activeTab === 'results' && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          {data.recentResults.length > 0 && (
            <div className="p-3 bg-zinc-900/85 border-b border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-xs text-zinc-200">
                  {tr('جميع نتائج الفريق', "Tous les résultats de l'équipe")} (
                  {filteredResults.length}
                  {filteredResults.length !== data.recentResults.length
                    ? ` / ${data.recentResults.length}`
                    : ''}
                  )
                </span>
                {!hideStudio && onDesignTeamSchedule && (
                  <span className="font-numeric text-[11px] font-bold text-emerald-300 shrink-0">
                    {tr('المحدد:', 'Sélection :')} {pickedResultIds.length} /{' '}
                    {MAX_DESIGN_SELECTION}
                  </span>
                )}
              </div>

              {/* Search by opponent or competition */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                <input
                  type="text"
                  value={resultsSearch}
                  onChange={(e) => {
                    setResultsSearch(e.target.value);
                    setResultsVisible(PAGE_STEP);
                  }}
                  placeholder={tr(
                    'ابحث عن خصم أو بطولة داخل النتائج...',
                    'Rechercher un adversaire ou une compétition...'
                  )}
                  className="w-full h-9 pr-9 pl-8 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs font-body text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60"
                />
                {resultsSearch && (
                  <button
                    type="button"
                    onClick={() => setResultsSearch('')}
                    aria-label={tr('مسح البحث', 'Effacer')}
                    className="absolute top-1/2 -translate-y-1/2 left-2.5 text-zinc-500 hover:text-zinc-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Outcome Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {(
                  [
                    { id: 'ALL', label: tr('الكل', 'Tous') },
                    { id: 'W', label: tr('فوز', 'Victoires') },
                    { id: 'D', label: tr('تعادل', 'Nuls') },
                    { id: 'L', label: tr('خسارة', 'Défaites') },
                  ] as { id: OutcomeFilter; label: string }[]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setOutcomeFilter(item.id);
                      setResultsVisible(PAGE_STEP);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                      outcomeFilter === item.id
                        ? item.id === 'W'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                          : item.id === 'L'
                            ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                            : 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                        : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Competition Filter Pills */}
              {resultsLeagues.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      setResultsLeague('ALL');
                      setResultsVisible(PAGE_STEP);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                      resultsLeague === 'ALL'
                        ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                        : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('كل البطولات', 'Toutes')} ({data.recentResults.length})
                  </button>
                  {resultsLeagues.map(([leagueLabel, count]) => (
                    <button
                      key={leagueLabel}
                      type="button"
                      onClick={() => {
                        setResultsLeague(leagueLabel);
                        setResultsVisible(PAGE_STEP);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                        resultsLeague === leagueLabel
                          ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                          : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {leagueLabel} ({count})
                    </button>
                  ))}
                </div>
              )}

              {/* Quick Selection Presets + Batch Design CTA */}
              {!hideStudio && onDesignTeamSchedule && (
                <div className="space-y-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[5, 8, 10, 15]
                      .filter((n) => n <= Math.max(5, filteredResults.length))
                      .map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setPickedResultIds(
                              filteredResults
                                .slice(0, Math.min(n, MAX_DESIGN_SELECTION))
                                .map((m) => m.id)
                            )
                          }
                          className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-amber-400/40 text-[10px] font-display font-bold text-zinc-200 active:scale-95 transition-transform"
                        >
                          {tr(`آخر ${n}`, `${n} derniers`)}
                        </button>
                      ))}
                    {pickedResultIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedResultIds([])}
                        className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[10px] font-display font-bold text-rose-300 active:scale-95 transition-transform"
                      >
                        {tr('إلغاء التحديد', 'Effacer')}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDesignResults}
                    disabled={pickedResultIds.length === 0 && filteredResults.length === 0}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-emerald-500 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-50"
                  >
                    <Palette className="w-4 h-4 shrink-0" />
                    <span>
                      {pickedResultIds.length > 0
                        ? `${tr('تصميم النتائج المحددة', 'Créer affiche sélection')} (${pickedResultIds.length})`
                        : tr('تصميم نتائج الفريق', 'Créer affiche résultats')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="divide-y divide-zinc-800/70">
            {filteredResults.length === 0 ? (
              <div className="p-6 text-center text-xs font-display font-bold text-zinc-400">
                {data.recentResults.length === 0
                  ? tr(
                      'لا توجد نتائج حديثة مسجلة لهذا الفريق',
                      'Aucun résultat récent enregistré'
                    )
                  : tr(
                      'لا توجد نتائج مطابقة للبحث أو الفلتر المحدد',
                      'Aucun résultat ne correspond aux filtres'
                    )}
              </div>
            ) : (
              filteredResults.slice(0, resultsVisible).map((m) =>
                renderFixtureRow(m, {
                  checkedIds: pickedResultIds,
                  onToggleCheck: toggleResultPick,
                  showOutcome: true,
                })
              )
            )}
          </div>

          {filteredResults.length > resultsVisible && (
            <div className="p-3 bg-zinc-900/70 border-t border-zinc-800/80 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setResultsVisible((prev) => prev + PAGE_STEP)}
                className="flex-1 min-h-[38px] rounded-xl bg-zinc-800 text-zinc-100 text-xs font-display font-bold active:scale-[0.98] transition-transform"
              >
                {tr('عرض المزيد', 'Afficher plus')} (+
                {Math.min(PAGE_STEP, filteredResults.length - resultsVisible)})
              </button>
              <button
                type="button"
                onClick={() => setResultsVisible(filteredResults.length)}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-700 bg-zinc-950 text-amber-300 text-xs font-display font-bold active:scale-[0.98] transition-transform"
              >
                {tr('عرض الكل', 'Tout voir')} ({filteredResults.length})
              </button>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: DIRECT HEAD-TO-HEAD (H2H) WITH OPPONENT PICKER & MULTI-SELECT */}
      {!loading && !error && data && activeTab === 'h2h' && (
        <div className="space-y-3">
          {/* Opponent Picker Card */}
          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ArrowLeftRight className="w-4 h-4 text-amber-400" />
                <span className="font-display font-bold text-xs text-zinc-200">
                  {tr('اختر الخصم لعرض جميع المواجهات المباشرة', 'Choisissez un adversaire (H2H)')}
                </span>
              </div>
              {selectedOpponentId && (
                <button
                  type="button"
                  onClick={() => fetchDirectH2H(selectedOpponentId, { refresh: true })}
                  disabled={h2hLoading}
                  className="w-7 h-7 rounded-lg bg-zinc-950/80 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-amber-300 disabled:opacity-50"
                  title={tr('تحديث المواجهات', 'Actualiser H2H')}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${h2hLoading ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>

            {opponentsList.length === 0 ? (
              <p className="font-body text-xs text-zinc-400 text-center py-3">
                {tr(
                  'لا يوجد خصوم متاحون حالياً لجلب المواجهات المباشرة.',
                  'Aucun adversaire disponible pour le moment.'
                )}
              </p>
            ) : (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                  <input
                    type="text"
                    value={opponentSearch}
                    onChange={(e) => setOpponentSearch(e.target.value)}
                    placeholder={tr(
                      'ابحث عن اسم الفريق الخصم...',
                      "Rechercher un adversaire..."
                    )}
                    className="w-full h-9 pr-9 pl-8 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs font-body text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/60"
                  />
                  {opponentSearch && (
                    <button
                      type="button"
                      onClick={() => setOpponentSearch('')}
                      aria-label={tr('مسح', 'Effacer')}
                      className="absolute top-1/2 -translate-y-1/2 left-2.5 text-zinc-500 hover:text-zinc-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                  {(opponentSearch ? filteredOpponents : filteredOpponents.slice(0, 80)).map(
                    (opp) => {
                      const isActive = opp.id === selectedOpponentId;
                      const oppLabel = pickLocalizedText(opp.name, opp.nameEn, lang);
                      return (
                        <button
                          key={opp.id}
                          type="button"
                          onClick={() => setSelectedOpponentId(opp.id)}
                          className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 shrink-0 transition-all active:scale-95 ${
                            isActive
                              ? 'bg-amber-400/15 border-amber-400/60 text-amber-200'
                              : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          {opp.logo ? (
                            <img
                              src={proxyUrl(opp.logo)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className={
                                isCircularFlagUrl(opp.logo)
                                  ? 'w-5 h-5 rounded-full object-cover shrink-0'
                                  : 'w-5 h-5 rounded-full object-contain bg-white p-0.5 shrink-0'
                              }
                            />
                          ) : (
                            <Shield className="w-4 h-4 text-zinc-500 shrink-0" />
                          )}
                          <span className="font-display font-bold text-[11px] whitespace-nowrap">
                            {oppLabel}
                          </span>
                          <span className="font-numeric text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-900/90 text-zinc-400">
                            {opp.count}
                          </span>
                          {opp.isUpcoming && (
                            <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-300 font-display font-bold text-[9px]">
                              {tr('القادم', 'Prochain')}
                            </span>
                          )}
                        </button>
                      );
                    }
                  )}
                </div>
              </>
            )}
          </section>

          {/* Loading H2H */}
          {h2hLoading && (
            <div className="space-y-2.5" aria-busy="true">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse"
                />
              ))}
            </div>
          )}

          {/* Error H2H */}
          {!h2hLoading && h2hError && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 text-center space-y-2.5">
              <p className="font-display font-bold text-xs text-amber-300">{h2hError}</p>
              {selectedOpponentId && (
                <button
                  type="button"
                  onClick={() => fetchDirectH2H(selectedOpponentId, { refresh: true })}
                  className="min-h-[38px] px-4 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
                </button>
              )}
            </div>
          )}

          {/* H2H Summary + Meetings */}
          {!h2hLoading && !h2hError && selectedOpponent && h2hData && (
            <>
              {h2hData.totalMatches === 0 && h2hAllMatches.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center text-xs font-display font-bold text-zinc-400">
                  {tr(
                    'لا توجد مواجهات مباشرة سابقة مسجلة أمام هذا الخصم',
                    'Aucune confrontation directe enregistrée contre cet adversaire'
                  )}
                </div>
              ) : (
                <>
                  {/* Summary Bar Card */}
                  <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/50 p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs font-display font-bold text-zinc-300">
                      <span>
                        {teamInfo.name} ×{' '}
                        {pickLocalizedText(selectedOpponent.name, selectedOpponent.nameEn, lang)}
                      </span>
                      <span className="font-numeric text-zinc-400">
                        {Math.max(h2hData.totalMatches, h2hAllMatches.length)}{' '}
                        {tr('مواجهة', 'matchs')}
                      </span>
                    </div>

                    {(() => {
                      const tot = Math.max(
                        1,
                        h2hData.homeWins + h2hData.draws + h2hData.awayWins
                      );
                      const wTeam = (h2hData.homeWins / tot) * 100;
                      const wDraw = (h2hData.draws / tot) * 100;
                      const wOpp = (h2hData.awayWins / tot) * 100;
                      return (
                        <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-zinc-800">
                          <div className="bg-emerald-400 h-full" style={{ width: `${wTeam}%` }} />
                          <div className="bg-zinc-500 h-full" style={{ width: `${wDraw}%` }} />
                          <div className="bg-sky-400 h-full" style={{ width: `${wOpp}%` }} />
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="rounded-xl bg-zinc-950/70 p-2.5">
                        <div className="font-numeric font-extrabold text-xl text-emerald-400">
                          {h2hData.homeWins}
                        </div>
                        <div className="font-display text-[10px] text-zinc-400 truncate mt-0.5">
                          {tr('فوز', 'Victoires')} {teamInfo.name}
                        </div>
                        <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                          {h2hData.homeGoals} {tr('هدف', 'buts')}
                        </div>
                      </div>

                      <div className="rounded-xl bg-zinc-950/70 p-2.5">
                        <div className="font-numeric font-extrabold text-xl text-zinc-200">
                          {h2hData.draws}
                        </div>
                        <div className="font-display text-[10px] text-zinc-400 mt-0.5">
                          {tr('تعادل', 'Nuls')}
                        </div>
                        <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                          {h2hAllMatches.length} {tr('مباراة', 'matchs')}
                        </div>
                      </div>

                      <div className="rounded-xl bg-zinc-950/70 p-2.5">
                        <div className="font-numeric font-extrabold text-xl text-sky-400">
                          {h2hData.awayWins}
                        </div>
                        <div className="font-display text-[10px] text-zinc-400 truncate mt-0.5">
                          {tr('فوز', 'Victoires')}{' '}
                          {pickLocalizedText(
                            selectedOpponent.name,
                            selectedOpponent.nameEn,
                            lang
                          )}
                        </div>
                        <div className="font-numeric text-[10px] text-zinc-500 mt-0.5">
                          {h2hData.awayGoals} {tr('هدف', 'buts')}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* H2H Matches List + Multi-Selection */}
                  <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
                    <div className="p-3 bg-zinc-900/85 border-b border-zinc-800/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-xs text-zinc-200">
                          {tr('سجل المواجهات المباشرة', 'Historique H2H')} (
                          {filteredH2hMatches.length})
                        </span>
                        {!hideStudio && onDesignTeamSchedule && (
                          <span className="font-numeric text-[11px] font-bold text-amber-300 shrink-0">
                            {tr('المحدد:', 'Sélection :')} {pickedH2hIds.length} /{' '}
                            {MAX_DESIGN_SELECTION}
                          </span>
                        )}
                      </div>

                      {h2hLeagues.length > 1 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                          <button
                            type="button"
                            onClick={() => {
                              setH2hLeague('ALL');
                              setH2hVisible(PAGE_STEP);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                              h2hLeague === 'ALL'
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
                                setH2hLeague(leagueLabel);
                                setH2hVisible(PAGE_STEP);
                              }}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                                h2hLeague === leagueLabel
                                  ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                                  : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {leagueLabel} ({count})
                            </button>
                          ))}
                        </div>
                      )}

                      {!hideStudio && onDesignTeamSchedule && filteredH2hMatches.length > 0 && (
                        <div className="space-y-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {[5, 8, 10, 15]
                              .filter((n) => n <= Math.max(5, filteredH2hMatches.length))
                              .map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() =>
                                    setPickedH2hIds(
                                      filteredH2hMatches
                                        .slice(0, Math.min(n, MAX_DESIGN_SELECTION))
                                        .map((m) => m.id)
                                    )
                                  }
                                  className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-amber-400/40 text-[10px] font-display font-bold text-zinc-200 active:scale-95 transition-transform"
                                >
                                  {tr(`آخر ${n}`, `${n} derniers`)}
                                </button>
                              ))}
                            <button
                              type="button"
                              onClick={() =>
                                setPickedH2hIds(
                                  filteredH2hMatches
                                    .slice(0, MAX_DESIGN_SELECTION)
                                    .map((m) => m.id)
                                )
                              }
                              className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-emerald-400/40 text-[10px] font-display font-bold text-emerald-300 active:scale-95 transition-transform"
                            >
                              {tr('تحديد الكل', 'Tout sélectionner')}
                            </button>
                            {pickedH2hIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setPickedH2hIds([])}
                                className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[10px] font-display font-bold text-rose-300 active:scale-95 transition-transform"
                              >
                                {tr('إلغاء التحديد', 'Effacer')}
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={handleDesignH2h}
                            className="w-full min-h-[38px] px-3 rounded-xl bg-amber-400 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
                          >
                            <Palette className="w-4 h-4 shrink-0" />
                            <span>
                              {pickedH2hIds.length > 0
                                ? `${tr('تصميم المواجهات المحددة', 'Créer affiche H2H')} (${pickedH2hIds.length})`
                                : tr('تصميم المواجهات المباشرة', 'Créer affiche H2H')}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="divide-y divide-zinc-800/70">
                      {filteredH2hMatches.slice(0, h2hVisible).map((m) =>
                        renderFixtureRow(m, {
                          checkedIds: pickedH2hIds,
                          onToggleCheck: toggleH2hPick,
                          showOutcome: true,
                        })
                      )}
                    </div>

                    {filteredH2hMatches.length > h2hVisible && (
                      <div className="p-3 bg-zinc-900/70 border-t border-zinc-800/80 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setH2hVisible((prev) => prev + PAGE_STEP)}
                          className="flex-1 min-h-[38px] rounded-xl bg-zinc-800 text-zinc-100 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                        >
                          {tr('عرض المزيد', 'Afficher plus')} (+
                          {Math.min(PAGE_STEP, filteredH2hMatches.length - h2hVisible)})
                        </button>
                        <button
                          type="button"
                          onClick={() => setH2hVisible(filteredH2hMatches.length)}
                          className="min-h-[38px] px-3.5 rounded-xl border border-zinc-700 bg-zinc-950 text-amber-300 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                        >
                          {tr('عرض الكل', 'Tout voir')} ({filteredH2hMatches.length})
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: ALL UPCOMING FIXTURES WITH FILTERS & MULTI-SELECT */}
      {!loading && !error && data && activeTab === 'upcoming' && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          {data.upcomingFixtures.length > 0 && (
            <div className="p-3 bg-zinc-900/85 border-b border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-xs text-zinc-200">
                  {tr('جميع المباريات القادمة', 'Tous les prochains matchs')} (
                  {filteredUpcoming.length}
                  {filteredUpcoming.length !== data.upcomingFixtures.length
                    ? ` / ${data.upcomingFixtures.length}`
                    : ''}
                  )
                </span>
                {!hideStudio && onDesignTeamSchedule && (
                  <span className="font-numeric text-[11px] font-bold text-sky-300 shrink-0">
                    {tr('المحدد:', 'Sélection :')} {pickedUpcomingIds.length} /{' '}
                    {MAX_DESIGN_SELECTION}
                  </span>
                )}
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                <input
                  type="text"
                  value={upcomingSearch}
                  onChange={(e) => {
                    setUpcomingSearch(e.target.value);
                    setUpcomingVisible(PAGE_STEP);
                  }}
                  placeholder={tr(
                    'ابحث عن خصم أو بطولة في المباريات القادمة...',
                    'Rechercher dans les prochains matchs...'
                  )}
                  className="w-full h-9 pr-9 pl-8 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs font-body text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400/60"
                />
                {upcomingSearch && (
                  <button
                    type="button"
                    onClick={() => setUpcomingSearch('')}
                    aria-label={tr('مسح', 'Effacer')}
                    className="absolute top-1/2 -translate-y-1/2 left-2.5 text-zinc-500 hover:text-zinc-200"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {upcomingLeagues.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => {
                      setUpcomingLeague('ALL');
                      setUpcomingVisible(PAGE_STEP);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                      upcomingLeague === 'ALL'
                        ? 'bg-sky-400/15 border-sky-400/50 text-sky-300'
                        : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr('كل البطولات', 'Toutes')} ({data.upcomingFixtures.length})
                  </button>
                  {upcomingLeagues.map(([leagueLabel, count]) => (
                    <button
                      key={leagueLabel}
                      type="button"
                      onClick={() => {
                        setUpcomingLeague(leagueLabel);
                        setUpcomingVisible(PAGE_STEP);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-display font-bold whitespace-nowrap border transition-colors ${
                        upcomingLeague === leagueLabel
                          ? 'bg-sky-400/15 border-sky-400/50 text-sky-300'
                          : 'bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {leagueLabel} ({count})
                    </button>
                  ))}
                </div>
              )}

              {!hideStudio && onDesignTeamSchedule && (
                <div className="space-y-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[5, 8, 10, 15]
                      .filter((n) => n <= Math.max(5, filteredUpcoming.length))
                      .map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            setPickedUpcomingIds(
                              filteredUpcoming
                                .slice(0, Math.min(n, MAX_DESIGN_SELECTION))
                                .map((m) => m.id)
                            )
                          }
                          className="min-h-[30px] px-2.5 rounded-lg bg-zinc-950/80 border border-zinc-800 hover:border-sky-400/40 text-[10px] font-display font-bold text-zinc-200 active:scale-95 transition-transform"
                        >
                          {tr(`القادمة ${n}`, `${n} prochains`)}
                        </button>
                      ))}
                    {pickedUpcomingIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedUpcomingIds([])}
                        className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[10px] font-display font-bold text-rose-300 active:scale-95 transition-transform"
                      >
                        {tr('إلغاء التحديد', 'Effacer')}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleDesignUpcoming}
                    disabled={pickedUpcomingIds.length === 0 && filteredUpcoming.length === 0}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-sky-500 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform disabled:opacity-50"
                  >
                    <Palette className="w-4 h-4 shrink-0" />
                    <span>
                      {pickedUpcomingIds.length > 0
                        ? `${tr('تصميم المباريات المحددة', 'Créer affiche sélection')} (${pickedUpcomingIds.length})`
                        : tr('تصميم جدول المباريات', 'Design Programme')}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="divide-y divide-zinc-800/70">
            {filteredUpcoming.length === 0 ? (
              <div className="p-6 text-center text-xs font-display font-bold text-zinc-400">
                {data.upcomingFixtures.length === 0
                  ? tr(
                      'لا توجد مباريات قادمة مجدولة حالياً',
                      'Aucun match à venir programmé'
                    )
                  : tr(
                      'لا توجد مباريات مطابقة للبحث أو الفلتر المحدد',
                      'Aucun match ne correspond aux filtres'
                    )}
              </div>
            ) : (
              filteredUpcoming.slice(0, upcomingVisible).map((m) =>
                renderFixtureRow(m, {
                  checkedIds: pickedUpcomingIds,
                  onToggleCheck: toggleUpcomingPick,
                  showOutcome: false,
                })
              )
            )}
          </div>

          {filteredUpcoming.length > upcomingVisible && (
            <div className="p-3 bg-zinc-900/70 border-t border-zinc-800/80 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setUpcomingVisible((prev) => prev + PAGE_STEP)}
                className="flex-1 min-h-[38px] rounded-xl bg-zinc-800 text-zinc-100 text-xs font-display font-bold active:scale-[0.98] transition-transform"
              >
                {tr('عرض المزيد', 'Afficher plus')} (+
                {Math.min(PAGE_STEP, filteredUpcoming.length - upcomingVisible)})
              </button>
              <button
                type="button"
                onClick={() => setUpcomingVisible(filteredUpcoming.length)}
                className="min-h-[38px] px-3.5 rounded-xl border border-zinc-700 bg-zinc-950 text-sky-300 text-xs font-display font-bold active:scale-[0.98] transition-transform"
              >
                {tr('عرض الكل', 'Tout voir')} ({filteredUpcoming.length})
              </button>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: SQUAD */}
      {!loading && !error && data && activeTab === 'squad' && (
        <div className="space-y-3">
          {groupedSquad.length === 0 ? (
            <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center space-y-1.5">
              <Users className="w-6 h-6 text-zinc-500 mx-auto" />
              <p className="font-display font-bold text-xs text-zinc-400">
                {tr(
                  'قائمة اللاعبين غير متاحة حالياً',
                  'Effectif indisponible pour le moment'
                )}
              </p>
            </div>
          ) : (
            groupedSquad.map(([posLabel, players]) => (
              <section
                key={posLabel}
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden"
              >
                <div className="px-3.5 py-2 bg-zinc-900/80 border-b border-zinc-800/80 flex items-center justify-between text-xs font-display font-bold text-amber-400">
                  <span>{translatePositionLabel(posLabel, lang)}</span>
                  <span className="font-numeric text-zinc-400">{players.length}</span>
                </div>
                <div className="divide-y divide-zinc-800/60">
                  {players.map((pl) => (
                    <div
                      key={pl.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {pl.photo ? (
                          <img
                            src={proxyUrl(pl.photo)}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-full object-cover bg-zinc-800 border border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                            <Users className="w-3.5 h-3.5 text-zinc-400" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="font-display font-bold text-xs text-zinc-100 leading-snug break-words">
                            {pl.name}
                          </div>
                          {pl.nationality && (
                            <div className="font-body text-[10px] text-zinc-400 truncate">
                              {pl.nationality}
                            </div>
                          )}
                        </div>
                      </div>
                      {pl.number && (
                        <span
                          dir="ltr"
                          className="w-7 h-7 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center font-numeric font-bold text-xs text-amber-400 shrink-0"
                        >
                          {pl.number}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
};
