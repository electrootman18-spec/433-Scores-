import React, { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n';

export interface PlayerPhotoItem {
  id: string;
  name: string;
  nameAr: string;
  team?: string;
  teamAr?: string;
  position?: string;
  number?: string;
  imageUrl: string;
  thumbUrl?: string;
  isCutout: boolean;
  source: 'thesportsdb' | 'goalapi' | 'wikipedia';
}

export type PlayerPickerMode = 'search' | 'home' | 'away';

interface PlayerPhotoPickerModalProps {
  open: boolean;
  title?: string;
  initialSide?: 'home' | 'away';
  homeTeamName?: string;
  homeTeamNameEn?: string;
  homeTeamId?: string;
  awayTeamName?: string;
  awayTeamNameEn?: string;
  awayTeamId?: string;
  onClose: () => void;
  onSelect: (proxiedPhotoUrl: string, player: PlayerPhotoItem) => void;
}

const QUICK_STAR_CHIPS: Array<{ labelAr: string; labelFr: string; query: string }> = [
  { labelAr: 'أشرف حكيمي', labelFr: 'Hakimi', query: 'أشرف حكيمي' },
  { labelAr: 'كيليان مبابي', labelFr: 'Mbappé', query: 'كيليان مبابي' },
  { labelAr: 'لامين يامال', labelFr: 'Lamine Yamal', query: 'لامين يامال' },
  { labelAr: 'محمد صلاح', labelFr: 'Mo Salah', query: 'محمد صلاح' },
  { labelAr: 'براهيم دياز', labelFr: 'Brahim Díaz', query: 'براهيم دياز' },
  { labelAr: 'ياسين بونو', labelFr: 'Bounou', query: 'ياسين بونو' },
  { labelAr: 'فينيسيوس', labelFr: 'Vinícius Jr', query: 'فينيسيوس جونيور' },
  { labelAr: 'هالاند', labelFr: 'Haaland', query: 'هالاند' },
];

function proxyPlayerImg(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/api/image-proxy')) return rawUrl;
  return `/api/image-proxy?url=${encodeURIComponent(rawUrl)}`;
}

export const PlayerPhotoPickerModal: React.FC<PlayerPhotoPickerModalProps> = ({
  open,
  title,
  initialSide,
  homeTeamName,
  homeTeamNameEn,
  homeTeamId,
  awayTeamName,
  awayTeamNameEn,
  awayTeamId,
  onClose,
  onSelect,
}) => {
  const { isFr, tr } = useLanguage();
  const hasHomeTeam = Boolean(homeTeamId || homeTeamNameEn || homeTeamName);
  const hasAwayTeam = Boolean(awayTeamId || awayTeamNameEn || awayTeamName);

  const [mode, setMode] = useState<PlayerPickerMode>(
    initialSide === 'away' && hasAwayTeam
      ? 'away'
      : hasHomeTeam
      ? 'home'
      : hasAwayTeam
      ? 'away'
      : 'search'
  );
  const [query, setQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [cutoutsOnly, setCutoutsOnly] = useState<boolean>(false);

  const [items, setItems] = useState<PlayerPhotoItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  // Sync default tab when opened for a match
  useEffect(() => {
    if (!open) return;
    setMode(
      initialSide === 'away' && hasAwayTeam
        ? 'away'
        : hasHomeTeam
        ? 'home'
        : hasAwayTeam
        ? 'away'
        : 'search'
    );
    setQuery('');
    setDebouncedQuery('');
    setCutoutsOnly(false);
    setErrorMsg(null);
    const t = setTimeout(() => searchInputRef.current?.focus(), 140);
    return () => clearTimeout(t);
  }, [open, initialSide, hasHomeTeam, hasAwayTeam, homeTeamId, homeTeamName, awayTeamId, awayTeamName]);

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // Switch automatically to search mode when user types
  useEffect(() => {
    if (query.trim() && mode !== 'search') {
      setMode('search');
    }
  }, [query, mode]);

  // Fetch player photos
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorMsg(null);

    const qs = new URLSearchParams({ mode });
    if (mode === 'search') {
      if (debouncedQuery) qs.set('q', debouncedQuery);
    } else if (mode === 'home') {
      if (homeTeamId) qs.set('homeTeamId', homeTeamId);
      if (homeTeamNameEn) qs.set('teamHomeEn', homeTeamNameEn);
      if (homeTeamName) qs.set('teamHome', homeTeamName);
    } else if (mode === 'away') {
      if (awayTeamId) qs.set('awayTeamId', awayTeamId);
      if (awayTeamNameEn) qs.set('teamAwayEn', awayTeamNameEn);
      if (awayTeamName) qs.set('teamAway', awayTeamName);
    }

    fetch(`/api/players/search?${qs.toString()}`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (!data.ok) {
          setErrorMsg(
            data.message ||
              tr('تعذر جلب صور اللاعبين.', 'Impossible de charger les joueurs.')
          );
          setItems([]);
        } else {
          setItems(Array.isArray(data.items) ? data.items : []);
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setErrorMsg(
            tr(
              'تعذر الاتصال بخدمة صور اللاعبين.',
              'Erreur de connexion au service joueurs.'
            )
          );
        }
      })
      .finally(() => setLoading(false));

    return () => controller.abort();
  }, [
    open,
    mode,
    debouncedQuery,
    homeTeamId,
    homeTeamNameEn,
    homeTeamName,
    awayTeamId,
    awayTeamNameEn,
    awayTeamName,
  ]);

  if (!open) return null;

  const filteredItems = cutoutsOnly
    ? items.filter((p) => p.isCutout)
    : items;
  const cutoutsCount = items.filter((p) => p.isCutout).length;

  return (
    <div
      dir="ltr"
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[90vh] sm:max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-zinc-800 bg-zinc-950 text-zinc-100 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-zinc-800 bg-zinc-900/70">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm sm:text-base text-zinc-100 truncate">
              {title ||
                tr(
                  'مكتبة صور اللاعبين للتصميم',
                  'Bibliothèque de photos de joueurs'
                )}
            </h3>
            <p className="font-body text-[11px] text-zinc-400 truncate">
              {tr(
                'صور مفرغة بدون خلفية (PNG) وبورتريهات اللاعبين للتحميل المباشر',
                'Détourages PNG transparents et portraits de joueurs'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق', 'Fermer')}
            className="w-10 h-10 rounded-xl border border-zinc-800 bg-zinc-900 flex items-center justify-center text-zinc-300 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs + Search + Filter */}
        <div className="p-3.5 space-y-2.5 border-b border-zinc-800/80 bg-zinc-950">
          {(hasHomeTeam || hasAwayTeam) && (
            <div className="grid grid-cols-3 gap-1.5">
              {hasHomeTeam && (
                <button
                  type="button"
                  onClick={() => setMode('home')}
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'home'
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {homeTeamName || tr('الفريق 1', 'Équipe 1')}
                  </span>
                </button>
              )}
              {hasAwayTeam && (
                <button
                  type="button"
                  onClick={() => setMode('away')}
                  className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                    mode === 'away'
                      ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {awayTeamName || tr('الفريق 2', 'Équipe 2')}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMode('search')}
                className={`min-h-[40px] px-2 rounded-xl border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  mode === 'search'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {tr('بحث عن أي لاعب', 'Tous les joueurs')}
                </span>
              </button>
            </div>
          )}

          {/* Search Input */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr(
                  'ابحث باسم اللاعب بالعربية أو الإنجليزية (أشرف حكيمي، مبابي، Yamal...)',
                  'Rechercher un joueur (Hakimi, Mbappé, Yamal...)'
                )}
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-cyan-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 text-zinc-500 hover:text-zinc-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {cutoutsCount > 0 && (
              <button
                type="button"
                onClick={() => setCutoutsOnly((prev) => !prev)}
                className={`min-h-[42px] px-3 rounded-xl border text-[11px] font-display font-bold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
                  cutoutsOnly
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {tr('مفرغة بدون خلفية', 'PNG détourés')} ({cutoutsCount})
                </span>
              </button>
            )}
          </div>

          {/* Quick popular stars chips when searching */}
          {mode === 'search' && !query && (
            <div className="flex flex-wrap items-center gap-1.5">
              {QUICK_STAR_CHIPS.map((chip) => (
                <button
                  key={chip.query}
                  type="button"
                  onClick={() => setQuery(isFr ? chip.labelFr : chip.query)}
                  className="px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-900/90 hover:border-cyan-500/50 text-[11px] text-zinc-300 hover:text-cyan-300 transition-colors"
                >
                  {isFr ? chip.labelFr : chip.labelAr}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>
              {tr('اللاعبون المتاحون:', 'Joueurs trouvés :')}{' '}
              <span className="font-mono-tabular text-zinc-200 font-semibold">
                {filteredItems.length}
              </span>
            </span>
            <span className="text-[10px] text-zinc-500">
              {tr(
                'اضغط على صورة اللاعب لإضافتها مباشرة في التصميم',
                'Cliquez sur un joueur pour l’ajouter à l’affiche'
              )}
            </span>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-3.5">
          {loading ? (
            <div className="py-14 flex flex-col items-center justify-center gap-2 text-zinc-400">
              <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
              <span className="text-xs font-body">
                {tr('جارٍ جلب صور اللاعبين...', 'Recherche des joueurs...')}
              </span>
            </div>
          ) : errorMsg ? (
            <div className="py-12 text-center text-xs text-red-400">
              {errorMsg}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-zinc-400">
              <p className="text-sm font-display font-bold text-zinc-300">
                {tr('لم يتم العثور على صور مطابقة', 'Aucun joueur trouvé')}
              </p>
              <p className="text-xs">
                {mode !== 'search'
                  ? tr(
                      'جرّب التبديل إلى "بحث عن أي لاعب" واكتب اسم النجم الذي تريده.',
                      'Essayez l’onglet « Tous les joueurs » et recherchez par nom.'
                    )
                  : tr(
                      'جرّب كتابة الاسم الكامل للاعب بالعربية أو الإنجليزية.',
                      'Essayez avec le nom complet du joueur.'
                    )}
              </p>
              {mode !== 'search' && (
                <button
                  type="button"
                  onClick={() => setMode('search')}
                  className="mt-2 min-h-[38px] px-4 rounded-xl border border-amber-500/40 bg-amber-500/15 text-xs font-display font-bold text-amber-300"
                >
                  {tr('الانتقال للبحث الشامل', 'Rechercher un joueur')}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {filteredItems.map((player) => {
                const proxied = proxyPlayerImg(player.imageUrl);
                return (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => {
                      onSelect(proxied, player);
                      onClose();
                    }}
                    className="group relative flex flex-col items-center p-2.5 rounded-2xl border border-zinc-800 bg-zinc-900/70 hover:border-cyan-500/70 hover:bg-zinc-900 transition-all text-center active:scale-[0.98]"
                  >
                    <div className="w-full flex items-center justify-between gap-1 mb-1.5">
                      <span
                        className={`text-[9px] font-display font-bold px-1.5 py-0.5 rounded-md border ${
                          player.isCutout
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                        }`}
                      >
                        {player.isCutout
                          ? tr('مفرغة PNG', 'PNG détouré')
                          : tr('صورة', 'Portrait')}
                      </span>
                      {player.number && (
                        <span className="text-[10px] font-mono-tabular font-bold text-zinc-400">
                          #{player.number}
                        </span>
                      )}
                    </div>

                    {/* Checkerboard background makes transparent cutouts pop immediately */}
                    <div
                      className="w-full aspect-[4/4.2] rounded-xl overflow-hidden flex items-end justify-center mb-2 border border-zinc-800/80"
                      style={
                        player.isCutout
                          ? {
                              backgroundColor: '#12151c',
                              backgroundImage:
                                'linear-gradient(45deg, #1b202b 25%, transparent 25%), linear-gradient(-45deg, #1b202b 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1b202b 75%), linear-gradient(-45deg, transparent 75%, #1b202b 75%)',
                              backgroundSize: '14px 14px',
                              backgroundPosition: '0 0, 0 7px, 7px -7px, -7px 0',
                            }
                          : { backgroundColor: '#18181b' }
                      }
                    >
                      <img
                        src={proxied}
                        alt={player.name}
                        loading="lazy"
                        className={
                          player.isCutout
                            ? 'w-full h-full object-contain object-bottom drop-shadow-[0_4px_10px_rgba(0,0,0,0.6)] group-hover:scale-105 transition-transform'
                            : 'w-full h-full object-cover object-top group-hover:scale-105 transition-transform'
                        }
                      />
                    </div>

                    <div className="w-full min-w-0">
                      <div className="font-display font-bold text-[11px] text-zinc-100 truncate">
                        {isFr ? player.name : player.nameAr || player.name}
                      </div>
                      {!isFr &&
                        player.nameAr &&
                        player.nameAr !== player.name && (
                          <div className="text-[10px] text-zinc-400 truncate">
                            {player.name}
                          </div>
                        )}
                      <div className="text-[10px] text-zinc-500 truncate mt-0.5 flex items-center justify-center gap-1">
                        {player.position && <span>{player.position}</span>}
                        {player.position && (player.teamAr || player.team) && (
                          <span>·</span>
                        )}
                        {(player.teamAr || player.team) && (
                          <span className="truncate">
                            {isFr ? player.team : player.teamAr || player.team}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-display font-bold text-cyan-400 opacity-0 group-hover:opacity-100 transition-opacity">
                      <UserCheck className="w-3 h-3" />
                      <span>{tr('اختيار', 'Choisir')}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
