import React, { useState } from 'react';
import {
  DownloadCloud,
  ImagePlus,
  Loader2,
  Plus,
  Shield,
  Sliders,
  Trash2,
  Trophy,
  UserSearch,
} from 'lucide-react';
import {
  mapMatchEventsToResultScorers,
  resolveFulltimeResultConfig,
} from '../data/fulltimeResultDefaults';
import { useLanguage } from '../i18n';
import { normalizeUploadedLogoDataUrl } from '../utils/logoNormalizer';
import {
  FulltimeResultConfig,
  GoalApiMatchCenterData,
  PosterConfig,
  ResultEventKind,
  ResultScorerItem,
} from '../types/poster';
import { FootballLogosPickerModal } from './FootballLogosPickerModal';
import { PlayerPhotoPickerModal } from './PlayerPhotoPickerModal';

interface FulltimeResultEditorProps {
  config: PosterConfig;
  onChange: (next: PosterConfig) => void;
  compact?: boolean;
  onOpenFullEditor?: () => void;
}

const COMP_PRESETS = ['CAF', 'AFCON', 'UCL', 'WC', 'EPL', 'LIGA', 'BOTOLA', 'FT'];

export const FulltimeResultEditor: React.FC<FulltimeResultEditorProps> = ({
  config,
  onChange,
  compact = false,
  onOpenFullEditor,
}) => {
  const { tr } = useLanguage();
  const result = resolveFulltimeResultConfig(config);
  const [logoPickerSide, setLogoPickerSide] = useState<
    false | 'home' | 'away' | 'competition'
  >(false);
  const [playerPhotoPickerOpen, setPlayerPhotoPickerOpen] = useState(false);
  const [fetchingEvents, setFetchingEvents] = useState(false);
  const [fetchNotice, setFetchNotice] = useState<string | null>(null);

  const updateResult = (patch: Partial<FulltimeResultConfig>) => {
    onChange({
      ...config,
      fulltimeResult: {
        ...result,
        ...patch,
      },
    });
  };

  const handleUploadBgPhoto = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateResult({
          backgroundImageUrl: reader.result,
          backgroundScale: 1,
          backgroundOffsetX: 0,
          backgroundOffsetY: 0,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadLogo = (
    side: 'home' | 'away' | 'competition',
    file?: File
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const normalized = await normalizeUploadedLogoDataUrl(reader.result);
        updateResult(
          side === 'home'
            ? { homeLogo: normalized }
            : side === 'away'
            ? { awayLogo: normalized }
            : { competitionLogo: normalized }
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const updateScorer = (
    side: 'home' | 'away',
    id: string,
    patch: Partial<ResultScorerItem>
  ) => {
    const key = side === 'home' ? 'homeScorers' : 'awayScorers';
    const nextList = result[key].map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    updateResult({ [key]: nextList });
  };

  const removeScorer = (side: 'home' | 'away', id: string) => {
    const key = side === 'home' ? 'homeScorers' : 'awayScorers';
    updateResult({ [key]: result[key].filter((item) => item.id !== id) });
  };

  const addScorer = (side: 'home' | 'away', kind: ResultEventKind = 'goal') => {
    const key = side === 'home' ? 'homeScorers' : 'awayScorers';
    const nextItem: ResultScorerItem = {
      id: `sc-${side}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerName: '',
      minute: '',
      kind,
    };
    updateResult({ [key]: [...result[key], nextItem] });
  };

  const activeSourceMatchId =
    result.sourceMatchId || config.matches[0]?.sourceGoalId;

  const handleFetchScorersFromMatch = async () => {
    if (!activeSourceMatchId) return;
    setFetchingEvents(true);
    setFetchNotice(null);
    try {
      const res = await fetch(
        `/api/goalapi/match/${encodeURIComponent(activeSourceMatchId)}`
      );
      const json = (await res.json()) as {
        ok?: boolean;
        matchCenter?: GoalApiMatchCenterData;
      };
      if (!res.ok || !json?.ok || !json.matchCenter) {
        setFetchNotice(
          tr(
            'تعذر جلب أحداث المباراة حالياً.',
            'Impossible de charger les buteurs du match.'
          )
        );
        return;
      }
      const mc = json.matchCenter;
      const mapped = mapMatchEventsToResultScorers(mc.events || []);
      const patch: Partial<FulltimeResultConfig> = {
        homeScorers: mapped.homeScorers,
        awayScorers: mapped.awayScorers,
        sourceMatchId: activeSourceMatchId,
      };
      if (typeof mc.fixture?.homeScore === 'number') {
        patch.homeScore = String(mc.fixture.homeScore);
      }
      if (typeof mc.fixture?.awayScore === 'number') {
        patch.awayScore = String(mc.fixture.awayScore);
      }
      updateResult(patch);
      const total = mapped.homeScorers.length + mapped.awayScorers.length;
      setFetchNotice(
        total > 0
          ? tr(`تم جلب ${total} أحداث أهداف بنجاح.`, `${total} événements chargés.`)
          : tr(
              'لا توجد أهداف مسجلة لهذه المباراة بعد.',
              'Aucun but enregistré pour ce match.'
            )
      );
    } catch {
      setFetchNotice(
        tr('حدث خطأ أثناء الاتصال بالخادم.', 'Erreur de connexion au serveur.')
      );
    } finally {
      setFetchingEvents(false);
    }
  };

  const scaleVal = result.backgroundScale ?? 1;
  const offsetYVal = result.backgroundOffsetY ?? 0;
  const scrimVal = result.scrimIntensity ?? 84;

  const renderScorerSection = (side: 'home' | 'away') => {
    const isHome = side === 'home';
    const list = isHome ? result.homeScorers : result.awayScorers;
    const teamLabel = isHome ? result.homeTeamName : result.awayTeamName;

    return (
      <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="block font-display font-bold text-xs text-zinc-100 truncate">
              {isHome
                ? tr(`مسجلو الفريق الأيمن (${teamLabel})`, `Buteurs droite (${teamLabel})`)
                : tr(`مسجلو الفريق الأيسر (${teamLabel})`, `Buteurs gauche (${teamLabel})`)}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => addScorer(side, 'goal')}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#DCF41A]/15 border border-[#DCF41A]/45 text-[#DCF41A] font-display font-bold text-[11px] inline-flex items-center gap-1 active:scale-95 transition-transform"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{tr('هدف', 'But')}</span>
            </button>
            <button
              type="button"
              onClick={() => addScorer(side, 'missed_penalty')}
              className="min-h-[34px] px-2 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 font-display font-bold text-[11px] inline-flex items-center gap-1 active:scale-95 transition-transform"
              title={tr('إضافة ركلة جزاء ضائعة', 'Penalty manqué')}
            >
              <span>✕</span>
              <span>{tr('ضائعة', 'Raté')}</span>
            </button>
          </div>
        </div>

        {list.length === 0 ? (
          <p className="text-[11px] font-body text-zinc-500 py-1 text-center">
            {tr('لا يوجد مسجلون بعد — اضغط (+ هدف) للإضافة.', 'Aucun buteur — cliquez sur (+ But).')}
          </p>
        ) : (
          <div className="space-y-1.5">
            {list.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-800 rounded-xl p-1.5"
              >
                <select
                  value={item.kind}
                  onChange={(e) =>
                    updateScorer(side, item.id, {
                      kind: e.target.value as ResultEventKind,
                    })
                  }
                  aria-label={tr('نوع الحدث', 'Type')}
                  className="h-9 px-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] font-display font-bold text-zinc-200 focus:outline-none focus:border-[#DCF41A]"
                >
                  <option value="goal">{tr('هدف', 'But')}</option>
                  <option value="penalty">{tr('جزاء', 'Pen.')}</option>
                  <option value="missed_penalty">{tr('ضائعة ✕', 'Raté ✕')}</option>
                  <option value="own_goal">{tr('عكسي', 'CSC')}</option>
                  <option value="red_card">{tr('طرد', 'Rouge')}</option>
                </select>

                <input
                  type="text"
                  value={item.playerName}
                  onChange={(e) =>
                    updateScorer(side, item.id, { playerName: e.target.value })
                  }
                  placeholder={tr('اسم اللاعب...', 'Nom du joueur...')}
                  className="flex-1 min-w-0 h-9 px-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-display font-bold text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#DCF41A]"
                />

                <input
                  type="text"
                  dir="ltr"
                  value={item.minute}
                  onChange={(e) =>
                    updateScorer(side, item.id, { minute: e.target.value })
                  }
                  placeholder="45+3"
                  className="w-14 h-9 px-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono-tabular font-bold text-[#DCF41A] text-center focus:outline-none focus:border-[#DCF41A] shrink-0"
                />

                <button
                  type="button"
                  onClick={() => removeScorer(side, item.id)}
                  aria-label={tr('حذف', 'Supprimer')}
                  className="w-9 h-9 rounded-lg border border-red-900/50 bg-red-950/30 text-red-400 flex items-center justify-center shrink-0 active:scale-95 transition-transform"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  if (compact) {
    return (
      <>
        <div className="w-full rounded-2xl border border-zinc-800 bg-zinc-900/75 p-3 space-y-3">
          {/* Quick Photo Upload & Library Controls */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-zinc-100 flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-[#DCF41A]" />
                <span>{tr('صورة الخلفية والنتيجة', 'Photo & Score Final')}</span>
              </span>
              {result.backgroundImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateResult({
                      backgroundImageUrl: undefined,
                      backgroundScale: 1,
                      backgroundOffsetX: 0,
                      backgroundOffsetY: 0,
                    })
                  }
                  className="inline-flex items-center gap-1 text-[10.5px] font-display font-bold text-red-400 hover:text-red-300"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{tr('إزالة الخلفية', 'Retirer le fond')}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <label className="min-h-[42px] px-2.5 rounded-xl bg-[#DCF41A] hover:bg-[#d2ea14] text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform">
                <ImagePlus className="w-4 h-4 shrink-0" />
                <span className="truncate">{tr('رفع صورة المباراة', 'Importer photo')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadBgPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => setPlayerPhotoPickerOpen(true)}
                className="min-h-[42px] px-2.5 rounded-xl border border-cyan-500/45 bg-cyan-500/14 text-cyan-200 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
              >
                <UserSearch className="w-4 h-4 shrink-0" />
                <span className="truncate">{tr('صورة لاعب جاهزة', 'Photo joueur')}</span>
              </button>
            </div>
          </div>

          {/* Quick Scoreboard Bar: [Left Score] [Comp Tag] [Right Score] */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-800/80" dir="ltr">
            <div className="space-y-1">
              <label className="block text-[10px] font-display font-bold text-zinc-400 text-center truncate">
                {result.awayTeamName}
              </label>
              <input
                type="text"
                maxLength={3}
                value={result.awayScore}
                onChange={(e) => updateResult({ awayScore: e.target.value })}
                className="w-full h-10 rounded-xl bg-zinc-950 border border-zinc-800 text-center font-mono-tabular font-black text-lg text-[#DCF41A] focus:outline-none focus:border-[#DCF41A]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-display font-bold text-zinc-400 text-center">
                {tr('شعار البطولة', 'Logo compét.')}
              </label>
              <button
                type="button"
                onClick={() => setLogoPickerSide('competition')}
                title={tr('تغيير شعار البطولة', 'Changer le logo de la compétition')}
                className="w-full h-10 px-2 rounded-xl bg-zinc-950 border border-[#DCF41A]/45 hover:border-[#DCF41A] flex items-center justify-center gap-1.5 active:scale-95 transition-all"
              >
                {result.competitionLogo ? (
                  <img
                    src={
                      result.competitionLogo.startsWith('https://')
                        ? `/api/image-proxy?url=${encodeURIComponent(
                            result.competitionLogo
                          )}&format=png`
                        : result.competitionLogo
                    }
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 object-contain shrink-0"
                  />
                ) : (
                  <Trophy className="w-4 h-4 text-[#DCF41A] shrink-0" />
                )}
                <span className="text-[10.5px] font-display font-bold text-zinc-200 truncate">
                  {tr('تغيير', 'Logo')}
                </span>
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-display font-bold text-zinc-400 text-center truncate">
                {result.homeTeamName}
              </label>
              <input
                type="text"
                maxLength={3}
                value={result.homeScore}
                onChange={(e) => updateResult({ homeScore: e.target.value })}
                className="w-full h-10 rounded-xl bg-zinc-950 border border-zinc-800 text-center font-mono-tabular font-black text-lg text-[#DCF41A] focus:outline-none focus:border-[#DCF41A]"
              />
            </div>
          </div>

          {/* Quick Photo Zoom & Vertical Framing (shown when a background photo is set) */}
          {result.backgroundImageUrl && (
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-zinc-800/80">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span>{tr('تقريب الصورة', 'Zoom')}</span>
                  <span className="font-mono-tabular text-zinc-300">
                    {Math.round(scaleVal * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={1.7}
                  step={0.05}
                  value={scaleVal}
                  onChange={(e) =>
                    updateResult({ backgroundScale: Number(e.target.value) })
                  }
                  className="w-full accent-[#DCF41A] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] text-zinc-400">
                  <span>{tr('تحريك للأعلى/أسفل', 'Position Y')}</span>
                  <span className="font-mono-tabular text-zinc-300">{offsetYVal}%</span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={2}
                  value={offsetYVal}
                  onChange={(e) =>
                    updateResult({ backgroundOffsetY: Number(e.target.value) })
                  }
                  className="w-full accent-[#DCF41A] cursor-pointer"
                />
              </div>
            </div>
          )}

          {activeSourceMatchId && (
            <button
              type="button"
              disabled={fetchingEvents}
              onClick={() => void handleFetchScorersFromMatch()}
              className="w-full min-h-[40px] px-3 rounded-xl border border-emerald-500/45 bg-emerald-500/14 text-emerald-200 font-display font-bold text-xs inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60"
            >
              {fetchingEvents ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <DownloadCloud className="w-4 h-4 shrink-0" />
              )}
              <span>
                {fetchingEvents
                  ? tr('جارٍ جلب المسجلين...', 'Chargement...')
                  : tr('جلب المسجلين والنتيجة من المباراة', 'Charger buteurs & score du match')}
              </span>
            </button>
          )}

          {fetchNotice && (
            <p className="text-[11px] font-body text-emerald-300 text-center">
              {fetchNotice}
            </p>
          )}

          {onOpenFullEditor && (
            <button
              type="button"
              onClick={onOpenFullEditor}
              className="w-full min-h-[44px] rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 font-display font-bold text-xs inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
            >
              <Sliders className="w-4 h-4 text-[#DCF41A]" />
              <span>
                {tr(
                  'تعديل المسجلين والأعلام والنتيجة بالتفصيل',
                  'Modifier buteurs, écussons & score'
                )}
              </span>
            </button>
          )}
        </div>

        <FootballLogosPickerModal
          open={logoPickerSide !== false}
          title={
            logoPickerSide === 'competition'
              ? tr('اختيار شعار البطولة', 'Choisir le logo de la compétition')
              : undefined
          }
          initialType={
            logoPickerSide === 'competition' ? 'tournaments' : 'all'
          }
          initialQuery={
            logoPickerSide === 'competition'
              ? ''
              : logoPickerSide === 'home'
              ? result.homeTeamName
              : result.awayTeamName
          }
          onClose={() => setLogoPickerSide(false)}
          onSelect={(logoUrl) => {
            if (logoPickerSide === 'competition') {
              updateResult({ competitionLogo: logoUrl });
            } else if (logoPickerSide === 'home') {
              updateResult({ homeLogo: logoUrl });
            } else if (logoPickerSide === 'away') {
              updateResult({ awayLogo: logoUrl });
            }
            setLogoPickerSide(false);
          }}
        />

        <PlayerPhotoPickerModal
          open={playerPhotoPickerOpen}
          homeTeamName={result.homeTeamName}
          homeTeamId={config.matches[0]?.homeTeamId}
          awayTeamName={result.awayTeamName}
          awayTeamId={config.matches[0]?.awayTeamId}
          onClose={() => setPlayerPhotoPickerOpen(false)}
          onSelect={(url) => {
            updateResult({
              backgroundImageUrl: url,
              backgroundScale: 1,
              backgroundOffsetX: 0,
              backgroundOffsetY: 0,
            });
            setPlayerPhotoPickerOpen(false);
          }}
        />
      </>
    );
  }

  // Full Editor Panel inside Editor Tab
  return (
    <div className="space-y-4">
      {/* 1. Background Photo & Framing */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-xs text-zinc-100 flex items-center gap-1.5">
            <ImagePlus className="w-4 h-4 text-[#DCF41A]" />
            <span>{tr('صورة خلفية المباراة', 'Photo plein écran du match')}</span>
          </h3>
          {result.backgroundImageUrl && (
            <button
              type="button"
              onClick={() =>
                updateResult({
                  backgroundImageUrl: undefined,
                  backgroundScale: 1,
                  backgroundOffsetX: 0,
                  backgroundOffsetY: 0,
                  scrimIntensity: 84,
                })
              }
              className="text-[11px] font-display font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{tr('إزالة الخلفية', 'Retirer le fond')}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="min-h-[44px] px-3 rounded-xl bg-[#DCF41A] text-zinc-950 font-display font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform">
            <ImagePlus className="w-4 h-4 shrink-0" />
            <span>{tr('رفع من الجهاز', 'Importer')}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handleUploadBgPhoto(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setPlayerPhotoPickerOpen(true)}
            className="min-h-[44px] px-3 rounded-xl border border-cyan-500/45 bg-cyan-500/14 text-cyan-200 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            <UserSearch className="w-4 h-4 shrink-0" />
            <span>{tr('مكتبة صور اللاعبين', 'Média joueurs')}</span>
          </button>
        </div>

        {result.backgroundImageUrl && (
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <div className="space-y-1">
              <span className="block text-[10px] text-zinc-400">
                {tr('تقريب', 'Zoom')} ({Math.round(scaleVal * 100)}%)
              </span>
              <input
                type="range"
                min={1}
                max={1.8}
                step={0.05}
                value={scaleVal}
                onChange={(e) =>
                  updateResult({ backgroundScale: Number(e.target.value) })
                }
                className="w-full accent-[#DCF41A]"
              />
            </div>
            <div className="space-y-1">
              <span className="block text-[10px] text-zinc-400">
                {tr('أعلى/أسفل', 'Pos. Y')} ({offsetYVal}%)
              </span>
              <input
                type="range"
                min={-35}
                max={35}
                step={2}
                value={offsetYVal}
                onChange={(e) =>
                  updateResult({ backgroundOffsetY: Number(e.target.value) })
                }
                className="w-full accent-[#DCF41A]"
              />
            </div>
            <div className="space-y-1">
              <span className="block text-[10px] text-zinc-400">
                {tr('تعتيم سفلي', 'Ombre')} ({scrimVal}%)
              </span>
              <input
                type="range"
                min={45}
                max={100}
                step={5}
                value={scrimVal}
                onChange={(e) =>
                  updateResult({ scrimIntensity: Number(e.target.value) })
                }
                className="w-full accent-[#DCF41A]"
              />
            </div>
          </div>
        )}
      </section>

      {/* 2. Competition Logo & Teams / Scores */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-3">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-[11px] font-display font-bold text-zinc-200">
              {tr('شعار البطولة أعلى الإطار', 'Logo de la compétition en haut du cadre')}
            </label>
            {result.competitionLogo && (
              <button
                type="button"
                onClick={() => updateResult({ competitionLogo: '' })}
                className="text-[10.5px] font-display font-bold text-red-400 hover:text-red-300"
              >
                {tr('إزالة (إظهار نص)', 'Retirer (texte)')}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="w-12 h-12 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center p-1.5 shrink-0">
              {result.competitionLogo ? (
                <img
                  src={
                    result.competitionLogo.startsWith('https://')
                      ? `/api/image-proxy?url=${encodeURIComponent(
                          result.competitionLogo
                        )}&format=png`
                      : result.competitionLogo
                  }
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              ) : (
                <Trophy className="w-5 h-5 text-[#DCF41A]" />
              )}
            </div>

            <button
              type="button"
              onClick={() => setLogoPickerSide('competition')}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#DCF41A]/50 bg-[#DCF41A]/12 text-[#DCF41A] text-xs font-display font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
            >
              <Trophy className="w-4 h-4 shrink-0" />
              <span>{tr('اختيار شعار البطولة', 'Choisir le logo')}</span>
            </button>

            <label
              title={tr('رفع شعار البطولة من الجهاز', 'Importer un logo')}
              className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-200 inline-flex items-center justify-center cursor-pointer active:scale-95 transition-transform shrink-0"
            >
              <ImagePlus className="w-4 h-4" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleUploadLogo('competition', e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          {!result.competitionLogo && (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                value={result.competitionLabel}
                onChange={(e) => updateResult({ competitionLabel: e.target.value })}
                placeholder="CAF"
                className="w-full min-h-[40px] px-3 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-mono-tabular font-extrabold text-[#DCF41A] focus:outline-none focus:border-[#DCF41A]"
              />
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar" dir="ltr">
                {COMP_PRESETS.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => updateResult({ competitionLabel: code })}
                    className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-mono-tabular font-bold shrink-0 ${
                      result.competitionLabel.toUpperCase() === code
                        ? 'border-[#DCF41A] bg-[#DCF41A]/15 text-[#DCF41A]'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Two Teams Cards */}
        <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-zinc-800/80">
          {/* Right Team (Home) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-2.5 space-y-2">
            <span className="block text-[10.5px] font-display font-bold text-zinc-400">
              {tr('الفريق الأيمن', 'Équipe droite')}
            </span>
            <input
              type="text"
              value={result.homeTeamName}
              onChange={(e) => updateResult({ homeTeamName: e.target.value })}
              className="w-full h-9 px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-100"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-400 shrink-0">
                {tr('النتيجة', 'Score')}
              </span>
              <input
                type="text"
                dir="ltr"
                maxLength={3}
                value={result.homeScore}
                onChange={(e) => updateResult({ homeScore: e.target.value })}
                className="flex-1 h-9 rounded-lg bg-zinc-900 border border-zinc-800 text-center font-mono-tabular font-black text-base text-[#DCF41A]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLogoPickerSide('home')}
                className="flex-1 min-h-[36px] px-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-[10.5px] font-display font-bold inline-flex items-center justify-center gap-1"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('شعار/علم', 'Logo')}</span>
              </button>
              <label className="min-h-[36px] px-2 rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 text-[10.5px] font-display font-bold inline-flex items-center justify-center cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadLogo('home', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Left Team (Away) */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-950/75 p-2.5 space-y-2">
            <span className="block text-[10.5px] font-display font-bold text-zinc-400">
              {tr('الفريق الأيسر', 'Équipe gauche')}
            </span>
            <input
              type="text"
              value={result.awayTeamName}
              onChange={(e) => updateResult({ awayTeamName: e.target.value })}
              className="w-full h-9 px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-display font-bold text-zinc-100"
            />
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-400 shrink-0">
                {tr('النتيجة', 'Score')}
              </span>
              <input
                type="text"
                dir="ltr"
                maxLength={3}
                value={result.awayScore}
                onChange={(e) => updateResult({ awayScore: e.target.value })}
                className="flex-1 h-9 rounded-lg bg-zinc-900 border border-zinc-800 text-center font-mono-tabular font-black text-base text-[#DCF41A]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLogoPickerSide('away')}
                className="flex-1 min-h-[36px] px-2 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-300 text-[10.5px] font-display font-bold inline-flex items-center justify-center gap-1"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>{tr('شعار/علم', 'Logo')}</span>
              </button>
              <label className="min-h-[36px] px-2 rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 text-[10.5px] font-display font-bold inline-flex items-center justify-center cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadLogo('away', e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Goalscorers & Missed Penalties Editor */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-xs text-zinc-100">
            {tr('مسجلو الأهداف والأحداث بالدقائق', 'Buteurs & minutes')}
          </h3>
          {activeSourceMatchId && (
            <button
              type="button"
              disabled={fetchingEvents}
              onClick={() => void handleFetchScorersFromMatch()}
              className="min-h-[34px] px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-200 font-display font-bold text-[11px] inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {fetchingEvents ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5" />
              )}
              <span>{tr('جلب تلقائي', 'Auto')}</span>
            </button>
          )}
        </div>

        {fetchNotice && (
          <p className="text-[11px] font-body text-emerald-300">{fetchNotice}</p>
        )}

        {renderScorerSection('home')}
        {renderScorerSection('away')}
      </section>

      <FootballLogosPickerModal
        open={logoPickerSide !== false}
        title={
          logoPickerSide === 'competition'
            ? tr('اختيار شعار البطولة', 'Choisir le logo de la compétition')
            : undefined
        }
        initialType={logoPickerSide === 'competition' ? 'tournaments' : 'all'}
        initialQuery={
          logoPickerSide === 'competition'
            ? ''
            : logoPickerSide === 'home'
            ? result.homeTeamName
            : result.awayTeamName
        }
        onClose={() => setLogoPickerSide(false)}
        onSelect={(logoUrl) => {
          if (logoPickerSide === 'competition') {
            updateResult({ competitionLogo: logoUrl });
          } else if (logoPickerSide === 'home') {
            updateResult({ homeLogo: logoUrl });
          } else if (logoPickerSide === 'away') {
            updateResult({ awayLogo: logoUrl });
          }
          setLogoPickerSide(false);
        }}
      />

      <PlayerPhotoPickerModal
        open={playerPhotoPickerOpen}
        homeTeamName={result.homeTeamName}
        homeTeamId={config.matches[0]?.homeTeamId}
        awayTeamName={result.awayTeamName}
        awayTeamId={config.matches[0]?.awayTeamId}
        onClose={() => setPlayerPhotoPickerOpen(false)}
        onSelect={(url) => {
          updateResult({
            backgroundImageUrl: url,
            backgroundScale: 1,
            backgroundOffsetX: 0,
            backgroundOffsetY: 0,
          });
          setPlayerPhotoPickerOpen(false);
        }}
      />
    </div>
  );
};
