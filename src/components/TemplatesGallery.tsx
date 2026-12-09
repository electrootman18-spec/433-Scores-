import React from 'react';
import { Check, Download, Film } from 'lucide-react';
import { TEMPLATE_DEFINITIONS } from '../data/defaults';
import { isLineupTemplate } from '../data/lineupFormations';
import { getTemplateLabel, useLanguage } from '../i18n';
import {
  isStandingsTemplate,
  isTopScorersTemplate,
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';
import { ExtractedPortraits } from '../utils/portraitExtractor';
import { BroadcastPoster } from './BroadcastPoster';

interface TemplatesGalleryProps {
  config: PosterConfig;
  portraits: ExtractedPortraits;
  onSelectTemplate: (template: ThemeTemplateId) => void;
  onExportTemplate: (template: ThemeTemplateId) => void;
  onToggleTransparentTemplate?: (template: ThemeTemplateId) => void;
  onOpenReelsTemplate?: (template: ThemeTemplateId) => void;
}

export const TemplatesGallery: React.FC<TemplatesGalleryProps> = ({
  config,
  portraits,
  onSelectTemplate,
  onExportTemplate,
  onToggleTransparentTemplate,
  onOpenReelsTemplate,
}) => {
  const { lang, isFr, tr } = useLanguage();
  const hasMatches = config.matches.length > 0;
  const hasStandings = Boolean(config.standings && config.standings.length > 0);
  const hasTopScorers = Boolean(config.topScorers && config.topScorers.length > 0);

  return (
    <div className="w-full space-y-4">
      <div className="pb-3 border-b border-zinc-800/80">
        <h2 className="font-display font-bold text-base text-zinc-100">
          {tr('أنماط التصميم المعتمدة', 'Modèles de design')}
        </h2>
        <p className="font-body text-xs text-zinc-400 mt-0.5">
          {tr(
            'معاينة مباشرة بالمعلومات الحقيقية مع تصدير PNG أو فيديو ريلز متحرك لكل تصميم.',
            'Aperçu en direct avec export PNG, fond transparent ou vidéo Reels pour chaque modèle.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {TEMPLATE_DEFINITIONS.map((tpl, idx) => {
          const isActive = config.template === tpl.id;
          const isLastOdd =
            idx === TEMPLATE_DEFINITIONS.length - 1 &&
            TEMPLATE_DEFINITIONS.length % 2 === 1;
          const canExportThis =
            isLineupTemplate(tpl.id) ||
            tpl.id === 'fulltime-result-frame' ||
            tpl.id === 'knockout-bracket'
              ? true
              : isStandingsTemplate(tpl.id)
              ? hasStandings || Boolean(config.leagueId)
              : isTopScorersTemplate(tpl.id)
              ? hasTopScorers || Boolean(config.leagueId)
              : hasMatches;
          const isTransparentTpl =
            config.templateBackgrounds?.[tpl.id]?.colorPreset === 'transparent';

          const previewConfig: PosterConfig = {
            ...config,
            template: tpl.id,
            aspect: '4:5',
            accentColorOverride: undefined,
          };

          const { name: tplName, subtitle: tplSub } = getTemplateLabel(
            tpl.id,
            tpl.nameAr,
            tpl.subtitleAr,
            lang
          );

          const designNumber = idx + 1;
          const designNumberLabel = tr(`تصميم ${designNumber}`, `Design ${designNumber}`);

          return (
            <div
              key={tpl.id}
              className={`flex flex-col rounded-2xl border overflow-hidden bg-zinc-900/60 ${
                isLastOdd ? 'col-span-2' : ''
              } ${
                isActive ? 'border-amber-500/80' : 'border-zinc-800'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectTemplate(tpl.id)}
                className="relative w-full text-left focus-visible:outline-none"
              >
                <BroadcastPoster config={previewConfig} portraits={portraits} />
                <span className="absolute top-2 left-2 inline-flex items-center px-2 py-0.5 rounded bg-zinc-950/85 border border-white/15 text-amber-300 text-[10px] font-display font-bold shadow">
                  {designNumberLabel}
                </span>
                {isActive && (
                  <span
                    className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 text-zinc-950 text-[10px] font-display font-bold shadow"
                  >
                    <Check className="w-3 h-3" />
                    {tr('مُفعّل', 'Actif')}
                  </span>
                )}
              </button>

              <div className="p-2.5 flex flex-col gap-2 flex-1 justify-between border-t border-zinc-800/80">
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <h3 className="font-display font-bold text-xs text-zinc-100 truncate">
                      {designNumberLabel} · {tplName}
                    </h3>
                    <div className="flex items-center gap-1 shrink-0">
                      {tpl.paletteSwatches.map((hex) => (
                        <span
                          key={hex}
                          className="w-2 h-2 rounded-full border border-white/15"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="font-body text-[10px] text-zinc-400 mt-0.5 line-clamp-2">
                    {tplSub}
                  </p>
                </div>

                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id)}
                      className={`flex-1 min-h-[38px] px-2 rounded-xl text-[11px] font-display font-bold transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-200 active:bg-zinc-700'
                      }`}
                    >
                      {isActive ? tr('الحالي', 'Actif') : tr('اعتماد', 'Choisir')}
                    </button>
                    {onToggleTransparentTemplate && (
                      <button
                        type="button"
                        onClick={() => onToggleTransparentTemplate(tpl.id)}
                        title={tr('تبديل الخلفية الشفافة PNG', 'Basculer fond PNG transparent')}
                        className={`min-h-[38px] px-2 rounded-xl border text-[10px] font-display font-bold whitespace-nowrap transition-colors shrink-0 ${
                          isTransparentTpl
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                        }`}
                      >
                        {tr('شفاف', 'Transp.')}
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onExportTemplate(tpl.id)}
                      disabled={!canExportThis}
                      aria-label={tr('تحميل PNG', 'Télécharger PNG')}
                      className="min-h-[38px] px-2 inline-flex items-center justify-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-200 text-[11px] font-mono-tabular font-bold active:scale-95 disabled:opacity-35 transition-transform"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>PNG</span>
                    </button>
                    {onOpenReelsTemplate && (
                      <button
                        type="button"
                        onClick={() => onOpenReelsTemplate(tpl.id)}
                        disabled={!canExportThis}
                        aria-label={tr('فيديو ريلز', 'Vidéo Reels')}
                        className="min-h-[38px] px-2 inline-flex items-center justify-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-300 text-[11px] font-display font-bold active:scale-95 disabled:opacity-35 transition-transform"
                      >
                        <Film className="w-3.5 h-3.5 shrink-0" />
                        <span>{tr('ريلز', 'Reels')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
