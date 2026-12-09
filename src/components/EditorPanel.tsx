import React, { useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpDown,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Contrast,
  FlipHorizontal,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  Sun,
  Trash2,
  Upload,
  UserSearch,
  ZoomIn,
} from 'lucide-react';
import { normalizeUploadedLogoDataUrl } from '../utils/logoNormalizer';
import {
  BROADCAST_CHANNEL_PRESETS,
  isBroadcastBadgeSupportedTemplate,
} from '../utils/broadcastChannelBrand';
import { BroadcastChannelLogo } from './BroadcastChannelLogo';
import {
  getDesignNumber,
  getDesignShortHint,
  LKOOORA_ONE_BADGE_CROP,
  LKOOORA_ONE_BADGE_URL,
  TEAM_PRESETS,
  TEMPLATE_DEFINITIONS,
} from '../data/defaults';
import { isLineupTemplate } from '../data/lineupFormations';
import { getTemplateLabel, useLanguage } from '../i18n';
import {
  AspectFormat,
  BackdropTexturePreset,
  CornerBrandBadgeId,
  ImageToneAdjustment,
  isStandingsTemplate as checkStandingsTemplate,
  isTopScorersTemplate as checkTopScorersTemplate,
  MatchItem,
  PlayerTransform,
  PosterConfig,
  PortraitStyle,
  resolveCornerBrandBadge,
  TeamFlagId,
  TemplateBackgroundConfig,
  ThemeTemplateId,
} from '../types/poster';
import {
  BACKGROUND_COLOR_PRESETS,
  getStandingsRenderData,
  getTemplateBackgroundConfig,
  getTemplateLogoScalePercent,
  getTemplateToneAdjustment,
} from './BroadcastPoster';
import { StandingsRankControl } from './StandingsRankControl';
import { isCircularFlagUrl, TeamFlagSvg } from './TeamFlag';
import {
  FootballLogosPickerModal,
  LogoPickerFilterType,
} from './FootballLogosPickerModal';
import { PlayerPhotoPickerModal } from './PlayerPhotoPickerModal';
import { ExpectedLineupEditor } from './ExpectedLineupEditor';
import { TimezoneSelectorChips } from './TimezonePickerModal';
import { getTimezonePreset } from '../timezone';
import { FulltimeResultEditor } from './FulltimeResultEditor';
import { KnockoutBracketEditor } from './KnockoutBracketEditor';
import { TopScorersEditor } from './TopScorersEditor';
import { resolveFocusTeam } from '../utils/teamResultsUtils';

interface EditorPanelProps {
  mode: 'style' | 'matches';
  config: PosterConfig;
  onChange: (next: PosterConfig) => void;
  onSelectTemplate: (template: ThemeTemplateId) => void;
  onReset: () => void;
  onGoToMatches: () => void;
  loadingPreviousLineup?: boolean;
  knockoutLoading?: boolean;
  knockoutError?: string | null;
  onSyncKnockoutTournament?: (leagueId: string, refresh?: boolean) => Promise<void> | void;
}

const COLOR_PRESET_FR: Record<string, string> = {
  obsidian: 'Anthracite',
  'royal-blue': 'Bleu royal',
  'emerald-night': 'Émeraude',
  'crimson-arena': 'Bordeaux',
  'amber-dusk': 'Bronze',
  'ivory-paper': 'Papier clair',
};

export const EditorPanel: React.FC<EditorPanelProps> = ({
  mode,
  config,
  onChange,
  onSelectTemplate,
  onReset,
  onGoToMatches,
  loadingPreviousLineup,
  knockoutLoading,
  knockoutError,
  onSyncKnockoutTournament,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(
    config.matches[0]?.id ?? null
  );
  const [logoPickerTarget, setLogoPickerTarget] = useState<{
    kind: 'league' | 'team' | 'match-league';
    matchId?: string;
    side?: 'homeCustomLogo' | 'awayCustomLogo';
    initialType: LogoPickerFilterType;
    initialQuery: string;
    title: string;
  } | null>(null);
  const [playerPickerTarget, setPlayerPickerTarget] = useState<{
    matchId?: string;
    field:
      | 'customPortraitUrl'
      | 'homePlayerUrl'
      | 'awayPlayerUrl'
      | 'teamResultsPlayerUrl';
    initialSide?: 'home' | 'away';
  } | null>(null);

  const accentOptions = [
    { label: tr('الافتراضي', 'Défaut'), value: undefined },
    { label: tr('ذهبي', 'Or'), value: '#EAB308' },
    { label: tr('زمردي', 'Émeraude'), value: '#10B981' },
    { label: tr('سماوي', 'Ciel'), value: '#38BDF8' },
    { label: tr('قرمزي', 'Cramoisi'), value: '#DC2626' },
    { label: tr('برتقالي', 'Orange'), value: '#F97316' },
  ];

  const isFixturesTemplate =
    config.template === 'serie-a-fixtures' ||
    config.template === 'weekend-schedule-gold';
  const isHeroTemplate = config.template === 'matchday-hero';
  const isStandingsTemplate = checkStandingsTemplate(config.template);
  const isTopScorersTemplate = checkTopScorersTemplate(config.template);
  const isTeamResultsTemplate = config.template === 'team-results-pro';
  const isPurpleGoldTemplate = config.template === 'purple-gold-matchday';
  const isEmeraldDualTemplate = config.template === 'emerald-dual-time';
  const isExpectedLineupTemplate = isLineupTemplate(config.template);
  const isFulltimeResultTemplate = config.template === 'fulltime-result-frame';
  const isScoresGoldStripTemplate = config.template === 'scores-gold-strip';
  const isNeonMatchdayTemplate = config.template === 'neon-matchday-frame';
  const isKnockoutBracketTemplate = config.template === 'knockout-bracket';
  const isGoldVsMatchcardTemplate = config.template === 'gold-vs-matchcard';
  const isCyanSplitTemplate = config.template === 'cyan-split-matchday';
  const activeTemplateDef = TEMPLATE_DEFINITIONS.find(
    (t) => t.id === config.template
  );
  const currentDesignLabel = `${tr(
    `تصميم ${getDesignNumber(config.template)}`,
    `Design ${getDesignNumber(config.template)}`
  )} · ${
    getDesignShortHint(config.template, lang) ||
    getTemplateLabel(
      config.template,
      activeTemplateDef?.nameAr || 'مباريات اليوم',
      '',
      lang
    ).name
  }`;
  const { groupNames: standingsGroups, totalGroupRows } =
    getStandingsRenderData(config);
  const toneAdjustment = getTemplateToneAdjustment(config);
  const isToneModified =
    toneAdjustment.brightness !== 100 || toneAdjustment.contrast !== 100;

  const bgConfig = getTemplateBackgroundConfig(config);
  const isBgModified =
    bgConfig.colorPreset !== 'default' ||
    Boolean(bgConfig.barColor) ||
    bgConfig.backdropType !== 'default' ||
    typeof bgConfig.backdropOpacity === 'number';

  const logoScalePercent = getTemplateLogoScalePercent(config);
  const isLogoScaleModified = logoScalePercent !== 100;

  const updateLogoScale = (percent: number) => {
    const clamped = Math.max(60, Math.min(150, Math.round(percent)));
    onChange({
      ...config,
      templateLogoScales: {
        ...(config.templateLogoScales || {}),
        [config.template]: clamped,
      },
    });
  };

  const resetLogoScale = () => {
    const nextMap = { ...(config.templateLogoScales || {}) };
    delete nextMap[config.template];
    onChange({
      ...config,
      templateLogoScales: nextMap,
    });
  };

  const applyLogoScaleToAll = () => {
    const nextMap: Partial<Record<ThemeTemplateId, number>> = {};
    for (const tpl of TEMPLATE_DEFINITIONS) {
      nextMap[tpl.id] = logoScalePercent;
    }
    onChange({
      ...config,
      templateLogoScales: nextMap,
    });
  };

  const updateToneAdjustment = (patch: Partial<ImageToneAdjustment>) => {
    onChange({
      ...config,
      templateAdjustments: {
        ...(config.templateAdjustments || {}),
        [config.template]: {
          ...toneAdjustment,
          ...patch,
        },
      },
    });
  };

  const resetToneAdjustment = () => {
    onChange({
      ...config,
      templateAdjustments: {
        ...(config.templateAdjustments || {}),
        [config.template]: { brightness: 100, contrast: 100 },
      },
    });
  };

  const updateBackgroundConfig = (
    patch: Partial<TemplateBackgroundConfig>,
    enableBackdrop?: boolean
  ) => {
    const nextBg: TemplateBackgroundConfig = {
      ...bgConfig,
      ...patch,
    };
    onChange({
      ...config,
      ...(typeof enableBackdrop === 'boolean'
        ? { showStadiumBackdrop: enableBackdrop }
        : {}),
      templateBackgrounds: {
        ...(config.templateBackgrounds || {}),
        [config.template]: nextBg,
      },
    });
  };

  const resetBackgroundConfig = () => {
    const nextMap = { ...(config.templateBackgrounds || {}) };
    delete nextMap[config.template];
    onChange({
      ...config,
      showStadiumBackdrop: true,
      templateBackgrounds: nextMap,
    });
  };

  const applyBackgroundToAll = () => {
    const nextMap: Partial<Record<ThemeTemplateId, TemplateBackgroundConfig>> = {};
    for (const tpl of TEMPLATE_DEFINITIONS) {
      nextMap[tpl.id] = { ...bgConfig };
    }
    onChange({
      ...config,
      showStadiumBackdrop: bgConfig.backdropType !== 'none',
      templateBackgrounds: nextMap,
    });
  };

  const handleUploadCustomBackground = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateBackgroundConfig(
          {
            backdropType: 'custom',
            customBackdropUrl: reader.result,
            backdropOpacity:
              typeof bgConfig.backdropOpacity === 'number'
                ? bgConfig.backdropOpacity
                : 0.48,
          },
          true
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const updateMatch = (id: string, patch: Partial<MatchItem>) => {
    onChange({
      ...config,
      matches: config.matches.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  };

  const handleUploadPortrait = (
    id: string,
    file?: File,
    field: 'customPortraitUrl' | 'homePlayerUrl' | 'awayPlayerUrl' = 'customPortraitUrl'
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (field === 'customPortraitUrl') {
          updateMatch(id, {
            portraitSource: 'custom',
            customPortraitUrl: reader.result,
          });
        } else {
          updateMatch(id, { [field]: reader.result });
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUploadTeamLogo = (
    id: string,
    side: 'homeCustomLogo' | 'awayCustomLogo',
    file?: File
  ) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const normalized = await normalizeUploadedLogoDataUrl(reader.result);
        updateMatch(id, { [side]: normalized });
      }
    };
    reader.readAsDataURL(file);
  };

  const nationalTeams = TEAM_PRESETS.filter((t) => t.category === 'national');
  const clubTeams = TEAM_PRESETS.filter((t) => t.category === 'club');

  const removeMatch = (id: string) => {
    const remaining = config.matches.filter((m) => m.id !== id);
    onChange({ ...config, matches: remaining });
    if (expandedMatchId === id) {
      setExpandedMatchId(remaining[0]?.id ?? null);
    }
  };

  const swapMatches = () => {
    if (config.matches.length < 2) return;
    const next = [...config.matches];
    const tmp = next[0];
    next[0] = next[1];
    next[1] = tmp;
    onChange({ ...config, matches: next });
  };

  if (mode === 'style') {
    return (
      <div className="space-y-5">
        {/* Design Type Switcher */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-xs text-zinc-200">
              {tr('نوع التصميم', 'Type de design')}
            </h3>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 min-h-[36px] px-2 text-xs text-red-400 hover:text-red-300"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tr('مسح المباريات', 'Effacer les matchs')}</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {TEMPLATE_DEFINITIONS.map((tpl, idx) => {
              const num = idx + 1;
              const isActive =
                tpl.id === 'afcon-emerald'
                  ? !isFixturesTemplate &&
                    !isHeroTemplate &&
                    !isStandingsTemplate &&
                    !isTopScorersTemplate &&
                    !isTeamResultsTemplate &&
                    !isPurpleGoldTemplate &&
                    !isEmeraldDualTemplate &&
                    !isExpectedLineupTemplate &&
                    !isFulltimeResultTemplate &&
                    !isScoresGoldStripTemplate &&
                    !isNeonMatchdayTemplate &&
                    !isKnockoutBracketTemplate &&
                    !isGoldVsMatchcardTemplate &&
                    !isCyanSplitTemplate
                  : config.template === tpl.id;
              const isLastOdd =
                idx === TEMPLATE_DEFINITIONS.length - 1 &&
                TEMPLATE_DEFINITIONS.length % 2 === 1;
              const hint = getDesignShortHint(tpl.id, lang);

              const activeClass =
                tpl.id === 'afcon-emerald'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : tpl.id === 'matchday-hero'
                  ? 'border-cyan-400 bg-cyan-400/15 text-cyan-300'
                  : tpl.id === 'serie-a-fixtures'
                  ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                  : tpl.id === 'weekend-schedule-gold'
                  ? 'border-yellow-400 bg-yellow-400/15 text-yellow-300'
                  : tpl.id === 'purple-gold-matchday'
                  ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                  : tpl.id === 'team-results-pro'
                  ? 'border-emerald-400 bg-emerald-400/15 text-emerald-300'
                  : tpl.id === 'emerald-dual-time'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : tpl.id === 'league-standings'
                  ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                  : tpl.id === 'standings-yellow-overlay'
                  ? 'border-[#F4EB3B] bg-[#F4EB3B]/20 text-[#F4EB3B]'
                  : tpl.id === 'standings-orange-pills'
                  ? 'border-[#F96302] bg-[#F45B00]/25 text-orange-300'
                  : tpl.id === 'top-scorers-gold-cards'
                  ? 'border-[#F4BE2C] bg-[#F4BE2C]/20 text-[#F6DA75]'
                  : tpl.id === 'league-top-scorers'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : tpl.id === 'expected-lineup'
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : tpl.id === 'official-lineup-blue'
                  ? 'border-yellow-400 bg-[#0044B8]/40 text-yellow-200'
                  : tpl.id === 'lineup-ucl-navy'
                  ? 'border-[#E8C568] bg-[#0A1E68]/60 text-[#F5DC8B]'
                  : tpl.id === 'scores-gold-strip'
                  ? 'border-[#FFB800] bg-[#FFB800]/20 text-[#FFD166]'
                  : tpl.id === 'neon-matchday-frame'
                  ? 'border-[#B5FF00] bg-black text-[#B5FF00]'
                  : tpl.id === 'knockout-bracket'
                  ? 'border-sky-400 bg-[#164080] text-[#F5D372]'
                  : tpl.id === 'gold-vs-matchcard'
                  ? 'border-[#F5B800] bg-black text-[#F5B800]'
                  : tpl.id === 'cyan-split-matchday'
                  ? 'border-[#00F0FF] bg-[#061336] text-[#00F0FF]'
                  : 'border-[#DCF41A] bg-[#DCF41A]/15 text-[#DCF41A]';

              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() =>
                    onSelectTemplate(
                      tpl.id === 'afcon-emerald' && isActive
                        ? config.template
                        : tpl.id
                    )
                  }
                  className={`${
                    isLastOdd ? 'col-span-2' : ''
                  } min-h-[44px] px-2.5 py-1.5 rounded-xl border text-xs font-display font-bold transition-colors flex flex-col items-center justify-center gap-0.5 ${
                    isActive
                      ? activeClass
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                  }`}
                >
                  <span className="leading-tight">
                    {tr(`تصميم ${num}`, `Design ${num}`)}
                  </span>
                  {hint && (
                    <span
                      className={`text-[10px] font-body font-medium leading-none truncate max-w-full ${
                        isActive ? 'opacity-85' : 'text-zinc-500'
                      }`}
                    >
                      {hint}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Template Color Style Picker (when Design 1 has multiple themes) */}
        {(() => {
          const designOneList = TEMPLATE_DEFINITIONS.filter(
            (t) =>
              t.id !== 'serie-a-fixtures' &&
              t.id !== 'weekend-schedule-gold' &&
              t.id !== 'matchday-hero' &&
              !checkStandingsTemplate(t.id) &&
              !checkTopScorersTemplate(t.id) &&
              t.id !== 'team-results-pro' &&
              t.id !== 'purple-gold-matchday' &&
              t.id !== 'emerald-dual-time' &&
              t.id !== 'fulltime-result-frame' &&
              t.id !== 'scores-gold-strip' &&
              t.id !== 'neon-matchday-frame' &&
              t.id !== 'knockout-bracket' &&
              t.id !== 'gold-vs-matchcard' &&
              t.id !== 'cyan-split-matchday' &&
              !isLineupTemplate(t.id)
          );
          if (
            designOneList.length <= 1 ||
            isFixturesTemplate ||
            isHeroTemplate ||
            isStandingsTemplate ||
            isTopScorersTemplate ||
            isTeamResultsTemplate ||
            isPurpleGoldTemplate ||
            isEmeraldDualTemplate ||
            isExpectedLineupTemplate ||
            isFulltimeResultTemplate ||
            isScoresGoldStripTemplate ||
            isNeonMatchdayTemplate ||
            isKnockoutBracketTemplate ||
            isGoldVsMatchcardTemplate ||
            isCyanSplitTemplate
          ) {
            return null;
          }
          return (
            <section className="space-y-2.5 pt-4 border-t border-zinc-800/80">
              <h3 className="font-display font-bold text-xs text-zinc-200">
                {tr('مظهر التصميم الأول', 'Thème du Design 1')}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {designOneList.map((tpl) => {
                  const selected = config.template === tpl.id;
                  const tplName = getTemplateLabel(
                    tpl.id,
                    tpl.nameAr,
                    tpl.subtitleAr,
                    lang
                  ).name;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id)}
                      className={`min-h-[48px] px-3 py-2.5 rounded-xl border transition-colors text-left ${
                        selected
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-zinc-800 bg-zinc-900/70'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-xs text-zinc-100">
                          {tplName}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {tpl.paletteSwatches.map((hex) => (
                            <span
                              key={hex}
                              className="w-2.5 h-2.5 rounded-full border border-white/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Aspect & Crest/Portrait Display */}
        <section className="space-y-2.5 pt-4 border-t border-zinc-800/80">
          <h3 className="font-display font-bold text-xs text-zinc-200">
            {tr('الأبعاد وتفاصيل العرض', "Format et options d'affichage")}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {tr('نسبة الصورة', 'Ratio')}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                {(
                  [
                    { id: '1:1', label: '1:1' },
                    { id: '4:5', label: '4:5' },
                    { id: '9:16', label: '9:16' },
                  ] as { id: AspectFormat; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChange({ ...config, aspect: opt.id })}
                    className={`min-h-[40px] rounded-lg text-[11px] font-mono-tabular font-bold transition-colors ${
                      config.aspect === opt.id
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {isFixturesTemplate ||
            isStandingsTemplate ||
            isTopScorersTemplate ||
            isTeamResultsTemplate ||
            isScoresGoldStripTemplate ? (
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('شعارات الفرق', 'Écussons des équipes')}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, showFlags: true })}
                    className={`min-h-[40px] rounded-lg text-xs font-display font-bold transition-colors ${
                      config.showFlags
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400'
                    }`}
                  >
                    {tr('إظهار', 'Afficher')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, showFlags: false })}
                    className={`min-h-[40px] rounded-lg text-xs font-display font-bold transition-colors ${
                      !config.showFlags
                        ? 'bg-zinc-800 text-zinc-100'
                        : 'text-zinc-400'
                    }`}
                  >
                    {tr('إخفاء', 'Masquer')}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  {tr('إطار الصورة (إن وُجدت)', 'Style du portrait')}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
                  {(
                    [
                      { id: 'blended', label: tr('مدمج', 'Fondu') },
                      { id: 'framed', label: tr('مُؤطّر', 'Cadre') },
                    ] as { id: PortraitStyle; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onChange({ ...config, portraitStyle: opt.id })
                      }
                      className={`min-h-[40px] rounded-lg text-xs font-display font-bold transition-colors ${
                        config.portraitStyle === opt.id
                          ? 'bg-zinc-800 text-zinc-100'
                          : 'text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Accent & Watermark */}
        <section className="space-y-2.5 pt-4 border-t border-zinc-800/80">
          <h3 className="font-display font-bold text-xs text-zinc-200">
            {tr('لون التمييز والعلامة المائية', "Couleur d'accent et filigrane")}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {accentOptions.map((opt) => {
              const active = config.accentColorOverride === opt.value;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() =>
                    onChange({ ...config, accentColorOverride: opt.value })
                  }
                  className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-xs transition-colors ${
                    active
                      ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {opt.value && (
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: opt.value }}
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="min-h-[44px] flex items-center justify-between px-3 rounded-xl bg-zinc-900 border border-zinc-800 cursor-pointer">
              <span className="text-xs text-zinc-300">
                {tr('إضاءة الملعب', 'Éclairage stade')}
              </span>
              <input
                type="checkbox"
                checked={config.showStadiumBackdrop}
                onChange={(e) =>
                  onChange({
                    ...config,
                    showStadiumBackdrop: e.target.checked,
                  })
                }
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            <label className="min-h-[44px] flex items-center justify-between px-3 rounded-xl bg-zinc-900 border border-zinc-800 cursor-pointer">
              <span className="text-xs text-zinc-300">
                {tr('العلامة المائية', 'Filigrane')}
              </span>
              <input
                type="checkbox"
                checked={config.showWatermark}
                onChange={(e) =>
                  onChange({ ...config, showWatermark: e.target.checked })
                }
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            {(() => {
              const activeBadge = resolveCornerBrandBadge(config);
              const setBadge = (next: CornerBrandBadgeId) =>
                onChange({
                  ...config,
                  cornerBrandBadge: next,
                  cyanSplitShow433: next === '433',
                });
              return (
                <div className="col-span-2 rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 space-y-2">
                  <div className="text-xs font-display font-bold text-zinc-200 truncate">
                    {tr(
                      'شعار العلامة أعلى اليسار (اختياري)',
                      'Badge de marque en haut à gauche (optionnel)'
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBadge('none')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center transition-colors ${
                        activeBadge === 'none'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tr('بدون', 'Aucun')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBadge('433')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                        activeBadge === '433'
                          ? 'border-[#E2FA1C] bg-[#E2FA1C]/15 text-[#E2FA1C]'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-[#E2FA1C] text-[#07090C] flex flex-col items-center justify-center shrink-0">
                        <span className="font-display font-black italic text-[7px] leading-none">
                          433
                        </span>
                        <span className="font-display font-black text-[3px] leading-none">
                          SCORES
                        </span>
                      </span>
                      <span>433</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBadge('lkooora-one')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                        activeBadge === 'lkooora-one'
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-full bg-[#040507] border border-white/25 relative overflow-hidden shrink-0">
                        <img
                          src={LKOOORA_ONE_BADGE_URL}
                          alt="Lkooora-one"
                          referrerPolicy="no-referrer"
                          className="absolute max-w-none pointer-events-none"
                          style={{
                            width: `${LKOOORA_ONE_BADGE_CROP.widthPct}%`,
                            height: `${LKOOORA_ONE_BADGE_CROP.heightPct}%`,
                            left: `${LKOOORA_ONE_BADGE_CROP.leftPct}%`,
                            top: `${LKOOORA_ONE_BADGE_CROP.topPct}%`,
                          }}
                        />
                      </span>
                      <span className="truncate">Lkooora-one</span>
                    </button>
                  </div>
                </div>
              );
            })()}

            {isBroadcastBadgeSupportedTemplate(config.template) && (() => {
              const showChannel = config.showBroadcastBadge === true;
              const showCommentator = config.showCommentatorBadge === true;
              const mode: 'none' | 'channel' | 'commentator' | 'both' =
                showChannel && showCommentator
                  ? 'both'
                  : showChannel
                  ? 'channel'
                  : showCommentator
                  ? 'commentator'
                  : 'none';
              const setBroadcastMode = (
                next: 'none' | 'channel' | 'commentator' | 'both'
              ) =>
                onChange({
                  ...config,
                  showBroadcastBadge: next === 'channel' || next === 'both',
                  showCommentatorBadge: next === 'commentator' || next === 'both',
                });
              return (
                <div className="col-span-2 rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 space-y-2">
                  <div className="text-xs font-display font-bold text-zinc-200 truncate">
                    {tr(
                      'القناة الناقلة والمعلق (اختياري)',
                      'Chaîne TV & commentateur (optionnel)'
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBroadcastMode('none')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center transition-colors ${
                        mode === 'none'
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tr('بدون', 'Aucun')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastMode('both')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center transition-colors ${
                        mode === 'both'
                          ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-zinc-100'
                      }`}
                    >
                      {tr('القناة والمعلق', 'Chaîne & commentateur')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastMode('channel')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center transition-colors ${
                        mode === 'channel'
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-zinc-100'
                      }`}
                    >
                      {tr('القناة فقط', 'Chaîne seule')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBroadcastMode('commentator')}
                      className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-display font-bold flex items-center justify-center transition-colors ${
                        mode === 'commentator'
                          ? 'border-violet-400 bg-violet-500/15 text-violet-200'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-zinc-100'
                      }`}
                    >
                      {tr('المعلق فقط', 'Commentateur seul')}
                    </button>
                  </div>
                </div>
              );
            })()}

            <div className="col-span-2 rounded-xl bg-zinc-900 border border-zinc-800 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-display font-bold text-zinc-200 truncate">
                  {tr(
                    'موضع الشعارات والتوقيت والتاريخ (اختياري)',
                    'Position logos, heure & date (optionnel)'
                  )}
                </span>
                {config.contentAlign && config.contentAlign !== 'default' && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...config, contentAlign: 'default' })
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-zinc-700 bg-zinc-950 text-[10.5px] font-display font-bold text-zinc-300 hover:text-amber-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{tr('افتراضي', 'Auto')}</span>
                  </button>
                )}
              </div>
              <div dir="ltr" className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'left' as const, label: tr('يسار', 'Gauche'), Icon: AlignLeft },
                    { id: 'center' as const, label: tr('وسط', 'Centre'), Icon: AlignCenter },
                    { id: 'right' as const, label: tr('يمين', 'Droite'), Icon: AlignRight },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = config.contentAlign === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...config,
                          contentAlign: config.contentAlign === id ? 'default' : id,
                        })
                      }
                      className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-display font-bold transition-colors ${
                        active
                          ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Per-Design Background Customization */}
        <section className="space-y-3 pt-4 border-t border-zinc-800/80">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-xs text-zinc-200 inline-flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                <span>{tr('خلفية التصميم', 'Arrière-plan du design')}</span>
              </h3>
              <p className="font-body text-[11px] text-zinc-400 mt-0.5">
                {tr('تخصيص خلفية:', 'Fond pour :')}{' '}
                <span className="text-amber-300 font-semibold">
                  {currentDesignLabel}
                </span>
              </p>
            </div>
            {isBgModified && (
              <button
                type="button"
                onClick={resetBackgroundConfig}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-[11px] text-zinc-300 hover:text-amber-300 transition-colors shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tr('استعادة', 'Rétablir')}</span>
              </button>
            )}
          </div>

          {/* Background Color / Gradient Swatches */}
          <div className="space-y-1.5">
            <label className="block text-[11px] text-zinc-400">
              {tr('لون الخلفية الأساسي', 'Couleur principale du fond')}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => updateBackgroundConfig({ colorPreset: 'default' })}
                className={`min-h-[38px] px-2.5 rounded-xl border text-xs transition-colors ${
                  bgConfig.colorPreset === 'default'
                    ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                {tr('افتراضي', 'Défaut')}
              </button>
              <button
                type="button"
                onClick={() =>
                  updateBackgroundConfig({
                    colorPreset: 'transparent',
                    backdropType: 'none',
                  })
                }
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-display font-bold transition-colors ${
                  bgConfig.colorPreset === 'transparent'
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                }`}
              >
                <span className="w-3 h-3 rounded-full border border-white/30 bg-[conic-gradient(#52525b_90deg,#18181b_90deg_180deg,#52525b_180deg_270deg,#18181b_270deg)] shrink-0" />
                <span>{tr('PNG شفاف', 'PNG transparent')}</span>
              </button>
              {BACKGROUND_COLOR_PRESETS.map((preset) => {
                const active = bgConfig.colorPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateBackgroundConfig({ colorPreset: preset.id })
                    }
                    className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs transition-colors ${
                      active
                        ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    <span>
                      {isFr ? COLOR_PRESET_FR[preset.id] || preset.labelAr : preset.labelAr}
                    </span>
                  </button>
                );
              })}
              <label
                className={`min-h-[38px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                  bgConfig.colorPreset === 'custom'
                    ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                }`}
              >
                <input
                  type="color"
                  value={bgConfig.customColor || '#0D1321'}
                  onChange={(e) =>
                    updateBackgroundConfig({
                      colorPreset: 'custom',
                      customColor: e.target.value,
                    })
                  }
                  className="w-4 h-4 rounded border-0 bg-transparent p-0 cursor-pointer"
                />
                <span>{tr('لون مخصص', 'Personnalisé')}</span>
              </label>
            </div>
            {bgConfig.colorPreset === 'transparent' && (
              <p className="font-body text-[11px] text-emerald-300/90 pt-0.5">
                {tr(
                  'وضع الخلفية الشفافة مُفعّل: سيتم تصدير التصميم بصيغة PNG بدون خلفية لدمجه على أي صورة.',
                  'Mode transparent activé : export PNG sans arrière-plan.'
                )}
              </p>
            )}
          </div>

          {isHeroTemplate && (
            <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
              <label className="block text-[11px] text-zinc-400">
                {tr(
                  'لون الشريط العلوي والسفلي',
                  'Couleur des bandes haute et basse'
                )}
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateBackgroundConfig({ barColor: undefined })}
                  className={`min-h-[36px] px-2.5 rounded-xl border text-xs transition-colors ${
                    !bgConfig.barColor
                      ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  {tr('تلقائي', 'Auto')}
                </button>
                {[
                  { hex: '#071C52', ar: 'كحلي ملكي', fr: 'Bleu royal' },
                  { hex: '#0D2F85', ar: 'أزرق نيلي', fr: 'Indigo' },
                  { hex: '#3B0A1A', ar: 'عنابي', fr: 'Bordeaux' },
                  { hex: '#063226', ar: 'أخضر زمردي', fr: 'Émeraude' },
                  { hex: '#1F0942', ar: 'بنفسجي ملكي', fr: 'Violet' },
                  { hex: '#1A1E28', ar: 'رمادي فحمي', fr: 'Anthracite' },
                  { hex: '#FFFFFF', ar: 'أبيض', fr: 'Blanc' },
                  { hex: '#000000', ar: 'أسود', fr: 'Noir' },
                ].map((swatch) => {
                  const active =
                    bgConfig.barColor?.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() =>
                        updateBackgroundConfig({ barColor: swatch.hex })
                      }
                      className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs transition-colors ${
                        active
                          ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: swatch.hex }}
                      />
                      <span>{isFr ? swatch.fr : swatch.ar}</span>
                    </button>
                  );
                })}
                <label
                  className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                    bgConfig.barColor &&
                    ![
                      '#071c52',
                      '#0d2f85',
                      '#3b0a1a',
                      '#063226',
                      '#1f0942',
                      '#1a1e28',
                      '#ffffff',
                      '#000000',
                    ].includes(bgConfig.barColor.toLowerCase())
                      ? 'border-amber-500 bg-zinc-800 text-zinc-100'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                  }`}
                >
                  <input
                    type="color"
                    value={bgConfig.barColor || '#071C52'}
                    onChange={(e) =>
                      updateBackgroundConfig({ barColor: e.target.value })
                    }
                    className="w-4 h-4 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span>{tr('لون مخصص', 'Personnalisé')}</span>
                </label>
              </div>
            </div>
          )}

          {/* Backdrop Texture / Image Selector */}
          <div className="space-y-2">
            <label className="block text-[11px] text-zinc-400">
              {tr('صورة أو نسيج الخلفية', 'Texture ou image de fond')}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'default', label: tr('افتراضي القالب', 'Par défaut') },
                  { id: 'stadium', label: tr('مدرجات الملعب', 'Tribunes stade') },
                  { id: 'studio', label: tr('أجواء الاستوديو', 'Ambiance studio') },
                  { id: 'none', label: tr('بدون صورة', 'Sans image') },
                ] as { id: BackdropTexturePreset; label: string }[]
              ).map((opt) => {
                const active = bgConfig.backdropType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updateBackgroundConfig(
                        { backdropType: opt.id },
                        opt.id === 'none' ? false : true
                      )
                    }
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-display font-bold transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <label
                className={`flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 px-3 rounded-xl border text-xs font-display font-bold cursor-pointer transition-colors ${
                  bgConfig.backdropType === 'custom'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {bgConfig.customBackdropUrl
                    ? tr('تغيير صورة الخلفية المخصصة', "Changer l'image de fond")
                    : tr('رفع صورة خلفية من جهازك', 'Importer une image de fond')}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) =>
                    handleUploadCustomBackground(e.target.files?.[0])
                  }
                />
              </label>

              {bgConfig.customBackdropUrl && (
                <button
                  type="button"
                  onClick={() =>
                    updateBackgroundConfig(
                      {
                        backdropType: 'default',
                        customBackdropUrl: undefined,
                      },
                      true
                    )
                  }
                  title={tr('إزالة الصورة المخصصة', "Supprimer l'image")}
                  className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-xl border border-red-950/60 bg-red-950/25 text-red-400"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {bgConfig.backdropType === 'custom' && bgConfig.customBackdropUrl && (
              <div className="flex items-center gap-2.5 p-2 rounded-xl bg-zinc-900/70 border border-zinc-800">
                <img
                  src={bgConfig.customBackdropUrl}
                  alt={tr('معاينة الخلفية المخصصة', 'Aperçu du fond')}
                  className="w-10 h-10 rounded-lg object-cover border border-zinc-700 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-display font-bold text-zinc-200 flex items-center gap-1">
                    <ImageIcon className="w-3 h-3 text-amber-400" />
                    <span>{tr('صورة خلفية مفعّلة', 'Image de fond active')}</span>
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    {tr(
                      'يمكنك التحكم في وضوحها من شريط الشفافية أدناه',
                      'Ajustez sa transparence ci-dessous'
                    )}
                  </p>
                </div>
              </div>
            )}

            {bgConfig.backdropType !== 'none' && (
              <div className="p-2.5 rounded-xl bg-zinc-900/70 border border-zinc-800 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label
                    htmlFor="bg-opacity-slider"
                    className="text-zinc-300 font-display font-bold"
                  >
                    {tr('وضوح صورة الخلفية', 'Opacité de l’image de fond')}
                  </label>
                  <span
                    className="font-mono-tabular font-bold text-amber-300"
                    dir="ltr"
                  >
                    {Math.round(
                      (typeof bgConfig.backdropOpacity === 'number'
                        ? bgConfig.backdropOpacity
                        : bgConfig.backdropType === 'custom'
                        ? 0.48
                        : 0.28) * 100
                    )}
                    %
                  </span>
                </div>
                <input
                  id="bg-opacity-slider"
                  type="range"
                  min={10}
                  max={100}
                  step={2}
                  value={Math.round(
                    (typeof bgConfig.backdropOpacity === 'number'
                      ? bgConfig.backdropOpacity
                      : bgConfig.backdropType === 'custom'
                      ? 0.48
                      : 0.28) * 100
                  )}
                  onChange={(e) =>
                    updateBackgroundConfig(
                      { backdropOpacity: Number(e.target.value) / 100 },
                      true
                    )
                  }
                  className="w-full h-7 accent-amber-500 cursor-pointer"
                />
              </div>
            )}

            {isBgModified && (
              <button
                type="button"
                onClick={applyBackgroundToAll}
                className="w-full min-h-[38px] rounded-xl border border-zinc-800 bg-zinc-900/90 text-[11px] font-display font-bold text-zinc-300 hover:text-amber-300 transition-colors"
              >
                {tr(
                  'تطبيق هذه الخلفية على كل التصاميم',
                  'Appliquer ce fond à tous les designs'
                )}
              </button>
            )}
          </div>
        </section>

        {/* Logo Size Control (Per Design + Apply to All) */}
        <section className="space-y-3 pt-4 border-t border-zinc-800/80">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-xs text-zinc-200">
                {tr('التحكم في حجم الشعارات', 'Taille des logos')}
              </h3>
              <p className="font-body text-[11px] text-zinc-400 mt-0.5">
                {tr('إعداد خاص بـ:', 'Réglage pour :')}{' '}
                <span className="text-amber-300 font-semibold">
                  {currentDesignLabel}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isLogoScaleModified && (
                <button
                  type="button"
                  onClick={resetLogoScale}
                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-[11px] text-zinc-300 hover:text-amber-300 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{tr('إعادة ضبط', 'Réinitialiser')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={applyLogoScaleToAll}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-[11px] text-zinc-300 hover:text-emerald-300 transition-colors"
              >
                <span>{tr('تطبيق على الكل', 'Appliquer à tous')}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5 p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="logo-size-slider"
                  className="inline-flex items-center gap-1.5 text-zinc-300 font-display font-bold"
                >
                  <ZoomIn className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{tr('حجم الشعارات', 'Échelle des logos')}</span>
                </label>
                <span
                  className="font-mono-tabular text-[11px] font-bold text-emerald-300"
                  dir="ltr"
                >
                  {logoScalePercent}%
                </span>
              </div>
              <input
                id="logo-size-slider"
                type="range"
                min={60}
                max={150}
                step={5}
                value={logoScalePercent}
                onChange={(e) => updateLogoScale(Number(e.target.value))}
                className="w-full h-7 accent-emerald-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {(
                [
                  { label: tr('صغير', 'Petit'), val: 80 },
                  { label: tr('قياسي', 'Normal'), val: 100 },
                  { label: tr('كبير', 'Grand'), val: 120 },
                  { label: tr('ضخم', 'XL'), val: 135 },
                ] as const
              ).map((preset) => {
                const active = logoScalePercent === preset.val;
                return (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => updateLogoScale(preset.val)}
                    className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Per-Design Brightness & Contrast Controls */}
        <section className="space-y-3 pt-4 border-t border-zinc-800/80">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-xs text-zinc-200">
                {tr(
                  'الإضاءة والتباين للصورة المصدرة',
                  "Luminosité et contraste à l'export"
                )}
              </h3>
              <p className="font-body text-[11px] text-zinc-400 mt-0.5">
                {tr('إعداد خاص بـ:', 'Réglage pour :')}{' '}
                <span className="text-amber-300 font-semibold">
                  {currentDesignLabel}
                </span>
              </p>
            </div>
            {isToneModified && (
              <button
                type="button"
                onClick={resetToneAdjustment}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg border border-zinc-800 bg-zinc-900 text-[11px] text-zinc-300 hover:text-amber-300 transition-colors shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{tr('إعادة ضبط', 'Réinitialiser')}</span>
              </button>
            )}
          </div>

          <div className="space-y-2.5 p-3 rounded-xl bg-zinc-900/70 border border-zinc-800">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="tone-brightness-slider"
                  className="inline-flex items-center gap-1.5 text-zinc-300 font-display font-bold"
                >
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>{tr('الإضاءة (Brightness)', 'Luminosité')}</span>
                </label>
                <span
                  className="font-mono-tabular text-[11px] font-bold text-amber-300"
                  dir="ltr"
                >
                  {toneAdjustment.brightness}%
                </span>
              </div>
              <input
                id="tone-brightness-slider"
                type="range"
                min={60}
                max={150}
                step={1}
                value={toneAdjustment.brightness}
                onChange={(e) =>
                  updateToneAdjustment({ brightness: Number(e.target.value) })
                }
                className="w-full h-7 accent-amber-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5 pt-1 border-t border-zinc-800/70">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="tone-contrast-slider"
                  className="inline-flex items-center gap-1.5 text-zinc-300 font-display font-bold"
                >
                  <Contrast className="w-3.5 h-3.5 text-sky-400" />
                  <span>{tr('التباين (Contrast)', 'Contraste')}</span>
                </label>
                <span
                  className="font-mono-tabular text-[11px] font-bold text-sky-300"
                  dir="ltr"
                >
                  {toneAdjustment.contrast}%
                </span>
              </div>
              <input
                id="tone-contrast-slider"
                type="range"
                min={60}
                max={150}
                step={1}
                value={toneAdjustment.contrast}
                onChange={(e) =>
                  updateToneAdjustment({ contrast: Number(e.target.value) })
                }
                className="w-full h-7 accent-sky-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {(
                [
                  { label: tr('قياسي', 'Standard'), brightness: 100, contrast: 100 },
                  { label: tr('سينمائي', 'Cinéma'), brightness: 96, contrast: 116 },
                  { label: tr('إضاءة بارزة', 'Lumineux'), brightness: 110, contrast: 108 },
                ] as const
              ).map((preset) => {
                const active =
                  toneAdjustment.brightness === preset.brightness &&
                  toneAdjustment.contrast === preset.contrast;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      updateToneAdjustment({
                        brightness: preset.brightness,
                        contrast: preset.contrast,
                      })
                    }
                    className={`min-h-[36px] px-2 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Header & Footer Titles */}
        <section className="space-y-2.5 pt-4 border-t border-zinc-800/80">
          <h3 className="font-display font-bold text-xs text-zinc-200">
            {tr('عناوين البوستر', "Titres de l'affiche")}
          </h3>
          <div className="space-y-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {tr('عنوان البطولة', 'Titre de la compétition')}
              </label>
              <input
                type="text"
                value={config.tournamentTitle}
                onChange={(e) =>
                  onChange({ ...config, tournamentTitle: e.target.value })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            {/* League / Competition Logo from football-logos.cc */}
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                {isTeamResultsTemplate
                  ? tr('شعار الفريق الرئيسي', "Logo de l'équipe")
                  : tr('شعار البطولة / الدوري', 'Logo de la compétition')}
              </label>
              <div className="flex items-center gap-2">
                {(isTeamResultsTemplate ? config.focusTeam?.logo || config.leagueLogo : config.leagueLogo) && (
                  <div className="w-11 h-11 rounded-xl bg-white p-1 border border-zinc-700 shrink-0 flex items-center justify-center">
                    <img
                      src={isTeamResultsTemplate ? config.focusTeam?.logo || config.leagueLogo : config.leagueLogo}
                      alt=""
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setLogoPickerTarget({
                      kind: 'league',
                      initialType: isTeamResultsTemplate ? 'all' : 'tournaments',
                      initialQuery: isTeamResultsTemplate ? config.focusTeam?.name || '' : '',
                      title: isTeamResultsTemplate
                        ? tr('اختيار شعار الفريق', "Choisir le logo de l'équipe")
                        : tr('اختيار شعار البطولة أو الدوري', 'Choisir le logo de la compétition'),
                    })
                  }
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 text-xs font-display font-bold transition-colors"
                >
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      'جلب شعار من football-logos.cc',
                      'Importer depuis football-logos.cc'
                    )}
                  </span>
                </button>
                {(isTeamResultsTemplate ? config.focusTeam?.logo || config.leagueLogo : config.leagueLogo) && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...config,
                        leagueLogo: undefined,
                        ...(isTeamResultsTemplate && config.focusTeam
                          ? { focusTeam: { ...config.focusTeam, logo: undefined } }
                          : {}),
                      })
                    }
                    title={tr('إزالة الشعار', 'Supprimer le logo')}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-red-950/60 bg-red-950/25 text-red-400 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {isStandingsTemplate ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('عنوان الجدول', 'Titre du tableau')}
                    </label>
                    <input
                      type="text"
                      value={config.standingsTitle ?? tr('جدول الترتيب', 'Classement')}
                      onChange={(e) =>
                        onChange({ ...config, standingsTitle: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('التاريخ / المرحلة', 'Date / Saison')}
                    </label>
                    <input
                      type="text"
                      value={config.dateHeading}
                      onChange={(e) =>
                        onChange({ ...config, dateHeading: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('اسم الصفحة / الشبكة', 'Nom de page / Chaîne')}
                    </label>
                    <input
                      type="text"
                      value={config.brandName}
                      onChange={(e) =>
                        onChange({ ...config, brandName: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('الحساب (@)', 'Compte (@)')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={config.socialHandle}
                      onChange={(e) =>
                        onChange({ ...config, socialHandle: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <StandingsRankControl
                  config={config}
                  totalRows={totalGroupRows}
                  compact
                  onChange={onChange}
                />

                {standingsGroups.length > 1 && (
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('المجموعة', 'Groupe')}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {standingsGroups.map((gName) => {
                        const active =
                          (config.standingsGroup || standingsGroups[0]) ===
                          gName;
                        return (
                          <button
                            key={gName}
                            type="button"
                            onClick={() =>
                              onChange({ ...config, standingsGroup: gName })
                            }
                            className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                              active
                                ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                                : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                            }`}
                          >
                            {gName}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : isTopScorersTemplate ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('عنوان التصميم', 'Titre du design')}
                    </label>
                    <input
                      type="text"
                      value={
                        config.topScorersTitle ??
                        tr('ترتيب الهدافين', 'Classement Buteurs')
                      }
                      onChange={(e) =>
                        onChange({ ...config, topScorersTitle: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('الموسم / التاريخ', 'Saison / Date')}
                    </label>
                    <input
                      type="text"
                      value={config.dateHeading}
                      onChange={(e) =>
                        onChange({ ...config, dateHeading: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('اسم الصفحة / الشبكة', 'Nom de page / Chaîne')}
                    </label>
                    <input
                      type="text"
                      value={config.brandName}
                      onChange={(e) =>
                        onChange({ ...config, brandName: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr('الحساب (@)', 'Compte (@)')}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={config.socialHandle}
                      onChange={(e) =>
                        onChange({ ...config, socialHandle: e.target.value })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>
            ) : isFixturesTemplate || isTeamResultsTemplate ? (
              <div className="grid grid-cols-2 gap-2">
                {isTeamResultsTemplate && (
                  <div className="col-span-2">
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      {tr(
                        'اسم الفريق الأساسي (لحساب الفوز والخسارة والتعادل)',
                        'Équipe principale (calcul V / N / D)'
                      )}
                    </label>
                    <input
                      type="text"
                      placeholder={tr('مثال: ريال مدريد أو منتخب المغرب', 'Ex: Real Madrid')}
                      value={config.focusTeam?.name || ''}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          focusTeam: {
                            ...(config.focusTeam || {}),
                            name: e.target.value,
                          },
                        })
                      }
                      className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-emerald-500/40 text-sm text-zinc-100 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {isTeamResultsTemplate
                      ? tr('العنوان الفرعي', 'Sous-titre')
                      : tr('الجولة', 'Journée')}
                  </label>
                  <input
                    type="text"
                    value={config.roundHeading}
                    onChange={(e) =>
                      onChange({ ...config, roundHeading: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('التاريخ', 'Date')}
                  </label>
                  <input
                    type="text"
                    value={config.dateHeading}
                    onChange={(e) =>
                      onChange({ ...config, dateHeading: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('شارة الدوري', 'Badge ligue')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.leagueBadgeText}
                    onChange={(e) =>
                      onChange({ ...config, leagueBadgeText: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('الحساب (@)', 'Compte (@)')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.socialHandle}
                    onChange={(e) =>
                      onChange({ ...config, socialHandle: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('التصنيف العلوي', 'Surtitre')}
                  </label>
                  <input
                    type="text"
                    value={config.kickerTitle}
                    onChange={(e) =>
                      onChange({ ...config, kickerTitle: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('الشبكة', 'Chaîne / Marque')}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.brandName}
                    onChange={(e) =>
                      onChange({ ...config, brandName: e.target.value })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            )}

            {!isStandingsTemplate && !isTopScorersTemplate && (
              <div className="space-y-2.5 pt-1">
                <TimezoneSelectorChips
                  onSelectTimezone={(nextTz) => {
                    const p = getTimezonePreset(nextTz);
                    onChange({
                      ...config,
                      timezoneId: nextTz,
                      timezoneNote: lang === 'fr' ? p.noteFr : p.noteAr,
                    });
                  }}
                />
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    {tr('ملاحظة التوقيت السفلية', 'Note de fuseau horaire')}
                  </label>
                  <input
                    type="text"
                    value={config.timezoneNote}
                    onChange={(e) =>
                      onChange({ ...config, timezoneNote: e.target.value })
                    }
                    placeholder={tr(
                      'مثال: بتوقيت غرينتش (GMT) أو مكة المكرمة',
                      'Ex: Heure GMT ou La Mecque'
                    )}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-zinc-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        <FootballLogosPickerModal
          open={Boolean(logoPickerTarget)}
          title={logoPickerTarget?.title}
          initialType={logoPickerTarget?.initialType || 'tournaments'}
          initialQuery={logoPickerTarget?.initialQuery || ''}
          onClose={() => setLogoPickerTarget(null)}
          onSelect={(proxiedUrl) => {
            if (!logoPickerTarget) return;
            if (logoPickerTarget.kind === 'league') {
              onChange({
                ...config,
                leagueLogo: proxiedUrl,
                ...(isTeamResultsTemplate
                  ? {
                      focusTeam: {
                        ...(config.focusTeam || { name: config.tournamentTitle }),
                        logo: proxiedUrl,
                      },
                    }
                  : {}),
                ...(isFulltimeResultTemplate && config.fulltimeResult
                  ? {
                      fulltimeResult: {
                        ...config.fulltimeResult,
                        competitionLogo: proxiedUrl,
                      },
                    }
                  : {}),
              });
            } else if (logoPickerTarget.matchId && logoPickerTarget.side) {
              updateMatch(logoPickerTarget.matchId, {
                [logoPickerTarget.side]: proxiedUrl,
              });
            }
          }}
        />
      </div>
    );
  }

  if (isExpectedLineupTemplate) {
    return (
      <ExpectedLineupEditor
        config={config}
        onChange={onChange}
        loadingPreviousLineup={loadingPreviousLineup}
      />
    );
  }

  if (isFulltimeResultTemplate) {
    return <FulltimeResultEditor config={config} onChange={onChange} />;
  }

  if (isKnockoutBracketTemplate) {
    return (
      <KnockoutBracketEditor
        config={config}
        onChange={onChange}
        onGoToMatches={onGoToMatches}
        loadingTournament={knockoutLoading}
        tournamentError={knockoutError}
        onSyncFromTournament={onSyncKnockoutTournament}
      />
    );
  }

  if (isTopScorersTemplate) {
    return (
      <TopScorersEditor
        config={config}
        onChange={onChange}
        onGoToMatches={onGoToMatches}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Standings Control Card when Standings are loaded or template active */}
      {(isStandingsTemplate || (config.standings && config.standings.length > 0)) && (
        <section className="rounded-2xl border border-amber-500/35 bg-amber-500/5 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-sm text-amber-200">
                {tr('بيانات جدول الترتيب', 'Données du classement')} (
                {config.standings?.length || 0} {tr('فريق', 'équipes')})
              </h3>
              <p className="font-body text-[11px] text-zinc-400">
                {config.tournamentTitle} ·{' '}
                {tr(
                  'جاهز لتصميم الترتيب وتغييره في أي وقت',
                  'Prêt pour le design de classement'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToMatches}
              className="min-h-[40px] px-3 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold shrink-0 active:scale-95 transition-transform"
            >
              {tr('تغيير الدوري', 'Changer de ligue')}
            </button>
          </div>

          <StandingsRankControl
            config={config}
            totalRows={totalGroupRows}
            compact
            onChange={onChange}
          />

          {standingsGroups.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {standingsGroups.map((gName) => {
                const active =
                  (config.standingsGroup || standingsGroups[0]) === gName;
                return (
                  <button
                    key={gName}
                    type="button"
                    onClick={() => onChange({ ...config, standingsGroup: gName })}
                    className={`min-h-[36px] px-2.5 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                      active
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {gName}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800/80">
        <div>
          <h2 className="font-display font-bold text-base text-zinc-100">
            {tr('المباريات المحددة', 'Matchs sélectionnés')} ({config.matches.length})
          </h2>
          <p className="font-body text-xs text-zinc-400">
            {tr(
              'معلومات حقيقية محددة من قسم المباريات، مع إمكانية الترتيب أو إضافة قناة البث.',
              'Données officielles des matchs sélectionnés, personnalisables ici.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {config.matches.length >= 2 && (
            <button
              type="button"
              onClick={swapMatches}
              aria-label={tr('تبديل ترتيب أول مباراتين', 'Inverser les 2 premiers matchs')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 active:scale-95 transition-transform"
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onGoToMatches}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-amber-500 text-zinc-950 text-xs font-display font-bold active:scale-95 transition-transform"
          >
            <CalendarDays className="w-4 h-4" />
            <span>{tr('اختيار مباريات', 'Choisir matchs')}</span>
          </button>
        </div>
      </div>

      {/* Right-Side Player Control Box for Team Results Pro & Scores Gold Strip */}
      {(isTeamResultsTemplate || isScoresGoldStripTemplate) && (() => {
        const rawPt = config.teamResultsPlayerTransform;
        const pt = {
          scale: rawPt?.scale ?? 1,
          x: rawPt?.x ?? 0,
          y: rawPt?.y ?? 0,
          flipX: Boolean(rawPt?.flipX),
        };
        const isModified =
          pt.scale !== 1 || pt.x !== 0 || pt.y !== 0 || pt.flipX;
        const patchTransform = (patch: Partial<PlayerTransform>) => {
          onChange({
            ...config,
            teamResultsPlayerTransform: {
              ...pt,
              ...patch,
            },
          });
        };
        const handleUploadRightPlayer = (file?: File) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string') {
              onChange({
                ...config,
                teamResultsPlayerUrl: reader.result as string,
              });
            }
          };
          reader.readAsDataURL(file);
        };
        return (
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-display font-bold text-emerald-300">
                <UserSearch className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    'اللاعب على يمين تصميم النتائج',
                    'Joueur à droite des résultats'
                  )}
                </span>
              </div>
              {config.teamResultsPlayerUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      teamResultsPlayerUrl: undefined,
                      teamResultsPlayerTransform: undefined,
                    })
                  }
                  className="text-[11px] font-display font-bold text-red-400 hover:text-red-300"
                >
                  {tr('إزالة', 'Retirer')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPlayerPickerTarget({ field: 'teamResultsPlayerUrl' })
                }
                className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-xs font-display font-bold text-emerald-200"
              >
                <UserSearch className="w-3.5 h-3.5" />
                <span>
                  {config.teamResultsPlayerUrl
                    ? tr('تغيير صورة اللاعب', 'Changer de joueur')
                    : tr('جلب صورة لاعب', 'Choisir un joueur')}
                </span>
              </button>
              <label className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-display font-bold text-zinc-200 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{tr('رفع', 'Importer')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleUploadRightPlayer(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            {config.teamResultsPlayerUrl && (
              <div className="space-y-2 pt-1 border-t border-emerald-500/15">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-display font-bold text-zinc-400 w-12 shrink-0">
                    {tr('الحجم', 'Taille')}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchTransform({
                        scale: Math.max(0.6, Number((pt.scale - 0.1).toFixed(2))),
                      })
                    }
                    className="min-w-[30px] min-h-[30px] rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-xs"
                  >
                    -
                  </button>
                  <input
                    type="range"
                    min={0.6}
                    max={2.2}
                    step={0.05}
                    value={pt.scale}
                    onChange={(e) =>
                      patchTransform({ scale: Number(e.target.value) })
                    }
                    className="flex-1 accent-emerald-400 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      patchTransform({
                        scale: Math.min(2.2, Number((pt.scale + 0.1).toFixed(2))),
                      })
                    }
                    className="min-w-[30px] min-h-[30px] rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-xs"
                  >
                    +
                  </button>
                  <span className="font-mono-tabular text-[11px] font-bold text-emerald-300 w-10 text-left">
                    {Math.round(pt.scale * 100)}%
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10.5px] font-display font-bold text-zinc-400 shrink-0">
                      {tr('يمين/يسار', 'X')}
                    </span>
                    <input
                      type="range"
                      min={-80}
                      max={80}
                      step={2}
                      value={pt.x}
                      onChange={(e) =>
                        patchTransform({ x: Number(e.target.value) })
                      }
                      className="flex-1 accent-emerald-400 cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10.5px] font-display font-bold text-zinc-400 shrink-0">
                      {tr('أعلى/أسفل', 'Y')}
                    </span>
                    <input
                      type="range"
                      min={-80}
                      max={80}
                      step={2}
                      value={pt.y}
                      onChange={(e) =>
                        patchTransform({ y: Number(e.target.value) })
                      }
                      className="flex-1 accent-emerald-400 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => patchTransform({ flipX: !pt.flipX })}
                    className={`flex-1 min-h-[32px] inline-flex items-center justify-center gap-1.5 rounded-lg border text-[11px] font-display font-bold ${
                      pt.flipX
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300'
                    }`}
                  >
                    <FlipHorizontal className="w-3.5 h-3.5" />
                    <span>{tr('عكس الاتجاه', 'Inverser')}</span>
                  </button>
                  {isModified && (
                    <button
                      type="button"
                      onClick={() =>
                        patchTransform({ scale: 1, x: 0, y: 0, flipX: false })
                      }
                      title={tr('إعادة ضبط', 'Réinitialiser')}
                      className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Optional Corner Brand Badge Picker (None / 433 / Lkooora-one, All Designs, Top-Left) */}
      {(() => {
        const activeBadge = resolveCornerBrandBadge(config);
        const setBadge = (next: CornerBrandBadgeId) =>
          onChange({
            ...config,
            cornerBrandBadge: next,
            cyanSplitShow433: next === '433',
          });
        return (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3 space-y-2.5">
            <div className="min-w-0">
              <div className="font-display font-bold text-xs text-zinc-100 truncate">
                {tr(
                  'شعار العلامة أعلى اليسار (اختياري)',
                  'Badge de marque en haut à gauche (optionnel)'
                )}
              </div>
              <div className="font-body text-[11px] text-zinc-400 truncate">
                {tr(
                  'اختر 433 أو Lkooora-one ليظهر في جميع التصاميم',
                  'Choisissez 433 ou Lkooora-one sur tous les designs'
                )}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setBadge('none')}
                className={`min-h-[42px] px-2 rounded-xl border text-xs font-display font-bold flex items-center justify-center transition-colors ${
                  activeBadge === 'none'
                    ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {tr('بدون', 'Aucun')}
              </button>
              <button
                type="button"
                onClick={() => setBadge('433')}
                className={`min-h-[42px] px-2 rounded-xl border text-xs font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeBadge === '433'
                    ? 'border-[#E2FA1C] bg-[#E2FA1C]/15 text-[#E2FA1C]'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-[#E2FA1C] text-[#07090C] flex flex-col items-center justify-center shrink-0">
                  <span className="font-display font-black italic text-[8px] leading-none">
                    433
                  </span>
                  <span className="font-display font-black text-[3.5px] leading-none">
                    SCORES
                  </span>
                </span>
                <span>433</span>
              </button>
              <button
                type="button"
                onClick={() => setBadge('lkooora-one')}
                className={`min-h-[42px] px-2 rounded-xl border text-xs font-display font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  activeBadge === 'lkooora-one'
                    ? 'border-cyan-400 bg-cyan-500/15 text-cyan-200'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-[#040507] border border-white/25 relative overflow-hidden shrink-0">
                  <img
                    src={LKOOORA_ONE_BADGE_URL}
                    alt="Lkooora-one"
                    referrerPolicy="no-referrer"
                    className="absolute max-w-none pointer-events-none"
                    style={{
                      width: `${LKOOORA_ONE_BADGE_CROP.widthPct}%`,
                      height: `${LKOOORA_ONE_BADGE_CROP.heightPct}%`,
                      left: `${LKOOORA_ONE_BADGE_CROP.leftPct}%`,
                      top: `${LKOOORA_ONE_BADGE_CROP.topPct}%`,
                    }}
                  />
                </span>
                <span className="truncate">Lkooora-one</span>
              </button>
            </div>
          </div>
        );
      })()}

      {/* Optional Logos, Time & Date Alignment (All Designs) */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display font-bold text-xs text-zinc-100 truncate">
              {tr(
                'موضع الشعارات والتوقيت والتاريخ (اختياري)',
                'Position logos, heure & date (optionnel)'
              )}
            </div>
            <div className="font-body text-[11px] text-zinc-400 truncate">
              {tr(
                'تحويل إلى اليسار أو الوسط أو اليمين في جميع التصاميم',
                'Aligner à gauche, au centre ou à droite sur tous les designs'
              )}
            </div>
          </div>
          {config.contentAlign && config.contentAlign !== 'default' && (
            <button
              type="button"
              onClick={() => onChange({ ...config, contentAlign: 'default' })}
              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-zinc-700 bg-zinc-950 text-[10.5px] font-display font-bold text-zinc-300 hover:text-amber-300"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{tr('افتراضي', 'Auto')}</span>
            </button>
          )}
        </div>
        <div dir="ltr" className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'left' as const, label: tr('يسار', 'Gauche'), Icon: AlignLeft },
              { id: 'center' as const, label: tr('وسط', 'Centre'), Icon: AlignCenter },
              { id: 'right' as const, label: tr('يمين', 'Droite'), Icon: AlignRight },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = config.contentAlign === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    contentAlign: config.contentAlign === id ? 'default' : id,
                  })
                }
                className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-display font-bold transition-colors ${
                  active
                    ? 'border-amber-400 bg-amber-400/15 text-amber-300'
                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Global Player Size Bar for Purple Gold & Cyan Split Matchday */}
      {(isPurpleGoldTemplate || isCyanSplitTemplate) && (() => {
        const scaleKey = 'purplePlayerScale';
        const curScale = config.purplePlayerScale ?? 1;
        return (
          <div className="rounded-2xl border border-yellow-400/25 bg-yellow-400/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-display font-bold text-yellow-300">
                <ZoomIn className="w-4 h-4 shrink-0" />
                <span>
                  {tr(
                    'حجم جميع اللاعبين في التصميم',
                    'Taille globale des joueurs'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular text-[11px] font-bold text-yellow-200 bg-zinc-950 border border-yellow-400/30 rounded-lg px-2 py-0.5">
                  {Math.round(curScale * 100)}%
                </span>
                {curScale !== 1 && (
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, [scaleKey]: 1 })}
                    title={tr('إعادة للحجم الافتراضي', 'Réinitialiser')}
                    className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300 hover:text-yellow-300"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    [scaleKey]: Math.max(
                      0.7,
                      Number((curScale - 0.1).toFixed(2))
                    ),
                  })
                }
                className="min-w-[34px] min-h-[34px] rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-sm"
              >
                -
              </button>
              <input
                type="range"
                min={0.7}
                max={2.0}
                step={0.05}
                value={curScale}
                onChange={(e) =>
                  onChange({ ...config, [scaleKey]: Number(e.target.value) })
                }
                className="flex-1 accent-yellow-400 cursor-pointer"
              />
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    [scaleKey]: Math.min(
                      2.0,
                      Number((curScale + 0.1).toFixed(2))
                    ),
                  })
                }
                className="min-w-[34px] min-h-[34px] rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 font-bold text-sm"
              >
                +
              </button>
            </div>
          </div>
        );
      })()}

      {/* Interactive Mobile Tap List (Accordion Rows) */}
      <div className="space-y-2.5">
        {config.matches.map((match, idx) => {
          const isOpen = expandedMatchId === match.id;
          return (
            <div
              key={match.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/60 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setExpandedMatchId(isOpen ? null : match.id)}
                className="w-full min-h-[58px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:bg-zinc-800/60 transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono-tabular text-xs font-bold text-amber-400 shrink-0">
                    {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                  </span>
                  <div className="flex items-center -space-x-1.5 shrink-0">
                    <div
                      className={`w-7 h-7 rounded-full overflow-hidden border border-zinc-700 ${
                        isCircularFlagUrl(match.homeCustomLogo) ? '' : 'bg-white'
                      }`}
                    >
                      <TeamFlagSvg
                        flag={match.homeFlag}
                        customUrl={match.homeCustomLogo}
                        className="w-full h-full"
                      />
                    </div>
                    <div
                      className={`w-7 h-7 rounded-full overflow-hidden border border-zinc-700 ${
                        isCircularFlagUrl(match.awayCustomLogo) ? '' : 'bg-white'
                      }`}
                    >
                      <TeamFlagSvg
                        flag={match.awayFlag}
                        customUrl={match.awayCustomLogo}
                        className="w-full h-full"
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="font-display font-bold text-xs text-zinc-100 truncate">
                      {match.homeTeam} × {match.awayTeam}
                    </div>
                    <div className="font-body text-[11px] text-zinc-400 truncate">
                      {match.kickoffTime}
                      {match.leagueName ? ` · ${match.leagueName}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0 text-zinc-400">
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="px-3.5 pb-4 pt-3 border-t border-zinc-800/80 space-y-3 bg-zinc-950/40">
                  <div className="grid grid-cols-[1fr_76px_1fr] gap-2 items-end">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        {tr('الفريق 1', 'Équipe 1')}
                      </label>
                      <input
                        type="text"
                        value={match.homeTeam}
                        onChange={(e) =>
                          updateMatch(match.id, { homeTeam: e.target.value })
                        }
                        className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1 text-center">
                        {tr('التوقيت', 'Heure')}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={match.kickoffTime}
                        onChange={(e) =>
                          updateMatch(match.id, {
                            kickoffTime: e.target.value,
                            kickoffIso: undefined,
                          })
                        }
                        className="w-full min-h-[44px] px-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 font-mono-tabular text-center focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        {tr('الفريق 2', 'Équipe 2')}
                      </label>
                      <input
                        type="text"
                        value={match.awayTeam}
                        onChange={(e) =>
                          updateMatch(match.id, { awayTeam: e.target.value })
                        }
                        className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Match Score Override Inputs (for Results Posters) */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        {tr('أهداف الفريق 1', 'Score Équipe 1')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        dir="ltr"
                        placeholder="—"
                        value={
                          typeof match.homeScore === 'number'
                            ? match.homeScore
                            : ''
                        }
                        onChange={(e) =>
                          updateMatch(match.id, {
                            homeScore:
                              e.target.value === ''
                                ? null
                                : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 font-mono-tabular text-center focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        {tr('أهداف الفريق 2', 'Score Équipe 2')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        dir="ltr"
                        placeholder="—"
                        value={
                          typeof match.awayScore === 'number'
                            ? match.awayScore
                            : ''
                        }
                        onChange={(e) =>
                          updateMatch(match.id, {
                            awayScore:
                              e.target.value === ''
                                ? null
                                : Math.max(0, Number(e.target.value)),
                          })
                        }
                        className="w-full min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 font-mono-tabular text-center focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>

                  {/* Club Crests / Flags */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-1">
                      <select
                        value={match.homeFlag}
                        onChange={(e) =>
                          updateMatch(match.id, {
                            homeFlag: e.target.value as TeamFlagId,
                            homeCustomLogo: undefined,
                          })
                        }
                        className="w-full min-h-[44px] min-w-0 px-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                      >
                        <option value="neutral">
                          {tr('شعار افتراضي', 'Écusson par défaut')}
                        </option>
                        <optgroup label={tr('المنتخبات الوطنية', 'Sélections')}>
                          {nationalTeams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.nameAr}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={tr('الأندية', 'Clubs')}>
                          {clubTeams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.nameAr}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setLogoPickerTarget({
                            kind: 'team',
                            matchId: match.id,
                            side: 'homeCustomLogo',
                            initialType: 'all',
                            initialQuery: match.homeTeam || '',
                            title: `${tr('شعار', 'Logo')} ${match.homeTeam || tr('الفريق 1', 'Équipe 1')}`,
                          })
                        }
                        title={tr(
                          'جلب شعار من football-logos.cc',
                          'Importer depuis football-logos.cc'
                        )}
                        className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 shrink-0"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                      <label
                        title={tr('رفع شعار مخصص', 'Importer un logo')}
                        className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 cursor-pointer shrink-0"
                      >
                        <Upload className="w-4 h-4" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleUploadTeamLogo(
                              match.id,
                              'homeCustomLogo',
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-1">
                      <select
                        value={match.awayFlag}
                        onChange={(e) =>
                          updateMatch(match.id, {
                            awayFlag: e.target.value as TeamFlagId,
                            awayCustomLogo: undefined,
                          })
                        }
                        className="w-full min-h-[44px] min-w-0 px-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-amber-500"
                      >
                        <option value="neutral">
                          {tr('شعار افتراضي', 'Écusson par défaut')}
                        </option>
                        <optgroup label={tr('المنتخبات الوطنية', 'Sélections')}>
                          {nationalTeams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.nameAr}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={tr('الأندية', 'Clubs')}>
                          {clubTeams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.nameAr}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setLogoPickerTarget({
                            kind: 'team',
                            matchId: match.id,
                            side: 'awayCustomLogo',
                            initialType: 'all',
                            initialQuery: match.awayTeam || '',
                            title: `${tr('شعار', 'Logo')} ${match.awayTeam || tr('الفريق 2', 'Équipe 2')}`,
                          })
                        }
                        title={tr(
                          'جلب شعار من football-logos.cc',
                          'Importer depuis football-logos.cc'
                        )}
                        className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 shrink-0"
                      >
                        <ImageIcon className="w-4 h-4" />
                      </button>
                      <label
                        title={tr('رفع شعار مخصص', 'Importer un logo')}
                        className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-400 cursor-pointer shrink-0"
                      >
                        <Upload className="w-4 h-4" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleUploadTeamLogo(
                              match.id,
                              'awayCustomLogo',
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>
                  </div>

                  {isTeamResultsTemplate && (
                    <div className="space-y-2 pt-0.5">
                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          {tr(
                            'تاريخ المباراة (يظهر في المواعيد مثل 14/12/26)',
                            'Date du match (affichée ex: 14/12/26)'
                          )}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          placeholder="14/12/26"
                          value={match.matchDate}
                          onChange={(e) =>
                            updateMatch(match.id, {
                              matchDate: e.target.value,
                              kickoffIso: undefined,
                            })
                          }
                          className="w-full min-h-[40px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 font-mono-tabular focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        {match.leagueLogo && (
                          <div className="w-9 h-9 rounded-full bg-white p-1 border border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden">
                            <img
                              src={match.leagueLogo}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setLogoPickerTarget({
                              kind: 'match-league',
                              matchId: match.id,
                              initialType: 'tournaments',
                              initialQuery: match.leagueName || '',
                              title: tr(
                                'اختيار شعار البطولة من football-logos.cc',
                                'Logo de la compétition (football-logos.cc)'
                              ),
                            })
                          }
                          className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs font-display font-bold text-amber-300"
                        >
                          <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {match.leagueLogo
                              ? tr(
                                  'تغيير شعار البطولة (football-logos.cc)',
                                  'Changer logo compétition'
                                )
                              : tr(
                                  'جلب شعار البطولة من football-logos.cc',
                                  'Logo compétition (football-logos.cc)'
                                )}
                          </span>
                        </button>
                        {match.leagueLogo && (
                          <button
                            type="button"
                            onClick={() =>
                              updateMatch(match.id, { leagueLogo: undefined })
                            }
                            className="min-h-[40px] px-2.5 rounded-xl border border-zinc-800 bg-zinc-950 text-[11px] font-display font-bold text-zinc-400"
                          >
                            {tr('حذف', 'Retirer')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {!isFixturesTemplate && !isTeamResultsTemplate && !isScoresGoldStripTemplate && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            {tr('الجولة', 'Journée')}
                          </label>
                          <input
                            type="text"
                            value={match.roundLabel}
                            onChange={(e) =>
                              updateMatch(match.id, {
                                roundLabel: e.target.value,
                              })
                            }
                            className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-zinc-400 mb-1">
                            {tr('التاريخ', 'Date')}
                          </label>
                          <input
                            type="text"
                            value={match.matchDate}
                            onChange={(e) =>
                              updateMatch(match.id, {
                                matchDate: e.target.value,
                              })
                            }
                            className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-2 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-2.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[11px] font-display font-bold text-zinc-300">
                            {tr('القناة الناقلة والمعلق (اختياري)', 'Chaîne TV & commentateur (optionnel)')}
                          </span>
                          {match.broadcaster.trim() && (
                            <BroadcastChannelLogo
                              broadcaster={match.broadcaster}
                              channelNumber={match.channelNumber}
                              height={18}
                            />
                          )}
                        </div>

                        {isBroadcastBadgeSupportedTemplate(config.template) && (
                          <div className="grid grid-cols-2 gap-1.5">
                            <label className="min-h-[36px] flex items-center justify-between px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer">
                              <span className="text-[11px] font-display font-bold text-zinc-200">
                                {tr('إظهار القناة', 'Afficher chaîne')}
                              </span>
                              <input
                                type="checkbox"
                                checked={config.showBroadcastBadge === true}
                                onChange={(e) =>
                                  onChange({ ...config, showBroadcastBadge: e.target.checked })
                                }
                                className="accent-amber-500 w-3.5 h-3.5"
                              />
                            </label>
                            <label className="min-h-[36px] flex items-center justify-between px-2.5 rounded-lg bg-zinc-950 border border-zinc-800 cursor-pointer">
                              <span className="text-[11px] font-display font-bold text-zinc-200">
                                {tr('إظهار المعلق', 'Afficher commentateur')}
                              </span>
                              <input
                                type="checkbox"
                                checked={config.showCommentatorBadge === true}
                                onChange={(e) =>
                                  onChange({ ...config, showCommentatorBadge: e.target.checked })
                                }
                                className="accent-amber-500 w-3.5 h-3.5"
                              />
                            </label>
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1">
                          {BROADCAST_CHANNEL_PRESETS.map((preset) => {
                            const isActive =
                              match.broadcaster.trim().toLowerCase() ===
                              preset.broadcaster.toLowerCase();
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  updateMatch(match.id, {
                                    broadcaster: preset.broadcaster,
                                    channelNumber:
                                      match.channelNumber.trim() || preset.defaultChannelNumber,
                                  })
                                }
                                className={`px-2 py-1 rounded-lg border text-[10px] font-display font-bold transition-colors ${
                                  isActive
                                    ? 'border-amber-500/70 bg-amber-500/15 text-amber-200'
                                    : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">
                              {tr('القناة (اختياري)', 'Chaîne (option.)')}
                            </label>
                            <input
                              type="text"
                              dir="auto"
                              placeholder="beIN SPORTS"
                              value={match.broadcaster}
                              onChange={(e) =>
                                updateMatch(match.id, {
                                  broadcaster: e.target.value,
                                })
                              }
                              className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">
                              {tr('الرقم', 'N°')}
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="1"
                              value={match.channelNumber}
                              onChange={(e) =>
                                updateMatch(match.id, {
                                  channelNumber: e.target.value,
                                })
                              }
                              className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-600 font-mono-tabular text-center focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] text-zinc-400 mb-1">
                              {tr('المعلق (اختياري)', 'Commentateur')}
                            </label>
                            <input
                              type="text"
                              placeholder={tr('اسم المعلق', 'Nom du commentateur')}
                              value={match.commentatorName}
                              onChange={(e) =>
                                updateMatch(match.id, {
                                  commentatorName: e.target.value,
                                })
                              }
                              className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] text-zinc-400 mb-1">
                          {tr('الملعب (اختياري)', 'Stade (optionnel)')}
                        </label>
                        <input
                          type="text"
                          placeholder={tr(
                            'مثال: ملعب سانتياغو برنابيو',
                            'Ex : Santiago Bernabéu'
                          )}
                          value={match.venue || ''}
                          onChange={(e) =>
                            updateMatch(match.id, {
                              venue: e.target.value,
                            })
                          }
                          className="w-full min-h-[44px] px-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateMatch(match.id, {
                              portraitSource: 'none',
                              customPortraitUrl: undefined,
                              homePlayerUrl: undefined,
                              awayPlayerUrl: undefined,
                            })
                          }
                          className={`min-h-[40px] px-3 rounded-xl text-[11px] border transition-colors ${
                            !(match.portraitSource === 'custom' && match.customPortraitUrl) &&
                            !match.awayPlayerUrl &&
                            !match.homePlayerUrl
                              ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                              : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                          }`}
                        >
                          {tr('بدون صورة إضافية', 'Sans portrait')}
                        </button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPlayerPickerTarget({
                                matchId: match.id,
                                field: 'customPortraitUrl',
                              })
                            }
                            className={`min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border text-[11px] font-display font-bold transition-colors ${
                              match.portraitSource === 'custom'
                                ? 'border-cyan-500 bg-cyan-500/15 text-cyan-300'
                                : 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
                            }`}
                          >
                            <UserSearch className="w-3.5 h-3.5" />
                            <span>
                              {tr('جلب صورة لاعب', 'Photo joueur')}
                            </span>
                          </button>

                          <label className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-zinc-800 bg-zinc-950 text-[11px] text-zinc-300 cursor-pointer">
                            <Upload className="w-3.5 h-3.5" />
                            <span>{tr('رفع', 'Importer')}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleUploadPortrait(
                                  match.id,
                                  e.target.files?.[0],
                                  'customPortraitUrl'
                                )
                              }
                            />
                          </label>
                        </div>
                      </div>

                      {/* Per-Match Player Transform Controls for Purple Gold & Cyan Split Matchday */}
                      {(isPurpleGoldTemplate || isCyanSplitTemplate) &&
                        Boolean(
                          (match.portraitSource === 'custom' && match.customPortraitUrl) ||
                            match.awayPlayerUrl ||
                            match.homePlayerUrl
                        ) && (() => {
                          const pt: Required<PlayerTransform> = {
                            scale: match.homePlayerTransform?.scale ?? 1,
                            x: match.homePlayerTransform?.x ?? 0,
                            y: match.homePlayerTransform?.y ?? 0,
                            flipX: Boolean(match.homePlayerTransform?.flipX),
                          };
                          const patchT = (patch: Partial<PlayerTransform>) =>
                            updateMatch(match.id, {
                              homePlayerTransform: { ...pt, ...patch },
                            });
                          const isMod =
                            pt.scale !== 1 || pt.x !== 0 || pt.y !== 0 || pt.flipX;
                          return (
                            <div className="rounded-xl border border-purple-400/25 bg-purple-500/5 p-2.5 space-y-1.5">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="font-display font-bold text-purple-200">
                                  {tr('ضبط حجم وموضع اللاعب', 'Réglage joueur')}
                                </span>
                                <span className="font-mono-tabular text-yellow-300">
                                  {Math.round(pt.scale * 100)}%
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchT({
                                      scale: Math.max(
                                        0.6,
                                        Number((pt.scale - 0.1).toFixed(2))
                                      ),
                                    })
                                  }
                                  className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-bold shrink-0"
                                >
                                  -
                                </button>
                                <input
                                  type="range"
                                  min={0.6}
                                  max={2.4}
                                  step={0.05}
                                  value={pt.scale}
                                  onChange={(e) =>
                                    patchT({ scale: Number(e.target.value) })
                                  }
                                  className="flex-1 min-w-0 accent-purple-400 cursor-pointer"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchT({
                                      scale: Math.min(
                                        2.4,
                                        Number((pt.scale + 0.1).toFixed(2))
                                      ),
                                    })
                                  }
                                  className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-bold shrink-0"
                                >
                                  +
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <div className="flex justify-between text-[10px] text-zinc-400">
                                    <span>{tr('يمين / يسار', 'Horiz.')}</span>
                                    <span className="font-mono-tabular">{pt.x}</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={-60}
                                    max={60}
                                    step={1}
                                    value={pt.x}
                                    onChange={(e) =>
                                      patchT({ x: Number(e.target.value) })
                                    }
                                    className="w-full accent-purple-400 cursor-pointer"
                                  />
                                </div>
                                <div>
                                  <div className="flex justify-between text-[10px] text-zinc-400">
                                    <span>{tr('أعلى / أسفل', 'Vert.')}</span>
                                    <span className="font-mono-tabular">{pt.y}</span>
                                  </div>
                                  <input
                                    type="range"
                                    min={-60}
                                    max={60}
                                    step={1}
                                    value={pt.y}
                                    onChange={(e) =>
                                      patchT({ y: Number(e.target.value) })
                                    }
                                    className="w-full accent-purple-400 cursor-pointer"
                                  />
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => patchT({ flipX: !pt.flipX })}
                                  className={`flex-1 min-h-[32px] inline-flex items-center justify-center gap-1 rounded-lg border text-[10px] font-display font-bold ${
                                    pt.flipX
                                      ? 'border-purple-400 bg-purple-500/20 text-purple-200'
                                      : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                                  }`}
                                >
                                  <FlipHorizontal className="w-3 h-3" />
                                  <span>{tr('عكس الاتجاه', 'Miroir')}</span>
                                </button>
                                {isMod && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateMatch(match.id, {
                                        homePlayerTransform: {
                                          scale: 1,
                                          x: 0,
                                          y: 0,
                                          flipX: false,
                                        },
                                      })
                                    }
                                    title={tr('إعادة ضبط', 'Réinitialiser')}
                                    className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => removeMatch(match.id)}
                    className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-red-950/60 bg-red-950/20 text-xs text-red-400 font-display font-bold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{tr('إزالة هذه المباراة', 'Retirer ce match')}</span>
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <FootballLogosPickerModal
        open={Boolean(logoPickerTarget)}
        title={logoPickerTarget?.title}
        initialType={logoPickerTarget?.initialType || 'all'}
        initialQuery={logoPickerTarget?.initialQuery || ''}
        onClose={() => setLogoPickerTarget(null)}
        onSelect={(proxiedUrl) => {
          if (!logoPickerTarget) return;
          if (logoPickerTarget.kind === 'league') {
            onChange({ ...config, leagueLogo: proxiedUrl });
          } else if (
            logoPickerTarget.kind === 'match-league' &&
            logoPickerTarget.matchId
          ) {
            updateMatch(logoPickerTarget.matchId, {
              leagueLogo: proxiedUrl,
            });
          } else if (logoPickerTarget.matchId && logoPickerTarget.side) {
            updateMatch(logoPickerTarget.matchId, {
              [logoPickerTarget.side]: proxiedUrl,
            });
          }
        }}
      />

      {(() => {
        const isTeamResultsPicker =
          playerPickerTarget?.field === 'teamResultsPlayerUrl';
        const targetMatch = playerPickerTarget?.matchId
          ? config.matches.find((m) => m.id === playerPickerTarget.matchId)
          : undefined;
        const focusTeam = isTeamResultsPicker
          ? resolveFocusTeam(config)
          : undefined;
        return (
          <PlayerPhotoPickerModal
            open={Boolean(
              playerPickerTarget && (isTeamResultsPicker || targetMatch)
            )}
            initialSide={playerPickerTarget?.initialSide}
            homeTeamName={
              isTeamResultsPicker
                ? focusTeam?.name || config.matches[0]?.homeTeam
                : targetMatch?.homeTeam
            }
            homeTeamNameEn={
              isTeamResultsPicker ? undefined : targetMatch?.homeTeamEn
            }
            homeTeamId={
              isTeamResultsPicker
                ? focusTeam?.id || config.matches[0]?.homeTeamId
                : targetMatch?.homeTeamId
            }
            awayTeamName={isTeamResultsPicker ? undefined : targetMatch?.awayTeam}
            awayTeamNameEn={
              isTeamResultsPicker ? undefined : targetMatch?.awayTeamEn
            }
            awayTeamId={isTeamResultsPicker ? undefined : targetMatch?.awayTeamId}
            onClose={() => setPlayerPickerTarget(null)}
            onSelect={(proxiedPhotoUrl) => {
              if (!playerPickerTarget) return;
              if (playerPickerTarget.field === 'teamResultsPlayerUrl') {
                onChange({
                  ...config,
                  teamResultsPlayerUrl: proxiedPhotoUrl,
                });
                return;
              }
              if (!targetMatch) return;
              if (playerPickerTarget.field === 'customPortraitUrl') {
                updateMatch(targetMatch.id, {
                  portraitSource: 'custom',
                  customPortraitUrl: proxiedPhotoUrl,
                });
              } else {
                updateMatch(targetMatch.id, {
                  [playerPickerTarget.field]: proxiedPhotoUrl,
                });
              }
            }}
          />
        );
      })()}
    </div>
  );
};
