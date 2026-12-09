import React, { useEffect, useState } from 'react';
import { Check, Clock, X } from 'lucide-react';
import {
  TIMEZONE_PRESETS,
  TimezoneId,
  formatCurrentClockInTimezone,
  useTimezone,
} from '../timezone';
import { useLanguage } from '../i18n';

interface TimezonePickerModalProps {
  open: boolean;
  onClose: () => void;
}

export const TimezonePickerModal: React.FC<TimezonePickerModalProps> = ({
  open,
  onClose,
}) => {
  const { tr, lang } = useLanguage();
  const { timezoneId, setTimezoneId } = useTimezone();
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 15_000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={tr('تحديد التوقيت', 'Choisir le fuseau horaire')}
    >
      <div
        dir={lang === 'fr' ? 'ltr' : 'rtl'}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[400px] max-h-[82dvh] rounded-t-3xl sm:rounded-3xl bg-[#101218] border border-zinc-800 shadow-[0_24px_70px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden"
      >
        {/* Drag Handle (mobile) */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-black text-sm text-zinc-100 truncate">
                {tr('تحديد التوقيت الزمني', 'Fuseau horaire')}
              </h2>
              <p className="font-body text-[11px] text-zinc-400 truncate">
                {tr(
                  'ينطبق فوراً على جميع المباريات والتصاميم',
                  'Appliqué immédiatement aux matchs et affiches'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={tr('إغلاق', 'Fermer')}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center active:scale-95 transition-transform shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Timezone List */}
        <div className="p-3 overflow-y-auto space-y-1.5">
          {TIMEZONE_PRESETS.map((tz) => {
            const active = tz.id === timezoneId;
            const liveClock = formatCurrentClockInTimezone(tz.id);
            return (
              <button
                key={tz.id}
                type="button"
                onClick={() => {
                  setTimezoneId(tz.id);
                  onClose();
                }}
                className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 transition-all active:scale-[0.99] ${
                  active
                    ? 'border-amber-500/70 bg-amber-500/12 text-zinc-50'
                    : 'border-zinc-800/90 bg-zinc-900/60 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-zinc-800/90 text-zinc-500'
                    }`}
                  >
                    {active ? (
                      <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                  </div>
                  <div className="min-w-0 text-start">
                    <div className="font-display font-bold text-[13px] leading-snug truncate">
                      {lang === 'fr' ? tz.labelFr : tz.labelAr}
                    </div>
                    <div className="font-mono-tabular text-[10.5px] text-zinc-400 leading-tight mt-0.5">
                      {tz.offsetLabel}
                    </div>
                  </div>
                </div>

                <span
                  dir="ltr"
                  className={`font-numeric font-extrabold text-[15px] tabular-nums shrink-0 ${
                    active ? 'text-amber-400' : 'text-zinc-300'
                  }`}
                >
                  {liveClock}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface TimezoneSelectorChipsProps {
  onSelectTimezone?: (tzId: TimezoneId) => void;
}

export const TimezoneSelectorChips: React.FC<TimezoneSelectorChipsProps> = ({
  onSelectTimezone,
}) => {
  const { tr, lang } = useLanguage();
  const { timezoneId, setTimezoneId } = useTimezone();

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 font-display font-bold">
          <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>{tr('توقيت المباريات', 'Fuseau horaire')}</span>
        </label>
        <span className="font-mono-tabular text-[10px] text-zinc-500">
          {TIMEZONE_PRESETS.find((p) => p.id === timezoneId)?.offsetLabel}
        </span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {TIMEZONE_PRESETS.map((tz) => {
          const active = tz.id === timezoneId;
          return (
            <button
              key={tz.id}
              type="button"
              onClick={() => {
                setTimezoneId(tz.id);
                onSelectTimezone?.(tz.id);
              }}
              className={`min-h-[38px] px-1.5 py-1.5 rounded-xl border text-[11px] font-display font-bold transition-all active:scale-95 whitespace-nowrap truncate ${
                active
                  ? 'border-amber-500 bg-amber-500/18 text-amber-300'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700'
              }`}
              title={lang === 'fr' ? tz.labelFr : tz.labelAr}
            >
              {lang === 'fr' ? tz.shortFr : tz.shortAr}
            </button>
          );
        })}
      </div>
    </div>
  );
};
