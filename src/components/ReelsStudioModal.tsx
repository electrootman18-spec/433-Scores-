import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Gauge,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TEMPLATE_DEFINITIONS } from '../data/defaults';
import { getTemplateLabel, useLanguage } from '../i18n';
import {
  AspectFormat,
  isStandingsTemplate,
  isTopScorersTemplate,
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';
import { ExtractedPortraits } from '../utils/portraitExtractor';
import {
  FacebookPostStyleId,
  generateAutoExportMeta,
  GeneratedExportMeta,
} from '../utils/exportTitleGenerator';
import {
  drawReelFrame,
  exportReelVideo,
  pickSupportedReelMimeType,
  prepareReelsAssets,
  ReelMotionStyle,
  ReelRenderOptions,
  ReelsPreparedAssets,
} from '../utils/reelsVideoEngine';

interface ReelsStudioModalProps {
  open: boolean;
  config: PosterConfig;
  portraits: ExtractedPortraits;
  initialTemplate?: ThemeTemplateId | null;
  onClose: () => void;
}

const MOTION_STYLES: Array<{
  id: ReelMotionStyle;
  labelAr: string;
  labelFr: string;
  descAr: string;
  descFr: string;
}> = [
  {
    id: 'cinematic',
    labelAr: 'سينمائي',
    labelFr: 'Cinématique',
    descAr: 'دخول متدرج وإضاءة ملعب',
    descFr: 'Entrée fluide & halo',
  },
  {
    id: 'broadcast',
    labelAr: 'بث تلفزيوني',
    labelFr: 'TV Broadcast',
    descAr: 'انزلاق رياضي سريع وحاد',
    descFr: 'Glissement TV précis',
  },
  {
    id: 'zoom-pulse',
    labelAr: 'زوم ديناميكي',
    labelFr: 'Zoom Dynamique',
    descAr: 'نبض وتكبير احترافي',
    descFr: 'Pulse & zoom pro',
  },
  {
    id: 'cascade',
    labelAr: 'تتابع الصفوف',
    labelFr: 'Cascade',
    descAr: 'ظهور متتابع لكل صف',
    descFr: 'Apparition en cascade',
  },
];

const DURATIONS = [6, 10, 15, 30, 45, 60] as const;

const SPEED_PRESETS: Array<{ value: number; label: string }> = [
  { value: 0.5, label: '0.5x' },
  { value: 0.75, label: '0.75x' },
  { value: 1, label: '1x' },
  { value: 1.5, label: '1.5x' },
  { value: 2, label: '2x' },
];

const ASPECTS: Array<{
  id: AspectFormat;
  labelAr: string;
  labelFr: string;
}> = [
  { id: '9:16', labelAr: '9:16 ريلز', labelFr: '9:16 Reels' },
  { id: '4:5', labelAr: '4:5 منشور', labelFr: '4:5 Post' },
  { id: '1:1', labelAr: '1:1 مربع', labelFr: '1:1 Carré' },
];

function formatTimeSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mins = Math.floor(clamped / 60);
  const rem = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const ReelsStudioModal: React.FC<ReelsStudioModalProps> = ({
  open,
  config,
  portraits,
  initialTemplate,
  onClose,
}) => {
  const { lang, tr } = useLanguage();

  const [activeTemplate, setActiveTemplate] = useState<ThemeTemplateId>(
    initialTemplate || config.template
  );
  const [aspect, setAspect] = useState<AspectFormat>('9:16');
  const [style, setStyle] = useState<ReelMotionStyle>('cinematic');
  const [durationSec, setDurationSec] = useState<number>(10);
  const [motionSpeed, setMotionSpeed] = useState<number>(1);
  const [enableParticles, setEnableParticles] = useState<boolean>(true);
  const [enableSheen, setEnableSheen] = useState<boolean>(true);

  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioMuted, setAudioMuted] = useState<boolean>(false);

  const [assets, setAssets] = useState<ReelsPreparedAssets | null>(null);
  const [preparing, setPreparing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const [exporting, setExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportDoneMsg, setExportDoneMsg] = useState<string | null>(null);
  const [exportedMeta, setExportedMeta] = useState<GeneratedExportMeta | null>(
    null
  );
  const [reelPostStyle, setReelPostStyle] =
    useState<FacebookPostStyleId>('viral-short');
  const [copiedReelCaption, setCopiedReelCaption] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const currentTimeRef = useRef<number>(0);

  const supportedFormat = useMemo(() => pickSupportedReelMimeType(), []);

  // Sync active template when modal opens
  useEffect(() => {
    if (!open) return;
    setActiveTemplate(initialTemplate || config.template);
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setIsPlaying(true);
    setErrorMsg(null);
    setExportDoneMsg(null);
  }, [open, initialTemplate, config.template]);

  // Escape key closes modal when not exporting
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, exporting, onClose]);

  // Manage preview audio object URL
  const audioUrl = useMemo(() => {
    if (!audioFile) return null;
    return URL.createObjectURL(audioFile);
  }, [audioFile]);

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  // Effective config for rendering the active template
  const effectiveConfig = useMemo<PosterConfig>(
    () => ({
      ...config,
      template: activeTemplate,
      aspect,
    }),
    [config, activeTemplate, aspect]
  );

  // Prepare crisp layered canvas assets whenever modal opens or template/aspect/config changes
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPreparing(true);
    setErrorMsg(null);
    setExportDoneMsg(null);

    prepareReelsAssets(effectiveConfig, portraits, aspect, 2)
      .then((prepared) => {
        if (cancelled) return;
        if (!prepared) {
          setAssets(null);
          setErrorMsg(
            tr(
              'تعذر تجهيز التصميم للفيديو. تأكد من وجود مباريات أو جدول ترتيب.',
              'Impossible de préparer le visuel. Vérifiez les matchs ou le classement.'
            )
          );
        } else {
          setAssets(prepared);
          currentTimeRef.current = 0;
          setCurrentTime(0);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAssets(null);
          setErrorMsg(
            tr(
              'حدث خطأ أثناء تجهيز طبقات الريلز.',
              'Erreur lors de la préparation des calques Reels.'
            )
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPreparing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, effectiveConfig, portraits, aspect, tr]);

  const renderOptions = useMemo<ReelRenderOptions>(
    () => ({
      style,
      durationSec,
      aspect,
      enableParticles,
      enableSheen,
      motionSpeed,
      fps: 30,
    }),
    [style, durationSec, aspect, enableParticles, enableSheen, motionSpeed]
  );

  // Real-time preview animation loop
  useEffect(() => {
    if (!open || !assets || !canvasRef.current) return;
    const canvas = canvasRef.current;
    if (canvas.width !== assets.width || canvas.height !== assets.height) {
      canvas.width = assets.width;
      canvas.height = assets.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Draw immediately for paused or initial frame
    drawReelFrame(ctx, assets, renderOptions, currentTimeRef.current);

    if (!isPlaying || exporting) return;

    let rafId = 0;
    let lastPerf = performance.now();
    let lastUiSync = lastPerf;

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastPerf) / 1000);
      lastPerf = now;

      let nextT = currentTimeRef.current + dt;
      if (nextT >= durationSec) {
        nextT = 0;
        if (audioElRef.current && audioUrl && !audioMuted) {
          try {
            audioElRef.current.currentTime = 0;
            audioElRef.current.play().catch(() => {});
          } catch {}
        }
      }
      currentTimeRef.current = nextT;
      drawReelFrame(ctx, assets, renderOptions, nextT);

      if (now - lastUiSync > 65) {
        lastUiSync = now;
        setCurrentTime(nextT);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [open, assets, renderOptions, isPlaying, exporting, durationSec, audioUrl, audioMuted]);

  // Sync optional preview audio with play/pause state
  useEffect(() => {
    const el = audioElRef.current;
    if (!el || !audioUrl) return;
    el.muted = audioMuted;
    if (open && isPlaying && !exporting && !preparing && assets) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [open, isPlaying, exporting, preparing, assets, audioUrl, audioMuted]);

  // Cleanup active export on unmount or close
  useEffect(() => {
    if (!open && abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, [open]);

  if (!open) return null;

  const hasMatches = config.matches.length > 0;
  const hasStandings = Boolean(config.standings && config.standings.length > 0);
  const hasTopScorers = Boolean(config.topScorers && config.topScorers.length > 0);

  const activeTemplateDef = TEMPLATE_DEFINITIONS.find(
    (t) => t.id === activeTemplate
  );
  const activeTemplateName = activeTemplateDef
    ? getTemplateLabel(
        activeTemplateDef.id,
        activeTemplateDef.nameAr,
        activeTemplateDef.subtitleAr,
        lang
      ).name
    : '';

  const handleReplay = () => {
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setIsPlaying(true);
    if (audioElRef.current && audioUrl) {
      try {
        audioElRef.current.currentTime = 0;
        if (!audioMuted) audioElRef.current.play().catch(() => {});
      } catch {}
    }
  };

  const handleScrub = (val: number) => {
    currentTimeRef.current = val;
    setCurrentTime(val);
    if (assets && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) drawReelFrame(ctx, assets, renderOptions, val);
    }
    if (audioElRef.current && audioUrl) {
      try {
        audioElRef.current.currentTime = val % (audioElRef.current.duration || durationSec);
      } catch {}
    }
  };

  const handleExport = async () => {
    if (!assets || exporting) return;
    setErrorMsg(null);
    setExportDoneMsg(null);
    setExporting(true);
    setExportProgress(0);
    setIsPlaying(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await exportReelVideo({
        assets,
        options: renderOptions,
        audioFile,
        onProgress: (pct) => setExportProgress(pct),
        signal: controller.signal,
      });

      const meta = generateAutoExportMeta(effectiveConfig, result.extension);
      const blobUrl = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = meta.reelFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);

      setExportedMeta(meta);
      setReelPostStyle('viral-short');
      setCopiedReelCaption(false);
      setExportDoneMsg(
        tr(
          `تم تحميل فيديو الريلز بنجاح (.${result.extension.toUpperCase()})`,
          `Vidéo Reel téléchargée (.${result.extension.toUpperCase()})`
        )
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg !== 'ABORTED') {
        setErrorMsg(
          msg ||
            tr(
              'تعذر تصدير الفيديو في هذا المتصفح. جرب متصفح Chrome أو Safari.',
              'Échec export vidéo. Essayez Chrome ou Safari.'
            )
        );
      }
    } finally {
      abortControllerRef.current = null;
      setExporting(false);
    }
  };

  const handleCancelExport = () => {
    abortControllerRef.current?.abort();
  };

  const stageAspectClass =
    aspect === '9:16'
      ? 'aspect-[9/16] h-[310px]'
      : aspect === '4:5'
      ? 'aspect-[4/5] h-[290px]'
      : 'aspect-square h-[265px]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tr('ستوديو فيديو الريلز', 'Studio Vidéo Reels')}
      className="absolute inset-0 z-50 bg-[#090A0D] flex flex-col overflow-hidden"
    >
      {/* Hidden audio element for live preview */}
      {audioUrl && (
        <audio ref={audioElRef} src={audioUrl} loop preload="auto" />
      )}
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          setAudioFile(f);
          setExportDoneMsg(null);
          e.target.value = '';
        }}
      />

      {/* Top Header */}
      <div className="h-[52px] shrink-0 px-3.5 flex items-center justify-between gap-2 bg-[#0D0F14] border-b border-zinc-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center text-zinc-950 shrink-0 shadow-sm">
            <Film className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-sm text-zinc-100 leading-tight truncate">
              {tr('ستوديو فيديو الريلز', 'Studio Vidéo Reels')}
            </h2>
            <p className="font-body text-[10px] text-amber-400/90 truncate">
              {activeTemplateName} · {aspect}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={exporting}
          aria-label={tr('إغلاق', 'Fermer')}
          className="w-9 h-9 rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white disabled:opacity-40 flex items-center justify-center active:scale-95 transition-transform shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Live Preview Stage */}
      <div className="shrink-0 bg-[#050608] border-b border-zinc-800/80 px-3 py-3 flex flex-col items-center gap-2.5">
        <div
          onClick={() => {
            if (!exporting && assets) setIsPlaying((p) => !p);
          }}
          className={`relative ${stageAspectClass} max-w-full rounded-2xl overflow-hidden border border-zinc-800/90 bg-zinc-950 shadow-[0_14px_40px_rgba(0,0,0,0.75)] cursor-pointer select-none flex items-center justify-center`}
        >
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />

          {preparing && (
            <div className="absolute inset-0 bg-black/75 backdrop-blur-xs flex flex-col items-center justify-center gap-2 px-4 text-center">
              <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
              <span className="font-display font-bold text-xs text-zinc-200">
                {tr('جارٍ تجهيز مشاهد الريلز...', 'Préparation du Reel...')}
              </span>
            </div>
          )}

          {!preparing && !isPlaying && !exporting && assets && (
            <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
              <div className="w-12 h-12 rounded-full bg-black/70 border border-white/25 backdrop-blur-sm flex items-center justify-center text-amber-400 shadow-lg">
                <Play className="w-5 h-5 fill-current translate-x-0.5" />
              </div>
            </div>
          )}

          {exporting && (
            <div className="absolute inset-0 bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center gap-2 px-4 text-center">
              <Loader2 className="w-7 h-7 text-amber-400 animate-spin" />
              <span className="font-display font-extrabold text-sm text-white">
                {exportProgress}%
              </span>
              <span className="font-body text-[11px] text-zinc-300">
                {tr('جارٍ تسجيل الفيديو بجودة HD...', 'Enregistrement HD en cours...')}
              </span>
            </div>
          )}
        </div>

        {/* Transport Bar */}
        <div className="w-full flex items-center gap-2 px-1">
          <button
            type="button"
            disabled={!assets || exporting}
            onClick={() => setIsPlaying((p) => !p)}
            aria-label={isPlaying ? tr('إيقاف مؤقت', 'Pause') : tr('تشغيل', 'Lire')}
            className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 disabled:opacity-40 flex items-center justify-center active:scale-95 transition-transform shrink-0"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
          </button>

          <button
            type="button"
            disabled={!assets || exporting}
            onClick={handleReplay}
            aria-label={tr('إعادة من البداية', 'Rejouer')}
            className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-300 disabled:opacity-40 flex items-center justify-center active:scale-95 transition-transform shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <input
            type="range"
            min={0}
            max={durationSec}
            step={0.05}
            value={Math.min(durationSec, currentTime)}
            disabled={!assets || exporting}
            onChange={(e) => handleScrub(Number(e.target.value))}
            className="flex-1 accent-amber-500 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
          />

          <span className="font-mono-tabular text-[10px] font-bold text-zinc-400 shrink-0 min-w-[66px] text-center">
            {formatTimeSec(currentTime)} / {formatTimeSec(durationSec)}
          </span>
        </div>
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-4">
        {/* Quick Template Switcher across all 8 designs */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="font-display font-bold text-[11px] text-zinc-300">
              {tr('التصميم (جميع القوالب)', 'Design (tous les modèles)')}
            </label>
            <span className="font-mono-tabular text-[10px] text-zinc-500">
              {TEMPLATE_DEFINITIONS.length} {tr('تصاميم', 'modèles')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {TEMPLATE_DEFINITIONS.map((tpl, idx) => {
              const isSelected = activeTemplate === tpl.id;
              const disabledTpl =
                exporting ||
                (tpl.id === 'expected-lineup' ||
                tpl.id === 'official-lineup-blue' ||
                tpl.id === 'lineup-ucl-navy' ||
                tpl.id === 'fulltime-result-frame' ||
                tpl.id === 'knockout-bracket'
                  ? false
                  : isStandingsTemplate(tpl.id)
                  ? !hasStandings
                  : isTopScorersTemplate(tpl.id)
                  ? !hasTopScorers
                  : !hasMatches);
              const label = getTemplateLabel(
                tpl.id,
                tpl.nameAr,
                tpl.subtitleAr,
                lang
              ).name;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={disabledTpl}
                  onClick={() => setActiveTemplate(tpl.id)}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-display font-bold whitespace-nowrap shrink-0 transition-all disabled:opacity-35 ${
                    isSelected
                      ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                      : 'border-zinc-800 bg-zinc-900/90 text-zinc-300'
                  }`}
                >
                  {tr(`تصميم ${idx + 1}`, `Design ${idx + 1}`)} · {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Motion Presets */}
        <div className="space-y-1.5">
          <label className="font-display font-bold text-[11px] text-zinc-300 block">
            {tr('نمط الحركة الاحترافية', 'Style d’animation')}
          </label>
          <div className="grid grid-cols-2 gap-2">
            {MOTION_STYLES.map((item) => {
              const selected = style === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={exporting}
                  onClick={() => {
                    setStyle(item.id);
                    currentTimeRef.current = 0;
                    setCurrentTime(0);
                    setIsPlaying(true);
                  }}
                  className={`p-2.5 rounded-xl border text-start transition-all disabled:opacity-45 ${
                    selected
                      ? 'border-amber-400 bg-amber-500/12 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900/70 text-zinc-300'
                  }`}
                >
                  <div className="font-display font-bold text-xs flex items-center justify-between gap-1">
                    <span>{tr(item.labelAr, item.labelFr)}</span>
                    {selected && (
                      <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="font-body text-[10px] text-zinc-400 mt-0.5 leading-snug">
                    {tr(item.descAr, item.descFr)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Aspect Ratio */}
        <div className="space-y-1.5">
          <label className="font-display font-bold text-[11px] text-zinc-300 block">
            {tr('أبعاد الفيديو', 'Format')}
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {ASPECTS.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={exporting}
                onClick={() => setAspect(a.id)}
                className={`py-2 px-2 rounded-xl border text-[11px] font-display font-bold transition-all disabled:opacity-45 ${
                  aspect === a.id
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {tr(a.labelAr, a.labelFr)}
              </button>
            ))}
          </div>
        </div>

        {/* Duration Control (3s up to 60s) */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="font-display font-bold text-[11px] text-zinc-200">
              {tr('مدة الريلز (حتى 60 ثانية)', 'Durée du Reel (jusqu’à 60s)')}
            </label>
            <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-300 font-mono-tabular text-[11px] font-bold">
              {durationSec} {tr('ثانية', 'sec')}
            </span>
          </div>
          <input
            type="range"
            min={4}
            max={60}
            step={1}
            value={durationSec}
            disabled={exporting}
            onChange={(e) => {
              const nextDur = Number(e.target.value);
              setDurationSec(nextDur);
              if (currentTimeRef.current >= nextDur) {
                currentTimeRef.current = 0;
                setCurrentTime(0);
              }
            }}
            className="w-full accent-amber-500 h-1.5 bg-zinc-800 rounded-lg cursor-pointer disabled:opacity-45"
          />
          <div className="grid grid-cols-6 gap-1">
            {DURATIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={exporting}
                onClick={() => {
                  setDurationSec(sec);
                  currentTimeRef.current = 0;
                  setCurrentTime(0);
                }}
                className={`py-1.5 px-1 rounded-xl border text-[10px] font-mono-tabular font-bold transition-all disabled:opacity-45 ${
                  durationSec === sec
                    ? 'border-amber-400 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        {/* Speed Control (Slow Down / Speed Up Reels) */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="font-display font-bold text-[11px] text-zinc-200 inline-flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{tr('سرعة الريلز (تسريع / تخفيض)', 'Vitesse du Reel (lent / rapide)')}</span>
            </label>
            <span className="px-2 py-0.5 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 font-mono-tabular text-[11px] font-bold">
              {motionSpeed.toFixed(motionSpeed % 1 === 0 ? 0 : 2)}x ·{' '}
              {motionSpeed < 0.9
                ? tr('بطيء', 'Lent')
                : motionSpeed > 1.15
                ? tr('سريع', 'Rapide')
                : tr('عادي', 'Normal')}
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2.5}
            step={0.25}
            value={motionSpeed}
            disabled={exporting}
            onChange={(e) => {
              setMotionSpeed(Number(e.target.value));
            }}
            className="w-full accent-sky-400 h-1.5 bg-zinc-800 rounded-lg cursor-pointer disabled:opacity-45"
          />
          <div className="grid grid-cols-5 gap-1">
            {SPEED_PRESETS.map((sp) => (
              <button
                key={sp.value}
                type="button"
                disabled={exporting}
                onClick={() => {
                  setMotionSpeed(sp.value);
                  currentTimeRef.current = 0;
                  setCurrentTime(0);
                  setIsPlaying(true);
                }}
                className={`py-1.5 px-1 rounded-xl border text-[10px] font-mono-tabular font-bold transition-all disabled:opacity-45 ${
                  Math.abs(motionSpeed - sp.value) < 0.01
                    ? 'border-sky-400 bg-sky-500/15 text-sky-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Effects Toggles */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={() => setEnableParticles((v) => !v)}
            className={`min-h-[42px] px-3 rounded-xl border text-[11px] font-display font-bold flex items-center justify-between gap-2 transition-all disabled:opacity-45 ${
              enableParticles
                ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              {tr('إضاءة وجزيئات', 'Particules')}
            </span>
            <span className="text-[10px] font-mono-tabular">
              {enableParticles ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => setEnableSheen((v) => !v)}
            className={`min-h-[42px] px-3 rounded-xl border text-[11px] font-display font-bold flex items-center justify-between gap-2 transition-all disabled:opacity-45 ${
              enableSheen
                ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-300'
                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
            }`}
          >
            <span className="truncate">{tr('لمعان زجاجي', 'Reflet pro')}</span>
            <span className="text-[10px] font-mono-tabular">
              {enableSheen ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Optional Audio Track */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-zinc-800 flex items-center justify-center text-amber-400 shrink-0">
              <Music className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-xs text-zinc-200 truncate">
                {audioFile
                  ? audioFile.name
                  : tr('موسيقى خلفية (اختياري)', 'Musique de fond (optionnel)')}
              </div>
              <div className="font-body text-[10px] text-zinc-400 truncate">
                {audioFile
                  ? tr('تُدمج تلقائياً مع تلاشي ناعم', 'Mixée avec fondu automatique')
                  : tr('MP3 / WAV / M4A من جهازك', 'MP3 / WAV / M4A local')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {audioFile ? (
              <>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setAudioMuted((m) => !m)}
                  aria-label={audioMuted ? tr('تشغيل الصوت', 'Activer son') : tr('كتم الصوت', 'Couper son')}
                  className="w-8 h-8 rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-200 flex items-center justify-center disabled:opacity-40"
                >
                  {audioMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => setAudioFile(null)}
                  aria-label={tr('حذف الصوت', 'Retirer audio')}
                  className="w-8 h-8 rounded-xl border border-red-500/30 bg-red-500/10 text-red-300 flex items-center justify-center disabled:opacity-40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={exporting}
                onClick={() => audioInputRef.current?.click()}
                className="px-3 h-8 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-[11px] font-display font-bold disabled:opacity-40 transition-colors"
              >
                {tr('إضافة صوت', 'Ajouter')}
              </button>
            )}
          </div>
        </div>

        {/* Error / Success Messages */}
        {errorMsg && (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-body text-red-200">
            {errorMsg}
          </div>
        )}
        {exportDoneMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 space-y-2">
            <div className="text-xs font-display font-bold text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{exportDoneMsg}</span>
            </div>
            {exportedMeta && (() => {
              const activeVar =
                exportedMeta.variants.find((v) => v.id === reelPostStyle) ||
                exportedMeta.variants[0];
              return (
                <div className="rounded-lg bg-zinc-950/80 border border-zinc-800/90 p-2.5 space-y-2">
                  <div className="grid grid-cols-3 gap-1">
                    {exportedMeta.variants.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setReelPostStyle(v.id);
                          setCopiedReelCaption(false);
                        }}
                        className={`min-h-[28px] px-1.5 rounded-lg text-[10px] font-display font-bold border transition-colors ${
                          v.id === activeVar.id
                            ? 'border-blue-500 bg-blue-500/20 text-blue-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {lang === 'fr' ? v.labelFr : v.labelAr}
                      </button>
                    ))}
                  </div>
                  <pre className="text-[11px] font-body text-zinc-200 whitespace-pre-wrap leading-relaxed max-h-28 overflow-y-auto select-all">
                    {activeVar.caption}
                  </pre>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(activeVar.caption);
                      } catch {
                        const ta = document.createElement('textarea');
                        ta.value = activeVar.caption;
                        ta.style.position = 'fixed';
                        ta.style.opacity = '0';
                        document.body.appendChild(ta);
                        ta.select();
                        try {
                          document.execCommand('copy');
                        } catch {}
                        document.body.removeChild(ta);
                      }
                      setCopiedReelCaption(true);
                      window.setTimeout(() => setCopiedReelCaption(false), 2000);
                    }}
                    className={`w-full min-h-[34px] px-2.5 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      copiedReelCaption
                        ? 'border-emerald-500 bg-emerald-500/25 text-emerald-200'
                        : 'border-blue-500/60 bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {copiedReelCaption ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedReelCaption
                        ? tr('تم نسخ منشور فيسبوك', 'Post Facebook copié')
                        : tr('نسخ منشور فيسبوك جاهز', 'Copier le post Facebook')}
                    </span>
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Sticky Export Action Footer */}
      <div className="shrink-0 p-3 bg-[#0D0F14] border-t border-zinc-800/90 space-y-2">
        {exporting ? (
          <div className="space-y-2">
            <div className="w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-150"
                style={{ width: `${Math.max(4, exportProgress)}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-xs text-zinc-300">
                {tr('جارٍ التصدير...', 'Exportation...')} {exportProgress}%
              </span>
              <button
                type="button"
                onClick={handleCancelExport}
                className="px-3.5 py-1.5 rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-200 text-xs font-display font-bold active:scale-95 transition-transform"
              >
                {tr('إلغاء', 'Annuler')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleExport}
            disabled={!assets || preparing}
            className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 disabled:opacity-40 text-zinc-950 font-display font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-transform shadow-lg shadow-amber-500/15"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {tr('تحميل فيديو الريلز HD', 'Télécharger Reel HD')}
            </span>
            <span className="px-1.5 py-0.5 rounded-md bg-black/20 text-[10px] font-mono-tabular font-bold uppercase">
              {supportedFormat.extension}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
