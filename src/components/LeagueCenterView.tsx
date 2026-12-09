import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Check,
  LayoutList,
  ListOrdered,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trophy,
  User,
} from 'lucide-react';
import {
  GoalApiComputedKnockoutBracket,
  GoalApiLeague,
  GoalApiLeagueCenterData,
  GoalApiMatch,
  GoalApiStandingRow,
  GoalApiTopScorer,
} from '../types/poster';
import {
  formatIsoDateForLang,
  pickLocalizedText,
  translateMatchStatus,
  useLanguage,
} from '../i18n';
import { useTimezone } from '../timezone';
import { isCircularFlagUrl } from './TeamFlag';

interface LeagueCenterViewProps {
  leagueId: string;
  initialLeague?: GoalApiLeague;
  selectedMatchGoalIds?: string[];
  onBack: () => void;
  onOpenMatch: (match: GoalApiMatch) => void;
  onOpenTeam: (teamId: string, teamName?: string, teamLogo?: string) => void;
  onDesignSingleMatch: (match: GoalApiMatch) => void;
  onAddMatchToStudio: (match: GoalApiMatch) => void;
  onDesignLeagueSchedule: (
    leagueName: string,
    matches: GoalApiMatch[],
    options?: {
      headerLogo?: string;
      roundHeading?: string;
      dateHeading?: string;
    }
  ) => void;
  onDesignLeagueStandings?: (
    league: { id?: string; name: string; logo?: string; country?: string },
    standings: GoalApiStandingRow[]
  ) => void;
  onDesignLeagueTopScorers?: (
    league: { id?: string; name: string; logo?: string; country?: string },
    topScorers: GoalApiTopScorer[],
    seasonLabel?: string
  ) => void;
  onDesignLeagueKnockoutBracket?: (
    league: { id?: string; name: string; logo?: string; country?: string },
    computed: GoalApiComputedKnockoutBracket
  ) => void;
  hideStudio?: boolean;
}

type LeagueTab = 'standings' | 'scorers' | 'fixtures' | 'results';

const proxyUrl = (url?: string) =>
  url ? `/api/image-proxy?url=${encodeURIComponent(url)}` : '';

function zoneBarColor(zoneType?: GoalApiStandingRow['zoneType']): string {
  switch (zoneType) {
    case 'champions':
      return 'bg-emerald-400';
    case 'promotion':
      return 'bg-emerald-400';
    case 'europa':
      return 'bg-sky-400';
    case 'conference':
      return 'bg-violet-400';
    case 'playoff':
      return 'bg-amber-400';
    case 'relegation':
      return 'bg-rose-500';
    default:
      return 'bg-transparent';
  }
}

export const LeagueCenterView: React.FC<LeagueCenterViewProps> = ({
  leagueId,
  initialLeague,
  selectedMatchGoalIds = [],
  onBack,
  onOpenMatch,
  onOpenTeam,
  onDesignSingleMatch,
  onAddMatchToStudio,
  onDesignLeagueSchedule,
  onDesignLeagueStandings,
  onDesignLeagueTopScorers,
  onDesignLeagueKnockoutBracket,
  hideStudio = false,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const { formatKickoff } = useTimezone();
  const [data, setData] = useState<GoalApiLeagueCenterData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<LeagueTab>('standings');
  const [addedId, setAddedId] = useState<string | null>(null);
  const [useLiveStandings, setUseLiveStandings] = useState<boolean>(false);
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [selectedSeason, setSelectedSeason] = useState<string>('');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [computingScorers, setComputingScorers] = useState<boolean>(false);

  useEffect(() => {
    setSelectedSeason('');
    setSelectedGroup('ALL');
    setUseLiveStandings(false);
  }, [leagueId]);

  const fetchLeagueCenter = useCallback(
    async (opts?: { refresh?: boolean; season?: string; silent?: boolean }) => {
      const seasonToLoad = opts?.season !== undefined ? opts.season : selectedSeason;
      const isSilent = Boolean(opts?.silent);
      const isManualRefresh = Boolean(opts?.refresh) && !isSilent;

      if (!isSilent) {
        if (isManualRefresh) setRefreshing(true);
        else setLoading(true);
        setError(null);
      }

      try {
        const params = new URLSearchParams();
        if (seasonToLoad) params.set('season', seasonToLoad);
        if (opts?.refresh) params.set('refresh', '1');
        const qs = params.toString();
        const url = `/api/goalapi/league/${encodeURIComponent(leagueId)}${qs ? `?${qs}` : ''}`;

        const res = await fetch(url);
        const json = await res.json();
        if (!res.ok || !json.ok || !json.leagueCenter) {
          if (!isSilent) {
            setError(
              json?.message ||
                tr(
                  'تعذر جلب مركز البطولة من Goalapi.com',
                  'Impossible de charger la compétition depuis Goalapi.com'
                )
            );
          }
          return;
        }
        const lc = json.leagueCenter as GoalApiLeagueCenterData;
        setData((prev) => {
          if (!prev) {
            if (lc.standings.length > 0) setActiveTab('standings');
            else if (lc.fixtures.length > 0) setActiveTab('fixtures');
            else if (lc.results.length > 0) setActiveTab('results');
            else if (lc.topScorers.length > 0) setActiveTab('scorers');
          }
          return lc;
        });
      } catch {
        if (!isSilent) {
          setError(
            tr(
              'تعذر الاتصال بالخادم المحلي لجلب بيانات البطولة.',
              'Impossible de se connecter au serveur local.'
            )
          );
        }
      } finally {
        if (!isSilent) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [leagueId, selectedSeason, tr]
  );

  const autoScorersAttemptsRef = useRef<{ key: string; count: number; lastAnalyzed: number }>({
    key: '',
    count: 0,
    lastAnalyzed: -1,
  });

  const handleComputeMoreScorers = useCallback(async () => {
    if (computingScorers) return;
    setComputingScorers(true);
    try {
      const qs = selectedSeason ? `?season=${encodeURIComponent(selectedSeason)}` : '';
      const res = await fetch(
        `/api/goalapi/league/${encodeURIComponent(leagueId)}/compute-scorers${qs}`,
        { method: 'POST' }
      );
      const json = await res.json();
      if (res.ok && json.ok && Array.isArray(json.topScorers)) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                topScorers: json.topScorers,
                scorersMeta: json.scorersMeta || prev.scorersMeta,
              }
            : prev
        );
      }
    } catch {
      // Keep current scorers silently on transient error
    } finally {
      setComputingScorers(false);
    }
  }, [computingScorers, leagueId, selectedSeason]);

  // Automatically continue completing partial match-by-match scorers when user opens the Scorers tab
  useEffect(() => {
    if (activeTab !== 'scorers' || loading || computingScorers) return;
    const meta = data?.scorersMeta;
    if (!meta || meta.isComplete || meta.totalScoringMatches <= 0) return;

    const runKey = `${leagueId}::${selectedSeason || 'current'}`;
    const state = autoScorersAttemptsRef.current;
    if (state.key !== runKey) {
      state.key = runKey;
      state.count = 0;
      state.lastAnalyzed = -1;
    }

    // Stop auto-looping after 4 batches or if last batch made zero progress (e.g. rate-limit)
    if (state.count >= 4) return;
    if (state.count > 0 && meta.analyzedMatches <= state.lastAnalyzed) return;

    state.count += 1;
    state.lastAnalyzed = meta.analyzedMatches;
    const timer = window.setTimeout(() => {
      handleComputeMoreScorers();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    activeTab,
    loading,
    computingScorers,
    data?.scorersMeta,
    leagueId,
    selectedSeason,
    handleComputeMoreScorers,
  ]);

  useEffect(() => {
    fetchLeagueCenter();
  }, [fetchLeagueCenter]);

  const league = data?.league || initialLeague;
  const leagueName = league
    ? pickLocalizedText(league.name, league.nameEn, lang)
    : '';
  const leagueCountry = league
    ? pickLocalizedText(league.country, league.countryEn, lang)
    : '';

  const handleOpenTopScorersStudio = useCallback(() => {
    if (!onDesignLeagueTopScorers || !league || !data || data.topScorers.length === 0) {
      return;
    }
    onDesignLeagueTopScorers(
      {
        id: league.id,
        name: leagueName || league.name,
        logo: league.logo,
        country: leagueCountry || league.country,
      },
      data.topScorers,
      data.standingsMeta?.seasonLabel || ''
    );
  }, [onDesignLeagueTopScorers, league, leagueName, leagueCountry, data]);

  const hasLiveStandings = Boolean(
    data?.liveStandings &&
      data.liveStandings.length > 0 &&
      (data.standingsMeta?.liveMatchesCount ?? 0) > 0
  );

  // Automatic standings refresh every 60s strictly while matches in this competition are LIVE
  useEffect(() => {
    if (!hasLiveStandings) return;
    const timer = window.setInterval(() => {
      fetchLeagueCenter({ refresh: true, silent: true });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [hasLiveStandings, fetchLeagueCenter]);

  const availableSeasons = data?.standingsMeta?.availableSeasons || [];

  const activeStandings = useMemo(() => {
    if (useLiveStandings && hasLiveStandings && data?.liveStandings) {
      return data.liveStandings;
    }
    return data?.standings || [];
  }, [data?.standings, data?.liveStandings, useLiveStandings, hasLiveStandings]);

  const groupedStandings = useMemo(() => {
    const groups = new Map<string, GoalApiStandingRow[]>();
    for (const row of activeStandings) {
      const key = row.groupName || '';
      const arr = groups.get(key) || [];
      arr.push(row);
      groups.set(key, arr);
    }
    return Array.from(groups.entries());
  }, [activeStandings]);

  const visibleGroupedStandings = useMemo(() => {
    if (selectedGroup === 'ALL' || groupedStandings.length <= 1) {
      return groupedStandings;
    }
    const filtered = groupedStandings.filter(([gName]) => gName === selectedGroup);
    return filtered.length > 0 ? filtered : groupedStandings;
  }, [groupedStandings, selectedGroup]);

  const designStandingsPayload = useMemo(() => {
    if (selectedGroup !== 'ALL' && groupedStandings.length > 1) {
      const selected = activeStandings.filter((r) => (r.groupName || '') === selectedGroup);
      if (selected.length > 0) {
        const rest = activeStandings.filter((r) => (r.groupName || '') !== selectedGroup);
        return [...selected, ...rest];
      }
    }
    return activeStandings;
  }, [activeStandings, groupedStandings.length, selectedGroup]);

  const zoneLegend = useMemo(() => {
    const seen = new Map<string, { label: string; colorClass: string }>();
    const frZoneLabel = (zt?: GoalApiStandingRow['zoneType']) => {
      switch (zt) {
        case 'champions':
          return 'Ligue des Champions';
        case 'europa':
          return 'Ligue Europa';
        case 'conference':
          return 'Ligue Conférence';
        case 'promotion':
          return 'Montée / Qualif.';
        case 'playoff':
          return 'Barrages';
        case 'relegation':
          return 'Relégation';
        default:
          return '';
      }
    };
    for (const row of activeStandings) {
      if (row.zoneLabelAr && row.zoneType && row.zoneType !== 'neutral') {
        const label = isFr ? frZoneLabel(row.zoneType) || row.zoneLabelAr : row.zoneLabelAr;
        if (!seen.has(label)) {
          seen.set(label, {
            label,
            colorClass: zoneBarColor(row.zoneType),
          });
        }
      }
    }
    return Array.from(seen.values());
  }, [activeStandings, isFr]);

  const sortedUpcomingFixtures = useMemo(() => {
    if (!data) return [];
    const cutoffMs = Date.now() - 6 * 60 * 60 * 1000;
    return data.fixtures
      .filter((m) => {
        if (m.status === 'LIVE') return true;
        if (m.status === 'FINISHED') return false;
        const ts = Date.parse(m.kickoffIso);
        if (Number.isFinite(ts) && ts < cutoffMs) return false;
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
  }, [data]);

  const upcomingRounds = useMemo(() => {
    const groups = new Map<string, GoalApiMatch[]>();
    for (const m of sortedUpcomingFixtures) {
      const roundKey = (m.round || tr('مباريات قادمة', 'À venir')).trim();
      const arr = groups.get(roundKey) || [];
      arr.push(m);
      groups.set(roundKey, arr);
    }
    return Array.from(groups.entries()).map(([roundLabel, matches]) => ({
      roundLabel,
      matches,
    }));
  }, [sortedUpcomingFixtures, tr]);

  const scheduleForPoster = useMemo(() => {
    if (!data) return [];
    if (upcomingRounds.length > 0) {
      return upcomingRounds[0].matches;
    }
    return data.results;
  }, [data, upcomingRounds]);

  const renderMatchRow = (m: GoalApiMatch) => {
    const hasScore = typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
    const isLive = m.status === 'LIVE';
    const wasAdded = selectedMatchGoalIds.includes(m.id) || addedId === m.id;
    const homeName = pickLocalizedText(m.homeTeam, m.homeTeamEn, lang);
    const awayName = pickLocalizedText(m.awayTeam, m.awayTeamEn, lang);
    const statusLabel = translateMatchStatus(m, lang);
    const dateText = m.kickoffIso
      ? formatIsoDateForLang(m.kickoffIso.slice(0, 10), lang)
      : m.matchDateFormatted;

    return (
      <div key={m.id} className="p-3 space-y-2">
        <button
          type="button"
          onClick={() => onOpenMatch(m)}
          className="w-full space-y-1.5 text-left active:opacity-80 transition-opacity"
        >
          <div className="flex items-center justify-between text-[10px] font-body text-zinc-500">
            <span>{m.round}</span>
            <span>{dateText}</span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 flex items-center justify-end gap-2 min-w-0">
              <span className="font-display font-bold text-[12.5px] text-zinc-100 truncate text-right">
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

            <div className="w-[70px] flex flex-col items-center shrink-0">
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
                {statusLabel}
              </span>
            </div>

            <div className="flex-1 flex items-center justify-start gap-2 min-w-0">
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
              <span className="font-display font-bold text-[12.5px] text-zinc-100 truncate text-left">
                {awayName}
              </span>
            </div>
          </div>
        </button>

        {!hideStudio && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDesignSingleMatch(m)}
              className="h-7 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-800/90 text-amber-300 text-[10px] font-display font-bold whitespace-nowrap"
            >
              <Sparkles className="w-3 h-3" />
              <span>{tr('تصميم بوستر', 'Créer affiche')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onAddMatchToStudio(m);
                setAddedId(m.id);
                setTimeout(() => setAddedId(null), 1500);
              }}
              className={`h-7 px-2.5 inline-flex items-center justify-center gap-1 rounded-lg border text-[10px] font-display font-bold whitespace-nowrap transition-colors ${
                wasAdded
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950/80 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {wasAdded ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
              <span>
                {wasAdded
                  ? tr('في التصميم', 'Ajouté')
                  : tr('إضافة للتصميم', 'Ajouter au design')}
              </span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[38px] inline-flex items-center gap-1 px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-200 active:scale-95 transition-transform"
        >
          <ArrowRight className="w-4 h-4 rotate-180" />
          <span>{tr('رجوع', 'Retour')}</span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          {!hideStudio &&
            league &&
            data &&
            data.topScorers.length > 0 &&
            onDesignLeagueTopScorers && (
              <button
                type="button"
                onClick={handleOpenTopScorersStudio}
                className={`h-8 inline-flex items-center gap-1 px-2.5 rounded-lg text-[10.5px] font-display font-bold active:scale-95 transition-transform ${
                  activeTab === 'scorers'
                    ? 'bg-amber-500 text-zinc-950 font-extrabold'
                    : 'bg-amber-500/12 border border-amber-500/35 text-amber-300'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>{tr('تصميم الهدافين', 'Design Buteurs')}</span>
              </button>
            )}

          {!hideStudio &&
            league &&
            data &&
            activeStandings.length > 0 &&
            onDesignLeagueStandings && (
              <button
                type="button"
                onClick={() => onDesignLeagueStandings(league, designStandingsPayload)}
                className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[10.5px] font-display font-bold active:scale-95 transition-transform"
              >
                <ListOrdered className="w-3.5 h-3.5" />
                <span>{tr('تصميم الترتيب', 'Design Classement')}</span>
              </button>
            )}

          {!hideStudio &&
            league &&
            data?.knockoutBracket &&
            data.knockoutBracket.source !== 'empty' &&
            onDesignLeagueKnockoutBracket && (
              <button
                type="button"
                onClick={() =>
                  onDesignLeagueKnockoutBracket(
                    {
                      id: league.id,
                      name: leagueName,
                      logo: league.logo,
                      country: leagueCountry,
                    },
                    data.knockoutBracket!
                  )
                }
                className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#164080]/80 border border-[#E5B84B]/60 text-[#F5D372] text-[10.5px] font-display font-bold active:scale-95 transition-transform"
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>{tr('شجرة خروج المغلوب', 'Tableau Final')}</span>
              </button>
            )}

          {!hideStudio && league && scheduleForPoster.length > 0 && (
            <button
              type="button"
              onClick={() => onDesignLeagueSchedule(leagueName, scheduleForPoster)}
              className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-sky-500/12 border border-sky-500/35 text-sky-300 text-[10.5px] font-display font-bold active:scale-95 transition-transform"
            >
              <LayoutList className="w-3.5 h-3.5" />
              <span>{tr('تصميم جدول الجولة', 'Design Programme')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fetchLeagueCenter({ refresh: true })}
            disabled={loading || refreshing}
            title={tr('تحديث النتائج والترتيب', 'Actualiser le classement')}
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-amber-300 disabled:opacity-50 active:scale-95 transition-transform"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* League Identity Card */}
      {league && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 flex items-center gap-3">
          {league.logo ? (
            <img
              src={proxyUrl(league.logo)}
              alt={leagueName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-contain bg-white p-1.5 shrink-0 border border-zinc-700 shadow-xs"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
              <Trophy className="w-7 h-7 text-amber-400" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="font-display font-extrabold text-sm text-zinc-100 truncate">
              {leagueName}
            </h2>
            <p className="font-body text-[11px] text-zinc-400 mt-0.5">
              {[
                leagueCountry,
                data?.standings.length
                  ? `${data.standings.length} ${tr('فريقاً', 'équipes')}`
                  : '',
                data?.topScorers[0]
                  ? `${tr('الهداف:', 'Buteur :')} ${data.topScorers[0].playerName} (${data.topScorers[0].goals})`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </section>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
        {(
          [
            { id: 'standings', label: tr('الترتيب', 'Classement') },
            { id: 'scorers', label: tr('الهدافون', 'Buteurs') },
            { id: 'fixtures', label: tr('القادمة', 'À venir') },
            { id: 'results', label: tr('النتائج', 'Résultats') },
          ] as { id: LeagueTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`min-h-[40px] rounded-lg text-[11px] font-display font-bold transition-colors ${
              activeTab === t.id
                ? 'bg-zinc-800 text-amber-400'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && (
        <div className="space-y-2.5" aria-busy="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-12 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-amber-400">
            <AlertCircle className="w-5 h-5" />
            <span className="font-display font-bold text-sm">
              {tr('تعذر جلب بيانات البطولة', 'Échec de chargement')}
            </span>
          </div>
          <p className="font-body text-xs text-zinc-400">{error}</p>
          <button
            type="button"
            onClick={() => fetchLeagueCenter({ refresh: true })}
            className="min-h-[44px] px-5 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
          </button>
        </div>
      )}

      {/* TAB 1: STANDINGS */}
      {!loading && !error && data && activeTab === 'standings' && (
        <div className="space-y-3">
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

          {availableSeasons.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {availableSeasons.map((seasonOpt) => {
                const activeKey = selectedSeason || data.standingsMeta?.seasonKey || '';
                const isSel = activeKey ? activeKey === seasonOpt.key : seasonOpt.isCurrent;
                return (
                  <button
                    key={seasonOpt.key}
                    type="button"
                    onClick={() => {
                      setSelectedGroup('ALL');
                      setSelectedSeason(seasonOpt.isCurrent ? '' : seasonOpt.key);
                    }}
                    className={`shrink-0 h-8 px-3 rounded-lg text-[11px] font-display font-bold border transition-colors ${
                      isSel
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {seasonOpt.isCurrent
                      ? `${tr('موسم', 'Saison')} ${seasonOpt.label}`
                      : seasonOpt.label}
                  </button>
                );
              })}
            </div>
          )}

          {groupedStandings.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedGroup('ALL')}
                className={`shrink-0 h-8 px-3 rounded-lg text-[11px] font-display font-bold border transition-colors ${
                  selectedGroup === 'ALL'
                    ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tr('كل المجموعات', 'Tous les groupes')}
              </button>
              {groupedStandings.map(([gName]) => {
                if (!gName) return null;
                const isSel = selectedGroup === gName;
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

          {activeStandings.length === 0 ? (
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
            visibleGroupedStandings.map(([groupName, rows]) => (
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
                    return (
                      <button
                        key={`${r.teamId}-${r.rank}`}
                        type="button"
                        onClick={() =>
                          r.teamId && onOpenTeam(r.teamId, teamDisplay, r.teamLogo)
                        }
                        disabled={!r.teamId}
                        className="w-full min-h-[44px] px-2.5 py-2 grid grid-cols-[24px_1fr_24px_24px_24px_24px_28px_30px] items-center gap-1 text-center hover:bg-zinc-900/80 active:bg-zinc-800/70 transition-colors relative"
                      >
                        {/* Zone indicator strip */}
                        <span
                          className={`w-1 h-5 rounded-full absolute left-1 top-1/2 -translate-y-1/2 ${zoneBarColor(r.zoneType)}`}
                        />
                        <span className="font-numeric font-bold text-[11px] text-zinc-300 pl-1">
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
                          <span className="font-display font-bold text-[11px] text-zinc-100 truncate">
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
            ))
          )}

          {/* Zone Legend & Tiebreaker Rule */}
          {(zoneLegend.length > 0 || (activeStandings.length > 0 && data.standingsMeta)) && (
            <div className="px-1 space-y-1.5">
              {zoneLegend.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] font-body text-zinc-400">
                  {zoneLegend.map((item) => (
                    <div key={item.label} className="inline-flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${item.colorClass}`} />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              )}
              {activeStandings.length > 0 && data.standingsMeta && (
                <p className="text-[10px] font-body text-zinc-500">
                  {data.standingsMeta.seasonLabel
                    ? tr(
                        `موسم ${data.standingsMeta.seasonLabel} (ابتداءً من الجولة الأولى) • `,
                        `Saison ${data.standingsMeta.seasonLabel} (dès la 1ère journée) • `
                      )
                    : tr('ابتداءً من الجولة الأولى للموسم الحالي • ', 'Dès la 1ère journée de la saison en cours • ')}
                  {data.standingsMeta.tiebreakerProfile === 'uefa_league_phase'
                    ? tr(
                        'كسر التعادل: النقاط، فارق الأهداف، الأهداف المسجلة، الأهداف خارج الديار، ثم الانتصارات.',
                        'Départage : Points, différence de buts, buts marqués, buts à l’extérieur, victoires.'
                      )
                    : data.standingsMeta.tiebreakerProfile === 'brasileirao_wins'
                    ? tr(
                        'كسر التعادل: النقاط، عدد الانتصارات، فارق الأهداف، الأهداف المسجلة، ثم المواجهات المباشرة.',
                        'Départage : Points, victoires, différence de buts, buts marqués, confrontations directes.'
                      )
                    : data.standingsMeta.tiebreakerRule === 'h2h_first'
                    ? tr(
                        'كسر التعادل: النقاط، المواجهات المباشرة، فارق الأهداف، ثم الأهداف المسجلة.',
                        'Départage : Points, confrontations directes, différence de buts, buts marqués.'
                      )
                    : tr(
                        'كسر التعادل: النقاط، فارق الأهداف، الأهداف المسجلة، ثم المواجهات المباشرة.',
                        'Départage : Points, différence de buts, buts marqués, confrontations directes.'
                      )}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TOP SCORERS */}
      {!loading && !error && data && activeTab === 'scorers' && (
        <div className="space-y-2.5">
          {!hideStudio && data.topScorers.length > 0 && onDesignLeagueTopScorers && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display font-bold text-xs text-amber-200 truncate">
                  {tr('تصميم جدول الهدافين بصور اللاعبين', 'Design Buteurs avec photos')}
                </p>
                <p className="font-body text-[10.5px] text-zinc-400 truncate">
                  {tr(
                    'افتح في ستوديو التصميم للتعديل وتحميل PNG أو ريلز',
                    'Ouvrir dans le Studio pour personnaliser et exporter'
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={handleOpenTopScorersStudio}
                className="shrink-0 h-9 px-3.5 rounded-xl bg-amber-500 text-zinc-950 font-display font-extrabold text-[11px] inline-flex items-center gap-1.5 active:scale-95 transition-transform"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{tr('فتح في الستوديو', 'Ouvrir Studio')}</span>
              </button>
            </div>
          )}

          {data.scorersMeta && !data.scorersMeta.isComplete && data.scorersMeta.totalScoringMatches > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display font-bold text-[11px] text-amber-300">
                  {tr(
                    `تم تحليل ${data.scorersMeta.analyzedMatches} من ${data.scorersMeta.totalScoringMatches} مباراة بأهداف`,
                    `${data.scorersMeta.analyzedMatches} / ${data.scorersMeta.totalScoringMatches} matchs analysés`
                  )}
                </p>
                <p className="font-body text-[10px] text-zinc-400">
                  {tr(
                    'اضغط لاستكمال حساب بقية مباريات البطولة وتحديث قائمة الهدافين.',
                    'Cliquez pour analyser les matchs restants.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={handleComputeMoreScorers}
                disabled={computingScorers}
                className="shrink-0 h-8 px-3 rounded-lg bg-amber-500 text-zinc-950 font-display font-bold text-[10.5px] inline-flex items-center gap-1.5 disabled:opacity-60 active:scale-95 transition-transform"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${computingScorers ? 'animate-spin' : ''}`} />
                <span>
                  {computingScorers
                    ? tr('جارٍ الحساب...', 'Calcul...')
                    : tr('استكمال الحساب', 'Compléter')}
                </span>
              </button>
            </div>
          )}

          <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
            {data.topScorers.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Award className="w-6 h-6 text-zinc-500 mx-auto" />
                <p className="font-display font-bold text-xs text-zinc-200">
                  {tr(
                    'لا توجد أهداف مسجّلة بتفاصيل اللاعبين لهذه البطولة حالياً',
                    'Aucun buteur enregistré pour cette compétition'
                  )}
                </p>
                {data.scorersMeta && !data.scorersMeta.isComplete && (
                  <button
                    type="button"
                    onClick={handleComputeMoreScorers}
                    disabled={computingScorers}
                    className="h-9 px-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${computingScorers ? 'animate-spin' : ''}`} />
                    <span>
                      {computingScorers
                        ? tr('جارٍ حساب الهدافين...', 'Calcul en cours...')
                        : tr('حساب الهدافين من المباريات', 'Calculer les buteurs')}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="px-3.5 py-2 bg-zinc-900/70 border-b border-zinc-800/80 grid grid-cols-[26px_1fr_44px_44px] items-center gap-2 text-[10px] font-display font-bold text-zinc-400 text-center">
                  <span>#</span>
                  <span className="text-left">
                    {tr('اللاعب والفريق', 'Joueur & Équipe')}
                  </span>
                  <span className="text-amber-400">{tr('الأهداف', 'Buts')}</span>
                  <span>{tr('صناعة', 'Passes')}</span>
                </div>
                <div className="divide-y divide-zinc-800/60">
                  {data.topScorers.map((sc) => (
                    <div
                      key={`${sc.playerId}-${sc.rank}`}
                      className="px-3.5 py-2.5 grid grid-cols-[26px_1fr_44px_44px] items-center gap-2 text-center"
                    >
                      <span
                        className={`font-numeric font-extrabold text-xs ${
                          sc.rank === 1 ? 'text-amber-400' : 'text-zinc-400'
                        }`}
                      >
                        {sc.rank}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          sc.teamId && onOpenTeam(sc.teamId, sc.teamName, sc.teamLogo)
                        }
                        disabled={!sc.teamId}
                        className="flex items-center gap-2.5 min-w-0 text-left disabled:opacity-100"
                      >
                        <div className="relative w-9 h-9 shrink-0">
                          {sc.playerPhoto ? (
                            <img
                              src={proxyUrl(sc.playerPhoto)}
                              alt={sc.playerName}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-full object-cover object-top bg-zinc-800 border border-zinc-700"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                              <User className="w-4 h-4 text-zinc-400" />
                            </div>
                          )}
                          {sc.teamLogo ? (
                            <img
                              src={proxyUrl(sc.teamLogo)}
                              alt=""
                              referrerPolicy="no-referrer"
                              className={
                                isCircularFlagUrl(sc.teamLogo)
                                  ? 'w-4 h-4 rounded-full object-cover absolute -bottom-0.5 -right-0.5 border border-zinc-900'
                                  : 'w-4 h-4 rounded-full object-contain bg-white p-[1px] absolute -bottom-0.5 -right-0.5 border border-zinc-900'
                              }
                            />
                          ) : (
                            <div className="w-4 h-4 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center absolute -bottom-0.5 -right-0.5">
                              <Shield className="w-2.5 h-2.5 text-zinc-400" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display font-bold text-xs text-zinc-100 leading-snug break-words">
                            {sc.playerName}
                          </div>
                          <div className="font-body text-[10px] text-zinc-400 truncate">
                            {sc.teamName}
                            {sc.penalties && sc.penalties > 0
                              ? ` · ${tr('جزاء:', 'Pén. :')} ${sc.penalties}`
                              : ''}
                          </div>
                        </div>
                      </button>
                      <span className="font-numeric font-extrabold text-sm text-amber-400">
                        {sc.goals}
                      </span>
                      <span className="font-numeric font-bold text-xs text-zinc-300">
                        {sc.assists}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {data.topScorers.length > 0 && data.scorersMeta && (
            <p className="px-1 text-[10px] font-body text-zinc-500">
              {data.scorersMeta.source === 'official'
                ? tr(
                    'الترتيب الرسمي للموسم الحالي حسب: الأهداف، صناعة الأهداف، ثم الأقل تسجيلاً من ركلات الجزاء (باستثناء الأهداف العكسية وركلات الترجيح).',
                    'Classement officiel de la saison : Buts, passes décisives, moins de pénaltys (hors CSC et tirs au but).'
                  )
                : tr(
                    `الترتيب حسب: الأهداف، صناعة الأهداف، ثم الأقل تسجيلاً من ركلات الجزاء (باستثناء الأهداف العكسية وركلات الترجيح) · ${data.scorersMeta.analyzedMatches} مباراة.`,
                    `Classement : Buts, passes décisives, moins de pénaltys (hors CSC et tirs au but) · ${data.scorersMeta.analyzedMatches} matchs.`
                  )}
            </p>
          )}
        </div>
      )}

      {/* TAB 3: UPCOMING FIXTURES (Chronological Ascending, Grouped by Round) */}
      {!loading && !error && data && activeTab === 'fixtures' && (
        <div className="space-y-3">
          {upcomingRounds.length === 0 ? (
            <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-6 text-center text-xs font-display font-bold text-zinc-400">
              {tr(
                'لا توجد مباريات قادمة مجدولة حالياً',
                'Aucun match à venir programmé'
              )}
            </section>
          ) : (
            upcomingRounds.map((group, idx) => (
              <section
                key={group.roundLabel}
                className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden"
              >
                <div className="px-3.5 py-2.5 bg-zinc-900/80 border-b border-zinc-800/80 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display font-extrabold text-xs text-amber-400 truncate">
                      {group.roundLabel}
                    </span>
                    {idx === 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-display font-bold shrink-0">
                        {tr('الجولة القادمة', 'Prochaine journée')}
                      </span>
                    )}
                  </div>
                  {!hideStudio && league && (
                    <button
                      type="button"
                      onClick={() => onDesignLeagueSchedule(leagueName, group.matches)}
                      className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-sky-500/12 border border-sky-500/35 text-sky-300 text-[10px] font-display font-bold whitespace-nowrap shrink-0 active:scale-95 transition-transform"
                    >
                      <LayoutList className="w-3 h-3" />
                      <span>{tr('تصميم الجولة', 'Design')}</span>
                    </button>
                  )}
                </div>
                <div className="divide-y divide-zinc-800/70">
                  {group.matches.map(renderMatchRow)}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB 4: RECENT RESULTS */}
      {!loading && !error && data && activeTab === 'results' && (
        <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          {league && data.results.length > 0 && (
            <div className="px-3.5 py-2.5 bg-zinc-900/80 border-b border-zinc-800/80 flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-zinc-200">
                {tr('النتائج الأخيرة', 'Derniers résultats')} (
                {Math.min(data.results.length, 15)})
              </span>
              {!hideStudio && (
                <button
                  type="button"
                  onClick={() =>
                    onDesignLeagueSchedule(
                      `${tr('نتائج', 'Résultats')} ${leagueName}`,
                      data.results,
                      {
                        headerLogo: league.logo,
                        roundHeading: tr('النتائج الأخيرة', 'Derniers résultats'),
                      }
                    )
                  }
                  className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-sky-500/12 border border-sky-500/35 text-sky-300 text-[10px] font-display font-bold whitespace-nowrap active:scale-95 transition-transform"
                >
                  <LayoutList className="w-3 h-3" />
                  <span>{tr('تصميم جدول النتائج', 'Design Résultats')}</span>
                </button>
              )}
            </div>
          )}
          <div className="divide-y divide-zinc-800/70">
            {data.results.length === 0 ? (
              <div className="p-6 text-center text-xs font-display font-bold text-zinc-400">
                {tr(
                  'لا توجد نتائج منتهية مسجلة حالياً',
                  'Aucun résultat récent enregistré'
                )}
              </div>
            ) : (
              data.results.map(renderMatchRow)
            )}
          </div>
        </section>
      )}
    </div>
  );
};
