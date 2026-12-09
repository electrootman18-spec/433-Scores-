import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Eraser,
  Flag,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  GoalApiLeague,
  KnockoutBracketConfig,
  KnockoutBracketMode,
  KnockoutRoundKey,
  KnockoutTeamSlot,
  PosterConfig,
} from '../types/poster';
import {
  advanceKnockoutSlot,
  buildFlagProxyUrl,
  createDefaultKnockoutBracket,
  NATIONAL_FLAG_OPTIONS,
  populateKnockoutBracketFromMatches,
  resolveKnockoutBracket,
} from '../data/knockoutBracketDefaults';
import { pickLocalizedText, useLanguage } from '../i18n';
import { FootballLogosPickerModal } from './FootballLogosPickerModal';
import { normalizeUploadedLogoDataUrl } from '../utils/logoNormalizer';

let cachedLeaguesList: GoalApiLeague[] | null = null;

function scoreTournamentForKnockout(l: GoalApiLeague): number {
  const txt = `${l.name || ''} ${l.nameEn || ''} ${l.country || ''} ${l.countryEn || ''}`.toLowerCase();
  if (/u-?17\s*world\s*cup|كأس\s*العالم\s*تحت\s*17/.test(txt)) return 1;
  if (/world\s*cup|كأس\s*العالم/.test(txt)) return 2;
  if (/uefa\s*champions\s*league|دوري\s*أبطال\s*أوروبا/.test(txt)) return 3;
  if (/africa\s*cup|afcon|أمم\s*إفريقيا|كأس\s*إفريقيا/.test(txt)) return 4;
  if (/euro\b|يورو|أمم\s*أوروبا/.test(txt)) return 5;
  if (/copa\s*am[eé]rica|كوبا\s*أمريكا/.test(txt)) return 6;
  if (/asian\s*cup|كأس\s*آسيا/.test(txt)) return 7;
  if (/arab\s*cup|كأس\s*العرب/.test(txt)) return 8;
  if (/europa\s*league|الدوري\s*الأوروبي|conference\s*league/.test(txt)) return 9;
  if (/champions\s*league|دوري\s*أبطال|libertadores|كأس|cup|coupe|copa|pokal/.test(txt)) return 12;
  if (/world|international|دولي|أوروبا|إفريقيا|آسيا/.test(txt)) return 18;
  return 50;
}

interface KnockoutBracketEditorProps {
  config: PosterConfig;
  onChange: (next: PosterConfig) => void;
  onGoToMatches?: () => void;
  compact?: boolean;
  onOpenFullEditor?: () => void;
  loadingTournament?: boolean;
  tournamentError?: string | null;
  onSyncFromTournament?: (leagueId: string, refresh?: boolean) => Promise<void> | void;
}

export const KnockoutBracketEditor: React.FC<KnockoutBracketEditorProps> = ({
  config,
  onChange,
  onGoToMatches,
  compact = false,
  onOpenFullEditor,
  loadingTournament = false,
  tournamentError = null,
  onSyncFromTournament,
}) => {
  const { lang, tr } = useLanguage();
  const bracket = useMemo(
    () => resolveKnockoutBracket(config.knockoutBracket, lang),
    [config.knockoutBracket, lang]
  );

  const [activeRound, setActiveRound] = useState<KnockoutRoundKey>(
    bracket.mode === '32' ? 'r32' : 'r16'
  );
  const [editingSlot, setEditingSlot] = useState<{
    round: KnockoutRoundKey;
    index: number;
  } | null>(null);
  const [flagSearch, setFlagSearch] = useState('');
  const [clubLogoPickerOpen, setClubLogoPickerOpen] = useState(false);

  // Tournament picker state for automatic calculation from any competition
  const [tournamentPickerOpen, setTournamentPickerOpen] = useState(false);
  const [leaguesList, setLeaguesList] = useState<GoalApiLeague[]>(
    () => cachedLeaguesList || []
  );
  const [leaguesLoading, setLeaguesLoading] = useState(false);
  const [leagueSearch, setLeagueSearch] = useState('');

  useEffect(() => {
    if (!tournamentPickerOpen || cachedLeaguesList) return;
    let active = true;
    setLeaguesLoading(true);
    fetch('/api/goalapi/leagues')
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        const arr: GoalApiLeague[] = Array.isArray(json?.leagues)
          ? json.leagues
          : [];
        const sorted = [...arr].sort((a, b) => {
          const sa = scoreTournamentForKnockout(a);
          const sb = scoreTournamentForKnockout(b);
          if (sa !== sb) return sa - sb;
          return (a.name || '').localeCompare(b.name || '');
        });
        cachedLeaguesList = sorted;
        setLeaguesList(sorted);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLeaguesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tournamentPickerOpen]);

  const filteredLeagues = useMemo(() => {
    const q = leagueSearch.trim().toLowerCase();
    const list = leaguesList;
    if (!q) return list.slice(0, 60);
    return list
      .filter((l) => {
        const hay = `${l.name || ''} ${l.nameEn || ''} ${l.country || ''} ${l.countryEn || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 60);
  }, [leaguesList, leagueSearch]);

  const linkedLeagueId =
    bracket.sourceLeagueId ||
    config.leagueId ||
    config.matches[0]?.leagueId ||
    '';
  const linkedLeagueName =
    bracket.sourceLeagueName ||
    (linkedLeagueId ? config.tournamentTitle : '') ||
    '';

  const updateBracket = (patch: Partial<KnockoutBracketConfig>) => {
    onChange({
      ...config,
      knockoutBracket: {
        ...bracket,
        ...patch,
      },
    });
  };

  const setSlotValue = (
    round: KnockoutRoundKey,
    index: number,
    slot: KnockoutTeamSlot | null
  ) => {
    const nextArr = [...bracket[round]];
    nextArr[index] = slot;
    updateBracket({ [round]: nextArr } as Partial<KnockoutBracketConfig>);
  };

  const handleSwitchMode = (mode: KnockoutBracketMode) => {
    if (mode === bracket.mode) return;
    const fresh = createDefaultKnockoutBracket(mode, lang);
    onChange({
      ...config,
      knockoutBracket: {
        ...fresh,
        finalTitle: bracket.finalTitle,
        thirdPlaceTitle: bracket.thirdPlaceTitle,
        showThirdPlace: bracket.showThirdPlace,
        showTrophy: bracket.showTrophy,
        customTrophyUrl: bracket.customTrophyUrl,
      },
    });
    setActiveRound(mode === '32' ? 'r32' : 'r16');
  };

  const handleFillFromSelectedMatches = () => {
    const filled = populateKnockoutBracketFromMatches(
      config.matches,
      bracket,
      lang
    );
    onChange({
      ...config,
      knockoutBracket: filled,
    });
    setActiveRound(filled.mode === '32' ? 'r32' : 'r16');
  };

  const handleClearAdvancedRounds = () => {
    if (bracket.mode === '32') {
      updateBracket({
        r16: Array(16).fill(null),
        qf: Array(8).fill(null),
        sf: Array(4).fill(null),
        final: Array(2).fill(null),
        thirdPlace: Array(2).fill(null),
      });
    } else {
      updateBracket({
        qf: Array(8).fill(null),
        sf: Array(4).fill(null),
        final: Array(2).fill(null),
        thirdPlace: Array(2).fill(null),
      });
    }
  };

  const handleUploadCustomTrophy = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const normalized = await normalizeUploadedLogoDataUrl(reader.result);
        updateBracket({ customTrophyUrl: normalized, showTrophy: true });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadSlotLogo = (file?: File) => {
    if (!file || !editingSlot) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const normalized = await normalizeUploadedLogoDataUrl(reader.result);
        const existing = bracket[editingSlot.round][editingSlot.index];
        setSlotValue(editingSlot.round, editingSlot.index, {
          name: existing?.name || tr('فريق مخصص', 'Équipe'),
          logoUrl: normalized,
          isRectFlag: false,
        });
        setEditingSlot(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const effectiveRound: KnockoutRoundKey =
    bracket.mode === '16' && activeRound === 'r32' ? 'r16' : activeRound;

  const roundTabs: Array<{ key: KnockoutRoundKey; label: string }> = [
    ...(bracket.mode === '32'
      ? [{ key: 'r32' as const, label: tr('دور الـ 32', '16es') }]
      : []),
    { key: 'r16', label: tr('دور الـ 16', '8es') },
    { key: 'qf', label: tr('ربع النهائي', 'Quarts') },
    { key: 'sf', label: tr('نصف النهائي', 'Demies') },
    { key: 'final', label: tr('النهائي', 'Finale') },
    ...(bracket.showThirdPlace
      ? [{ key: 'thirdPlace' as const, label: tr('المركز 3', '3e place') }]
      : []),
  ];

  const slotsForRound = bracket[effectiveRound];
  const pairCount = Math.floor(slotsForRound.length / 2);
  const canAdvance =
    effectiveRound !== 'final' && effectiveRound !== 'thirdPlace';

  const filteredFlags = useMemo(() => {
    const q = flagSearch.trim().toLowerCase();
    if (!q) return NATIONAL_FLAG_OPTIONS;
    return NATIONAL_FLAG_OPTIONS.filter(
      (n) =>
        n.nameAr.toLowerCase().includes(q) ||
        n.nameFr.toLowerCase().includes(q) ||
        n.nameEn.toLowerCase().includes(q) ||
        n.iso.toLowerCase().includes(q)
    );
  }, [flagSearch]);

  const renderTournamentPickerModal = () =>
    tournamentPickerOpen ? (
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4">
        <div className="w-full sm:max-w-[410px] max-h-[82dvh] rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-[#0D1016] flex flex-col overflow-hidden shadow-2xl">
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="font-display font-bold text-xs text-zinc-100 truncate">
                {tr('اختر البطولة للحساب التلقائي', 'Choisir la compétition')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setTournamentPickerOpen(false)}
              className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-400 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 border-b border-zinc-800/80">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={leagueSearch}
                onChange={(e) => setLeagueSearch(e.target.value)}
                placeholder={tr(
                  'ابحث عن بطولة (كأس العالم، تحت 17، أبطال أوروبا...)',
                  'Rechercher une compétition...'
                )}
                className="w-full h-10 ps-9 pe-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-500/70"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
            {leaguesLoading ? (
              <div className="py-8 flex flex-col items-center justify-center gap-2 text-zinc-400 text-xs">
                <RefreshCw className="w-5 h-5 animate-spin text-amber-400" />
                <span>{tr('جارٍ تحميل البطولات...', 'Chargement des compétitions...')}</span>
              </div>
            ) : filteredLeagues.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-500">
                {tr('لا توجد بطولات مطابقة للبحث', 'Aucune compétition trouvée')}
              </div>
            ) : (
              filteredLeagues.map((l) => {
                const displayName = pickLocalizedText(l.name, l.nameEn, lang);
                const displayCountry = pickLocalizedText(
                  l.country,
                  l.countryEn,
                  lang
                );
                const isSelected = l.id === linkedLeagueId;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setTournamentPickerOpen(false);
                      onSyncFromTournament?.(l.id, false);
                    }}
                    className={`w-full px-3 py-2.5 rounded-xl border flex items-center gap-2.5 text-start transition-colors active:scale-[0.99] ${
                      isSelected
                        ? 'border-amber-400/70 bg-amber-500/12'
                        : 'border-zinc-800/80 bg-zinc-900/70 hover:border-zinc-700'
                    }`}
                  >
                    {l.logo ? (
                      <img
                        src={`/api/image-proxy?url=${encodeURIComponent(l.logo)}&norm=none&w=72`}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-lg object-contain bg-white p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-zinc-800 flex items-center justify-center shrink-0">
                        <Trophy className="w-4 h-4 text-amber-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-display font-bold text-xs text-zinc-100 truncate">
                        {displayName}
                      </div>
                      {displayCountry && (
                        <div className="font-body text-[10px] text-zinc-400 truncate">
                          {displayCountry}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    ) : null;

  const autoStatusText =
    bracket.source === 'knockout_matches'
      ? tr(
          `محسوب تلقائياً من مباريات البطولة${
            bracket.knockoutMatchesCount ? ` (${bracket.knockoutMatchesCount} مباراة)` : ''
          }`,
          `Calculé automatiquement depuis les matchs${
            bracket.knockoutMatchesCount ? ` (${bracket.knockoutMatchesCount})` : ''
          }`
        )
      : bracket.source === 'projected_standings'
      ? tr(
          'محسوب تلقائياً من ترتيب المجموعات (قبل انطلاق الأدوار الإقصائية)',
          'Calculé automatiquement depuis le classement des groupes'
        )
      : '';

  if (compact) {
    return (
      <>
        <div className="w-full rounded-2xl border border-sky-500/35 bg-[#0F274F]/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sky-200 font-display font-bold text-xs min-w-0">
              <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">
                {linkedLeagueName
                  ? linkedLeagueName
                  : tr('تحكم شجرة خروج المغلوب', 'Contrôle du tableau final')}
              </span>
            </div>
            {onOpenFullEditor && (
              <button
                type="button"
                onClick={onOpenFullEditor}
                className="min-h-[30px] px-2.5 rounded-lg bg-amber-500 text-zinc-950 font-display font-bold text-[11px] shrink-0 active:scale-95 transition-transform"
              >
                {tr('تعديل الأدوار', 'Modifier')}
              </button>
            )}
          </div>

          {autoStatusText && (
            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-200 text-[10.5px] font-body flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-emerald-300 shrink-0" />
              <span className="truncate">{autoStatusText}</span>
            </div>
          )}

          {tournamentError && (
            <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-200 text-[10.5px] font-body flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              <span>{tournamentError}</span>
            </div>
          )}

          {/* Auto-calculate from Tournament Controls */}
          {onSyncFromTournament && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={loadingTournament}
                onClick={() => setTournamentPickerOpen(true)}
                className="flex-1 min-h-[36px] px-2.5 rounded-xl bg-sky-500/20 border border-sky-400/45 text-sky-100 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.99] disabled:opacity-50 transition-all"
              >
                {loadingTournament ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                )}
                <span>
                  {loadingTournament
                    ? tr('جارٍ الحساب التلقائي...', 'Calcul en cours...')
                    : tr('حساب تلقائي من البطولة', 'Calculer depuis la compétition')}
                </span>
              </button>

              {linkedLeagueId && (
                <button
                  type="button"
                  disabled={loadingTournament}
                  onClick={() => onSyncFromTournament(linkedLeagueId, true)}
                  title={tr('تحديث النتائج من البطولة الآن', 'Actualiser depuis la compétition')}
                  className="min-h-[36px] px-2.5 rounded-xl bg-zinc-900/80 border border-zinc-700 text-amber-300 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1 active:scale-95 disabled:opacity-50 transition-all shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingTournament ? 'animate-spin' : ''}`} />
                  <span>{tr('تحديث', 'Sync')}</span>
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            {(['32', '16'] as KnockoutBracketMode[]).map((m) => {
              const active = bracket.mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSwitchMode(m)}
                  className={`min-h-[34px] rounded-xl border text-[11px] font-display font-bold transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700/80 bg-zinc-900/75 text-zinc-300'
                  }`}
                >
                  {m === '32'
                    ? tr('دور الـ 32 (32 منتخب)', '32 équipes (1/16)')
                    : tr('دور الـ 16 (16 منتخب)', '16 équipes (1/8)')}
                </button>
              );
            })}
          </div>
        </div>
        {renderTournamentPickerModal()}
      </>
    );
  }

  return (
    <div className="space-y-4">
      {/* Automatic Tournament Sync Banner */}
      {onSyncFromTournament && (
        <section className="rounded-2xl border border-sky-500/40 bg-[#0F274F]/55 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-xs text-sky-100 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  {tr('الحساب التلقائي من البطولة', 'Calcul automatique de la compétition')}
                </span>
              </h3>
              <p className="font-body text-[10.5px] text-zinc-300/80 mt-0.5 truncate">
                {linkedLeagueName
                  ? `${linkedLeagueName}${autoStatusText ? ` · ${autoStatusText}` : ''}`
                  : tr(
                      'اختر أي بطولة ليتم حساب أدوار خروج المغلوب والمتأهلين تلقائياً.',
                      'Choisissez une compétition pour calculer le tableau automatiquement.'
                    )}
              </p>
            </div>
          </div>

          {tournamentError && (
            <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-200 text-[10.5px] font-body flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
              <span>{tournamentError}</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loadingTournament}
              onClick={() => setTournamentPickerOpen(true)}
              className="flex-1 min-h-[38px] px-3 rounded-xl bg-amber-500 text-zinc-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-50 transition-all"
            >
              {loadingTournament ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {loadingTournament
                  ? tr('جارٍ حساب الشجرة...', 'Calcul en cours...')
                  : tr('اختر بطولة للحساب التلقائي', 'Choisir une compétition')}
              </span>
            </button>
            {linkedLeagueId && (
              <button
                type="button"
                disabled={loadingTournament}
                onClick={() => onSyncFromTournament(linkedLeagueId, true)}
                className="min-h-[38px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-amber-300 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50 transition-all shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingTournament ? 'animate-spin' : ''}`} />
                <span>{tr('تحديث الآن', 'Actualiser')}</span>
              </button>
            )}
          </div>
        </section>
      )}
      {renderTournamentPickerModal()}
      {/* Header Card & Mode Switcher */}
      <section className="rounded-2xl border border-blue-500/35 bg-blue-500/10 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-bold text-sm text-zinc-100 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{tr('محرر شجرة خروج المغلوب', 'Éditeur Tableau Final')}</span>
            </h2>
            <p className="font-body text-[11px] text-zinc-400 mt-0.5">
              {tr(
                'غيّر المنتخبات أو الأندية واضغط تأهيل لبناء الطريق نحو النهائي.',
                'Modifiez les équipes et faites-les avancer jusqu’à la finale.'
              )}
            </p>
          </div>
          {onGoToMatches && (
            <button
              type="button"
              onClick={onGoToMatches}
              className="min-h-[38px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-[11px] font-display font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition-transform"
            >
              <CalendarDays className="w-3.5 h-3.5 text-amber-400" />
              <span>{tr('المباريات', 'Matchs')}</span>
            </button>
          )}
        </div>

        {/* 32 vs 16 Teams Mode */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
          <button
            type="button"
            onClick={() => handleSwitchMode('32')}
            className={`min-h-[38px] rounded-lg text-xs font-display font-bold transition-all ${
              bracket.mode === '32'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('32 فريق (دور الـ 32)', '32 équipes (16es)')}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('16')}
            className={`min-h-[38px] rounded-lg text-xs font-display font-bold transition-all ${
              bracket.mode === '16'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('16 فريق (دور الـ 16)', '16 équipes (8es)')}
          </button>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-1.5">
          {config.matches.length > 0 && (
            <button
              type="button"
              onClick={handleFillFromSelectedMatches}
              className="flex-1 min-h-[38px] px-2.5 rounded-xl bg-amber-500/20 border border-amber-500/50 text-amber-300 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {tr(
                  `ملء من المباريات (${config.matches.length})`,
                  `Importer matchs (${config.matches.length})`
                )}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClearAdvancedRounds}
            className="min-h-[38px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5 text-zinc-400" />
            <span>{tr('تفريغ الأدوار المتقدمة', 'Vider suite')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                knockoutBracket: createDefaultKnockoutBracket(bracket.mode, lang),
              })
            }
            className="min-h-[38px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
            <span>{tr('قالب كأس العالم', 'Défaut Mondial')}</span>
          </button>
        </div>
      </section>

      {/* Center Labels & Trophy Controls */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              {tr('عنوان النهائي', 'Titre Finale')}
            </label>
            <input
              type="text"
              value={bracket.finalTitle}
              onChange={(e) => updateBracket({ finalTitle: e.target.value })}
              placeholder="FINAL / النهائي"
              className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              {tr('عنوان المركز الثالث', 'Titre 3e place')}
            </label>
            <input
              type="text"
              value={bracket.thirdPlaceTitle}
              onChange={(e) =>
                updateBracket({ thirdPlaceTitle: e.target.value })
              }
              placeholder="THIRD PLACE PLAY-OFF"
              className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              updateBracket({ showThirdPlace: !bracket.showThirdPlace })
            }
            className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-display font-bold inline-flex items-center gap-1.5 transition-colors ${
              bracket.showThirdPlace
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            {bracket.showThirdPlace && <Check className="w-3.5 h-3.5" />}
            <span>{tr('مباراة المركز الثالث', 'Match 3e place')}</span>
          </button>

          <button
            type="button"
            onClick={() => updateBracket({ showTrophy: !bracket.showTrophy })}
            className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-display font-bold inline-flex items-center gap-1.5 transition-colors ${
              bracket.showTrophy
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            {bracket.showTrophy && <Check className="w-3.5 h-3.5" />}
            <span>{tr('إظهار الكأس', 'Afficher trophée')}</span>
          </button>

          <label className="min-h-[36px] px-3 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-200 text-[11px] font-display font-bold inline-flex items-center gap-1.5 cursor-pointer hover:border-amber-500/40">
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            <span>{tr('تغيير صورة الكأس', 'Changer trophée')}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleUploadCustomTrophy(e.target.files?.[0])}
            />
          </label>

          {bracket.customTrophyUrl && (
            <button
              type="button"
              onClick={() => updateBracket({ customTrophyUrl: undefined })}
              className="min-h-[36px] px-2.5 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-400 text-[11px] font-display font-bold"
            >
              {tr('الكأس الذهبية الافتراضية', 'Trophée or par défaut')}
            </button>
          )}
        </div>
      </section>

      {/* Round Selector Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {roundTabs.map((tab) => {
          const active = effectiveRound === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveRound(tab.key)}
              className={`min-h-[38px] px-3 rounded-xl border text-xs font-display font-bold whitespace-nowrap shrink-0 transition-all ${
                active
                  ? 'border-amber-500 bg-amber-500/18 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Matchup Cards for Active Round */}
      <div className="space-y-2">
        {Array.from({ length: pairCount }).map((_, pairIdx) => {
          const idxA = pairIdx * 2;
          const idxB = pairIdx * 2 + 1;
          const slotA = slotsForRound[idxA];
          const slotB = slotsForRound[idxB];
          const isLeftWing =
            effectiveRound !== 'final' &&
            effectiveRound !== 'thirdPlace' &&
            pairIdx < pairCount / 2;
          const sideLabel =
            effectiveRound === 'final'
              ? tr('النهائي الكبير', 'Grande Finale')
              : effectiveRound === 'thirdPlace'
              ? tr('تحديد المركز الثالث', 'Match 3e place')
              : isLeftWing
              ? tr(`المسار الأيسر · مواجهة ${pairIdx + 1}`, `Côté gauche · Match ${pairIdx + 1}`)
              : tr(
                  `المسار الأيمن · مواجهة ${pairIdx - pairCount / 2 + 1}`,
                  `Côté droit · Match ${pairIdx - pairCount / 2 + 1}`
                );

          const renderSlotRow = (
            slot: KnockoutTeamSlot | null,
            slotIndex: number
          ) => (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setFlagSearch('');
                  setEditingSlot({ round: effectiveRound, index: slotIndex });
                }}
                className="flex-1 min-h-[44px] px-2.5 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-amber-500/50 flex items-center gap-2.5 text-start transition-colors min-w-0"
              >
                {slot?.logoUrl ? (
                  <div
                    className={`w-8 h-5.5 rounded-[3px] overflow-hidden shrink-0 flex items-center justify-center ${
                      slot.isRectFlag
                        ? 'border border-white/70 bg-zinc-950'
                        : 'bg-white/10 p-0.5'
                    }`}
                  >
                    <img
                      src={slot.logoUrl}
                      alt={slot.name}
                      referrerPolicy="no-referrer"
                      className={
                        slot.isRectFlag
                          ? 'w-full h-full object-cover'
                          : 'w-full h-full object-contain'
                      }
                    />
                  </div>
                ) : (
                  <div className="w-8 h-5.5 rounded-[3px] border border-dashed border-zinc-600 bg-zinc-950/60 flex items-center justify-center shrink-0">
                    <Flag className="w-3 h-3 text-zinc-500" />
                  </div>
                )}
                <span
                  className={`font-display font-bold text-xs truncate ${
                    slot ? 'text-zinc-100' : 'text-zinc-500'
                  }`}
                >
                  {slot ? slot.name : tr('مربع فارغ (اضغط للاختيار)', 'Case vide (cliquer)')}
                </span>
              </button>

              {canAdvance && slot && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      knockoutBracket: advanceKnockoutSlot(
                        bracket,
                        effectiveRound,
                        slotIndex
                      ),
                    })
                  }
                  title={tr('تأهيل للدور القادم', 'Qualifier au tour suivant')}
                  className="min-h-[44px] px-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/45 text-emerald-300 text-[11px] font-display font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition-transform"
                >
                  <span>{tr('تأهيل', 'Qualif.')}</span>
                  {lang === 'fr' ? (
                    <ArrowRight className="w-3.5 h-3.5" />
                  ) : (
                    <ArrowLeft className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              {slot && (
                <button
                  type="button"
                  onClick={() => setSlotValue(effectiveRound, slotIndex, null)}
                  aria-label={tr('تفريغ الخانة', 'Vider la case')}
                  className="min-w-[38px] min-h-[44px] rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-500 hover:text-red-400 flex items-center justify-center shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );

          return (
            <div
              key={`${effectiveRound}-${pairIdx}`}
              className="rounded-2xl border border-zinc-800/90 bg-zinc-950/55 p-2.5 space-y-2"
            >
              <div className="flex items-center justify-between px-1">
                <span className="text-[10.5px] font-display font-bold text-zinc-400">
                  {sideLabel}
                </span>
              </div>
              {renderSlotRow(slotA, idxA)}
              {renderSlotRow(slotB, idxB)}
            </div>
          );
        })}
      </div>

      {/* Team / Flag Picker Sheet */}
      {editingSlot && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setEditingSlot(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-[420px] max-h-[82dvh] rounded-t-3xl sm:rounded-3xl bg-[#101218] border border-zinc-800 shadow-[0_24px_70px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flag className="w-4 h-4 text-amber-400" />
                <h3 className="font-display font-bold text-sm text-zinc-100">
                  {tr('اختيار منتخب أو شعار نادٍ', 'Choisir pays ou club')}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="min-w-[38px] min-h-[38px] rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2.5 border-b border-zinc-800/80">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={flagSearch}
                  onChange={(e) => setFlagSearch(e.target.value)}
                  placeholder={tr(
                    'ابحث عن منتخب (المغرب، البرازيل، فرنسا...)',
                    'Rechercher un pays (Maroc, France...)'
                  )}
                  className="w-full min-h-[42px] ps-9 pe-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setClubLogoPickerOpen(true)}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-amber-500/15 border border-amber-500/45 text-amber-300 text-xs font-display font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{tr('بحث شعار نادٍ', 'Logo de club')}</span>
                </button>
                <label className="min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <ImageIcon className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{tr('رفع صورة', 'Importer')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadSlotLogo(e.target.files?.[0])}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setSlotValue(editingSlot.round, editingSlot.index, null);
                    setEditingSlot(null);
                  }}
                  className="min-h-[40px] px-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 text-xs font-display font-bold"
                >
                  {tr('تفريغ', 'Vider')}
                </button>
              </div>
            </div>

            <div className="p-3 overflow-y-auto grid grid-cols-2 gap-1.5">
              {filteredFlags.map((nation) => (
                <button
                  key={nation.iso}
                  type="button"
                  onClick={() => {
                    setSlotValue(editingSlot.round, editingSlot.index, {
                      name: lang === 'fr' ? nation.nameFr : nation.nameAr,
                      flagIso: nation.iso,
                      logoUrl: buildFlagProxyUrl(nation.iso),
                      isRectFlag: true,
                    });
                    setEditingSlot(null);
                  }}
                  className="min-h-[44px] px-2.5 py-2 rounded-xl bg-zinc-900/80 border border-zinc-800 hover:border-amber-500/60 flex items-center gap-2 text-start active:scale-[0.98] transition-all"
                >
                  <img
                    src={buildFlagProxyUrl(nation.iso)}
                    alt={nation.nameAr}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-7 h-5 rounded-[2px] object-cover border border-white/60 shrink-0"
                  />
                  <span className="font-display font-bold text-xs text-zinc-100 truncate">
                    {lang === 'fr' ? nation.nameFr : nation.nameAr}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <FootballLogosPickerModal
        open={clubLogoPickerOpen}
        title={tr('اختر شعار النادي أو المنتخب', 'Choisir logo club')}
        initialType="clubs"
        onClose={() => setClubLogoPickerOpen(false)}
        onSelect={(proxiedUrl) => {
          if (editingSlot) {
            setSlotValue(editingSlot.round, editingSlot.index, {
              name: tr('فريق', 'Club'),
              logoUrl: proxiedUrl,
              isRectFlag: false,
            });
            setEditingSlot(null);
          }
          setClubLogoPickerOpen(false);
        }}
      />
    </div>
  );
};
