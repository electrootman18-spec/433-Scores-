import React, { useMemo, useState } from 'react';
import { normalizeUploadedLogoDataUrl } from '../utils/logoNormalizer';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  History,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  Type,
  Upload,
  UserSearch,
  Users,
  X,
} from 'lucide-react';
import {
  applyFormationToPlayers,
  DEFAULT_SAMPLE_LINEUP_RATINGS,
  FORMATION_LIST,
  getDefaultLineupHeadline,
  getPlayerRatingBadgeStyle,
  getSlotCoords,
  getTopLineupRating,
  isGenericLineupHeadline,
  JERSEY_COLOR_PRESETS,
  LINEUP_FONTS,
  parsePlayerRating,
  PITCH_THEME_LIST,
  resolveExpectedLineup,
} from '../data/lineupFormations';
import { useLanguage } from '../i18n';
import {
  ExpectedLineupConfig,
  GoalApiSquadPlayer,
  LineupFontId,
  LineupFormationId,
  LineupPitchThemeId,
  LineupPlayerSlot,
  PosterConfig,
} from '../types/poster';
import {
  classifySquadPosition,
  fetchLineupPlayerPhotos,
  fetchLineupRatingsFrom365Scores,
  fetchTeamExpectedLineup,
  LineupRatings365Result,
  normalizePlayerCompareKey,
  proxyLineupPhoto,
} from '../utils/expectedLineupFetcher';
import { FootballLogosPickerModal } from './FootballLogosPickerModal';
import { PlayerPhotoPickerModal } from './PlayerPhotoPickerModal';

interface ExpectedLineupEditorProps {
  config: PosterConfig;
  onChange: (next: PosterConfig) => void;
  compact?: boolean;
  loadingPreviousLineup?: boolean;
  onOpenFullEditor?: () => void;
}

export const ExpectedLineupEditor: React.FC<ExpectedLineupEditorProps> = ({
  config,
  onChange,
  compact = false,
  loadingPreviousLineup = false,
  onOpenFullEditor,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const lineup = resolveExpectedLineup(config);
  const [expandedSlotId, setExpandedSlotId] = useState<string | null>(
    lineup.players[0]?.id ?? null
  );
  const [playerPickerIndex, setPlayerPickerIndex] = useState<number | null>(null);
  const [squadPickerIndex, setSquadPickerIndex] = useState<number | null>(null);
  const [squadSearch, setSquadSearch] = useState('');
  const [squadPosFilter, setSquadPosFilter] = useState<
    'all' | 'gk' | 'def' | 'mid' | 'fwd'
  >('all');
  const [fetchingPrevious, setFetchingPrevious] = useState(false);
  const [fetchingPhotos, setFetchingPhotos] = useState(false);
  const [fetchingRatings, setFetchingRatings] = useState(false);
  const [ratingsNotice, setRatingsNotice] = useState<string | null>(null);
  const [ratingsError, setRatingsError] = useState<string | null>(null);
  const [lastRatedMatch365, setLastRatedMatch365] =
    useState<LineupRatings365Result | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [logoPickerOpen, setLogoPickerOpen] = useState<false | 'team' | 'opponent'>(
    false
  );
  const [activeTab, setActiveTab] = useState<'players' | 'tactics' | 'info'>('players');
  const isBusyLoading = loadingPreviousLineup || fetchingPrevious;
  const teamSquad = lineup.teamSquad || [];
  const isBluePitchTemplate = config.template === 'official-lineup-blue';
  const isUclNavyTemplate = config.template === 'lineup-ucl-navy';
  const is3dPitchTemplate = isBluePitchTemplate || isUclNavyTemplate;
  const currentDisplayMode = lineup.playerDisplayMode || 'photos';
  const isShowingPhotos = currentDisplayMode !== 'jerseys';
  const photosCount = lineup.players.filter((p) => Boolean(p.photoUrl)).length;
  const isShowingRatings = Boolean(lineup.showRatings);
  const topRating = useMemo(() => getTopLineupRating(lineup.players), [lineup.players]);
  const averageRating = useMemo(() => {
    const vals = lineup.players
      .map((p) => parsePlayerRating(p.rating))
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    const sum = vals.reduce((acc, v) => acc + v, 0);
    return (sum / vals.length).toFixed(1);
  }, [lineup.players]);

  const handleFetchAllPlayerPhotos = async (forceRefreshAll = false) => {
    const targets = forceRefreshAll
      ? lineup.players
      : lineup.players.filter((p) => !p.photoUrl);
    const effectiveTargets = targets.length > 0 ? targets : lineup.players;
    if (effectiveTargets.length === 0) return;

    setFetchingPhotos(true);
    setFetchError(null);
    try {
      const resolvedPhotos = await fetchLineupPlayerPhotos(effectiveTargets, {
        teamId: lineup.teamId,
        teamName: lineup.teamName,
        teamNameEn: lineup.teamNameEn,
      });

      const foundKeys = Object.keys(resolvedPhotos);
      if (foundKeys.length > 0) {
        const nextPlayers = lineup.players.map((p) => {
          const nextUrl = resolvedPhotos[p.id];
          if (!nextUrl) return p;
          if (!forceRefreshAll && p.photoUrl) return p;
          return { ...p, photoUrl: nextUrl };
        });
        updateLineup({
          playerDisplayMode: 'photos',
          players: nextPlayers,
        });
      } else {
        updateLineup({ playerDisplayMode: 'photos' });
      }
    } catch {
      setFetchError(
        tr(
          'تعذر جلب بعض صور اللاعبين تلقائياً، يمكنك اختيارها يدوياً من المكتبة.',
          'Impossible de récupérer certaines photos automatiquement.'
        )
      );
    } finally {
      setFetchingPhotos(false);
    }
  };

  const handleSwitchToPhotosMode = () => {
    updateLineup({ playerDisplayMode: 'photos' });
    if (photosCount < lineup.players.length && !fetchingPhotos) {
      void handleFetchAllPlayerPhotos(false);
    }
  };

  const updateLineup = (patch: Partial<ExpectedLineupConfig>) => {
    onChange({
      ...config,
      expectedLineup: {
        ...lineup,
        ...patch,
      },
    });
  };

  const updatePlayer = (index: number, patch: Partial<LineupPlayerSlot>) => {
    const nextPlayers = lineup.players.map((p, idx) =>
      idx === index ? { ...p, ...patch } : p
    );
    updateLineup({ players: nextPlayers });
  };

  const handleFetchRatingsFrom365 = async (replaceWithMatchLineup = false) => {
    if (!lineup.teamName?.trim() && !lineup.teamNameEn?.trim()) {
      setRatingsError(
        tr(
          'أدخل اسم الفريق أولاً لجلب تنقيط اللاعبين من 365Scores.',
          "Indiquez d'abord le nom de l'équipe pour charger les notes 365Scores."
        )
      );
      return;
    }

    setFetchingRatings(true);
    setRatingsError(null);
    try {
      const firstMatch = config.matches[0];
      const oppNameEn =
        firstMatch && lineup.teamNameEn === firstMatch.homeTeamEn
          ? firstMatch.awayTeamEn
          : firstMatch && lineup.teamNameEn === firstMatch.awayTeamEn
          ? firstMatch.homeTeamEn
          : undefined;

      const resp = await fetchLineupRatingsFrom365Scores({
        teamNameAr: lineup.teamName,
        teamNameEn: lineup.teamNameEn,
        opponentNameAr: lineup.opponentName,
        opponentNameEn: oppNameEn,
        matchDateIso: firstMatch?.kickoffIso,
        players: lineup.players,
        lang,
      });

      if (!resp.ok || !resp.result) {
        setRatingsError(
          resp.message ||
            tr(
              'لم يتم العثور على تنقيط لاعبين لهذا الفريق على 365Scores.',
              'Aucune note trouvée sur 365Scores.'
            )
        );
        return;
      }

      const rr = resp.result;
      setLastRatedMatch365(rr);

      const arePlayersPlaceholders = lineup.players.every((p) =>
        /^(لاعب|Joueur)\s+\d+$/i.test((p.name || '').trim())
      );
      const shouldLoadFullRated11 =
        replaceWithMatchLineup ||
        (rr.matchedCount < 4 && rr.starting.length >= 7) ||
        (arePlayersPlaceholders && rr.starting.length >= 7);

      if (shouldLoadFullRated11 && rr.starting.length >= 7) {
        updateLineup({
          showRatings: true,
          formation: rr.formation,
          coachName: rr.coach || lineup.coachName,
          players: rr.starting,
        });
        setRatingsNotice(
          tr(
            `تم جلب تشكيلة وتنقيط ${rr.starting.filter((p) => p.rating).length} لاعب من 365Scores · ${rr.matchLabelAr}`,
            `Compo & notes 365Scores chargées · ${rr.matchLabelAr}`
          )
        );
      } else {
        const nextPlayers = lineup.players.map((p) => ({
          ...p,
          rating: rr.matchedRatings[p.id] ?? p.rating,
        }));
        updateLineup({
          showRatings: true,
          players: nextPlayers,
        });
        setRatingsNotice(
          tr(
            `تم جلب تنقيط ${rr.matchedCount}/${lineup.players.length} لاعب من 365Scores · ${rr.matchLabelAr}`,
            `Notes 365Scores (${rr.matchedCount}/11) · ${rr.matchLabelAr}`
          )
        );
      }
    } catch {
      setRatingsError(
        tr(
          'تعذر الاتصال بـ 365Scores لجلب التنقيط حالياً.',
          'Impossible de contacter 365Scores.'
        )
      );
    } finally {
      setFetchingRatings(false);
    }
  };

  const handleApplyLastRatedMatchXI = () => {
    if (!lastRatedMatch365 || lastRatedMatch365.starting.length < 7) return;
    updateLineup({
      showRatings: true,
      formation: lastRatedMatch365.formation,
      coachName: lastRatedMatch365.coach || lineup.coachName,
      players: lastRatedMatch365.starting,
    });
    setRatingsNotice(
      tr(
        `تم تطبيق تشكيلة وتنقيط مباراة: ${lastRatedMatch365.matchLabelAr}`,
        `Compo notée appliquée : ${lastRatedMatch365.matchLabelAr}`
      )
    );
  };

  const handleToggleRatings = () => {
    if (isShowingRatings) {
      updateLineup({ showRatings: false });
      return;
    }
    const hasAnyRating = lineup.players.some(
      (p) => parsePlayerRating(p.rating) !== null
    );
    updateLineup({ showRatings: true });
    if (!hasAnyRating && !fetchingRatings) {
      void handleFetchRatingsFrom365(false);
    }
  };

  const handleRatingChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/[^0-9٠-٩.,٫]/g, '').slice(0, 4);
    const nextPlayers = lineup.players.map((p, idx) =>
      idx === index ? { ...p, rating: cleaned } : p
    );
    updateLineup({
      showRatings: cleaned.trim() ? true : lineup.showRatings,
      players: nextPlayers,
    });
  };

  const handleAutoFillRatings = () => {
    setRatingsError(null);
    updateLineup({
      showRatings: true,
      players: lineup.players.map((p, idx) => ({
        ...p,
        rating: DEFAULT_SAMPLE_LINEUP_RATINGS[idx] || '7.4',
      })),
    });
  };

  const handleClearRatings = () => {
    setRatingsNotice(null);
    setRatingsError(null);
    updateLineup({
      players: lineup.players.map((p) => ({
        ...p,
        rating: '',
      })),
    });
  };

  const handleSelectFormation = (formation: LineupFormationId) => {
    updateLineup({
      formation,
      players: applyFormationToPlayers(lineup.players, formation),
    });
  };

  const handleUploadPlayerPhoto = (index: number, file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updatePlayer(index, { photoUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadLogo = (target: 'teamLogo' | 'opponentLogo', file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const normalized = await normalizeUploadedLogoDataUrl(reader.result);
        updateLineup({ [target]: normalized });
      }
    };
    reader.readAsDataURL(file);
  };

  const setCaptain = (index: number) => {
    const currentlyCaptain = Boolean(lineup.players[index]?.isCaptain);
    const nextPlayers = lineup.players.map((p, idx) => ({
      ...p,
      isCaptain: idx === index ? !currentlyCaptain : false,
    }));
    updateLineup({ players: nextPlayers });
  };

  const handleFetchPreviousLineup = async (
    teamIdOverride?: string,
    basePatch?: Partial<ExpectedLineupConfig>,
    options: { squadOnly?: boolean; side?: 'home' | 'away' } = {}
  ) => {
    const targetTeamId = teamIdOverride || lineup.teamId;
    if (!targetTeamId) return;
    setFetchingPrevious(true);
    setFetchError(null);
    try {
      const firstMatch = config.matches[0];
      const excludeFixtureId = firstMatch?.sourceGoalId;
      const effTeamNameEn = basePatch?.teamNameEn ?? lineup.teamNameEn;
      const effTeamNameAr = basePatch?.teamName ?? lineup.teamName;
      const effOpponentAr = basePatch?.opponentName ?? lineup.opponentName;
      const effOpponentEn =
        firstMatch && effTeamNameEn === firstMatch.homeTeamEn
          ? firstMatch.awayTeamEn
          : firstMatch && effTeamNameEn === firstMatch.awayTeamEn
          ? firstMatch.homeTeamEn
          : undefined;
      const resolvedSide: 'home' | 'away' | undefined =
        options.side ||
        (firstMatch?.homeTeamId && String(firstMatch.homeTeamId) === String(targetTeamId)
          ? 'home'
          : firstMatch?.awayTeamId && String(firstMatch.awayTeamId) === String(targetTeamId)
          ? 'away'
          : undefined);
      const resolved = await fetchTeamExpectedLineup(targetTeamId, {
        excludeFixtureId,
        matchId: options.squadOnly ? undefined : firstMatch?.sourceGoalId,
        side: resolvedSide,
        matchDate: firstMatch?.kickoffIso,
        teamNameEn: effTeamNameEn,
        teamNameAr: effTeamNameAr,
        opponentNameEn: effOpponentEn,
        opponentNameAr: effOpponentAr,
        lang,
      });
      if (!resolved) {
        setFetchError(
          tr(
            'تعذر جلب التشكيلة السابقة لهذا الفريق حالياً.',
            'Impossible de charger la dernière compo.'
          )
        );
        return;
      }

      if (options.squadOnly) {
        updateLineup({
          ...(basePatch || {}),
          teamSquad: resolved.squad,
          coachName: lineup.coachName || resolved.coach,
        });
        return;
      }

      const currentHeadline = basePatch?.headline ?? lineup.headline;
      const nextHeadline = isGenericLineupHeadline(currentHeadline)
        ? getDefaultLineupHeadline(resolved.isOfficial, lang)
        : currentHeadline;

      updateLineup({
        ...(basePatch || {}),
        headline: nextHeadline,
        isOfficial: resolved.isOfficial,
        formation: resolved.formation,
        coachName: resolved.coach || basePatch?.coachName || lineup.coachName,
        players: resolved.players,
        teamSquad: resolved.squad,
        sourceLabel: resolved.sourceLabel,
      });
    } catch {
      setFetchError(
        tr(
          'حدث خطأ أثناء جلب التشكيلة السابقة وقائمة الفريق.',
          'Erreur lors du chargement de la dernière compo.'
        )
      );
    } finally {
      setFetchingPrevious(false);
    }
  };

  const handleOpenSquadPicker = (slotIndex: number) => {
    setSquadPickerIndex(slotIndex);
    setSquadSearch('');
    const slotCode = (lineup.players[slotIndex]?.positionCode || '').toUpperCase();
    if (slotIndex === 0 || slotCode === 'GK') {
      setSquadPosFilter('gk');
    } else if (/CB|LB|RB|LWB|RWB|DEF/.test(slotCode)) {
      setSquadPosFilter('def');
    } else if (/CM|CDM|CAM|LM|RM|MID/.test(slotCode)) {
      setSquadPosFilter('mid');
    } else if (/ST|CF|LW|RW|FWD/.test(slotCode)) {
      setSquadPosFilter('fwd');
    } else {
      setSquadPosFilter('all');
    }
    if (teamSquad.length === 0 && lineup.teamId && !isBusyLoading) {
      void handleFetchPreviousLineup(lineup.teamId, undefined, { squadOnly: true });
    }
  };

  const handlePickSquadPlayer = (picked: GoalApiSquadPlayer) => {
    if (squadPickerIndex === null) return;
    const targetIdx = squadPickerIndex;
    const pickedPhoto = proxyLineupPhoto(picked.photo);
    const pickedKey = normalizePlayerCompareKey(picked.name);

    // Check if the chosen squad player is already in another starting slot -> swap cleanly!
    const existingIdx = lineup.players.findIndex((p, idx) => {
      if (idx === targetIdx) return false;
      if (picked.id && p.id && String(p.id) === String(picked.id)) return true;
      if (pickedKey && normalizePlayerCompareKey(p.name) === pickedKey) return true;
      return false;
    });

    const nextPlayers = [...lineup.players];
    const targetSlot = nextPlayers[targetIdx];
    if (!targetSlot) return;

    if (existingIdx >= 0) {
      const otherSlot = nextPlayers[existingIdx];
      nextPlayers[targetIdx] = {
        ...targetSlot,
        id: otherSlot.id,
        name: otherSlot.name,
        number: otherSlot.number,
        photoUrl: otherSlot.photoUrl || pickedPhoto,
        isCaptain: otherSlot.isCaptain,
        rating: otherSlot.rating,
      };
      nextPlayers[existingIdx] = {
        ...otherSlot,
        id: targetSlot.id,
        name: targetSlot.name,
        number: targetSlot.number,
        photoUrl: targetSlot.photoUrl,
        isCaptain: targetSlot.isCaptain,
        rating: targetSlot.rating,
      };
    } else {
      nextPlayers[targetIdx] = {
        ...targetSlot,
        id: picked.id || targetSlot.id,
        name: picked.name,
        number: picked.number || targetSlot.number,
        photoUrl: pickedPhoto,
      };
    }

    updateLineup({ players: nextPlayers });
    setSquadPickerIndex(null);
  };

  const filteredSquad = useMemo(() => {
    const q = normalizePlayerCompareKey(squadSearch);
    return teamSquad.filter((sp) => {
      if (squadPosFilter !== 'all') {
        if (classifySquadPosition(sp.positionAr) !== squadPosFilter) return false;
      }
      if (!q) return true;
      const nameKey = normalizePlayerCompareKey(sp.name);
      const numStr = String(sp.number || '').trim();
      return nameKey.includes(q) || numStr.includes(q);
    });
  }, [teamSquad, squadPosFilter, squadSearch]);

  const loadFromSelectedMatch = (side: 'home' | 'away') => {
    const firstMatch = config.matches[0];
    if (!firstMatch) return;
    const isHome = side === 'home';
    const nextTeamId = isHome ? firstMatch.homeTeamId : firstMatch.awayTeamId;
    const patch: Partial<ExpectedLineupConfig> = {
      ...(isGenericLineupHeadline(lineup.headline)
        ? { headline: getDefaultLineupHeadline(false, lang) }
        : {}),
      isOfficial: false,
      teamName: isHome ? firstMatch.homeTeam : firstMatch.awayTeam,
      teamNameEn: isHome ? firstMatch.homeTeamEn : firstMatch.awayTeamEn,
      teamId: nextTeamId,
      teamLogo: isHome ? firstMatch.homeCustomLogo : firstMatch.awayCustomLogo,
      opponentName: isHome ? firstMatch.awayTeam : firstMatch.homeTeam,
      opponentLogo: isHome ? firstMatch.awayCustomLogo : firstMatch.homeCustomLogo,
      kickoffTime: firstMatch.kickoffTime || '20:00',
      subHeadline:
        firstMatch.leagueName || config.tournamentTitle || lineup.subHeadline,
      matchMeta: [firstMatch.matchDate, firstMatch.kickoffTime]
        .filter(Boolean)
        .join(' · '),
      teamSquad: undefined,
      sourceLabel: undefined,
    };
    updateLineup(patch);
    if (nextTeamId) {
      void handleFetchPreviousLineup(nextTeamId, patch, { side });
    }
  };

  const renderPreviousLineupStrip = () => {
    if (
      !isBusyLoading &&
      !lineup.sourceLabel &&
      !lineup.teamId &&
      teamSquad.length === 0
    ) {
      return null;
    }

    return (
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/8 px-3 py-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            {isBusyLoading ? (
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />
            ) : (
              <History className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-display font-bold text-[11px] text-emerald-200 leading-snug truncate">
                {isBusyLoading
                  ? tr(
                      'جارٍ جلب التشكيلة المتوقعة من 365Scores وقائمة الفريق...',
                      'Chargement de la compo probable (365Scores)...'
                    )
                  : lineup.sourceLabel ||
                    tr(
                      'التشكيلة المتوقعة (365Scores وقائمة الفريق)',
                      'Compo probable (365Scores & effectif)'
                    )}
              </p>
              {!isBusyLoading && teamSquad.length > 0 && (
                <p className="font-body text-[10px] text-emerald-300/80">
                  {tr(
                    `قائمة الفريق المتاحة للتبديل: ${teamSquad.length} لاعبًا`,
                    `Effectif disponible : ${teamSquad.length} joueurs`
                  )}
                </p>
              )}
            </div>
          </div>

          {lineup.teamId && (
            <button
              type="button"
              disabled={isBusyLoading}
              onClick={() => void handleFetchPreviousLineup()}
              className="min-h-[34px] px-2.5 rounded-lg border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 text-emerald-100 font-display font-bold text-[10.5px] inline-flex items-center gap-1.5 shrink-0 active:scale-95 transition-all"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${isBusyLoading ? 'animate-spin' : ''}`}
              />
              <span>{tr('تحديث المتوقعة', 'Actualiser')}</span>
            </button>
          )}
        </div>

        {fetchError && (
          <p className="text-[10.5px] font-body text-amber-300">{fetchError}</p>
        )}
      </div>
    );
  };

  // Compact quick-controls panel displayed directly under the preview inside the Design tab
  if (compact) {
    return (
      <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-3">
        {renderPreviousLineupStrip()}

        {/* Quick Lineup Design Style Switcher */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                template: 'expected-lineup',
              })
            }
            className={`min-h-[38px] px-2 rounded-xl border text-[10.5px] font-display font-bold transition-colors ${
              !is3dPitchTemplate
                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            {tr('ملعب أخضر', 'Vert')}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                template: 'official-lineup-blue',
                expectedLineup: {
                  ...lineup,
                  playerDisplayMode: lineup.playerDisplayMode || 'photos',
                  gkJerseyColor:
                    lineup.gkJerseyColor.toUpperCase() === '#FACC15'
                      ? '#0B63F6'
                      : lineup.gkJerseyColor,
                  jerseyTrimColor: lineup.jerseyTrimColor || '#0A6E38',
                },
              })
            }
            className={`min-h-[38px] px-2 rounded-xl border text-[10.5px] font-display font-bold transition-colors ${
              isBluePitchTemplate
                ? 'border-yellow-400 bg-[#0044B8]/40 text-yellow-200'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            {tr('ملعب أزرق', 'Bleu 3D')}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                template: 'lineup-ucl-navy',
                expectedLineup: {
                  ...lineup,
                  playerDisplayMode: lineup.playerDisplayMode || 'photos',
                },
              })
            }
            className={`min-h-[38px] px-2 rounded-xl border text-[10.5px] font-display font-bold transition-colors ${
              isUclNavyTemplate
                ? 'border-[#E8C568] bg-[#0B1E66]/70 text-[#F5DC8B]'
                : 'border-zinc-800 bg-zinc-950 text-zinc-400'
            }`}
          >
            {tr('الملعب الليلي', 'Stade Nuit')}
          </button>
        </div>

        {/* Display Mode (Player Photos vs Jerseys) + 1-Tap Fetch All Player Photos */}
        <div className="space-y-2 pt-2 border-t border-zinc-800/80">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleSwitchToPhotosMode}
              className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                isShowingPhotos
                  ? 'border-cyan-400 bg-cyan-500/18 text-cyan-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {tr(`صور اللاعبين (${photosCount}/11)`, `Photos (${photosCount}/11)`)}
            </button>
            <button
              type="button"
              onClick={() => updateLineup({ playerDisplayMode: 'jerseys' })}
              className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                !isShowingPhotos
                  ? 'border-yellow-400 bg-yellow-400/15 text-yellow-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {tr('قمصان اللاعبين', 'Maillots 3D')}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={fetchingPhotos}
              onClick={() =>
                void handleFetchAllPlayerPhotos(photosCount >= lineup.players.length)
              }
              className="flex-1 min-h-[40px] px-3 rounded-xl border border-cyan-500/45 bg-cyan-500/14 hover:bg-cyan-500/22 disabled:opacity-60 text-cyan-200 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
            >
              {fetchingPhotos ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0 text-cyan-300" />
              )}
              <span className="truncate">
                {fetchingPhotos
                  ? tr('جارٍ جلب الصور...', 'Chargement...')
                  : photosCount < lineup.players.length
                  ? tr(
                      `جلب صور اللاعبين (${photosCount}/11)`,
                      `Charger photos (${photosCount}/11)`
                    )
                  : tr('تحديث صور اللاعبين (11/11)', 'Actualiser photos (11/11)')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => updateLineup({ showNumbers: !lineup.showNumbers })}
              className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-display font-bold shrink-0 transition-colors ${
                lineup.showNumbers
                  ? 'border-amber-400 bg-amber-500/18 text-amber-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {lineup.showNumbers
                ? tr('الأرقام ✓', 'N° ✓')
                : tr('الأرقام ✕', 'N° ✕')}
            </button>

            <button
              type="button"
              onClick={handleToggleRatings}
              className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-display font-bold shrink-0 inline-flex items-center gap-1 transition-colors ${
                isShowingRatings
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              <Star className="w-3.5 h-3.5 shrink-0" />
              <span>
                {isShowingRatings
                  ? tr('التنقيط ✓', 'Notes ✓')
                  : tr('التنقيط', 'Notes')}
              </span>
            </button>
          </div>

          {/* Quick Inline Player Ratings Editor when Ratings are ON */}
          {isShowingRatings && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/8 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-display font-bold text-[11.5px] text-sky-200 inline-flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                  <span>{tr('تنقيط اللاعبين (من 10)', 'Notes des joueurs (/10)')}</span>
                  {averageRating && (
                    <span
                      dir="ltr"
                      className="px-1.5 py-0.5 rounded-md bg-sky-500/25 border border-sky-400/40 font-mono-tabular text-[10px] font-black text-white"
                    >
                      {tr('المعدل', 'Moy.')} {averageRating}
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleAutoFillRatings}
                    className="px-2 py-1 rounded-lg bg-zinc-900/90 border border-zinc-700 text-[10px] font-display font-bold text-zinc-200 hover:border-sky-400"
                  >
                    {tr('افتراضي', 'Auto')}
                  </button>
                  <button
                    type="button"
                    onClick={handleClearRatings}
                    className="px-2 py-1 rounded-lg bg-zinc-900/90 border border-zinc-800 text-[10px] font-display font-bold text-zinc-400 hover:text-red-300"
                  >
                    {tr('مسح', 'Vider')}
                  </button>
                </div>
              </div>

              {/* 1-Tap Live Fetch Ratings from 365Scores */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={fetchingRatings}
                  onClick={() => void handleFetchRatingsFrom365(false)}
                  className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-zinc-950 font-display font-extrabold text-[11px] inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
                >
                  {fetchingRatings ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {fetchingRatings
                      ? tr('جارٍ جلب التنقيط من 365Scores...', 'Chargement 365Scores...')
                      : tr('جلب التنقيط من 365Scores', 'Charger notes (365Scores)')}
                  </span>
                </button>

                {lastRatedMatch365 && lastRatedMatch365.starting.length >= 7 && (
                  <button
                    type="button"
                    onClick={handleApplyLastRatedMatchXI}
                    title={tr(
                      'تحميل التشكيلة الكاملة لهذه المباراة بالتنقيط والصور',
                      'Charger le 11 complet de ce match noté'
                    )}
                    className="min-h-[36px] px-2 rounded-lg border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 font-display font-bold text-[10px] shrink-0"
                  >
                    {tr('تشكيلة المباراة', 'Le 11 noté')}
                  </button>
                )}
              </div>

              {ratingsNotice && (
                <p className="text-[10.5px] font-display font-bold text-emerald-300 leading-snug">
                  ✓ {ratingsNotice}
                </p>
              )}
              {ratingsError && (
                <p className="text-[10.5px] font-body text-amber-300 leading-snug">
                  {ratingsError}
                </p>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                {lineup.players.map((p, idx) => {
                  const badge = getPlayerRatingBadgeStyle(p.rating, topRating);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-zinc-950/90 border border-zinc-800/90"
                    >
                      <span className="text-[10.5px] font-display font-bold text-zinc-200 truncate flex-1 min-w-0">
                        {p.name || `${tr('لاعب', 'J.')} ${idx + 1}`}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="decimal"
                        value={p.rating ?? ''}
                        onChange={(e) => handleRatingChange(idx, e.target.value)}
                        placeholder="7.5"
                        style={
                          badge
                            ? {
                                backgroundColor: badge.bg,
                                color: badge.text,
                                borderColor: badge.border,
                              }
                            : undefined
                        }
                        className="w-[46px] h-7 px-1 rounded-md border border-zinc-700 bg-zinc-900 text-zinc-100 text-[11px] font-mono-tabular font-black text-center focus:outline-none focus:ring-1 focus:ring-sky-400 shrink-0"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Quick Formation Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display font-bold text-xs text-zinc-200 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              <span>{tr('الخطة التكتيكية', 'Formation tactique')}</span>
            </span>
            <span
              dir="ltr"
              className="font-mono-tabular text-[11px] font-bold text-amber-400"
            >
              {lineup.formation}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5" dir="ltr">
            {FORMATION_LIST.map((fm) => {
              const active = lineup.formation === fm;
              return (
                <button
                  key={fm}
                  type="button"
                  onClick={() => handleSelectFormation(fm)}
                  className={`min-h-[38px] rounded-xl border font-mono-tabular font-bold text-xs transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {fm}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Font Selector */}
        <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
          <span className="font-display font-bold text-xs text-zinc-200 flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5 text-amber-400" />
            <span>{tr('اختيار نوع الخط', 'Style de police')}</span>
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {LINEUP_FONTS.map((font) => {
              const active = lineup.fontFamily === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => updateLineup({ fontFamily: font.id as LineupFontId })}
                  style={{ fontFamily: font.cssFamily }}
                  className={`min-h-[40px] px-2 rounded-xl border text-xs font-bold transition-colors truncate ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  {isFr ? font.nameFr : font.nameAr}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Pitch Theme OR 3D Pitch Kit Swatches */}
        {is3dPitchTemplate ? (
          <div className="space-y-2.5 pt-2 border-t border-zinc-800/80">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-[11px] text-zinc-300 shrink-0">
                {tr('لون القميص', 'Maillot')}
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {['#D6151C', '#FFFFFF', '#1D4ED8', '#16A34A', '#FACC15', '#111827'].map(
                  (hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateLineup({ jerseyColor: hex })}
                      aria-label={hex}
                      className={`w-6 h-6 rounded-full border-2 shrink-0 ${
                        lineup.jerseyColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-yellow-400 scale-110'
                          : 'border-white/25'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  )
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
            <span className="font-display font-bold text-xs text-zinc-200">
              {tr('لون الملعب', 'Thème du terrain')}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {PITCH_THEME_LIST.map((theme) => {
                const active = lineup.pitchTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() =>
                      updateLineup({ pitchTheme: theme.id as LineupPitchThemeId })
                    }
                    className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-display font-bold flex items-center gap-2 transition-colors ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: theme.swatch }}
                    />
                    <span className="truncate">
                      {isFr ? theme.labelFr : theme.labelAr}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Jump to Full Players & Photos Editor */}
        {onOpenFullEditor && (
          <button
            type="button"
            onClick={onOpenFullEditor}
            className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 font-display font-extrabold text-xs flex items-center justify-center gap-2 transition-all"
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>
              {tr(
                'تعديل أسماء وصور اللاعبين (11 لاعبًا)',
                'Modifier les 11 joueurs et photos'
              )}
            </span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Sub-Section Switcher inside Lineup Editor */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
        {(
          [
            { id: 'players', label: tr('اللاعبون (11)', 'Joueurs (11)') },
            { id: 'tactics', label: tr('الخطة والخط', 'Tactique & Police') },
            { id: 'info', label: tr('الفريق والعنوان', 'Équipe & Titre') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[40px] px-2 rounded-lg text-[11px] font-display font-bold transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: 11 PLAYERS EDITOR (Names, Photos, Numbers, Captain, X/Y fine-tune) */}
      {activeTab === 'players' && (
        <section className="space-y-2.5">
          {renderPreviousLineupStrip()}

          <div className="flex items-center justify-between gap-2 px-0.5">
            <div>
              <h3 className="font-display font-bold text-sm text-zinc-100">
                {tr('أسماء وصور اللاعبين', 'Noms & photos des joueurs')}
              </h3>
              <p className="font-body text-[11px] text-zinc-400">
                {teamSquad.length > 0
                  ? tr(
                      'بدّل أي لاعب من قائمة الفريق بضغطة، أو عدّل اسمه وصورته مباشرة.',
                      'Remplacez un joueur depuis l’effectif ou modifiez son nom/photo.'
                    )
                  : tr(
                      'اضغط على أي لاعب لتعديل اسمه أو جلب صورته أو رفعها من جهازك.',
                      'Touchez un joueur pour modifier son nom ou ajouter sa photo.'
                    )}
              </p>
            </div>
            <span
              dir="ltr"
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 font-mono-tabular text-xs font-bold text-amber-400 shrink-0"
            >
              {lineup.formation}
            </span>
          </div>

          {/* 1-Tap Batch Fetch Player Photos + Mode Switch */}
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/8 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={fetchingPhotos}
                onClick={() =>
                  void handleFetchAllPlayerPhotos(photosCount >= lineup.players.length)
                }
                className="flex-1 min-h-[40px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                {fetchingPhotos ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Sparkles className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {fetchingPhotos
                    ? tr('جارٍ جلب صور اللاعبين...', 'Chargement...')
                    : tr(
                        `جلب صور جميع اللاعبين (${photosCount}/11)`,
                        `Auto-photos joueurs (${photosCount}/11)`
                      )}
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleRatings}
                className={`min-h-[40px] px-2.5 rounded-xl border text-[11px] font-display font-bold shrink-0 inline-flex items-center gap-1 transition-colors ${
                  isShowingRatings
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-300'
                }`}
              >
                <Star className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isShowingRatings
                    ? tr('التنقيط ✓', 'Notes ✓')
                    : tr('تفعيل التنقيط', 'Notes')}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  updateLineup({
                    playerDisplayMode: isShowingPhotos ? 'jerseys' : 'photos',
                  })
                }
                className="min-h-[40px] px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-200 font-display font-bold text-[11px] shrink-0"
              >
                {isShowingPhotos
                  ? tr('قمصان', 'Maillots')
                  : tr('الصور', 'Photos')}
              </button>
            </div>

            {/* 1-Tap Fetch Real Player Ratings from 365Scores inside Full Players Tab */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={fetchingRatings}
                onClick={() => void handleFetchRatingsFrom365(false)}
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-sky-400/50 bg-sky-500/18 hover:bg-sky-500/28 disabled:opacity-60 text-sky-100 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
              >
                {fetchingRatings ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
                )}
                <span>
                  {fetchingRatings
                    ? tr('جارٍ جلب التنقيط من 365Scores...', 'Chargement notes 365Scores...')
                    : tr('جلب تنقيط اللاعبين من 365Scores', 'Notes joueurs (365Scores)')}
                </span>
              </button>
              {averageRating && (
                <span
                  dir="ltr"
                  className="min-h-[38px] px-2.5 rounded-xl bg-zinc-900 border border-sky-400/40 font-mono-tabular text-xs font-black text-sky-200 inline-flex items-center shrink-0"
                >
                  ★ {averageRating}
                </span>
              )}
            </div>
            {ratingsNotice && (
              <p className="text-[10.5px] font-display font-bold text-emerald-300 leading-snug">
                ✓ {ratingsNotice}
              </p>
            )}
            {ratingsError && (
              <p className="text-[10.5px] font-body text-amber-300 leading-snug">
                {ratingsError}
              </p>
            )}
          </div>

          <div className="space-y-2">
            {lineup.players.map((player, index) => {
              const isExpanded = expandedSlotId === player.id;
              const coords = getSlotCoords(player, index, lineup.formation);
              const isGk = index === 0;
              const hasCustomPos =
                typeof player.x === 'number' || typeof player.y === 'number';

              return (
                <div
                  key={player.id}
                  className={`rounded-2xl border overflow-hidden transition-colors ${
                    isExpanded
                      ? 'border-emerald-500/60 bg-zinc-900/90'
                      : 'border-zinc-800/90 bg-zinc-900/55'
                  }`}
                >
                  {/* Row Header */}
                  <div className="flex items-center gap-2.5 p-2.5">
                    {/* Avatar preview */}
                    <button
                      type="button"
                      onClick={() => setPlayerPickerIndex(index)}
                      title={tr('تغيير صورة اللاعب', 'Changer la photo')}
                      className="relative w-11 h-11 rounded-full overflow-hidden border-2 shrink-0 flex items-center justify-center bg-zinc-950"
                      style={{
                        borderColor: player.photoUrl
                          ? '#34D399'
                          : isGk
                          ? lineup.gkJerseyColor
                          : lineup.jerseyColor,
                      }}
                    >
                      {player.photoUrl ? (
                        <img
                          src={player.photoUrl}
                          alt={player.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <span
                          className="font-mono-tabular font-black text-xs"
                          style={{
                            color: isGk ? lineup.gkJerseyColor : '#F4F4F5',
                          }}
                        >
                          {player.number || index + 1}
                        </span>
                      )}
                      {player.isCaptain && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 text-zinc-950 font-mono-tabular font-black text-[9px] flex items-center justify-center">
                          C
                        </span>
                      )}
                    </button>

                    {/* Direct Inline Name Input so editing names is ultra fast */}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          dir="ltr"
                          className={`text-[10px] font-mono-tabular font-bold px-1.5 py-0.5 rounded ${
                            isGk
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-zinc-800 text-zinc-300'
                          }`}
                        >
                          {player.positionCode}
                        </span>
                        <span
                          dir="ltr"
                          className="text-[10px] font-mono-tabular text-zinc-500"
                        >
                          #{player.number || '—'}
                        </span>
                        {player.photoUrl && (
                          <span className="text-[10px] font-display font-bold text-emerald-400">
                            {tr('صورة ✓', 'Photo ✓')}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={player.name}
                          onChange={(e) => updatePlayer(index, { name: e.target.value })}
                          placeholder={tr('اكتب اسم اللاعب...', 'Nom du joueur...')}
                          className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-display font-bold text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400"
                        />
                        {(() => {
                          const rBadge = getPlayerRatingBadgeStyle(
                            player.rating,
                            topRating
                          );
                          return (
                            <input
                              type="text"
                              dir="ltr"
                              inputMode="decimal"
                              value={player.rating ?? ''}
                              onChange={(e) =>
                                handleRatingChange(index, e.target.value)
                              }
                              title={tr('تنقيط اللاعب من 10', 'Note du joueur /10')}
                              placeholder={tr('تقييم', 'Note')}
                              style={
                                rBadge
                                  ? {
                                      backgroundColor: rBadge.bg,
                                      color: rBadge.text,
                                      borderColor: rBadge.border,
                                    }
                                  : undefined
                              }
                              className="w-[52px] h-9 px-1 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-mono-tabular font-black text-zinc-100 placeholder:text-zinc-500 placeholder:text-[10px] text-center focus:outline-none focus:border-sky-400 shrink-0"
                            />
                          );
                        })()}
                      </div>
                    </div>

                    {/* Quick Swap From Team Squad Button */}
                    {(teamSquad.length > 0 || lineup.teamId) && (
                      <button
                        type="button"
                        onClick={() => handleOpenSquadPicker(index)}
                        title={tr(
                          'تبديل من قائمة الفريق',
                          "Choisir depuis l'effectif"
                        )}
                        aria-label={tr(
                          'تبديل من قائمة الفريق',
                          "Choisir depuis l'effectif"
                        )}
                        className="min-w-[40px] min-h-[40px] rounded-xl border border-emerald-500/45 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20 flex items-center justify-center shrink-0 active:scale-95 transition-all"
                      >
                        <ArrowLeftRight className="w-4 h-4" />
                      </button>
                    )}

                    {/* Quick Expand / Photo actions toggle */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSlotId(isExpanded ? null : player.id)
                      }
                      aria-label={tr('خيارات اللاعب', 'Options du joueur')}
                      className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-950 flex items-center justify-center text-zinc-300 hover:text-white shrink-0"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {/* Expanded Player Controls */}
                  {isExpanded && (
                    <div className="px-3 pb-3 pt-2 border-t border-zinc-800/80 space-y-3 bg-zinc-950/50">
                      {/* Select From Current Team Squad */}
                      {(teamSquad.length > 0 || lineup.teamId) && (
                        <button
                          type="button"
                          onClick={() => handleOpenSquadPicker(index)}
                          className="w-full min-h-[42px] px-3 rounded-xl border border-emerald-500/45 bg-emerald-500/15 text-emerald-200 font-display font-bold text-xs inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
                        >
                          <Users className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span>
                            {teamSquad.length > 0
                              ? tr(
                                  `اختيار لاعب من قائمة الفريق (${teamSquad.length})`,
                                  `Choisir depuis l'effectif (${teamSquad.length})`
                                )
                              : tr(
                                  'جلب واختيار من قائمة الفريق',
                                  "Charger l'effectif du club"
                                )}
                          </span>
                        </button>
                      )}

                      {/* Photo Action Buttons */}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPlayerPickerIndex(index)}
                          className="flex-1 min-h-[42px] px-3 rounded-xl border border-cyan-500/40 bg-cyan-500/12 text-cyan-300 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
                        >
                          <UserSearch className="w-4 h-4 shrink-0" />
                          <span>
                            {player.photoUrl
                              ? tr('تغيير من المكتبة', 'Changer (Média)')
                              : tr('جلب صورة لاعب', 'Chercher photo')}
                          </span>
                        </button>

                        <label className="min-h-[42px] px-3 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-100 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform shrink-0">
                          <ImagePlus className="w-4 h-4 text-amber-400 shrink-0" />
                          <span>{tr('رفع', 'Importer')}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              handleUploadPlayerPhoto(index, e.target.files?.[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        {player.photoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              updatePlayer(index, { photoUrl: undefined })
                            }
                            aria-label={tr('حذف الصورة', 'Supprimer photo')}
                            className="min-w-[42px] min-h-[42px] rounded-xl border border-red-900/60 bg-red-950/30 text-red-400 flex items-center justify-center shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Number + Position + Captain */}
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">
                            {tr('رقم القميص', 'Numéro')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={3}
                            value={player.number}
                            onChange={(e) =>
                              updatePlayer(index, { number: e.target.value })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono-tabular font-bold text-zinc-100 text-center focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">
                            {tr('المركز', 'Poste')}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            maxLength={5}
                            value={player.positionCode}
                            onChange={(e) =>
                              updatePlayer(index, {
                                positionCode: e.target.value.toUpperCase(),
                              })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-mono-tabular font-bold text-zinc-100 text-center focus:outline-none focus:border-amber-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] text-zinc-400 mb-1">
                            {tr('القيادة', 'Capitaine')}
                          </label>
                          <button
                            type="button"
                            onClick={() => setCaptain(index)}
                            className={`w-full min-h-[40px] rounded-xl border text-xs font-display font-bold transition-colors ${
                              player.isCaptain
                                ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                            }`}
                          >
                            {player.isCaptain
                              ? tr('القائد (C)', 'Cap. (C)')
                              : tr('تعيين قائد', 'Définir (C)')}
                          </button>
                        </div>
                      </div>

                      {/* Manual X / Y Pitch Position Fine-Tuning */}
                      <div className="p-2.5 rounded-xl bg-zinc-900/80 border border-zinc-800/90 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10.5px] font-display font-bold text-zinc-300 inline-flex items-center gap-1">
                            <Sliders className="w-3 h-3 text-emerald-400" />
                            <span>
                              {tr('تحريك اللاعب على الملعب', 'Position sur le terrain')}
                            </span>
                          </span>
                          {hasCustomPos && (
                            <button
                              type="button"
                              onClick={() =>
                                updatePlayer(index, { x: undefined, y: undefined })
                              }
                              className="inline-flex items-center gap-1 text-[10px] text-amber-300 hover:text-amber-200"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{tr('تلقائي', 'Auto')}</span>
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-display font-bold text-zinc-400 shrink-0">
                              {tr('يمين/يسار', 'X')}
                            </span>
                            <input
                              type="range"
                              min={10}
                              max={90}
                              step={1}
                              value={Math.round(coords.x)}
                              onChange={(e) =>
                                updatePlayer(index, { x: Number(e.target.value) })
                              }
                              className="flex-1 accent-emerald-400 cursor-pointer"
                            />
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-display font-bold text-zinc-400 shrink-0">
                              {tr('أعلى/أسفل', 'Y')}
                            </span>
                            <input
                              type="range"
                              min={10}
                              max={92}
                              step={1}
                              value={Math.round(coords.y)}
                              onChange={(e) =>
                                updatePlayer(index, { y: Number(e.target.value) })
                              }
                              className="flex-1 accent-emerald-400 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: FORMATION, FONT & PITCH VISUALS */}
      {activeTab === 'tactics' && (
        <div className="space-y-4">
          {/* Formation Grid */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-xs text-zinc-100">
                {tr('اختيار الخطة التكتيكية', 'Choisir la formation')}
              </h3>
              <span
                dir="ltr"
                className="font-mono-tabular text-xs font-bold text-amber-400"
              >
                {lineup.formation}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2" dir="ltr">
              {FORMATION_LIST.map((fm) => {
                const active = lineup.formation === fm;
                return (
                  <button
                    key={fm}
                    type="button"
                    onClick={() => handleSelectFormation(fm)}
                    className={`min-h-[44px] rounded-xl border font-mono-tabular font-extrabold text-xs transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {fm}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Arabic Font Family Selector */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
            <h3 className="font-display font-bold text-xs text-zinc-100 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-amber-400" />
              <span>{tr('اختيار نوع الخط', 'Choisir la police de texte')}</span>
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {LINEUP_FONTS.map((font) => {
                const active = lineup.fontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    onClick={() =>
                      updateLineup({ fontFamily: font.id as LineupFontId })
                    }
                    className={`min-h-[54px] px-3 py-2 rounded-xl border text-right transition-colors flex flex-col justify-center ${
                      active
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'
                    }`}
                  >
                    <span
                      style={{ fontFamily: font.cssFamily }}
                      className={`text-sm font-extrabold leading-tight ${
                        active ? 'text-amber-200' : 'text-zinc-100'
                      }`}
                    >
                      {isFr ? font.nameFr : font.sampleAr}
                    </span>
                    <span className="text-[10px] text-zinc-400 mt-0.5">
                      {isFr ? font.nameFr : font.nameAr}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Pitch Theme & Jersey Colors */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-3">
            <h3 className="font-display font-bold text-xs text-zinc-100">
              {tr('مظهر الملعب وألوان القمصان', 'Style du terrain & maillots')}
            </h3>

            {/* Player Display Mode (Photos vs Jerseys) for BOTH Lineup Templates */}
            <div className="space-y-2">
              <label className="block text-[11px] text-zinc-400">
                {tr('طريقة عرض اللاعبين على الملعب', 'Affichage des joueurs')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleSwitchToPhotosMode}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-display font-bold transition-colors ${
                    isShowingPhotos
                      ? 'border-cyan-400 bg-cyan-500/18 text-cyan-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  {tr(`صور اللاعبين (${photosCount}/11)`, `Photos (${photosCount}/11)`)}
                </button>
                <button
                  type="button"
                  onClick={() => updateLineup({ playerDisplayMode: 'jerseys' })}
                  className={`min-h-[42px] px-3 rounded-xl border text-xs font-display font-bold transition-colors ${
                    !isShowingPhotos
                      ? 'border-yellow-400 bg-yellow-400/15 text-yellow-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                  }`}
                >
                  {tr('قمصان واقعية (3D)', 'Maillots 3D')}
                </button>
              </div>
            </div>

            {!is3dPitchTemplate && (
              <div className="grid grid-cols-2 gap-2">
                {PITCH_THEME_LIST.map((theme) => {
                  const active = lineup.pitchTheme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() =>
                        updateLineup({ pitchTheme: theme.id as LineupPitchThemeId })
                      }
                      className={`min-h-[44px] px-3 rounded-xl border text-xs font-display font-bold flex items-center gap-2 transition-colors ${
                        active
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                        style={{ backgroundColor: theme.swatch }}
                      />
                      <span className="truncate">
                        {isFr ? theme.labelFr : theme.labelAr}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Outfield Jersey Color */}
            <div className="space-y-1.5 pt-1">
              <label className="block text-[11px] text-zinc-400">
                {tr(
                  'لون قميص اللاعبين',
                  'Couleur du maillot'
                )}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {JERSEY_COLOR_PRESETS.map((hex) => {
                  const active = lineup.jerseyColor.toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateLineup({ jerseyColor: hex })}
                      aria-label={hex}
                      className={`w-8 h-8 rounded-full border-2 transition-transform ${
                        active
                          ? 'border-amber-400 scale-110'
                          : 'border-white/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
                <label className="w-8 h-8 rounded-full border border-zinc-700 bg-zinc-950 flex items-center justify-center cursor-pointer overflow-hidden">
                  <input
                    type="color"
                    value={lineup.jerseyColor}
                    onChange={(e) => updateLineup({ jerseyColor: e.target.value })}
                    className="w-10 h-10 border-0 p-0 cursor-pointer bg-transparent"
                  />
                </label>
              </div>
            </div>

            {/* Collar & Sleeve Trim Color (for 3D Pitch templates) */}
            {is3dPitchTemplate && (
              <div className="space-y-1.5 pt-1">
                <label className="block text-[11px] text-zinc-400">
                  {tr('لون الياقة وحواف الأكمام', 'Couleur col & bordures')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {['#0A6E38', '#FFFFFF', '#FACC15', '#1E3A8A', '#111827', '#DC2626'].map(
                    (hex) => {
                      const active =
                        (lineup.jerseyTrimColor || '#0A6E38').toLowerCase() ===
                        hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => updateLineup({ jerseyTrimColor: hex })}
                          aria-label={hex}
                          className={`w-7 h-7 rounded-full border-2 transition-transform ${
                            active
                              ? 'border-yellow-400 scale-110'
                              : 'border-white/25 hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    }
                  )}
                </div>
              </div>
            )}

            {/* GK Jersey Color */}
            <div className="space-y-1.5 pt-1">
              <label className="block text-[11px] text-zinc-400">
                {tr('لون قميص الحارس (GK)', 'Couleur du gardien (GK)')}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {['#0B63F6', '#FACC15', '#22C55E', '#38BDF8', '#F97316', '#A855F7', '#18181B'].map(
                  (hex) => {
                    const active =
                      lineup.gkJerseyColor.toLowerCase() === hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => updateLineup({ gkJerseyColor: hex })}
                        aria-label={hex}
                        className={`w-8 h-8 rounded-full border-2 transition-transform ${
                          active
                            ? 'border-white scale-110'
                            : 'border-white/25 hover:scale-105'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    );
                  }
                )}
              </div>
            </div>

            {/* Display Toggles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => updateLineup({ showNumbers: !lineup.showNumbers })}
                className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                  lineup.showNumbers
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                {tr('الأرقام', 'Numéros')}
              </button>
              <button
                type="button"
                onClick={handleToggleRatings}
                className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold inline-flex items-center justify-center gap-1 transition-colors ${
                  isShowingRatings
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                <Star className="w-3 h-3 shrink-0" />
                <span>{tr('التنقيط', 'Notes')}</span>
              </button>
              <button
                type="button"
                onClick={() => updateLineup({ showPositions: !lineup.showPositions })}
                className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                  lineup.showPositions
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                {tr('المراكز', 'Postes')}
              </button>
              <button
                type="button"
                onClick={() => updateLineup({ showCoach: !lineup.showCoach })}
                className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                  lineup.showCoach
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                {tr('المدرب', 'Coach')}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: TEAM, HEADER, LOGO, COACH */}
      {activeTab === 'info' && (
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-3">
          {/* Quick Pull from Selected Match if available */}
          {config.matches[0] && (
            <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/8 space-y-2">
              <span className="block text-[11px] font-display font-bold text-amber-200">
                {tr(
                  'تعبئة بيانات الفريق من المباراة المختارة:',
                  'Remplir depuis le match sélectionné :'
                )}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => loadFromSelectedMatch('home')}
                  className="min-h-[38px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-display font-bold text-zinc-100 truncate hover:border-amber-400"
                >
                  {config.matches[0].homeTeam}
                </button>
                <button
                  type="button"
                  onClick={() => loadFromSelectedMatch('away')}
                  className="min-h-[38px] px-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-display font-bold text-zinc-100 truncate hover:border-amber-400"
                >
                  {config.matches[0].awayTeam}
                </button>
              </div>
            </div>
          )}

          {/* Headline Presets + Input */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-zinc-400">
              {tr('العنوان الرئيسي', 'Titre principal')}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                {
                  label: tr('التشكيلة المتوقعة', 'COMPOSITION PROBABLE'),
                  official: false,
                },
                {
                  label: tr('التشكيلة الرسمية', 'COMPOSITION OFFICIELLE'),
                  official: true,
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    updateLineup({
                      headline: preset.label,
                      isOfficial: preset.official,
                    })
                  }
                  className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                    lineup.headline === preset.label
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={lineup.headline}
              onChange={(e) => {
                const val = e.target.value;
                const upper = val.toUpperCase();
                const inferredOfficial =
                  val.includes('الرسمية') ||
                  upper.includes('OFFICIELLE') ||
                  upper.includes('OFFICIAL')
                    ? true
                    : val.includes('المتوقعة') ||
                      upper.includes('PROBABLE') ||
                      upper.includes('POSSIBLE')
                    ? false
                    : lineup.isOfficial;
                updateLineup({
                  headline: val,
                  isOfficial: inferredOfficial,
                });
              }}
              className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-display font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Team Name & Team Logo */}
          <div className="space-y-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {tr('اسم الفريق / المنتخب', "Nom de l'équipe")}
              </label>
              <input
                type="text"
                value={lineup.teamName}
                onChange={(e) => updateLineup({ teamName: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-display font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center gap-2">
              {lineup.teamLogo && (
                <img
                  src={lineup.teamLogo}
                  alt={lineup.teamName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 object-contain p-1 shrink-0"
                />
              )}
              <button
                type="button"
                onClick={() => setLogoPickerOpen('team')}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-display font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>
                  {lineup.teamLogo
                    ? tr('تغيير شعار الفريق', 'Changer le logo')
                    : tr('اختيار شعار الفريق PNG', 'Choisir logo PNG')}
                </span>
              </button>
              <label className="min-h-[42px] px-3 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 text-xs font-display font-bold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{tr('رفع', 'Importer')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadLogo('teamLogo', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {lineup.teamLogo && (
                <button
                  type="button"
                  onClick={() => updateLineup({ teamLogo: undefined })}
                  className="min-w-[40px] min-h-[42px] rounded-xl border border-red-900/60 bg-red-950/30 text-red-400 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Competition / Match Info & Coach */}
          <div className="grid grid-cols-1 gap-2.5 pt-1">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {tr('البطولة أو المنافسة', 'Compétition / Sous-titre')}
              </label>
              <input
                type="text"
                value={lineup.subHeadline}
                onChange={(e) => updateLineup({ subHeadline: e.target.value })}
                placeholder={tr('مثال: دوري أبطال أوروبا · ربع النهائي', 'Ex: Ligue des Champions')}
                className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('الفريق المنافس', 'Adversaire')}
                </label>
                <input
                  type="text"
                  value={lineup.opponentName || ''}
                  onChange={(e) => updateLineup({ opponentName: e.target.value })}
                  placeholder={tr('مثال: النيجر', 'Ex: Niger')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('توقيت المباراة', 'Horaire du match')}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={lineup.kickoffTime || ''}
                  onChange={(e) => updateLineup({ kickoffTime: e.target.value })}
                  placeholder="20:00"
                  className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono-tabular font-bold text-center text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Opponent Flag / Logo Picker */}
            <div className="flex items-center gap-2">
              {lineup.opponentLogo && (
                <img
                  src={lineup.opponentLogo}
                  alt={lineup.opponentName || ''}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 object-contain p-1 shrink-0"
                />
              )}
              <button
                type="button"
                onClick={() => setLogoPickerOpen('opponent')}
                className="flex-1 min-h-[42px] px-3 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-300 text-xs font-display font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Shield className="w-4 h-4 shrink-0" />
                <span>
                  {lineup.opponentLogo
                    ? tr('تغيير شعار / علم المنافس', "Changer logo adversaire")
                    : tr('اختيار شعار / علم المنافس PNG', "Choisir logo adversaire")}
                </span>
              </button>
              <label className="min-h-[42px] px-3 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 text-xs font-display font-bold inline-flex items-center justify-center gap-1 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{tr('رفع', 'Importer')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadLogo('opponentLogo', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {lineup.opponentLogo && (
                <button
                  type="button"
                  onClick={() => updateLineup({ opponentLogo: undefined })}
                  className="min-w-[40px] min-h-[42px] rounded-xl border border-red-900/60 bg-red-950/30 text-red-400 flex items-center justify-center shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('اسم المدرب', 'Entraîneur')}
                </label>
                <input
                  type="text"
                  value={lineup.coachName}
                  onChange={(e) => updateLineup({ coachName: e.target.value })}
                  placeholder={tr('مثال: وليد الركراكي', 'Ex: Walid Regragui')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('التاريخ أو الملعب (اختياري)', 'Date / Stade')}
                </label>
                <input
                  type="text"
                  value={lineup.matchMeta || ''}
                  onChange={(e) => updateLineup({ matchMeta: e.target.value })}
                  placeholder={tr('مثال: اليوم · 20:00', 'Ex: 20:00 GMT')}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {tr('حساب الصفحة (@ اختياري)', 'Compte social (@ optionnel)')}
              </label>
              <input
                type="text"
                dir="ltr"
                value={config.socialHandle}
                onChange={(e) =>
                  onChange({ ...config, socialHandle: e.target.value })
                }
                placeholder="your_page"
                className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs font-mono-tabular text-zinc-100 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        </section>
      )}

      {/* Player Photo Picker Modal */}
      <PlayerPhotoPickerModal
        open={playerPickerIndex !== null}
        title={
          playerPickerIndex !== null
            ? `${tr('اختر صورة اللاعب:', 'Photo du joueur :')} ${
                lineup.players[playerPickerIndex]?.name ||
                lineup.players[playerPickerIndex]?.positionCode
              }`
            : undefined
        }
        homeTeamName={lineup.teamName}
        homeTeamNameEn={lineup.teamNameEn}
        homeTeamId={lineup.teamId}
        onClose={() => setPlayerPickerIndex(null)}
        onSelect={(proxiedPhotoUrl, pickedPlayer) => {
          if (playerPickerIndex === null) return;
          const current = lineup.players[playerPickerIndex];
          const pickedName = isFr
            ? pickedPlayer.name
            : pickedPlayer.nameAr || pickedPlayer.name;
          updatePlayer(playerPickerIndex, {
            photoUrl: proxiedPhotoUrl,
            ...(current && !current.name.trim() && pickedName
              ? { name: pickedName }
              : {}),
            ...(current && !current.number.trim() && pickedPlayer.number
              ? { number: pickedPlayer.number }
              : {}),
          });
        }}
      />

      {/* Team Logo Picker Modal */}
      <FootballLogosPickerModal
        open={Boolean(logoPickerOpen)}
        title={
          logoPickerOpen === 'opponent'
            ? tr('اختيار شعار المنافس', "Logo de l'adversaire")
            : tr('اختيار شعار الفريق', "Logo de l'équipe")
        }
        initialType="clubs"
        initialQuery={
          logoPickerOpen === 'opponent'
            ? lineup.opponentName || ''
            : lineup.teamNameEn || lineup.teamName || ''
        }
        onClose={() => setLogoPickerOpen(false)}
        onSelect={(proxiedUrl) => {
          if (logoPickerOpen === 'opponent') {
            updateLineup({ opponentLogo: proxiedUrl });
          } else {
            updateLineup({ teamLogo: proxiedUrl });
          }
        }}
      />

      {/* Team Squad Picker Modal (قائمة الفريق) */}
      {squadPickerIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSquadPickerIndex(null)}
        >
          <div
            className="w-full sm:max-w-[420px] max-h-[84dvh] rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-[#0D0F14] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-display font-extrabold text-sm text-zinc-100 truncate">
                  {tr('قائمة الفريق', "Effectif de l'équipe")}
                  {lineup.teamName ? ` — ${lineup.teamName}` : ''}
                </h3>
                <p className="font-body text-[11px] text-zinc-400 truncate">
                  {tr('تبديل المركز:', 'Remplacer le poste :')}{' '}
                  <span dir="ltr" className="font-mono-tabular font-bold text-amber-400">
                    {lineup.players[squadPickerIndex]?.positionCode}
                  </span>{' '}
                  · {lineup.players[squadPickerIndex]?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSquadPickerIndex(null)}
                aria-label={tr('إغلاق', 'Fermer')}
                className="min-w-[40px] min-h-[40px] rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search + Position Filter Tabs */}
            <div className="px-3.5 py-2.5 border-b border-zinc-800/80 space-y-2 bg-zinc-950/60">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
                <input
                  type="text"
                  value={squadSearch}
                  onChange={(e) => setSquadSearch(e.target.value)}
                  placeholder={tr(
                    'ابحث باسم اللاعب أو رقم القميص...',
                    'Rechercher par nom ou numéro...'
                  )}
                  className="w-full min-h-[40px] pr-9 pl-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'all', label: tr('الكل', 'Tous') },
                    { id: 'gk', label: tr('حراس', 'GK') },
                    { id: 'def', label: tr('دفاع', 'DEF') },
                    { id: 'mid', label: tr('وسط', 'MIL') },
                    { id: 'fwd', label: tr('هجوم', 'ATT') },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSquadPosFilter(tab.id)}
                    className={`min-h-[34px] rounded-lg text-[11px] font-display font-bold transition-colors ${
                      squadPosFilter === tab.id
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-zinc-900 text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Squad List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {isBusyLoading && teamSquad.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-zinc-400">
                  <Loader2 className="w-6 h-6 text-emerald-400 animate-spin" />
                  <span className="font-display font-bold text-xs">
                    {tr('جارٍ جلب قائمة الفريق...', "Chargement de l'effectif...")}
                  </span>
                </div>
              ) : filteredSquad.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="font-display font-bold text-xs text-zinc-400">
                    {teamSquad.length === 0
                      ? tr(
                          'لا توجد قائمة لاعبين متاحة لهذا الفريق حالياً.',
                          'Aucun effectif disponible pour cette équipe.'
                        )
                      : tr(
                          'لا يوجد لاعب مطابق للبحث أو الفلتر المختار.',
                          'Aucun joueur trouvé.'
                        )}
                  </p>
                  {squadPosFilter !== 'all' && teamSquad.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSquadPosFilter('all')}
                      className="px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-display font-bold text-emerald-300"
                    >
                      {tr('عرض كل اللاعبين', 'Afficher tout l’effectif')}
                    </button>
                  )}
                </div>
              ) : (
                filteredSquad.map((sp) => {
                  const spKey = normalizePlayerCompareKey(sp.name);
                  const starterIdx = lineup.players.findIndex(
                    (p) =>
                      (sp.id && p.id && String(p.id) === String(sp.id)) ||
                      (spKey && normalizePlayerCompareKey(p.name) === spKey)
                  );
                  const isCurrentSlot = starterIdx === squadPickerIndex;
                  const isInStarting = starterIdx >= 0;
                  const photoSrc = proxyLineupPhoto(sp.photo);

                  return (
                    <button
                      key={`${sp.id}-${sp.name}-${sp.number}`}
                      type="button"
                      onClick={() => handlePickSquadPlayer(sp)}
                      className={`w-full min-h-[54px] px-3 py-2 rounded-2xl border flex items-center gap-3 text-right transition-all active:scale-[0.99] ${
                        isCurrentSlot
                          ? 'border-emerald-400 bg-emerald-500/15'
                          : isInStarting
                          ? 'border-amber-500/35 bg-amber-500/8 hover:border-amber-400/60'
                          : 'border-zinc-800/90 bg-zinc-900/70 hover:border-emerald-500/50'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden border border-zinc-700 bg-zinc-950 flex items-center justify-center shrink-0">
                        {photoSrc ? (
                          <img
                            src={photoSrc}
                            alt={sp.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <span
                            dir="ltr"
                            className="font-mono-tabular font-black text-xs text-zinc-300"
                          >
                            {sp.number || '—'}
                          </span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold text-xs text-zinc-100 truncate">
                          {sp.name}
                        </p>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {sp.positionAr && (
                            <span className="text-[10px] font-body text-zinc-400">
                              {sp.positionAr}
                            </span>
                          )}
                          {sp.number && (
                            <span
                              dir="ltr"
                              className="text-[10px] font-mono-tabular font-bold text-zinc-500"
                            >
                              #{sp.number}
                            </span>
                          )}
                        </div>
                      </div>

                      {isCurrentSlot ? (
                        <span className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-display font-bold inline-flex items-center gap-1 shrink-0">
                          <Check className="w-3 h-3" />
                          <span>{tr('الحالي', 'Actuel')}</span>
                        </span>
                      ) : isInStarting ? (
                        <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 text-[10px] font-display font-bold shrink-0">
                          {tr('أساسي · تبديل', 'Titulaire · Échanger')}
                        </span>
                      ) : (
                        <span className="px-2 py-1 rounded-lg bg-zinc-800 text-zinc-300 text-[10px] font-display font-bold shrink-0">
                          {tr('اختيار', 'Choisir')}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
