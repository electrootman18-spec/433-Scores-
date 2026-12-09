import React, { useRef, useState } from 'react';
import {
  Award,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  User,
  UserSearch,
} from 'lucide-react';
import { useLanguage } from '../i18n';
import { GoalApiTopScorer, PosterConfig } from '../types/poster';
import { fetchLineupPlayerPhotos } from '../utils/expectedLineupFetcher';
import { ensureProxiedUrl } from './BroadcastPoster';
import { PlayerPhotoPickerModal } from './PlayerPhotoPickerModal';
import { isCircularFlagUrl } from './TeamFlag';

export async function resolveTopScorerPhotos(
  scorers: GoalApiTopScorer[],
  limit = 15
): Promise<Record<string, string>> {
  const visible = scorers.slice(0, Math.max(1, Math.min(20, limit)));
  const missing = visible.filter(
    (s) =>
      !s.playerPhoto &&
      s.playerName.trim().length >= 2 &&
      !/^(لاعب|Joueur)\s+\d+$/i.test(s.playerName.trim())
  );
  if (missing.length === 0) return {};

  // Group missing scorers by team so /api/players/resolve-lineup-photos matches exact club rosters
  const byTeam = new Map<
    string,
    {
      teamId?: string;
      teamName?: string;
      items: Array<{ key: string; scorer: GoalApiTopScorer }>;
    }
  >();

  missing.forEach((sc, idx) => {
    const key = sc.playerId || `${sc.rank}-${idx}`;
    const groupKey = sc.teamId || sc.teamName || `__noteam_${idx}`;
    const bucket = byTeam.get(groupKey) || {
      teamId: sc.teamId,
      teamName: sc.teamName,
      items: [],
    };
    bucket.items.push({ key, scorer: sc });
    byTeam.set(groupKey, bucket);
  });

  const resolvedMap: Record<string, string> = {};
  const buckets = Array.from(byTeam.values());
  const BATCH_SIZE = 4;

  for (let i = 0; i < buckets.length; i += BATCH_SIZE) {
    const slice = buckets.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      slice.map(async (bucket) => {
        try {
          const slots = bucket.items.map(({ key, scorer }) => ({
            id: key,
            name: scorer.playerName.trim(),
            number: '',
            positionCode: 'FW' as const,
          }));
          return await fetchLineupPlayerPhotos(slots, {
            teamId: bucket.teamId,
            teamName: bucket.teamName,
          });
        } catch {
          return {};
        }
      })
    );
    for (const res of results) {
      Object.assign(resolvedMap, res);
    }
  }

  return resolvedMap;
}

interface TopScorersEditorProps {
  config: PosterConfig;
  onChange: (next: PosterConfig) => void;
  onGoToMatches?: () => void;
  compact?: boolean;
  onOpenFullEditor?: () => void;
}

const TABLE_COUNT_OPTIONS = [5, 8, 10, 12, 15] as const;
const GOLD_CARDS_COUNT_OPTIONS = [5, 6, 8, 10] as const;

export const TopScorersEditor: React.FC<TopScorersEditorProps> = ({
  config,
  onChange,
  onGoToMatches,
  compact = false,
  onOpenFullEditor,
}) => {
  const { tr } = useLanguage();
  const isGoldCards = config.template === 'top-scorers-gold-cards';
  const scorers = config.topScorers || [];
  const countOptions = isGoldCards ? GOLD_CARDS_COUNT_OPTIONS : TABLE_COUNT_OPTIONS;
  const maxAllowed = isGoldCards ? 10 : 15;
  const limit = Math.max(
    3,
    Math.min(maxAllowed, config.topScorersLimit ?? (isGoldCards ? 5 : 10))
  );
  const showAssists = config.topScorersShowAssists !== false;

  const [resolvingPhotos, setResolvingPhotos] = useState(false);
  const [photoFeedback, setPhotoFeedback] = useState<string | null>(null);
  const [pickerTargetIdx, setPickerTargetIdx] = useState<number | null>(null);
  const uploadTargetIdxRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const missingPhotosCount = scorers
    .slice(0, limit)
    .filter((s) => !s.playerPhoto).length;

  const updateScorers = (nextList: GoalApiTopScorer[]) => {
    const normalized = nextList.map((item, i) => ({
      ...item,
      rank: i + 1,
    }));
    onChange({
      ...config,
      topScorers: normalized,
    });
  };

  const updateScorerAt = (idx: number, patch: Partial<GoalApiTopScorer>) => {
    const next = scorers.map((item, i) =>
      i === idx ? { ...item, ...patch } : item
    );
    onChange({ ...config, topScorers: next });
  };

  const handleAutoFetchPhotos = async () => {
    if (resolvingPhotos || scorers.length === 0) return;
    setResolvingPhotos(true);
    setPhotoFeedback(null);
    try {
      const resolved = await resolveTopScorerPhotos(scorers, limit);
      const count = Object.keys(resolved).length;
      if (count > 0) {
        const next = scorers.map((sc, idx) => {
          if (sc.playerPhoto) return sc;
          const key = sc.playerId || `${sc.rank}-${idx}`;
          const url = resolved[key];
          return url ? { ...sc, playerPhoto: url } : sc;
        });
        onChange({ ...config, topScorers: next });
        setPhotoFeedback(
          tr(
            `تم جلب صور ${count} لاعب بنجاح`,
            `${count} photo(s) de joueurs ajoutée(s)`
          )
        );
      } else {
        setPhotoFeedback(
          tr(
            'كل الصور المتاحة محمّلة مسبقاً — يمكنك البحث أو رفع صورة مخصصة لأي لاعب',
            'Photos disponibles déjà chargées — recherchez ou importez manuellement si besoin'
          )
        );
      }
    } catch {
      setPhotoFeedback(
        tr('تعذر جلب صور اللاعبين حالياً', 'Impossible de charger les photos')
      );
    } finally {
      setResolvingPhotos(false);
    }
  };

  const handleUploadPlayerFile = (file?: File) => {
    const idx = uploadTargetIdxRef.current;
    if (!file || idx === null || idx < 0 || idx >= scorers.length) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateScorerAt(idx, { playerPhoto: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAddScorer = () => {
    const nextRank = scorers.length + 1;
    const newItem: GoalApiTopScorer = {
      rank: nextRank,
      playerId: `custom-scorer-${Date.now()}`,
      playerName: tr(`لاعب ${nextRank}`, `Joueur ${nextRank}`),
      playerPhoto: '',
      teamId: '',
      teamName: tr('الفريق', 'Équipe'),
      teamLogo: '',
      goals: 1,
      assists: 0,
      penalties: 0,
      appearances: 0,
    };
    updateScorers([...scorers, newItem]);
  };

  if (compact) {
    return (
      <div className="w-full rounded-2xl border border-amber-500/30 bg-zinc-900/75 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Award className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="font-display font-bold text-xs text-zinc-100 truncate">
              {tr('خيارات تصميم الهدافين', 'Options Buteurs')}
            </span>
          </div>
          {onOpenFullEditor && (
            <button
              type="button"
              onClick={onOpenFullEditor}
              className="min-h-[34px] px-2.5 rounded-lg bg-zinc-800 border border-zinc-700 text-[11px] font-display font-bold text-amber-300 inline-flex items-center gap-1 active:scale-95 transition-transform shrink-0"
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{tr('تعديل اللاعبين والصور', 'Modifier joueurs & photos')}</span>
            </button>
          )}
        </div>

        {/* Style Variant Toggle: Gold Cards vs Full Table */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800">
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                template: 'top-scorers-gold-cards',
                topScorersLimit:
                  !config.topScorersLimit || config.topScorersLimit > 10
                    ? 5
                    : config.topScorersLimit,
                topScorersTitle:
                  !config.topScorersTitle ||
                  config.topScorersTitle === 'ترتيب الهدافين'
                    ? tr('ترتيب هدافي', 'MEILLEURS BUTEURS')
                    : config.topScorersTitle,
              })
            }
            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-display font-bold transition-colors ${
              isGoldCards
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('الذهبي الأسود', 'Or & Noir')}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...config,
                template: 'league-top-scorers',
                topScorersLimit:
                  !config.topScorersLimit || config.topScorersLimit === 5
                    ? 10
                    : config.topScorersLimit,
                topScorersTitle:
                  !config.topScorersTitle ||
                  config.topScorersTitle === 'ترتيب هدافي'
                    ? tr('ترتيب الهدافين', 'Classement Buteurs')
                    : config.topScorersTitle,
              })
            }
            className={`min-h-[34px] px-2 rounded-lg text-[11px] font-display font-bold transition-colors ${
              !isGoldCards
                ? 'bg-amber-400 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('جدول الهدافين', 'Tableau Complet')}
          </button>
        </div>

        {/* Count Selector */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-body text-zinc-400 shrink-0">
            {tr('عدد الهدافين:', 'Nombre :')}
          </span>
          <div className="flex items-center gap-1">
            {countOptions.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChange({ ...config, topScorersLimit: n })}
                className={`min-h-[34px] min-w-[34px] px-2 rounded-lg text-[11px] font-mono-tabular font-bold border transition-colors ${
                  limit === n
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/* Assists Toggle (for table) & Auto Fetch Player Photos */}
        <div className={isGoldCards ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-2'}>
          {!isGoldCards && (
            <button
              type="button"
              onClick={() =>
                onChange({ ...config, topScorersShowAssists: !showAssists })
              }
              className={`min-h-[38px] px-2.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                showAssists
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400'
              }`}
            >
              {showAssists
                ? tr('صناعة الأهداف: ظاهرة', 'Passes D. : Affichées')
                : tr('صناعة الأهداف: مخفية', 'Passes D. : Masquées')}
            </button>
          )}

          <button
            type="button"
            onClick={handleAutoFetchPhotos}
            disabled={resolvingPhotos || scorers.length === 0}
            className="min-h-[38px] px-2.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-200 text-[11px] font-display font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 active:scale-95 transition-transform"
          >
            {resolvingPhotos ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {resolvingPhotos
                ? tr('جارٍ الجلب...', 'Chargement...')
                : missingPhotosCount > 0
                ? tr(`جلب صور (${missingPhotosCount})`, `Photos (${missingPhotosCount})`)
                : tr('تحديث صور اللاعبين', 'Actualiser photos')}
            </span>
          </button>
        </div>

        {photoFeedback && (
          <p className="text-[11px] font-body text-amber-300/90 px-0.5">
            {photoFeedback}
          </p>
        )}
      </div>
    );
  }

  const pickerScorer =
    pickerTargetIdx !== null ? scorers[pickerTargetIdx] : null;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleUploadPlayerFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Top Summary & Controls Card */}
      <section className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-amber-200 truncate">
              {tr('ترتيب الهدافين', 'Classement Buteurs')} ({scorers.length})
            </h3>
            <p className="font-body text-[11px] text-zinc-400 truncate">
              {config.tournamentTitle || tr('البطولة', 'Compétition')}
            </p>
          </div>
          {onGoToMatches && (
            <button
              type="button"
              onClick={onGoToMatches}
              className="min-h-[40px] px-3 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold shrink-0 active:scale-95 transition-transform"
            >
              {tr('تغيير البطولة', 'Changer ligue')}
            </button>
          )}
        </div>

        {/* Count Selector */}
        <div className="space-y-1.5">
          <label className="block text-[11px] text-zinc-400">
            {tr('عدد اللاعبين المعروضين في التصميم', 'Nombre de joueurs affichés')}
          </label>
          <div
            className={
              isGoldCards ? 'grid grid-cols-4 gap-1.5' : 'grid grid-cols-5 gap-1.5'
            }
          >
            {countOptions.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onChange({ ...config, topScorersLimit: n })}
                className={`min-h-[40px] rounded-xl border text-xs font-mono-tabular font-bold transition-colors ${
                  limit === n
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {tr(`أفضل ${n}`, `Top ${n}`)}
              </button>
            ))}
          </div>
        </div>

        {/* Assists Toggle & Auto Resolve Photos */}
        <div className={isGoldCards ? 'grid grid-cols-1' : 'grid grid-cols-2 gap-2'}>
          {!isGoldCards && (
            <button
              type="button"
              onClick={() =>
                onChange({ ...config, topScorersShowAssists: !showAssists })
              }
              className={`min-h-[42px] px-3 rounded-xl border text-xs font-display font-bold transition-colors ${
                showAssists
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-400'
              }`}
            >
              {showAssists
                ? tr('إظهار الصناعة ✓', 'Passes D. ✓')
                : tr('إخفاء الصناعة', 'Masquer Passes')}
            </button>
          )}

          <button
            type="button"
            onClick={handleAutoFetchPhotos}
            disabled={resolvingPhotos || scorers.length === 0}
            className="min-h-[42px] px-3 rounded-xl bg-zinc-900 border border-amber-500/45 text-amber-200 text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45 active:scale-95 transition-transform"
          >
            {resolvingPhotos ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <UserSearch className="w-4 h-4 shrink-0" />
            )}
            <span>
              {resolvingPhotos
                ? tr('جارٍ الجلب...', 'Chargement...')
                : tr('جلب صور اللاعبين', 'Charger les photos')}
            </span>
          </button>
        </div>

        {photoFeedback && (
          <p className="text-[11px] font-body text-amber-300/90">
            {photoFeedback}
          </p>
        )}
      </section>

      {/* Player List Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800/80">
        <span className="font-display font-bold text-xs text-zinc-200">
          {tr('قائمة الهدافين وصور اللاعبين', 'Liste des buteurs et photos')}
        </span>
        <button
          type="button"
          onClick={handleAddScorer}
          className="min-h-[38px] px-3 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-display font-bold text-amber-300 inline-flex items-center gap-1 active:scale-95 transition-transform"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{tr('إضافة لاعب', 'Ajouter')}</span>
        </button>
      </div>

      {/* Scorers Cards */}
      {scorers.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 text-center space-y-3">
          <Award className="w-7 h-7 text-amber-400 mx-auto" />
          <p className="font-body text-xs text-zinc-400">
            {tr(
              'لا توجد بيانات هدافين محمّلة حالياً. اختر أي بطولة من قسم المباريات أو أضف لاعباً يدوياً.',
              'Aucun buteur chargé. Choisissez une ligue depuis Matchs ou ajoutez un joueur.'
            )}
          </p>
          {onGoToMatches && (
            <button
              type="button"
              onClick={onGoToMatches}
              className="min-h-[42px] px-4 rounded-xl bg-amber-500 text-zinc-950 font-display font-bold text-xs"
            >
              {tr('اختيار بطولة من المباريات', 'Choisir une compétition')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {scorers.map((sc, idx) => {
            const isShown = idx < limit;
            const photoSrc = sc.playerPhoto
              ? ensureProxiedUrl(sc.playerPhoto)
              : undefined;
            const clubSrc = sc.teamLogo
              ? ensureProxiedUrl(sc.teamLogo)
              : undefined;

            return (
              <div
                key={`${sc.playerId || idx}-${idx}`}
                className={`rounded-2xl border p-3 space-y-2.5 ${
                  isShown
                    ? 'border-zinc-800 bg-zinc-900/75'
                    : 'border-zinc-800/50 bg-zinc-950/60 opacity-65'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {/* Rank Badge */}
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center font-mono-tabular font-extrabold text-xs shrink-0 ${
                      idx === 0
                        ? 'bg-amber-400 text-zinc-950'
                        : idx === 1
                        ? 'bg-zinc-300 text-zinc-950'
                        : idx === 2
                        ? 'bg-orange-400/90 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {idx + 1}
                  </div>

                  {/* Circular Player Photo + Mini Club Crest */}
                  <div className="relative w-12 h-12 shrink-0">
                    <div className="w-12 h-12 rounded-full overflow-hidden border border-zinc-700 bg-zinc-800 flex items-center justify-center">
                      {photoSrc ? (
                        <img
                          src={photoSrc}
                          alt={sc.playerName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <User className="w-5 h-5 text-zinc-500" />
                      )}
                    </div>
                    {clubSrc ? (
                      <img
                        src={clubSrc}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={`w-5 h-5 rounded-full absolute -bottom-0.5 -right-0.5 border border-zinc-900 ${
                          isCircularFlagUrl(sc.teamLogo)
                            ? 'object-cover'
                            : 'object-contain bg-white p-0.5'
                        }`}
                      />
                    ) : (
                      <div className="w-5 h-5 rounded-full absolute -bottom-0.5 -right-0.5 bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                        <Shield className="w-3 h-3 text-zinc-400" />
                      </div>
                    )}
                  </div>

                  {/* Player & Team Names */}
                  <div className="flex-1 min-w-0 grid grid-cols-1 gap-1.5">
                    <input
                      type="text"
                      value={sc.playerName}
                      onChange={(e) =>
                        updateScorerAt(idx, { playerName: e.target.value })
                      }
                      placeholder={tr('اسم اللاعب', 'Nom du joueur')}
                      className="w-full min-h-[34px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-display font-bold text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                    <input
                      type="text"
                      value={sc.teamName}
                      onChange={(e) =>
                        updateScorerAt(idx, { teamName: e.target.value })
                      }
                      placeholder={tr('اسم الفريق', 'Équipe')}
                      className="w-full min-h-[30px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] font-body text-zinc-300 focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() =>
                      updateScorers(scorers.filter((_, i) => i !== idx))
                    }
                    aria-label={tr('حذف اللاعب', 'Supprimer')}
                    className="w-9 h-9 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-rose-400 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Stats + Photo Actions */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <label className="flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[10.5px] text-amber-300 font-display font-bold">
                    <span>{tr('أهداف', 'Buts')}</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={sc.goals}
                      onChange={(e) =>
                        updateScorerAt(idx, {
                          goals: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-10 bg-transparent text-center font-mono-tabular text-xs text-amber-300 focus:outline-none"
                    />
                  </label>

                  <label className="flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[10.5px] text-zinc-300 font-display font-bold">
                    <span>{tr('صناعة', 'Passes')}</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={sc.assists}
                      onChange={(e) =>
                        updateScorerAt(idx, {
                          assists: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-10 bg-transparent text-center font-mono-tabular text-xs text-zinc-100 focus:outline-none"
                    />
                  </label>

                  <label className="flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[10.5px] text-zinc-400 font-display font-bold">
                    <span>{tr('جزاء', 'Pén.')}</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={sc.penalties || 0}
                      onChange={(e) =>
                        updateScorerAt(idx, {
                          penalties: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-9 bg-transparent text-center font-mono-tabular text-xs text-zinc-300 focus:outline-none"
                    />
                  </label>

                  <div className="flex-1" />

                  <button
                    type="button"
                    onClick={() => setPickerTargetIdx(idx)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[11px] font-display font-bold inline-flex items-center gap-1 active:scale-95 transition-transform"
                  >
                    <UserSearch className="w-3.5 h-3.5" />
                    <span>{tr('بحث صورة', 'Chercher')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      uploadTargetIdxRef.current = idx;
                      fileInputRef.current?.click();
                    }}
                    className="min-h-[34px] px-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-zinc-200 text-[11px] font-display font-bold inline-flex items-center gap-1 active:scale-95 transition-transform"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{tr('رفع', 'Importer')}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PlayerPhotoPickerModal
        open={pickerTargetIdx !== null}
        title={
          pickerScorer
            ? `${tr('صورة اللاعب:', 'Photo du joueur :')} ${pickerScorer.playerName}`
            : tr('اختيار صورة اللاعب', 'Choisir photo joueur')
        }
        homeTeamId={pickerScorer?.teamId}
        homeTeamName={pickerScorer?.teamName}
        onClose={() => setPickerTargetIdx(null)}
        onSelect={(proxiedUrl) => {
          if (pickerTargetIdx !== null) {
            updateScorerAt(pickerTargetIdx, { playerPhoto: proxiedUrl });
          }
          setPickerTargetIdx(null);
        }}
      />
    </div>
  );
};
