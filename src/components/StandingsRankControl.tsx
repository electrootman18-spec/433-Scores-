import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { useLanguage } from '../i18n';
import { PosterConfig, StandingsMatchBarConfig } from '../types/poster';
import {
  getStandingsRankBounds,
  resolveStandingsMatchBar,
} from './BroadcastPoster';

interface StandingsRankControlProps {
  config: PosterConfig;
  totalRows?: number;
  compact?: boolean;
  onChange: (next: PosterConfig) => void;
}

export const StandingsRankControl: React.FC<StandingsRankControlProps> = ({
  config,
  totalRows,
  compact = false,
  onChange,
}) => {
  const { tr } = useLanguage();
  const { start, end } = getStandingsRankBounds(config);
  const maxRank = totalRows && totalRows > 0 ? Math.min(20, totalRows) : 20;
  const effectiveEnd = Math.min(maxRank, Math.max(start, end));
  const effectiveStart = Math.min(effectiveEnd, Math.max(1, start));
  const isYellowOverlay = config.template === 'standings-yellow-overlay';
  const standingsRows = config.standings || [];
  const resolvedBar = resolveStandingsMatchBar(config);
  const matchBarEnabled = Boolean(resolvedBar);

  const applyRange = (nextStart: number, nextEnd: number) => {
    const clampedEnd = Math.max(5, Math.min(20, nextEnd));
    const clampedStart = Math.max(1, Math.min(clampedEnd, nextStart));

    let rangeMode: PosterConfig['standingsRange'] = 'custom';
    if (clampedStart === 1 && clampedEnd === 20) rangeMode = 'all';
    else if (clampedStart === 1 && clampedEnd === 10) rangeMode = 'top10';
    else if (clampedStart === 11 && clampedEnd === 20) rangeMode = 'bottom10';

    onChange({
      ...config,
      standingsRange: rangeMode,
      standingsStartRank: clampedStart,
      standingsEndRank: clampedEnd,
    });
  };

  const toggleMatchBar = () => {
    if (matchBarEnabled) {
      onChange({
        ...config,
        standingsMatchBar: {
          enabled: false,
          homeTeamName: resolvedBar?.homeTeamName || '',
          homeLogo: resolvedBar?.homeLogo,
          homeScore: resolvedBar?.homeScore || '2',
          awayTeamName: resolvedBar?.awayTeamName || '',
          awayLogo: resolvedBar?.awayLogo,
          awayScore: resolvedBar?.awayScore || '1',
        },
      });
      return;
    }
    const first = standingsRows[0];
    const second = standingsRows[1] || standingsRows[2] || standingsRows[0];
    const m0 = config.matches[0];
    const nextBar: StandingsMatchBarConfig = {
      enabled: true,
      homeTeamName:
        config.standingsMatchBar?.homeTeamName ||
        m0?.homeTeam ||
        first?.teamName ||
        '',
      homeLogo:
        config.standingsMatchBar?.homeLogo ||
        m0?.homeCustomLogo ||
        first?.teamLogo,
      homeScore:
        config.standingsMatchBar?.homeScore ||
        (typeof m0?.homeScore === 'number' ? String(m0.homeScore) : '2'),
      awayTeamName:
        config.standingsMatchBar?.awayTeamName ||
        m0?.awayTeam ||
        second?.teamName ||
        '',
      awayLogo:
        config.standingsMatchBar?.awayLogo ||
        m0?.awayCustomLogo ||
        second?.teamLogo,
      awayScore:
        config.standingsMatchBar?.awayScore ||
        (typeof m0?.awayScore === 'number' ? String(m0.awayScore) : '1'),
    };
    onChange({
      ...config,
      standingsMatchBar: nextBar,
    });
  };

  const updateMatchBar = (patch: Partial<StandingsMatchBarConfig>) => {
    const base: StandingsMatchBarConfig = {
      enabled: true,
      homeTeamName: resolvedBar?.homeTeamName || '',
      homeLogo: resolvedBar?.homeLogo,
      homeScore: resolvedBar?.homeScore || '2',
      awayTeamName: resolvedBar?.awayTeamName || '',
      awayLogo: resolvedBar?.awayLogo,
      awayScore: resolvedBar?.awayScore || '1',
    };
    onChange({
      ...config,
      standingsMatchBar: { ...base, ...patch },
    });
  };

  const quickPresets: Array<{ label: string; start: number; end: number }> = [
    { label: tr('أول 5', 'Top 5'), start: 1, end: 5 },
    { label: tr('أول 10', 'Top 10'), start: 1, end: 10 },
    { label: tr('أول 15', 'Top 15'), start: 1, end: 15 },
    { label: '5 - 20', start: 5, end: 20 },
    { label: tr('الكل (20)', 'Tout (20)'), start: 1, end: 20 },
  ];

  const count = Math.max(0, effectiveEnd - effectiveStart + 1);

  return (
    <div
      className={`rounded-2xl border border-zinc-800 bg-zinc-900/75 ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      {/* 1-Tap Switcher between Standings Styles */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() =>
            onChange({
              ...config,
              template: 'standings-orange-pills',
              ...(config.standingsRange === 'custom' &&
              config.standingsStartRank === 1 &&
              (config.standingsEndRank ?? 20) <= 6
                ? {
                    standingsRange: 'all',
                    standingsStartRank: 1,
                    standingsEndRank: 20,
                  }
                : {}),
            })
          }
          className={`min-h-[38px] px-1.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
            config.template === 'standings-orange-pills'
              ? 'border-[#F96302] bg-[#F45B00] text-white'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          {tr('البرتقالي', 'Orange')}
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              ...config,
              template: 'standings-yellow-overlay',
              ...(config.standingsRange === 'all' || !config.standingsRange
                ? {
                    standingsRange: 'custom',
                    standingsStartRank: 1,
                    standingsEndRank: 5,
                  }
                : {}),
            })
          }
          className={`min-h-[38px] px-1.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
            isYellowOverlay
              ? 'border-[#F4EB3B] bg-[#F4EB3B] text-zinc-950'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          {tr('الأصفر والأسود', 'Jaune & Noir')}
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              ...config,
              template: 'league-standings',
            })
          }
          className={`min-h-[38px] px-1.5 rounded-xl border text-[11px] font-display font-bold transition-colors ${
            config.template === 'league-standings'
              ? 'border-amber-400 bg-amber-400 text-zinc-950'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
          }`}
        >
          {tr('الكلاسيكي', 'Classique')}
        </button>
      </div>

      {/* Featured Match Result Bar Controls (for standings-yellow-overlay) */}
      {isYellowOverlay && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-950/65 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-display font-bold text-zinc-200">
              {tr('شريط النتيجة أعلى الجدول', 'Bandeau score au-dessus')}
            </span>
            <button
              type="button"
              onClick={toggleMatchBar}
              className={`min-h-[32px] px-3 rounded-lg text-[11px] font-display font-bold transition-colors ${
                matchBarEnabled
                  ? 'bg-[#F4EB3B] text-zinc-950'
                  : 'bg-zinc-900 border border-zinc-700 text-zinc-300'
              }`}
            >
              {matchBarEnabled ? tr('مفعّل ✓', 'Activé ✓') : tr('إضافة نتيجة', 'Afficher')}
            </button>
          </div>

          {matchBarEnabled && resolvedBar && (
            <div className="space-y-2 pt-1 border-t border-zinc-800/80">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    {tr('الفريق الأول (يمين)', 'Équipe 1 (Droite)')}
                  </label>
                  <select
                    value={resolvedBar.homeTeamName}
                    onChange={(e) => {
                      const picked = standingsRows.find(
                        (r) => r.teamName === e.target.value
                      );
                      updateMatchBar({
                        homeTeamName: e.target.value,
                        homeLogo: picked?.teamLogo || resolvedBar.homeLogo,
                      });
                    }}
                    className="w-full min-h-[36px] px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-100"
                  >
                    {!standingsRows.some(
                      (r) => r.teamName === resolvedBar.homeTeamName
                    ) &&
                      resolvedBar.homeTeamName && (
                        <option value={resolvedBar.homeTeamName}>
                          {resolvedBar.homeTeamName}
                        </option>
                      )}
                    {standingsRows.map((r) => (
                      <option key={`h-${r.teamId}-${r.rank}`} value={r.teamName}>
                        {r.rank}. {r.teamName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-zinc-400 mb-1">
                    {tr('الفريق الثاني (يسار)', 'Équipe 2 (Gauche)')}
                  </label>
                  <select
                    value={resolvedBar.awayTeamName}
                    onChange={(e) => {
                      const picked = standingsRows.find(
                        (r) => r.teamName === e.target.value
                      );
                      updateMatchBar({
                        awayTeamName: e.target.value,
                        awayLogo: picked?.teamLogo || resolvedBar.awayLogo,
                      });
                    }}
                    className="w-full min-h-[36px] px-2 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-100"
                  >
                    {!standingsRows.some(
                      (r) => r.teamName === resolvedBar.awayTeamName
                    ) &&
                      resolvedBar.awayTeamName && (
                        <option value={resolvedBar.awayTeamName}>
                          {resolvedBar.awayTeamName}
                        </option>
                      )}
                    {standingsRows.map((r) => (
                      <option key={`a-${r.teamId}-${r.rank}`} value={r.teamName}>
                        {r.rank}. {r.teamName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2" dir="ltr">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={tr('أهداف الفريق الثاني', 'Score équipe 2')}
                  value={resolvedBar.awayScore}
                  onChange={(e) =>
                    updateMatchBar({ awayScore: e.target.value.slice(0, 3) })
                  }
                  className="w-14 min-h-[36px] text-center rounded-lg bg-zinc-900 border border-zinc-700 text-sm font-mono-tabular font-black text-[#F4EB3B]"
                />
                <span className="font-mono-tabular font-black text-zinc-400">-</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={tr('أهداف الفريق الأول', 'Score équipe 1')}
                  value={resolvedBar.homeScore}
                  onChange={(e) =>
                    updateMatchBar({ homeScore: e.target.value.slice(0, 3) })
                  }
                  className="w-14 min-h-[36px] text-center rounded-lg bg-zinc-900 border border-zinc-700 text-sm font-mono-tabular font-black text-[#F4EB3B]"
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-display font-bold text-zinc-300">
          {tr('اختيار المراكز (من 5 إلى 20)', 'Plage du classement (5 à 20)')}
        </span>
        <span
          dir="ltr"
          className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[11px] font-mono-tabular font-bold text-amber-300"
        >
          #{effectiveStart} → #{effectiveEnd} ({count})
        </span>
      </div>

      {/* Quick Presets */}
      <div className="grid grid-cols-5 gap-1">
        {quickPresets.map((preset) => {
          const isActive = start === preset.start && end === preset.end;
          return (
            <button
              key={preset.label}
              type="button"
              onClick={() => applyRange(preset.start, preset.end)}
              className={`min-h-[34px] px-1 rounded-lg border text-[11px] font-display font-bold transition-colors ${
                isActive
                  ? 'border-amber-500 bg-amber-500 text-zinc-950'
                  : 'border-zinc-800 bg-zinc-950/70 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Slider for End Rank 5..20 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span>{tr('عدد / نهاية المركز', 'Fin / Nb de places')}</span>
          <span className="font-mono-tabular font-bold text-zinc-200" dir="ltr">
            {end} / 20
          </span>
        </div>
        <input
          type="range"
          min={5}
          max={20}
          step={1}
          value={Math.max(5, Math.min(20, end))}
          onChange={(e) => {
            const nextEnd = Number(e.target.value);
            const nextStart = start > nextEnd ? 1 : start;
            applyRange(nextStart, nextEnd);
          }}
          className="w-full h-2 rounded-lg appearance-none bg-zinc-800 accent-amber-500 cursor-pointer"
        />
      </div>

      {/* Fine Start & End Steppers */}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950/80 border border-zinc-800">
          <span className="text-[11px] text-zinc-400 font-display">
            {tr('من المركز', 'Du rang')}
          </span>
          <div className="flex items-center gap-1" dir="ltr">
            <button
              type="button"
              aria-label={tr('تقليل بداية المركز', 'Diminuer le rang de début')}
              disabled={start <= 1}
              onClick={() => applyRange(start - 1, end)}
              className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300 disabled:opacity-35 active:scale-95"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-6 text-center text-xs font-mono-tabular font-bold text-zinc-100">
              {start}
            </span>
            <button
              type="button"
              aria-label={tr('زيادة بداية المركز', 'Augmenter le rang de début')}
              disabled={start >= end}
              onClick={() => applyRange(start + 1, end)}
              className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300 disabled:opacity-35 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950/80 border border-zinc-800">
          <span className="text-[11px] text-zinc-400 font-display">
            {tr('إلى المركز', 'Au rang')}
          </span>
          <div className="flex items-center gap-1" dir="ltr">
            <button
              type="button"
              aria-label={tr('تقليل نهاية المركز', 'Diminuer le rang de fin')}
              disabled={end <= 5}
              onClick={() =>
                applyRange(start > end - 1 ? end - 1 : start, end - 1)
              }
              className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300 disabled:opacity-35 active:scale-95"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="w-6 text-center text-xs font-mono-tabular font-bold text-amber-300">
              {end}
            </span>
            <button
              type="button"
              aria-label={tr('زيادة نهاية المركز', 'Augmenter le rang de fin')}
              disabled={end >= 20}
              onClick={() => applyRange(start, end + 1)}
              className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-300 disabled:opacity-35 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
