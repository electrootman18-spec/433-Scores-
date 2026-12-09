import React from 'react';
import { Mic } from 'lucide-react';
import { PosterConfig } from '../types/poster';
import {
  getBroadcastOverlayMetrics,
  getHeroBroadcastInfo,
  resolveBroadcastChannelBrand,
  shouldShowBroadcastOverlay,
} from '../utils/broadcastChannelBrand';

interface BroadcastChannelLogoProps {
  broadcaster?: string;
  channelNumber?: string;
  height?: number;
  className?: string;
}

export const BroadcastChannelLogo: React.FC<BroadcastChannelLogoProps> = ({
  broadcaster,
  channelNumber,
  height = 22,
  className = '',
}) => {
  const brand = resolveBroadcastChannelBrand(broadcaster, channelNumber);
  const radius = Math.max(3, Math.round(height * 0.22));
  const primaryFontSize = Math.round(height * (brand.isRtlPrimary ? 0.56 : 0.58));
  const secondaryFontSize = Math.round(height * (brand.isRtlSecondary ? 0.54 : 0.5));
  const padX1 = Math.max(5, Math.round(height * 0.3));
  const padX2 = Math.max(6, Math.round(height * 0.32));

  return (
    <div
      dir="ltr"
      className={`inline-flex items-stretch overflow-hidden shrink-0 select-none ${className}`}
      style={{
        height,
        borderRadius: radius,
        border: '0.85px solid rgba(255,255,255,0.22)',
      }}
    >
      <span
        dir={brand.isRtlPrimary ? 'rtl' : 'ltr'}
        className="inline-flex items-center justify-center font-black leading-none whitespace-nowrap"
        style={{
          backgroundColor: brand.bgPrimary,
          color: brand.fgPrimary,
          fontSize: primaryFontSize,
          paddingLeft: padX1,
          paddingRight: padX1,
          minWidth: Math.round(height * 1.1),
          fontFamily: brand.isRtlPrimary
            ? 'Cairo, sans-serif'
            : 'Inter, Cairo, sans-serif',
        }}
      >
        {brand.primaryMark}
      </span>
      {brand.secondaryMark && (
        <span
          dir={brand.isRtlSecondary ? 'rtl' : 'ltr'}
          className="inline-flex items-center justify-center font-extrabold leading-none whitespace-nowrap truncate"
          style={{
            backgroundColor: brand.bgSecondary,
            color: brand.fgSecondary,
            fontSize: secondaryFontSize,
            paddingLeft: padX2,
            paddingRight: padX2,
            maxWidth: 116,
            fontFamily: brand.isRtlSecondary
              ? 'Cairo, sans-serif'
              : 'Inter, Cairo, sans-serif',
          }}
        >
          {brand.secondaryMark}
        </span>
      )}
    </div>
  );
};

interface BroadcastOverlayBadgeProps {
  config: PosterConfig;
}

export const BroadcastOverlayBadge: React.FC<BroadcastOverlayBadgeProps> = ({
  config,
}) => {
  if (!shouldShowBroadcastOverlay(config)) return null;
  const info = getHeroBroadcastInfo(config);
  const metrics = getBroadcastOverlayMetrics(config);
  const logoH = metrics.compact ? 19 : 21;
  const brand = info.broadcaster
    ? resolveBroadcastChannelBrand(info.broadcaster, info.channelNumber)
    : null;

  return (
    <div
      className="absolute flex flex-col items-center justify-center"
      style={{
        right: metrics.right,
        top: metrics.top,
        padding: '5px 7px',
        borderRadius: 9,
        backgroundColor: 'rgba(9, 11, 16, 0.82)',
        border: '1px solid rgba(255, 255, 255, 0.18)',
        boxShadow: '0 3px 12px rgba(0, 0, 0, 0.55)',
        gap: info.broadcaster && info.commentatorName ? 4 : 0,
      }}
    >
      {info.broadcaster && (
        <BroadcastChannelLogo
          broadcaster={info.broadcaster}
          channelNumber={info.channelNumber}
          height={logoH}
        />
      )}
      {info.commentatorName && (
        <div
          dir="rtl"
          className="inline-flex items-center justify-center gap-1 leading-none"
          style={{ height: 15 }}
        >
          <Mic
            className="shrink-0"
            style={{
              width: 10,
              height: 10,
              color: brand?.accent || '#FBBF24',
            }}
          />
          <span
            className="font-display font-extrabold truncate"
            style={{
              fontSize: metrics.compact ? 10.5 : 11.5,
              color: '#F8FAFC',
              maxWidth: 112,
            }}
          >
            {info.commentatorName}
          </span>
        </div>
      )}
    </div>
  );
};

interface PerPlayerBroadcastBadgeProps {
  broadcaster?: string;
  channelNumber?: string;
  commentatorName?: string;
  centerX: number;
  bottom: number;
  maxWidth: number;
  compact?: boolean;
  zIndex?: number;
}

export const PerPlayerBroadcastBadge: React.FC<PerPlayerBroadcastBadgeProps> = ({
  broadcaster,
  channelNumber,
  commentatorName,
  centerX,
  bottom,
  maxWidth,
  compact = false,
  zIndex = 25,
}) => {
  const b = (broadcaster || '').trim();
  const ch = (channelNumber || '').trim();
  const comm = (commentatorName || '').trim();
  if (!b && !comm) return null;

  const brand = b ? resolveBroadcastChannelBrand(b, ch) : null;
  const logoH = compact ? 16 : 19;
  const commFontSize = compact ? 9.5 : 10.5;
  const commRowH = compact ? 13 : 14;
  const micSize = compact ? 9 : 10;
  const padH = compact ? 6 : 7;
  const padV = compact ? 4 : 5;
  const radius = compact ? 7 : 8;
  const maxCommTextW = Math.max(56, maxWidth - padH * 2 - micSize - 5);

  return (
    <div
      className="absolute pointer-events-none flex flex-col items-center justify-center"
      style={{
        left: centerX,
        bottom,
        transform: 'translateX(-50%)',
        maxWidth,
        padding: `${padV}px ${padH}px`,
        borderRadius: radius,
        backgroundColor: 'rgba(8, 10, 16, 0.86)',
        border: '1px solid rgba(255, 255, 255, 0.22)',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.65)',
        gap: b && comm ? (compact ? 3 : 4) : 0,
        zIndex,
      }}
    >
      {b && (
        <BroadcastChannelLogo
          broadcaster={b}
          channelNumber={ch}
          height={logoH}
          className="max-w-full"
        />
      )}
      {comm && (
        <div
          dir="rtl"
          className="inline-flex items-center justify-center gap-1 leading-none max-w-full"
          style={{ height: commRowH }}
        >
          <Mic
            className="shrink-0"
            style={{
              width: micSize,
              height: micSize,
              color: brand?.accent || '#FBBF24',
            }}
          />
          <span
            className="font-display font-extrabold truncate"
            style={{
              fontSize: commFontSize,
              color: '#F8FAFC',
              maxWidth: maxCommTextW,
            }}
          >
            {comm}
          </span>
        </div>
      )}
    </div>
  );
};

