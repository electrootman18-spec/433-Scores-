import React, { useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import {
  ORIGINAL_IMAGE_URL,
  SERIE_A_ORIGINAL_IMAGE_URL,
} from '../data/defaults';
import { PosterConfig } from '../types/poster';
import { ExtractedPortraits } from '../utils/portraitExtractor';
import { BroadcastPoster } from './BroadcastPoster';

interface CompareSliderProps {
  config: PosterConfig;
  portraits: ExtractedPortraits;
}

export const CompareSlider: React.FC<CompareSliderProps> = ({
  config,
  portraits,
}) => {
  const [splitPercent, setSplitPercent] = useState(50);
  const [refSource, setRefSource] = useState<'afcon' | 'serie-a'>(
    config.template === 'serie-a-fixtures' ? 'serie-a' : 'afcon'
  );
  const trackRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    setRefSource(
      config.template === 'serie-a-fixtures' ? 'serie-a' : 'afcon'
    );
  }, [config.template]);

  const updateFromClientX = (clientX: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(0, Math.min(100, raw)));
  };

  const originalSrc =
    refSource === 'serie-a' ? SERIE_A_ORIGINAL_IMAGE_URL : ORIGINAL_IMAGE_URL;

  return (
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Touch-sized Reference Source Switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-900 border border-zinc-800 w-full">
        <button
          type="button"
          onClick={() => setRefSource('afcon')}
          className={`min-h-[44px] px-3 rounded-lg text-xs font-display font-bold transition-colors whitespace-nowrap ${
            refSource === 'afcon'
              ? 'bg-zinc-800 text-amber-400'
              : 'text-zinc-400'
          }`}
        >
          أصل تصفيات أفريقيا
        </button>
        <button
          type="button"
          onClick={() => setRefSource('serie-a')}
          className={`min-h-[44px] px-3 rounded-lg text-xs font-display font-bold transition-colors whitespace-nowrap ${
            refSource === 'serie-a'
              ? 'bg-zinc-800 text-sky-400'
              : 'text-zinc-400'
          }`}
        >
          أصل الدوري الإيطالي
        </button>
      </div>

      {/* Comparison Frame */}
      <div
        ref={trackRef}
        dir="ltr"
        onPointerDown={(e) => {
          isDraggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!isDraggingRef.current) return;
          updateFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          isDraggingRef.current = false;
        }}
        className="relative w-full aspect-[4/5] rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950 shadow-xl cursor-ew-resize touch-none"
      >
        <div className="absolute inset-0">
          <BroadcastPoster
            config={{ ...config, aspect: '4:5' }}
            portraits={portraits}
          />
        </div>

        <div
          className="absolute inset-0 overflow-hidden bg-[#04264C]"
          style={{
            clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
          }}
        >
          <img
            src={originalSrc}
            alt="التصميم الأصلي"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover select-none pointer-events-none"
          />
          <div className="absolute top-2.5 left-2.5 px-2 py-1 rounded bg-black/75 border border-white/15 text-[10px] font-display font-bold text-zinc-200">
            الأصل
          </div>
        </div>

        <div
          className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-amber-500/90 text-zinc-950 text-[10px] font-display font-bold pointer-events-none"
          style={{ opacity: splitPercent > 88 ? 0 : 1 }}
        >
          التصميم الجديد
        </div>

        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white/90 shadow-[0_0_12px_rgba(0,0,0,0.8)] pointer-events-none"
          style={{ left: `${splitPercent}%` }}
        >
          <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-zinc-950 border-2 border-white flex items-center justify-center text-white shadow-lg">
            <MoveHorizontal className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Quick Split Presets with 44px touch targets */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-zinc-900 border border-zinc-800 w-full">
        <button
          type="button"
          onClick={() => setSplitPercent(100)}
          className={`min-h-[44px] rounded-lg text-xs font-display font-bold transition-colors ${
            splitPercent > 90
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400'
          }`}
        >
          الأصل 100%
        </button>
        <button
          type="button"
          onClick={() => setSplitPercent(50)}
          className={`min-h-[44px] rounded-lg text-xs font-display font-bold transition-colors ${
            splitPercent >= 35 && splitPercent <= 65
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400'
          }`}
        >
          نصف بنصف
        </button>
        <button
          type="button"
          onClick={() => setSplitPercent(0)}
          className={`min-h-[44px] rounded-lg text-xs font-display font-bold transition-colors ${
            splitPercent < 10
              ? 'bg-zinc-800 text-zinc-100'
              : 'text-zinc-400'
          }`}
        >
          الجديد 100%
        </button>
      </div>
    </div>
  );
};
