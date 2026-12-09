import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  ChevronLeft,
  Globe,
  LayoutList,
  ListOrdered,
  Mic,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trophy,
  Tv,
  X,
} from 'lucide-react';
import {
  GoalApiComputedKnockoutBracket,
  GoalApiLeague,
  GoalApiMatch,
  GoalApiSquadPlayer,
  GoalApiStandingRow,
  GoalApiTopScorer,
  ThemeTemplateId,
} from '../types/poster';
import {
  formatIsoDateForLang,
  pickLocalizedText,
  translateMatchStatus,
  useLanguage,
} from '../i18n';
import { useTimezone } from '../timezone';
import { isCircularFlagUrl } from './TeamFlag';

const MatchCenterView = lazy(() =>
  import('./MatchCenterView').then((m) => ({ default: m.MatchCenterView }))
);
const LeagueCenterView = lazy(() =>
  import('./LeagueCenterView').then((m) => ({ default: m.LeagueCenterView }))
);
const TeamProfileView = lazy(() =>
  import('./TeamProfileView').then((m) => ({ default: m.TeamProfileView }))
);

function toFastListLogoUrl(rawUrl: string): string {
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}&norm=none&w=72`;
}

interface MatchesHubProps {
  selectedMatchGoalIds?: string[];
  onDesignSingleMatch: (match: GoalApiMatch) => void;
  onAddMatchToStudio: (match: GoalApiMatch) => void;
  onDesignLeagueSchedule: (
    leagueName: string,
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
  onDesignLeagueStandings: (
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
  onOpenStudio: () => void;
  hideStudio?: boolean;
  externalMatchRequest?: { match: GoalApiMatch; nonce: number } | null;
}

type HubViewMode = 'fixtures' | 'leagues';
type DateFilterMode = 'yesterday' | 'today' | 'tomorrow' | 'live' | 'custom';

type PortalScreen =
  | { type: 'match'; fixtureId: string; initialMatch?: GoalApiMatch }
  | { type: 'league'; leagueId: string; initialLeague?: GoalApiLeague }
  | { type: 'team'; teamId: string; initialTeam?: { id: string; name?: string; logo?: string } };

const PRIORITY_COUNTRIES = [
  'دولي',
  'بطولات أوروبا',
  'أوروبا',
  'إفريقيا',
  'آسيا',
  'السعودية',
  'مصر',
  'المغرب',
  'الجزائر',
  'تونس',
  'الإمارات',
  'قطر',
  'العراق',
  'الأردن',
  'إنجلترا',
  'إسبانيا',
  'إيطاليا',
  'ألمانيا',
  'فرنسا',
  'البرازيل',
  'الأرجنتين',
];

function getIsoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getMatchLeagueKey(m: GoalApiMatch): string {
  if (m.leagueId && m.leagueId !== 'league') {
    return `id:${m.leagueId}`;
  }
  return `name:${m.leagueName}__${m.leagueCountry || ''}`;
}

function getImportantLeagueRank(
  name: string,
  nameEn?: string,
  country?: string,
  countryEn?: string
): number {
  const arName = name.trim();
  const enName = (nameEn || '').trim().toLowerCase();
  const arCountry = (country || '').trim();
  const enCountry = (countryEn || '').trim().toLowerCase();

  // Always exclude women's, reserves, and lower-division competitions from top priority
  if (
    /\b(women|woman|feminin|féminine|femenina|frauen|reserves?|2\.?\s*bundesliga|ligue\s*2|segunda|tercera|primera\s*federaci|rfef|botola\s*2|division\s*1|division\s*2|championship|league\s*one|league\s*two|national\s*league|play-?offs?)\b/i.test(
      enName
    ) ||
    /(سيدات|رديف|الدرجة\s*(الثانية|الثالثة|الرابعة|الخامسة|الأولى)|القسم\s*الثاني|ملحق)/.test(
      arName
    )
  ) {
    return 999;
  }

  // 12: كأس العالم تحت 17 سنة (check before general youth/U-xx exclusion)
  if (
    (/\bworld\s*cup\b/i.test(enName) && /\bu-?17\b/i.test(enName)) ||
    (arName.includes('كأس العالم') && /تحت\s*17/.test(arName))
  ) {
    return 12;
  }

  // Exclude other youth, super-cup, or minor qualifier competitions
  if (
    /\b(youth|u-?1[5-9]|u-?2[0-3]|super\s*cup|troph)\b/i.test(enName) ||
    /(شباب|تحت\s*\d+|سوبر)/.test(arName)
  ) {
    return 999;
  }

  // 0: دوري أبطال أوروبا
  if (
    enName === 'uefa champions league' ||
    (enName === 'champions league' &&
      (enCountry === 'europe' || enCountry === 'world' || enCountry === 'international' || !enCountry)) ||
    arName === 'دوري أبطال أوروبا'
  ) {
    return 0;
  }
  // 1: دوري أبطال أفريقيا / إفريقيا
  if (
    enName === 'caf champions league' ||
    enName.includes('caf champions') ||
    arName === 'دوري أبطال إفريقيا' ||
    arName === 'دوري أبطال أفريقيا'
  ) {
    return 1;
  }
  // 2: كأس الإتحاد الأفريقي (الكونفدرالية الإفريقية)
  if (
    enName === 'caf confederation cup' ||
    enName.includes('caf confederation') ||
    arName === 'كأس الكونفدرالية الإفريقية' ||
    arName === 'كأس الاتحاد الإفريقي' ||
    arName === 'كأس الإتحاد الأفريقي'
  ) {
    return 2;
  }
  // 3: الدوري الأوروبي
  if (enName === 'uefa europa league' || arName === 'الدوري الأوروبي') {
    return 3;
  }
  // 4: الدوري الإسباني
  if (
    ((enCountry === 'spain' || arCountry === 'إسبانيا') &&
      (enName === 'la liga' ||
        enName === 'laliga' ||
        enName === 'laliga ea sports' ||
        enName === 'primera division' ||
        enName === 'primera división')) ||
    arName === 'الدوري الإسباني'
  ) {
    return 4;
  }
  // 5: الدوري الإنجليزي
  if (
    ((enCountry === 'england' || arCountry === 'إنجلترا') && enName === 'premier league') ||
    arName === 'الدوري الإنجليزي الممتاز' ||
    arName === 'الدوري الإنجليزي'
  ) {
    return 5;
  }
  // 6: الدوري الفرنسي
  if (
    ((enCountry === 'france' || arCountry === 'فرنسا') &&
      (enName === 'ligue 1' || enName.startsWith('ligue 1 '))) ||
    arName === 'الدوري الفرنسي'
  ) {
    return 6;
  }
  // 7: الدوري الألماني
  if (
    ((enCountry === 'germany' || arCountry === 'ألمانيا') &&
      (enName === 'bundesliga' || enName === '1. bundesliga')) ||
    arName === 'الدوري الألماني'
  ) {
    return 7;
  }
  // 8: الدوري المغربي
  if (
    ((enCountry === 'morocco' || arCountry === 'المغرب') &&
      (enName === 'botola pro' ||
        enName === 'botola' ||
        enName === 'botola pro 1' ||
        enName === 'botola inwi' ||
        enName === 'pro league' ||
        enName === 'gnf 1')) ||
    arName === 'البطولة المغربية الاحترافية' ||
    arName === 'الدوري المغربي'
  ) {
    return 8;
  }
  // 9: الدوري السعودي
  if (
    ((enCountry === 'saudi arabia' || arCountry === 'السعودية') &&
      (enName === 'saudi pro league' ||
        enName === 'pro league' ||
        enName === 'saudi league' ||
        enName === 'roshn saudi league' ||
        enName === 'saudi professional league')) ||
    arName === 'دوري روشن السعودي' ||
    arName === 'الدوري السعودي'
  ) {
    return 9;
  }
  // 10: كأس أمم أفريقيا (والنسخة التأهيلية مباشرة بعده)
  if (
    enName === 'africa cup of nations' ||
    arName === 'كأس أمم إفريقيا' ||
    arName === 'كأس أمم أفريقيا'
  ) {
    return 10;
  }
  if (
    enName === 'africa cup of nations qualification' ||
    enName.includes('africa cup of nations') ||
    arName.includes('كأس أمم إفريقيا') ||
    arName.includes('كأس أمم أفريقيا')
  ) {
    return 10.5;
  }
  // 11: دوري أمم أوروبا
  if (
    enName === 'uefa nations league' ||
    enName.includes('nations league') && (enCountry === 'europe' || enName.includes('uefa')) ||
    arName === 'دوري الأمم الأوروبية' ||
    arName === 'دوري أمم أوروبا'
  ) {
    return 11;
  }

  // Secondary major competitions (kept right after the primary 13)
  if (enName === 'fifa world cup' || arName === 'كأس العالم') {
    return 13;
  }
  if (
    enName === 'uefa conference league' ||
    enName === 'uefa europa conference league' ||
    arName === 'دوري المؤتمر الأوروبي'
  ) {
    return 14;
  }
  if (
    ((enCountry === 'italy' || arCountry === 'إيطاليا') && enName === 'serie a') ||
    arName === 'الدوري الإيطالي'
  ) {
    return 15;
  }
  if (
    enName === 'afc champions league' ||
    enName === 'afc champions league elite' ||
    arName.startsWith('دوري أبطال آسيا')
  ) {
    return 16;
  }
  if (
    ((enCountry === 'egypt' || arCountry === 'مصر') && enName === 'premier league') ||
    arName === 'الدوري المصري الممتاز' ||
    arName === 'الدوري المصري'
  ) {
    return 17;
  }
  if (
    enName === 'uefa european championship' ||
    arName === 'كأس أمم أوروبا (يورو)'
  ) {
    return 18;
  }
  if (
    enName.includes('world cup') && enName.includes('qualif') ||
    arName.includes('تصفيات كأس العالم')
  ) {
    return 19;
  }

  return 999;
}

export const MatchesHub: React.FC<MatchesHubProps> = ({
  selectedMatchGoalIds = [],
  onDesignSingleMatch,
  onAddMatchToStudio,
  onDesignLeagueSchedule,
  onDesignLeagueStandings,
  onDesignLeagueTopScorers,
  onDesignLeagueKnockoutBracket,
  onDesignTeamLineup,
  onOpenStudio,
  hideStudio = false,
  externalMatchRequest = null,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const { formatKickoff } = useTimezone();
  const [hubView, setHubView] = useState<HubViewMode>('fixtures');

  // Daily/Live Fixtures State
  const [dateMode, setDateMode] = useState<DateFilterMode>('today');
  const [customDate, setCustomDate] = useState<string>(() => getIsoDateOffset(0));
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLeague, setSelectedLeague] = useState<string>('ALL');
  const [matches, setMatches] = useState<GoalApiMatch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorInfo, setErrorInfo] = useState<{ code?: string; message: string } | null>(null);
  const [addedFeedbackId, setAddedFeedbackId] = useState<string | null>(null);
  const [expandedChannelKey, setExpandedChannelKey] = useState<string | null>(null);
  const [loadingStandingsLeagueId, setLoadingStandingsLeagueId] = useState<string | null>(null);
  const [standingsFeedback, setStandingsFeedback] = useState<{
    leagueName: string;
    message: string;
  } | null>(null);

  // All Supported Leagues & Tournaments State
  const [allLeagues, setAllLeagues] = useState<GoalApiLeague[]>([]);
  const [leaguesLoading, setLeaguesLoading] = useState<boolean>(false);
  const [leaguesError, setLeaguesError] = useState<{ code?: string; message: string } | null>(null);
  const [leagueSearch, setLeagueSearch] = useState('');
  const [selectedCountry, setSelectedCountry] = useState<string>('ALL');
  const [visibleLeaguesLimit, setVisibleLeaguesLimit] = useState<number>(60);
  const [visibleMatchLeaguesLimit, setVisibleMatchLeaguesLimit] = useState<number>(16);

  // Navigation stack for Match Center / League Center / Team Profile
  const [navStack, setNavStack] = useState<PortalScreen[]>([]);

  const pushScreen = useCallback((screen: PortalScreen) => {
    setNavStack((prev) => [...prev, screen]);
  }, []);

  const popScreen = useCallback(() => {
    setNavStack((prev) => prev.slice(0, -1));
  }, []);

  useEffect(() => {
    if (!externalMatchRequest?.match) return;
    const target = externalMatchRequest.match;
    setNavStack([
      { type: 'match', fixtureId: target.id, initialMatch: target },
    ]);
  }, [externalMatchRequest?.nonce, externalMatchRequest?.match]);

  const activeDate = useMemo(() => {
    if (dateMode === 'yesterday') return getIsoDateOffset(-1);
    if (dateMode === 'today') return getIsoDateOffset(0);
    if (dateMode === 'tomorrow') return getIsoDateOffset(1);
    return customDate;
  }, [dateMode, customDate]);

  const activeDateFormatted = useMemo(() => {
    const iso = dateMode === 'live' ? getIsoDateOffset(0) : activeDate;
    return formatIsoDateForLang(iso, lang);
  }, [dateMode, activeDate, lang]);

  const fetchFixtures = useCallback(async () => {
    setLoading(true);
    setErrorInfo(null);
    try {
      const qs =
        dateMode === 'live'
          ? 'mode=live'
          : `mode=date&date=${encodeURIComponent(activeDate)}`;
      const res = await fetch(`/api/goalapi/fixtures?${qs}`);
      const data = await res.json();

      if (!res.ok || !data.ok) {
        setMatches([]);
        setErrorInfo({
          code: data?.code,
          message:
            data?.message ||
            tr(
              'تعذر جلب المباريات من قاعدة بيانات Goalapi.com',
              'Impossible de récupérer les matchs depuis Goalapi.com'
            ),
        });
        return;
      }

      setMatches(Array.isArray(data.matches) ? data.matches : []);
      setSelectedLeague('ALL');
      setVisibleMatchLeaguesLimit(16);
    } catch {
      setMatches([]);
      setErrorInfo({
        code: 'CLIENT_FETCH_ERROR',
        message: tr(
          'تعذر الاتصال بالخادم المحلي لجلب المباريات.',
          'Impossible de se connecter au serveur local pour charger les matchs.'
        ),
      });
    } finally {
      setLoading(false);
    }
  }, [dateMode, activeDate, tr]);

  const fetchAllLeagues = useCallback(async () => {
    setLeaguesLoading(true);
    setLeaguesError(null);
    try {
      const res = await fetch('/api/goalapi/leagues');
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAllLeagues([]);
        setLeaguesError({
          code: data?.code,
          message:
            data?.message ||
            tr(
              'تعذر جلب الدوريات والبطولات من Goalapi.com',
              'Impossible de charger les compétitions depuis Goalapi.com'
            ),
        });
        return;
      }
      setAllLeagues(Array.isArray(data.leagues) ? data.leagues : []);
    } catch {
      setAllLeagues([]);
      setLeaguesError({
        code: 'CLIENT_FETCH_ERROR',
        message: tr(
          'تعذر الاتصال بالخادم المحلي لجلب قائمة الدوريات.',
          'Impossible de se connecter au serveur local pour charger les ligues.'
        ),
      });
    } finally {
      setLeaguesLoading(false);
    }
  }, [tr]);

  const openMatchCenter = useCallback(
    (match: GoalApiMatch) => {
      pushScreen({ type: 'match', fixtureId: match.id, initialMatch: match });
    },
    [pushScreen]
  );

  const openLeagueCenter = useCallback(
    (leagueId: string, leagueName?: string, leagueLogo?: string, leagueObj?: GoalApiLeague) => {
      pushScreen({
        type: 'league',
        leagueId,
        initialLeague:
          leagueObj ||
          (leagueName
            ? {
                id: leagueId,
                name: leagueName,
                country: '',
                logo: leagueLogo || '',
              }
            : undefined),
      });
    },
    [pushScreen]
  );

  const openTeamProfile = useCallback(
    (teamId: string, teamName?: string, teamLogo?: string) => {
      pushScreen({
        type: 'team',
        teamId,
        initialTeam: { id: teamId, name: teamName, logo: teamLogo },
      });
    },
    [pushScreen]
  );

  const handleSelectLeagueStandings = useCallback(
    async (league: {
      id: string;
      name: string;
      nameEn?: string;
      logo?: string;
      country?: string;
    }) => {
      if (!league.id || league.id === 'league' || loadingStandingsLeagueId) {
        return;
      }
      const displayLeagueName = pickLocalizedText(league.name, league.nameEn, lang);
      setLoadingStandingsLeagueId(league.id);
      setStandingsFeedback(null);
      try {
        const res = await fetch(
          `/api/goalapi/league/${encodeURIComponent(league.id)}`
        );
        const json = await res.json();
        if (!res.ok || !json.ok || !json.leagueCenter) {
          setStandingsFeedback({
            leagueName: displayLeagueName,
            message:
              json?.message ||
              tr(
                'تعذر جلب جدول الترتيب لهذه البطولة.',
                'Impossible de récupérer le classement de cette compétition.'
              ),
          });
          return;
        }
        const lc = json.leagueCenter;
        const rows: GoalApiStandingRow[] = Array.isArray(lc.standings)
          ? lc.standings
          : [];
        if (rows.length === 0) {
          setStandingsFeedback({
            leagueName: displayLeagueName,
            message: tr(
              'لا يتوفر جدول ترتيب لهذه البطولة (قد تكون بنظام خروج المغلوب).',
              'Aucun classement disponible pour cette compétition (format à élimination directe).'
            ),
          });
          return;
        }
        onDesignLeagueStandings(lc.league || league, rows);
      } catch {
        setStandingsFeedback({
          leagueName: displayLeagueName,
          message: tr(
            'تعذر الاتصال بالخادم لجلب جدول الترتيب.',
            'Impossible de contacter le serveur pour récupérer le classement.'
          ),
        });
      } finally {
        setLoadingStandingsLeagueId(null);
      }
    },
    [loadingStandingsLeagueId, onDesignLeagueStandings, lang, tr]
  );

  useEffect(() => {
    fetchFixtures();
  }, [fetchFixtures]);

  useEffect(() => {
    if (hubView === 'leagues' && allLeagues.length === 0 && !leaguesLoading && !leaguesError) {
      fetchAllLeagues();
    }
  }, [hubView, allLeagues.length, leaguesLoading, leaguesError, fetchAllLeagues]);

  const leaguesList = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; nameEn?: string; country: string; rank: number }
    >();
    matches.forEach((m) => {
      const key = getMatchLeagueKey(m);
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: m.leagueName,
          nameEn: m.leagueNameEn,
          country: m.leagueCountry,
          rank: getImportantLeagueRank(
            m.leagueName,
            m.leagueNameEn,
            m.leagueCountry,
            m.leagueCountryEn
          ),
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.rank - b.rank);
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (selectedLeague !== 'ALL' && getMatchLeagueKey(m) !== selectedLeague) {
        return false;
      }
      if (!q) return true;
      return (
        m.homeTeam.toLowerCase().includes(q) ||
        m.awayTeam.toLowerCase().includes(q) ||
        (m.homeTeamEn?.toLowerCase().includes(q) ?? false) ||
        (m.awayTeamEn?.toLowerCase().includes(q) ?? false) ||
        m.leagueName.toLowerCase().includes(q) ||
        (m.leagueNameEn?.toLowerCase().includes(q) ?? false) ||
        m.leagueCountry.toLowerCase().includes(q) ||
        (m.tvChannels?.some(
          (ch) =>
            ch.name.toLowerCase().includes(q) ||
            (ch.nameEn?.toLowerCase().includes(q) ?? false) ||
            ch.network.toLowerCase().includes(q)
        ) ??
          false)
      );
    });
  }, [matches, selectedLeague, searchQuery]);

  const groupedLeagues = useMemo(() => {
    const groups = new Map<
      string,
      {
        leagueKey: string;
        leagueId: string;
        leagueName: string;
        leagueNameEn?: string;
        leagueCountry: string;
        leagueCountryEn?: string;
        leagueLogo: string;
        priorityRank: number;
        items: GoalApiMatch[];
      }
    >();
    filteredMatches.forEach((m) => {
      const key = getMatchLeagueKey(m);
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(m);
      } else {
        groups.set(key, {
          leagueKey: key,
          leagueId: m.leagueId,
          leagueName: m.leagueName,
          leagueNameEn: m.leagueNameEn,
          leagueCountry: m.leagueCountry,
          leagueCountryEn: m.leagueCountryEn,
          leagueLogo: m.leagueLogo,
          priorityRank: getImportantLeagueRank(
            m.leagueName,
            m.leagueNameEn,
            m.leagueCountry,
            m.leagueCountryEn
          ),
          items: [m],
        });
      }
    });
    return Array.from(groups.values())
      .map((g) => ({
        ...g,
        items: [...g.items].sort((a, b) => {
          const ta = Date.parse(a.kickoffIso);
          const tb = Date.parse(b.kickoffIso);
          if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
          return 0;
        }),
      }))
      .sort((a, b) => {
        if (a.priorityRank !== b.priorityRank) {
          return a.priorityRank - b.priorityRank;
        }
        const cA = PRIORITY_COUNTRIES.indexOf(a.leagueCountry);
        const cB = PRIORITY_COUNTRIES.indexOf(b.leagueCountry);
        if (cA !== -1 && cB !== -1 && cA !== cB) return cA - cB;
        if (cA !== -1 && cB === -1) return -1;
        if (cB !== -1 && cA === -1) return 1;
        return 0;
      });
  }, [filteredMatches]);

  const displayedGroupedLeagues = useMemo(() => {
    if (searchQuery.trim() || selectedLeague !== 'ALL') {
      return groupedLeagues;
    }
    return groupedLeagues.slice(0, visibleMatchLeaguesLimit);
  }, [groupedLeagues, searchQuery, selectedLeague, visibleMatchLeaguesLimit]);

  // All supported countries ordered with international & Arab/top European regions first
  const countryFilterOptions = useMemo(() => {
    const map = new Map<string, string | undefined>();
    for (const lg of allLeagues) {
      if (!lg.country) continue;
      if (!map.has(lg.country)) {
        map.set(lg.country, lg.countryEn);
      }
    }
    const sortedKeys = Array.from(map.keys()).sort((a, b) => {
      const idxA = PRIORITY_COUNTRIES.indexOf(a);
      const idxB = PRIORITY_COUNTRIES.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      const labelA = pickLocalizedText(a, map.get(a), lang);
      const labelB = pickLocalizedText(b, map.get(b), lang);
      return labelA.localeCompare(labelB, lang === 'fr' ? 'fr' : 'ar');
    });
    return sortedKeys.map((key) => ({
      key,
      label: pickLocalizedText(key, map.get(key), lang),
    }));
  }, [allLeagues, lang]);

  const filteredSupportedLeagues = useMemo(() => {
    const q = leagueSearch.trim().toLowerCase();
    const list = allLeagues.filter((lg) => {
      if (selectedCountry !== 'ALL' && lg.country !== selectedCountry) {
        return false;
      }
      if (!q) return true;
      return (
        lg.name.toLowerCase().includes(q) ||
        (lg.nameEn?.toLowerCase().includes(q) ?? false) ||
        lg.country.toLowerCase().includes(q) ||
        (lg.countryEn?.toLowerCase().includes(q) ?? false)
      );
    });

    // Prioritize requested major competitions first, then top Arab/European countries
    if (!q && selectedCountry === 'ALL') {
      return [...list].sort((a, b) => {
        const rankA = getImportantLeagueRank(a.name, a.nameEn, a.country, a.countryEn);
        const rankB = getImportantLeagueRank(b.name, b.nameEn, b.country, b.countryEn);
        if (rankA !== rankB) return rankA - rankB;
        const idxA = PRIORITY_COUNTRIES.indexOf(a.country);
        const idxB = PRIORITY_COUNTRIES.indexOf(b.country);
        if (idxA !== -1 && idxB !== -1 && idxA !== idxB) return idxA - idxB;
        if (idxA !== -1 && idxB === -1) return -1;
        if (idxB !== -1 && idxA === -1) return 1;
        return 0;
      });
    }
    return list;
  }, [allLeagues, selectedCountry, leagueSearch]);

  const displayedSupportedLeagues = useMemo(() => {
    if (leagueSearch.trim() || selectedCountry !== 'ALL') {
      return filteredSupportedLeagues;
    }
    return filteredSupportedLeagues.slice(0, visibleLeaguesLimit);
  }, [filteredSupportedLeagues, leagueSearch, selectedCountry, visibleLeaguesLimit]);

  const renderMatchCard = (m: GoalApiMatch, sharedLeagueChannelText?: string) => {
    const hasScore =
      typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
    const isLive = m.status === 'LIVE';
    const isSelected = selectedMatchGoalIds.includes(m.id);
    const wasAdded = addedFeedbackId === m.id || isSelected;
    const homeName = pickLocalizedText(m.homeTeam, m.homeTeamEn, lang);
    const awayName = pickLocalizedText(m.awayTeam, m.awayTeamEn, lang);
    const statusLabel = translateMatchStatus(m, lang);
    const matchChannelNames = (m.tvChannels || [])
      .map((ch) => pickLocalizedText(ch.name, ch.nameEn, lang))
      .filter(Boolean);
    const matchChannelText = matchChannelNames.join(' · ');
    const showMatchChannelRow =
      matchChannelText.length > 0 &&
      (m.tvChannels?.some((ch) => ch.isExactChannel) ||
        !sharedLeagueChannelText ||
        matchChannelText !== sharedLeagueChannelText);

    return (
      <div
        key={m.id}
        className="px-3 py-2.5 hover:bg-zinc-900/35 transition-colors space-y-1.5"
      >
        <div className="flex items-center gap-2">
          {/* Match Row (Tap Time / Teams for Match Details) */}
          <button
            type="button"
            onClick={() => openMatchCenter(m)}
            aria-label={
              isFr
                ? `Détails du match ${homeName} contre ${awayName}`
                : `تفاصيل مباراة ${homeName} و${awayName}`
            }
            className="flex-1 min-w-0 flex items-center justify-between gap-1.5 text-left active:opacity-80 transition-opacity"
          >
            {/* Home Team */}
            <div className="flex-1 flex items-center justify-end gap-1.5 min-w-0">
              <span className="font-display font-bold text-[12px] text-zinc-100 leading-snug truncate text-right">
                {homeName}
              </span>
              {m.homeLogo ? (
                <img
                  src={toFastListLogoUrl(m.homeLogo)}
                  alt={homeName}
                  loading="lazy"
                  decoding="async"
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

            {/* Score / Time Center (Tap Target for Details) */}
            <div className="w-[66px] py-1 px-1 rounded-lg bg-zinc-900/70 border border-zinc-800/80 flex flex-col items-center justify-center shrink-0">
              {hasScore ? (
                <div
                  dir="ltr"
                  className="font-numeric font-black text-[15px] text-zinc-50 leading-none tracking-tight"
                >
                  <span>{m.homeScore}</span>
                  <span className="text-zinc-500 mx-0.5 text-xs">-</span>
                  <span>{m.awayScore}</span>
                </div>
              ) : (
                <div
                  dir="ltr"
                  className="font-numeric font-extrabold text-[14px] text-amber-400 leading-none"
                >
                  {formatKickoff(m.kickoffIso, m.kickoffTime)}
                </div>
              )}
              <span
                className={`font-body text-[9.5px] mt-1 leading-none truncate max-w-full ${
                  isLive ? 'text-emerald-400 font-bold' : 'text-zinc-400'
                }`}
              >
                {statusLabel}
              </span>
            </div>

            {/* Away Team */}
            <div className="flex-1 flex items-center justify-start gap-1.5 min-w-0">
              {m.awayLogo ? (
                <img
                  src={toFastListLogoUrl(m.awayLogo)}
                  alt={awayName}
                  loading="lazy"
                  decoding="async"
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
              <span className="font-display font-bold text-[12px] text-zinc-100 leading-snug truncate text-left">
                {awayName}
              </span>
            </div>
          </button>

          {/* Plus-Only Selection Button */}
          {!hideStudio && (
            <button
              type="button"
              onClick={() => {
                onAddMatchToStudio(m);
                if (!isSelected) {
                  setAddedFeedbackId(m.id);
                  setTimeout(() => setAddedFeedbackId(null), 1200);
                }
              }}
              aria-label={
                wasAdded
                  ? tr('إزالة من التصميم', 'Retirer du design')
                  : tr('تحديد للتصميم', 'Ajouter au design')
              }
              title={
                wasAdded
                  ? tr('محددة للتصميم', 'Sélectionné pour le design')
                  : tr('تحديد للتصميم', 'Ajouter au design')
              }
              className={`w-7 h-7 shrink-0 inline-flex items-center justify-center rounded-lg border active:scale-95 transition-transform ${
                wasAdded
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950/80 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {wasAdded ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>

        {/* Exact / Match-Specific TV Channel Line (Click channel to view commentator) */}
        {showMatchChannelRow && m.tvChannels && m.tvChannels.length > 0 && (
          <div className="flex flex-col items-center gap-1">
            <div className="flex flex-wrap items-center justify-center gap-1">
              {m.tvChannels.map((ch, chIdx) => {
                const key = `${m.id}::${chIdx}`;
                const isExpanded = expandedChannelKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedChannelKey((prev) => (prev === key ? null : key));
                    }}
                    aria-expanded={isExpanded}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-display font-semibold transition-colors active:scale-95 ${
                      isExpanded
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                        : 'border-zinc-800/80 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <Tv className="w-3 h-3 text-amber-400/85 shrink-0" />
                    <span dir="auto" className="truncate">
                      {pickLocalizedText(ch.name, ch.nameEn, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
            {m.tvChannels.map((ch, chIdx) => {
              const key = `${m.id}::${chIdx}`;
              if (expandedChannelKey !== key) return null;
              return (
                <div
                  key={`${key}-comm`}
                  className="inline-flex items-center gap-1 text-[10.5px] font-display text-zinc-300 bg-zinc-950/90 border border-zinc-800/90 rounded-md px-2.5 py-0.5"
                >
                  {ch.commentator ? (
                    <>
                      <Mic className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className="text-zinc-400">{tr('المعلق:', 'Commentateur :')}</span>
                      <span className="font-bold text-zinc-100">{ch.commentator}</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3 h-3 text-zinc-500 shrink-0" />
                      <span className="text-zinc-400">
                        {tr('اسم المعلق غير متوفر حالياً', 'Commentateur non disponible')}
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const currentScreen = navStack[navStack.length - 1];

  const lazyScreenFallback = (
    <div className="space-y-3 py-2" aria-busy="true">
      <div className="h-10 w-32 rounded-xl bg-zinc-900 animate-pulse" />
      <div className="h-44 rounded-2xl border border-zinc-800/80 bg-zinc-900/60 animate-pulse" />
      <div className="h-32 rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse" />
    </div>
  );

  if (currentScreen?.type === 'match') {
    return (
      <Suspense fallback={lazyScreenFallback}>
        <MatchCenterView
          fixtureId={currentScreen.fixtureId}
          initialMatch={currentScreen.initialMatch}
          selectedMatchGoalIds={selectedMatchGoalIds}
          hideStudio={hideStudio}
          onBack={popScreen}
          onOpenMatch={openMatchCenter}
          onOpenTeam={openTeamProfile}
          onOpenLeague={(lid, lName, lLogo) => openLeagueCenter(lid, lName, lLogo)}
          onDesignSingleMatch={onDesignSingleMatch}
          onAddMatchToStudio={onAddMatchToStudio}
          onDesignSchedule={onDesignLeagueSchedule}
          onDesignLeagueStandings={onDesignLeagueStandings}
          onDesignTeamLineup={onDesignTeamLineup}
        />
      </Suspense>
    );
  }

  if (currentScreen?.type === 'league') {
    return (
      <Suspense fallback={lazyScreenFallback}>
        <LeagueCenterView
          leagueId={currentScreen.leagueId}
          initialLeague={currentScreen.initialLeague}
          selectedMatchGoalIds={selectedMatchGoalIds}
          hideStudio={hideStudio}
          onBack={popScreen}
          onOpenMatch={openMatchCenter}
          onOpenTeam={openTeamProfile}
          onDesignSingleMatch={onDesignSingleMatch}
          onAddMatchToStudio={onAddMatchToStudio}
          onDesignLeagueSchedule={onDesignLeagueSchedule}
          onDesignLeagueStandings={onDesignLeagueStandings}
          onDesignLeagueTopScorers={onDesignLeagueTopScorers}
          onDesignLeagueKnockoutBracket={onDesignLeagueKnockoutBracket}
        />
      </Suspense>
    );
  }

  if (currentScreen?.type === 'team') {
    return (
      <Suspense fallback={lazyScreenFallback}>
        <TeamProfileView
          teamId={currentScreen.teamId}
          initialTeam={currentScreen.initialTeam}
          selectedMatchGoalIds={selectedMatchGoalIds}
          hideStudio={hideStudio}
          onBack={popScreen}
          onOpenMatch={openMatchCenter}
          onDesignSingleMatch={onDesignSingleMatch}
          onAddMatchToStudio={onAddMatchToStudio}
          onDesignTeamSchedule={onDesignLeagueSchedule}
        />
      </Suspense>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Primary Section View Switcher: Daily/Live Matches vs All Supported Leagues */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
        <button
          type="button"
          onClick={() => setHubView('fixtures')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-display font-bold transition-colors ${
            hubView === 'fixtures'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>{tr('جدول المباريات', 'Programme')}</span>
        </button>

        <button
          type="button"
          onClick={() => setHubView('leagues')}
          className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-display font-bold transition-colors ${
            hubView === 'leagues'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>
            {tr('كل الدوريات والبطولات', 'Compétitions')}
            {allLeagues.length > 0 ? ` (${allLeagues.length})` : ''}
          </span>
        </button>
      </div>

      {/* Inline Feedback Banner for Standings Lookup */}
      {standingsFeedback && (
        <div className="flex items-start justify-between gap-2 px-3 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <span className="font-display font-bold text-amber-200">
                {standingsFeedback.leagueName}:{' '}
              </span>
              <span className="font-body text-zinc-300">
                {standingsFeedback.message}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStandingsFeedback(null)}
            aria-label={tr('إغلاق التنبيه', 'Fermer l’alerte')}
            className="p-1 text-zinc-400 hover:text-zinc-200 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* VIEW 1: DAILY & LIVE FIXTURES */}
      {hubView === 'fixtures' && (
        <>
          {/* Horizontal Date & Live Selector */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'live', label: tr('مباشر الآن', 'En direct') },
                { id: 'yesterday', label: tr('أمس', 'Hier') },
                { id: 'today', label: tr('اليوم', "Aujourd'hui") },
                { id: 'tomorrow', label: tr('غداً', 'Demain') },
              ] as { id: DateFilterMode; label: string }[]
            ).map((tab) => {
              const active = dateMode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDateMode(tab.id)}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-display font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? tab.id === 'live'
                        ? 'border-emerald-500/80 bg-emerald-500/15 text-emerald-300'
                        : 'border-amber-500 bg-amber-500/15 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}

            <label className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-zinc-800 bg-zinc-900/70 text-xs text-zinc-300 shrink-0 cursor-pointer">
              <Calendar className="w-3.5 h-3.5 text-zinc-400" />
              <input
                type="date"
                dir="ltr"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  setDateMode('custom');
                }}
                className="bg-transparent text-xs font-mono-tabular text-zinc-200 focus:outline-none w-[112px]"
              />
            </label>

            <button
              type="button"
              onClick={fetchFixtures}
              aria-label={tr('تحديث المباريات', 'Actualiser les matchs')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 active:scale-95 transition-transform shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search
              className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(
                'ابحث عن فريق، بطولة أو قناة ناقلة...',
                'Rechercher équipe, ligue ou chaîne TV...'
              )}
              className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* League Filter Strip */}
          {leaguesList.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedLeague('ALL')}
                className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap shrink-0 ${
                  selectedLeague === 'ALL'
                    ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {tr('كل البطولات', 'Toutes')} ({matches.length})
              </button>
              {leaguesList.map((lg) => (
                <button
                  key={lg.key}
                  type="button"
                  onClick={() => setSelectedLeague(lg.key)}
                  className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap shrink-0 ${
                    selectedLeague === lg.key
                      ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {pickLocalizedText(lg.name, lg.nameEn, lang)}
                </button>
              ))}
            </div>
          )}

          {/* Loading Skeletons */}
          {loading && (
            <div className="space-y-3" aria-busy="true">
              {[1, 2, 3, 4].map((k) => (
                <div
                  key={k}
                  className="h-[112px] rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse p-3.5 flex flex-col justify-between"
                >
                  <div className="h-3 w-28 bg-zinc-800 rounded" />
                  <div className="flex items-center justify-between gap-4">
                    <div className="h-4 w-24 bg-zinc-800 rounded" />
                    <div className="h-5 w-12 bg-zinc-800 rounded" />
                    <div className="h-4 w-24 bg-zinc-800 rounded" />
                  </div>
                  <div className="h-8 w-full bg-zinc-800/60 rounded-xl" />
                </div>
              ))}
            </div>
          )}

          {/* Error / Missing GoalAPI Key State */}
          {!loading && errorInfo && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm text-zinc-100">
                    {errorInfo.code === 'MISSING_API_KEY'
                      ? tr(
                          'مطلوب تفعيل مفتاح Goalapi.com',
                          'Clé API Goalapi.com requise'
                        )
                      : tr('تعذر جلب المباريات', 'Échec du chargement des matchs')}
                  </h3>
                  <p className="font-body text-xs text-zinc-400 leading-relaxed">
                    {errorInfo.message}
                  </p>
                </div>
              </div>

              <div className={hideStudio ? 'pt-1' : 'grid grid-cols-2 gap-2 pt-1'}>
                <button
                  type="button"
                  onClick={fetchFixtures}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
                </button>
                {!hideStudio && (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 text-xs font-display font-bold active:scale-[0.98] transition-transform"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                    <span>{tr('ستوديو التصاميم', 'Studio Design')}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Empty State */}
          {!loading && !errorInfo && groupedLeagues.length === 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 text-center space-y-3">
              <p className="font-display font-bold text-sm text-zinc-200">
                {tr(
                  'لا توجد مباريات مطابقة لهذا التاريخ أو البحث',
                  'Aucun match trouvé pour cette date ou recherche'
                )}
              </p>
              <p className="font-body text-xs text-zinc-400">
                {tr(
                  'جرّب اختيار يوم آخر أو تصفح جميع الدوريات والبطولات المدعومة.',
                  'Essayez une autre date ou parcourez toutes les compétitions.'
                )}
              </p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedLeague('ALL');
                    setDateMode('today');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-zinc-800 text-xs font-display font-bold text-zinc-100"
                >
                  {tr('مباريات اليوم', "Matchs d'aujourd'hui")}
                </button>
                <button
                  type="button"
                  onClick={() => setHubView('leagues')}
                  className="min-h-[44px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs font-display font-bold text-amber-300"
                >
                  {tr('تصفح كل الدوريات', 'Parcourir les ligues')}
                </button>
              </div>
            </div>
          )}

          {/* Active Date Banner Above Matches */}
          {!loading && !errorInfo && groupedLeagues.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-amber-500/25 bg-amber-500/10">
              <div className="flex items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-display font-extrabold text-xs text-amber-200 truncate">
                  {dateMode === 'live'
                    ? `${tr('مباشر الآن', 'En direct')} · ${activeDateFormatted}`
                    : activeDateFormatted}
                </span>
              </div>
              <span className="font-mono-tabular text-[11px] font-bold text-zinc-300 shrink-0">
                {filteredMatches.length}{' '}
                {tr(
                  'مباراة',
                  filteredMatches.length > 1 ? 'matchs' : 'match'
                )}
              </span>
            </div>
          )}

          {/* Real Matches List Grouped by League */}
          {!loading && !errorInfo && groupedLeagues.length > 0 && (
            <div className="space-y-4">
              {displayedGroupedLeagues.map((group) => {
                const displayLeagueName = pickLocalizedText(
                  group.leagueName,
                  group.leagueNameEn,
                  lang
                );
                const displayCountry = pickLocalizedText(
                  group.leagueCountry,
                  group.leagueCountryEn,
                  lang
                );
                const firstCommonChannelText = (() => {
                  const nonExact = group.items.find(
                    (it) => it.tvChannels && it.tvChannels.length > 0 && !it.tvChannels.some((c) => c.isExactChannel)
                  );
                  if (!nonExact?.tvChannels) return '';
                  return nonExact.tvChannels
                    .map((c) => pickLocalizedText(c.name, c.nameEn, lang))
                    .filter(Boolean)
                    .join(' · ');
                })();
                return (
                  <section
                    key={group.leagueKey}
                    className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 bg-zinc-900/85 border-b border-zinc-800/80 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            openLeagueCenter(
                              group.leagueId,
                              displayLeagueName,
                              group.leagueLogo
                            )
                          }
                          disabled={!group.leagueId || group.leagueId === 'league'}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 disabled:opacity-100"
                        >
                          {group.leagueLogo ? (
                            <img
                              src={toFastListLogoUrl(group.leagueLogo)}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 object-contain shrink-0 rounded-xl bg-white p-1 shadow-xs border border-zinc-700/60"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                              <Trophy className="w-4 h-4 text-amber-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <h3 className="font-display font-extrabold text-[13px] text-zinc-50 leading-snug truncate flex items-center gap-1">
                              <span className="truncate">{displayLeagueName}</span>
                              {group.leagueId && group.leagueId !== 'league' && (
                                <ChevronLeft className="w-3.5 h-3.5 text-amber-400 shrink-0 rotate-180" />
                              )}
                            </h3>
                            <span className="font-body text-[10.5px] text-zinc-400 block truncate">
                              {[
                                displayCountry,
                                `${group.items.length} ${tr(
                                  'مباريات',
                                  group.items.length > 1 ? 'matchs' : 'match'
                                )}`,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                            {firstCommonChannelText && (
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-display font-bold text-amber-300/90 max-w-full truncate">
                                <Tv className="w-3 h-3 shrink-0" />
                                <span dir="auto" className="truncate">
                                  {firstCommonChannelText}
                                </span>
                              </span>
                            )}
                          </div>
                        </button>
                      </div>

                      {!hideStudio && (
                        <div className="flex items-center justify-end gap-1.5">
                          {group.leagueId && group.leagueId !== 'league' && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectLeagueStandings({
                                  id: group.leagueId,
                                  name: group.leagueName,
                                  nameEn: group.leagueNameEn,
                                  logo: group.leagueLogo,
                                  country: group.leagueCountry,
                                })
                              }
                              disabled={loadingStandingsLeagueId === group.leagueId}
                              className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[10px] font-display font-bold whitespace-nowrap shrink-0 active:scale-95 transition-transform disabled:opacity-60"
                            >
                              {loadingStandingsLeagueId === group.leagueId ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <ListOrdered className="w-3 h-3" />
                              )}
                              <span>{tr('تحديد الترتيب', 'Classement')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onDesignLeagueSchedule(displayLeagueName, group.items)
                            }
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-sky-500/12 border border-sky-500/35 text-sky-300 text-[10px] font-display font-bold whitespace-nowrap shrink-0 active:scale-95 transition-transform"
                          >
                            <LayoutList className="w-3 h-3" />
                            <span>{tr('تصميم جدول', 'Programme')}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="divide-y divide-zinc-800/70">
                      {group.items.map((item) => renderMatchCard(item, firstCommonChannelText))}
                    </div>
                  </section>
                );
              })}

              {displayedGroupedLeagues.length < groupedLeagues.length && (
                <button
                  type="button"
                  onClick={() => setVisibleMatchLeaguesLimit((prev) => prev + 24)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 hover:bg-zinc-800/80 text-xs font-display font-bold text-amber-300 active:scale-[0.98] transition-all"
                >
                  {tr(
                    `عرض المزيد من البطولات (+${Math.min(24, groupedLeagues.length - displayedGroupedLeagues.length)} من أصل ${groupedLeagues.length - displayedGroupedLeagues.length} متبقية)`,
                    `Afficher plus de compétitions (+${Math.min(24, groupedLeagues.length - displayedGroupedLeagues.length)} sur ${groupedLeagues.length - displayedGroupedLeagues.length})`
                  )}
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* VIEW 2: ALL SUPPORTED LEAGUES & TOURNAMENTS FROM GOALAPI.COM */}
      {hubView === 'leagues' && (
        <div className="space-y-3">
          {/* Search + Refresh Bar */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="text"
                value={leagueSearch}
                onChange={(e) => setLeagueSearch(e.target.value)}
                placeholder={tr(
                  'ابحث عن دوري، كأس أو دولة (عربي / إنجليزي)...',
                  'Rechercher une ligue, coupe ou pays...'
                )}
                className="w-full min-h-[44px] pl-10 pr-3 rounded-xl bg-zinc-900/80 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <button
              type="button"
              onClick={fetchAllLeagues}
              aria-label={tr('تحديث الدوريات', 'Actualiser les ligues')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 active:scale-95 transition-transform shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${leaguesLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          {/* Country / Region Filter Strip */}
          {countryFilterOptions.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedCountry('ALL');
                  setVisibleLeaguesLimit(80);
                }}
                className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap shrink-0 ${
                  selectedCountry === 'ALL'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>
                  {tr('الكل', 'Tous')} ({allLeagues.length})
                </span>
              </button>

              {countryFilterOptions.map((country) => (
                <button
                  key={country.key}
                  type="button"
                  onClick={() => setSelectedCountry(country.key)}
                  className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap shrink-0 ${
                    selectedCountry === country.key
                      ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {country.label}
                </button>
              ))}
            </div>
          )}

          {/* Loading Skeletons */}
          {leaguesLoading && (
            <div className="space-y-2.5" aria-busy="true">
              {[1, 2, 3, 4, 5, 6].map((k) => (
                <div
                  key={k}
                  className="h-[60px] rounded-2xl border border-zinc-800/80 bg-zinc-900/50 animate-pulse px-3.5 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-zinc-800" />
                    <div className="space-y-1.5">
                      <div className="h-3.5 w-32 bg-zinc-800 rounded" />
                      <div className="h-2.5 w-20 bg-zinc-800 rounded" />
                    </div>
                  </div>
                  <div className="h-4 w-4 bg-zinc-800 rounded" />
                </div>
              ))}
            </div>
          )}

          {/* Error State */}
          {!leaguesLoading && leaguesError && (
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-sm text-zinc-100">
                    {tr(
                      'تعذر جلب الدوريات والبطولات',
                      'Impossible de charger les compétitions'
                    )}
                  </h3>
                  <p className="font-body text-xs text-zinc-400 leading-relaxed">
                    {leaguesError.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={fetchAllLeagues}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{tr('إعادة المحاولة', 'Réessayer')}</span>
              </button>
            </div>
          )}

          {/* All Leagues List */}
          {!leaguesLoading && !leaguesError && (
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 text-[11px] font-body text-zinc-400">
                <span>
                  {tr('البطولات المعروضة:', 'Affichées :')}{' '}
                  {displayedSupportedLeagues.length} {tr('من', 'sur')}{' '}
                  {filteredSupportedLeagues.length}
                </span>
                <span>
                  {tr(
                    'اضغط لعرض الترتيب والهدافين والمباريات',
                    'Appuyez pour classement, buteurs et matchs'
                  )}
                </span>
              </div>

              {displayedSupportedLeagues.length === 0 ? (
                <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 text-center space-y-2">
                  <p className="font-display font-bold text-sm text-zinc-200">
                    {tr(
                      'لا توجد بطولات مطابقة لبحثك',
                      'Aucune compétition correspondante'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLeagueSearch('');
                      setSelectedCountry('ALL');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-zinc-800 text-xs font-display font-bold text-zinc-100"
                  >
                    {tr('إظهار جميع الدوريات', 'Toutes les compétitions')}
                  </button>
                </div>
              ) : (
                <div className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 divide-y divide-zinc-800/70 overflow-hidden">
                  {displayedSupportedLeagues.map((lg) => {
                    const isLoadingThis = loadingStandingsLeagueId === lg.id;
                    const displayLeagueName = pickLocalizedText(
                      lg.name,
                      lg.nameEn,
                      lang
                    );
                    const displayCountry = pickLocalizedText(
                      lg.country,
                      lg.countryEn,
                      lang
                    );
                    return (
                      <div
                        key={lg.id}
                        className="w-full min-h-[58px] px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-zinc-900/60 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            openLeagueCenter(lg.id, displayLeagueName, lg.logo, lg)
                          }
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80"
                        >
                          {lg.logo ? (
                            <img
                              src={toFastListLogoUrl(lg.logo)}
                              alt={displayLeagueName}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-contain bg-white p-1 shrink-0 border border-zinc-700/70 shadow-xs"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0">
                              <Trophy className="w-5 h-5 text-amber-400" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-display font-bold text-[13px] text-zinc-100 leading-snug truncate">
                              {displayLeagueName}
                            </div>
                            <div className="font-body text-[11px] text-zinc-400 truncate">
                              {displayCountry}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {!hideStudio && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectLeagueStandings({
                                  id: lg.id,
                                  name: lg.name,
                                  nameEn: lg.nameEn,
                                  logo: lg.logo,
                                  country: lg.country,
                                })
                              }
                              disabled={isLoadingThis}
                              className="h-7 inline-flex items-center gap-1 px-2 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[10px] font-display font-bold whitespace-nowrap active:scale-95 transition-transform disabled:opacity-60"
                            >
                              {isLoadingThis ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                <ListOrdered className="w-3 h-3" />
                              )}
                              <span>{tr('تحديد الترتيب', 'Classement')}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              openLeagueCenter(lg.id, displayLeagueName, lg.logo, lg)
                            }
                            aria-label={
                              isFr
                                ? `Ouvrir ${displayLeagueName}`
                                : `فتح ${displayLeagueName}`
                            }
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 active:scale-95 transition-transform"
                          >
                            <ChevronLeft className="w-3.5 h-3.5 rotate-180" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {displayedSupportedLeagues.length < filteredSupportedLeagues.length && (
                <button
                  type="button"
                  onClick={() => setVisibleLeaguesLimit((prev) => prev + 100)}
                  className="w-full min-h-[44px] rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-display font-bold text-zinc-200 active:scale-[0.98] transition-transform"
                >
                  {tr(
                    'عرض المزيد من البطولات (+100)',
                    'Afficher plus de compétitions (+100)'
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
