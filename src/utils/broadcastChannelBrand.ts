import {
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';

export type BroadcastNetworkId =
  | 'bein'
  | 'arryadia'
  | 'ssc'
  | 'onsport'
  | 'adsports'
  | 'alkass'
  | 'dubaisports'
  | 'shahid'
  | 'starzplay'
  | 'mbc'
  | 'watania'
  | 'entv'
  | 'iraqiya'
  | 'jordan'
  | 'kuwait'
  | 'oman'
  | 'canal'
  | 'dazn'
  | 'generic';

export interface BroadcastChannelBrand {
  id: BroadcastNetworkId;
  /** Left / main iconic emblem text (e.g. "beIN", "3", "SSC", "ON", "AD", "الكأس") */
  primaryMark: string;
  /** Right / secondary channel text (e.g. "HD 1", "الرياضية", "1 HD", "SPORT") */
  secondaryMark: string;
  /** Optional tiny sub-label under the left emblem (e.g. "SPORTS", "MAX", "TNT") */
  subLabel?: string;
  bgPrimary: string;
  fgPrimary: string;
  bgSecondary: string;
  fgSecondary: string;
  accent: string;
  isRtlPrimary?: boolean;
  isRtlSecondary?: boolean;
}

export interface BroadcastChannelPreset {
  id: BroadcastNetworkId;
  label: string;
  broadcaster: string;
  defaultChannelNumber: string;
}

export const BROADCAST_CHANNEL_PRESETS: BroadcastChannelPreset[] = [
  { id: 'bein', label: 'beIN SPORTS', broadcaster: 'beIN SPORTS', defaultChannelNumber: '1 HD' },
  { id: 'arryadia', label: 'الرياضية', broadcaster: 'الرياضية المغربية', defaultChannelNumber: '' },
  { id: 'ssc', label: 'SSC', broadcaster: 'SSC SPORTS', defaultChannelNumber: '1 HD' },
  { id: 'onsport', label: 'ON Sport', broadcaster: 'ON Time Sports', defaultChannelNumber: '1' },
  { id: 'adsports', label: 'AD Sports', broadcaster: 'أبوظبي الرياضية', defaultChannelNumber: '1' },
  { id: 'alkass', label: 'الكأس', broadcaster: 'قنوات الكأس', defaultChannelNumber: '1 HD' },
  { id: 'dubaisports', label: 'دبي الرياضية', broadcaster: 'دبي الرياضية', defaultChannelNumber: '1' },
  { id: 'shahid', label: 'شاهد', broadcaster: 'شاهد VIP', defaultChannelNumber: '' },
];

export function resolveBroadcastChannelBrand(
  broadcasterRaw?: string,
  channelNumberRaw?: string
): BroadcastChannelBrand {
  const b = (broadcasterRaw || '').trim();
  const num = (channelNumberRaw || '').trim();
  const combined = `${b} ${num}`.trim();
  const numClean = num.replace(/\bHD\b/gi, '').trim();

  // beIN SPORTS
  if (/bein|بي\s*إن|بي\s*ان|بى\s*ان/i.test(combined)) {
    const isAfc = /afc/i.test(combined);
    const isMax = /max|ماكس/i.test(combined);
    const isXtra = /xtra|اكسترا|إكسترا/i.test(combined);
    const isFree = /مفتوحة|fta|free/i.test(combined);
    const isNews = /news|اخبارية|إخبارية/i.test(combined);
    const is4k = /4k/i.test(combined);
    const extractedNum = numClean || (b.match(/\b(\d{1,2})\b/)?.[1] ?? '');

    let secondary = extractedNum ? `HD ${extractedNum}` : 'SPORTS';
    if (is4k) secondary = '4K';
    else if (isNews) secondary = 'NEWS';
    else if (isFree) secondary = 'FTA';
    else if (isAfc) secondary = extractedNum ? `AFC ${extractedNum}` : 'AFC';
    else if (isXtra) secondary = extractedNum ? `XTRA ${extractedNum}` : 'XTRA';
    else if (isMax) secondary = extractedNum ? `MAX ${extractedNum}` : 'MAX';

    return {
      id: 'bein',
      primaryMark: 'beIN',
      secondaryMark: secondary,
      subLabel: isMax ? 'MAX' : isAfc ? 'AFC' : 'SPORTS',
      bgPrimary: '#FFFFFF',
      fgPrimary: '#5B2D90',
      bgSecondary: '#5B2D90',
      fgSecondary: '#FFFFFF',
      accent: '#A855F7',
    };
  }

  // Arryadia Morocco (SNRT 3)
  if (/arryadia|الرياضية\s*المغربية|المغربية\s*الرياضية|الرياضية/i.test(combined)) {
    const isTnt = /tnt|أرضية|ارضية/i.test(combined);
    return {
      id: 'arryadia',
      primaryMark: '3',
      secondaryMark: isTnt ? 'الرياضية TNT' : 'الرياضية',
      subLabel: 'SNRT',
      bgPrimary: '#C8102E',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#006233',
      fgSecondary: '#FFFFFF',
      accent: '#EF4444',
      isRtlSecondary: true,
    };
  }

  // SSC Sports
  if (/\bssc\b|إس إس سي|اس اس سي|ثمانية|thmanyah/i.test(combined)) {
    const isThmanyah = /ثمانية|thmanyah/i.test(combined);
    if (isThmanyah) {
      return {
        id: 'ssc',
        primaryMark: '8',
        secondaryMark: num ? `ثمانية ${num}` : 'ثمانية',
        bgPrimary: '#10B981',
        fgPrimary: '#04120B',
        bgSecondary: '#064E3B',
        fgSecondary: '#FFFFFF',
        accent: '#10B981',
        isRtlSecondary: true,
      };
    }
    const isExtra = /extra|اكسترا|إكسترا/i.test(combined);
    const extractedNum = numClean || (b.match(/\b(\d)\b/)?.[1] ?? '');
    return {
      id: 'ssc',
      primaryMark: 'SSC',
      secondaryMark: isExtra
        ? `EXTRA ${extractedNum || '1'}`
        : extractedNum
        ? `${extractedNum} HD`
        : 'SPORTS',
      bgPrimary: '#10B981',
      fgPrimary: '#03150E',
      bgSecondary: '#064E3B',
      fgSecondary: '#FFFFFF',
      accent: '#10B981',
    };
  }

  // ON Time Sports / ON Sport
  if (/on\s*(?:time\s*)?sport|اون\s*(?:تايم\s*)?سبورت|أون\s*(?:تايم\s*)?سبورت/i.test(combined)) {
    const isMax = /max|ماكس/i.test(combined);
    const extractedNum = numClean || (b.match(/\b(\d)\b/)?.[1] ?? '');
    return {
      id: 'onsport',
      primaryMark: 'ON',
      secondaryMark: isMax ? 'SPORT MAX' : extractedNum ? `SPORT ${extractedNum}` : 'SPORT',
      bgPrimary: '#0EA5E9',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#0C4A6E',
      fgSecondary: '#FFFFFF',
      accent: '#38BDF8',
    };
  }

  // Abu Dhabi Sports
  if (/ad\s*sports?|أبو\s*ظبي|ابو\s*ظبي/i.test(combined)) {
    const isPrem = /premium|بريميوم/i.test(combined);
    const extractedNum = numClean || (b.match(/\b(\d)\b/)?.[1] ?? '');
    return {
      id: 'adsports',
      primaryMark: 'AD',
      secondaryMark: isPrem
        ? `PREM ${extractedNum || '1'}`
        : extractedNum
        ? `SPORTS ${extractedNum}`
        : 'SPORTS',
      bgPrimary: '#F59E0B',
      fgPrimary: '#111827',
      bgSecondary: '#1E293B',
      fgSecondary: '#FDE68A',
      accent: '#F59E0B',
    };
  }

  // Alkass
  if (/alkass|الكأس|الكاس/i.test(combined)) {
    const extractedNum = numClean || (b.match(/\b(\d)\b/)?.[1] ?? '');
    return {
      id: 'alkass',
      primaryMark: 'الكأس',
      secondaryMark: extractedNum ? `${extractedNum} HD` : 'SPORTS',
      bgPrimary: '#881337',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#0E7490',
      fgSecondary: '#FFFFFF',
      accent: '#22D3EE',
      isRtlPrimary: true,
    };
  }

  // Dubai Sports
  if (/dubai\s*sports?|دبي\s*الرياضية/i.test(combined)) {
    const extractedNum = numClean || (b.match(/\b(\d)\b/)?.[1] ?? '');
    return {
      id: 'dubaisports',
      primaryMark: 'DUBAI',
      secondaryMark: extractedNum ? `SPORTS ${extractedNum}` : 'SPORTS',
      bgPrimary: '#1D4ED8',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#0F172A',
      fgSecondary: '#93C5FD',
      accent: '#3B82F6',
    };
  }

  // Shahid
  if (/shahid|شاهد/i.test(combined)) {
    return {
      id: 'shahid',
      primaryMark: 'شاهد',
      secondaryMark: /vip/i.test(combined) ? 'VIP' : 'SPORTS',
      bgPrimary: '#0D9488',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#134E4A',
      fgSecondary: '#99F6E4',
      accent: '#14B8A6',
      isRtlPrimary: true,
    };
  }

  // STARZPLAY
  if (/starzplay|ستارز/i.test(combined)) {
    return {
      id: 'starzplay',
      primaryMark: 'STARZ',
      secondaryMark: 'PLAY',
      bgPrimary: '#F97316',
      fgPrimary: '#111827',
      bgSecondary: '#18181B',
      fgSecondary: '#FFFFFF',
      accent: '#F97316',
    };
  }

  // MBC
  if (/mbc/i.test(combined)) {
    const rest = combined.replace(/mbc/i, '').trim() || 'SPORTS';
    return {
      id: 'mbc',
      primaryMark: 'MBC',
      secondaryMark: rest.toUpperCase(),
      bgPrimary: '#BE185D',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#1F2937',
      fgSecondary: '#FBCFE8',
      accent: '#EC4899',
    };
  }

  // Tunisia Watania
  if (/watania|الوطنية/i.test(combined)) {
    return {
      id: 'watania',
      primaryMark: 'TV',
      secondaryMark: num ? `الوطنية ${num}` : 'الوطنية',
      bgPrimary: '#DC2626',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#7F1D1D',
      fgSecondary: '#FFFFFF',
      accent: '#EF4444',
      isRtlSecondary: true,
    };
  }

  // Algeria ENTV
  if (/entv|الجزائر/i.test(combined)) {
    return {
      id: 'entv',
      primaryMark: 'TV',
      secondaryMark: 'الجزائرية',
      bgPrimary: '#16A34A',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#14532D',
      fgSecondary: '#FFFFFF',
      accent: '#22C55E',
      isRtlSecondary: true,
    };
  }

  // Iraq / Jordan / Kuwait / Oman
  if (/iraqiya|العراقية/i.test(combined)) {
    return {
      id: 'iraqiya',
      primaryMark: 'TV',
      secondaryMark: 'العراقية الرياضية',
      bgPrimary: '#059669',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#064E3B',
      fgSecondary: '#FFFFFF',
      accent: '#10B981',
      isRtlSecondary: true,
    };
  }
  if (/jordan|الأردن/i.test(combined)) {
    return {
      id: 'jordan',
      primaryMark: 'TV',
      secondaryMark: 'الأردن الرياضية',
      bgPrimary: '#E11D48',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#4C0519',
      fgSecondary: '#FFFFFF',
      accent: '#F43F5E',
      isRtlSecondary: true,
    };
  }
  if (/kuwait|الكويت/i.test(combined)) {
    return {
      id: 'kuwait',
      primaryMark: 'KTV',
      secondaryMark: 'الكويت الرياضية',
      bgPrimary: '#2563EB',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#1E3A8A',
      fgSecondary: '#FFFFFF',
      accent: '#3B82F6',
      isRtlSecondary: true,
    };
  }
  if (/oman|عمان/i.test(combined)) {
    return {
      id: 'oman',
      primaryMark: 'TV',
      secondaryMark: 'عمان الرياضية',
      bgPrimary: '#DC2626',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#7F1D1D',
      fgSecondary: '#FFFFFF',
      accent: '#EF4444',
      isRtlSecondary: true,
    };
  }

  // Canal+ / DAZN
  if (/canal\+/i.test(combined)) {
    return {
      id: 'canal',
      primaryMark: 'CANAL+',
      secondaryMark: num || 'SPORT',
      bgPrimary: '#09090B',
      fgPrimary: '#FFFFFF',
      bgSecondary: '#27272A',
      fgSecondary: '#F4F4F5',
      accent: '#A1A1AA',
    };
  }
  if (/dazn/i.test(combined)) {
    return {
      id: 'dazn',
      primaryMark: 'DAZN',
      secondaryMark: num || 'LIVE',
      bgPrimary: '#EAB308',
      fgPrimary: '#09090B',
      bgSecondary: '#18181B',
      fgSecondary: '#FEF08A',
      accent: '#EAB308',
    };
  }

  // Generic custom broadcaster
  const label = [b || 'TV', num].filter(Boolean).join(' ');
  const hasArabic = /[\u0600-\u06FF]/.test(label);
  return {
    id: 'generic',
    primaryMark: 'TV',
    secondaryMark: label,
    bgPrimary: '#F59E0B',
    fgPrimary: '#09090B',
    bgSecondary: '#18181B',
    fgSecondary: '#F4F4F5',
    accent: '#F59E0B',
    isRtlSecondary: hasArabic,
  };
}

export const BROADCAST_BADGE_TEMPLATES: ReadonlySet<ThemeTemplateId> = new Set<ThemeTemplateId>([
  'afcon-emerald',       // Design 1
  'matchday-hero',       // Design 2
  'purple-gold-matchday',// Design 5
  'gold-vs-matchcard',   // Design 20
  'cyan-split-matchday', // Design 21
]);

export function isBroadcastBadgeSupportedTemplate(template: ThemeTemplateId): boolean {
  return BROADCAST_BADGE_TEMPLATES.has(template);
}

export function hasNativeBroadcastFooter(template: ThemeTemplateId): boolean {
  return template === 'afcon-emerald' || template === 'matchday-hero';
}

export function hasPerPlayerBroadcastBadge(template: ThemeTemplateId): boolean {
  return template === 'purple-gold-matchday' || template === 'cyan-split-matchday';
}

export function isChannelBadgeEnabled(config: PosterConfig): boolean {
  return config.showBroadcastBadge === true;
}

export function isCommentatorBadgeEnabled(config: PosterConfig): boolean {
  return config.showCommentatorBadge === true;
}

export function getHeroBroadcastInfo(config: PosterConfig): {
  broadcaster: string;
  channelNumber: string;
  commentatorName: string;
  hasAny: boolean;
} {
  const hero = config.matches[0];
  const showChannel = isChannelBadgeEnabled(config);
  const showCommentator = isCommentatorBadgeEnabled(config);
  const broadcaster = showChannel ? (hero?.broadcaster || '').trim() : '';
  const channelNumber = showChannel ? (hero?.channelNumber || '').trim() : '';
  const commentatorName = showCommentator ? (hero?.commentatorName || '').trim() : '';
  return {
    broadcaster,
    channelNumber,
    commentatorName,
    hasAny: Boolean(broadcaster || commentatorName),
  };
}

export function shouldShowBroadcastOverlay(config: PosterConfig): boolean {
  if (!isChannelBadgeEnabled(config) && !isCommentatorBadgeEnabled(config)) {
    return false;
  }
  if (!isBroadcastBadgeSupportedTemplate(config.template)) return false;
  if (
    hasNativeBroadcastFooter(config.template) ||
    hasPerPlayerBroadcastBadge(config.template)
  ) {
    return false;
  }
  return getHeroBroadcastInfo(config).hasAny;
}

export function getBroadcastOverlayMetrics(config: PosterConfig): {
  right: number;
  top: number;
  compact: boolean;
} {
  const isStory = config.aspect === '9:16';
  const isSquare = config.aspect === '1:1';
  const isFramed =
    config.template === 'gold-vs-matchcard' ||
    config.template === 'neon-matchday-frame' ||
    config.template === 'fulltime-result-frame';
  return {
    right: isFramed ? 24 : 12,
    top: isFramed ? (isStory ? 26 : 22) : isStory ? 22 : 10,
    compact: isSquare,
  };
}

function drawRoundedRectLocal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Draws a crisp, authentic TV channel emblem directly on Canvas 2D.
 * Coordinates are in logical poster units (e.g. 540px wide canvas space).
 * Returns exact rendered width & height.
 */
export function drawBroadcastChannelLogoCanvas(
  ctx: CanvasRenderingContext2D,
  brand: BroadcastChannelBrand,
  x: number,
  y: number,
  height = 22
): { width: number; height: number } {
  ctx.save();
  const radius = Math.max(3, Math.round(height * 0.22));
  const primaryFontSize = Math.round(height * (brand.isRtlPrimary ? 0.56 : 0.58));
  const secondaryFontSize = Math.round(height * (brand.isRtlSecondary ? 0.54 : 0.5));
  const padX1 = Math.max(5, Math.round(height * 0.3));
  const padX2 = Math.max(6, Math.round(height * 0.32));

  ctx.font = `900 ${primaryFontSize}px ${brand.isRtlPrimary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
  const w1 = Math.max(Math.round(height * 1.1), Math.ceil(ctx.measureText(brand.primaryMark).width) + padX1 * 2);

  ctx.font = `800 ${secondaryFontSize}px ${brand.isRtlSecondary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
  const rawW2 = brand.secondaryMark
    ? Math.ceil(ctx.measureText(brand.secondaryMark).width) + padX2 * 2
    : 0;
  const w2 = rawW2 > 0 ? Math.min(116, Math.max(26, rawW2)) : 0;
  const totalW = w1 + w2;

  // Clip full split pill cleanly
  drawRoundedRectLocal(ctx, x, y, totalW, height, radius);
  ctx.save();
  ctx.clip();

  // Left block
  ctx.fillStyle = brand.bgPrimary;
  ctx.fillRect(x, y, w1, height);

  // Right block
  if (w2 > 0) {
    ctx.fillStyle = brand.bgSecondary;
    ctx.fillRect(x + w1, y, w2, height);
  }
  ctx.restore();

  // Subtle crisp border around the whole emblem
  drawRoundedRectLocal(ctx, x, y, totalW, height, radius);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  // Primary text
  ctx.direction = brand.isRtlPrimary ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = brand.fgPrimary;
  ctx.font = `900 ${primaryFontSize}px ${brand.isRtlPrimary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
  ctx.fillText(brand.primaryMark, x + w1 / 2, y + height / 2 + 0.5, w1 - 4);

  // Secondary text
  if (w2 > 0) {
    ctx.direction = brand.isRtlSecondary ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = brand.fgSecondary;
    ctx.font = `800 ${secondaryFontSize}px ${brand.isRtlSecondary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
    ctx.fillText(brand.secondaryMark, x + w1 + w2 / 2, y + height / 2 + 0.5, w2 - 6);
  }

  ctx.restore();
  return { width: totalW, height };
}

/**
 * Draws a crisp minimal microphone icon on Canvas 2D (logical coords).
 */
export function drawMicIconCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.1, size * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const capW = size * 0.34;
  const capH = size * 0.5;
  drawRoundedRectLocal(ctx, cx - capW / 2, cy - size * 0.42, capW, capH, capW / 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.04, size * 0.32, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx, cy + size * 0.27);
  ctx.lineTo(cx, cy + size * 0.44);
  ctx.moveTo(cx - size * 0.2, cy + size * 0.44);
  ctx.lineTo(cx + size * 0.2, cy + size * 0.44);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws the universal top-right Broadcast Channel Logo + Commentator overlay badge on Canvas 2D.
 */
export function drawBroadcastOverlayBadgeOnCanvas(
  ctx: CanvasRenderingContext2D,
  config: PosterConfig,
  logicalW: number,
  scale: number
) {
  if (!shouldShowBroadcastOverlay(config)) return;
  const info = getHeroBroadcastInfo(config);
  const metrics = getBroadcastOverlayMetrics(config);
  const logoH = metrics.compact ? 19 : 21;
  const hasChannel = Boolean(info.broadcaster);
  const hasCommentator = Boolean(info.commentatorName);
  const brand = hasChannel
    ? resolveBroadcastChannelBrand(info.broadcaster, info.channelNumber)
    : null;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // Measure channel logo width
  let logoW = 0;
  if (brand) {
    const pFont = Math.round(logoH * (brand.isRtlPrimary ? 0.56 : 0.58));
    const sFont = Math.round(logoH * (brand.isRtlSecondary ? 0.54 : 0.5));
    const padX1 = Math.max(5, Math.round(logoH * 0.3));
    const padX2 = Math.max(6, Math.round(logoH * 0.32));
    ctx.font = `900 ${pFont}px ${brand.isRtlPrimary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
    const w1 = Math.max(Math.round(logoH * 1.1), Math.ceil(ctx.measureText(brand.primaryMark).width) + padX1 * 2);
    ctx.font = `800 ${sFont}px ${brand.isRtlSecondary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
    const rawW2 = brand.secondaryMark
      ? Math.ceil(ctx.measureText(brand.secondaryMark).width) + padX2 * 2
      : 0;
    const w2 = rawW2 > 0 ? Math.min(116, Math.max(26, rawW2)) : 0;
    logoW = w1 + w2;
  }

  // Measure commentator text width
  const commFontSize = metrics.compact ? 10.5 : 11.5;
  let commTextW = 0;
  if (hasCommentator) {
    ctx.font = `800 ${commFontSize}px "Cairo", sans-serif`;
    commTextW = Math.min(112, Math.ceil(ctx.measureText(info.commentatorName).width));
  }

  const padH = 7;
  const padV = 5;
  const innerW = Math.max(
    logoW,
    hasCommentator ? commTextW + 16 : 0
  );
  const boxW = innerW + padH * 2;
  const boxH =
    padV * 2 +
    (hasChannel ? logoH : 0) +
    (hasChannel && hasCommentator ? 4 : 0) +
    (hasCommentator ? 15 : 0);

  const bx = logicalW - metrics.right - boxW;
  const by = metrics.top;

  // Dark glassmorphic pill container
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  drawRoundedRectLocal(ctx, bx, by, boxW, boxH, 9);
  ctx.fillStyle = 'rgba(9, 11, 16, 0.82)';
  ctx.fill();
  ctx.restore();

  drawRoundedRectLocal(ctx, bx, by, boxW, boxH, 9);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let cursorY = by + padV;
  if (brand) {
    const lx = bx + (boxW - logoW) / 2;
    drawBroadcastChannelLogoCanvas(ctx, brand, lx, cursorY, logoH);
    cursorY += logoH + (hasCommentator ? 4 : 0);
  }

  if (hasCommentator) {
    const rowCy = cursorY + 7.5;
    const micSize = 10;
    const totalRowW = commTextW + micSize + 4;
    const rowStartX = bx + (boxW - totalRowW) / 2;
    // Draw mic on the right side (RTL reading order)
    const micCx = rowStartX + totalRowW - micSize / 2;
    drawMicIconCanvas(ctx, micCx, rowCy, micSize, brand?.accent || '#FBBF24');

    ctx.direction = 'rtl';
    ctx.font = `800 ${commFontSize}px "Cairo", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.commentatorName, micCx - micSize / 2 - 4, rowCy + 0.5, 112);
  }

  ctx.restore();
}

/**
 * Draws a compact channel logo + commentator badge centered underneath a player cutout
 * in logical poster coordinates (ctx must already be scaled to logical units).
 */
export function drawPerPlayerBroadcastBadgeCanvas(
  ctx: CanvasRenderingContext2D,
  broadcasterRaw: string | undefined,
  channelNumberRaw: string | undefined,
  commentatorRaw: string | undefined,
  centerX: number,
  bottomY: number,
  maxWidth: number,
  compact = false
) {
  const broadcaster = (broadcasterRaw || '').trim();
  const channelNumber = (channelNumberRaw || '').trim();
  const commentatorName = (commentatorRaw || '').trim();
  if (!broadcaster && !commentatorName) return;

  const hasChannel = Boolean(broadcaster);
  const hasCommentator = Boolean(commentatorName);
  const brand = hasChannel
    ? resolveBroadcastChannelBrand(broadcaster, channelNumber)
    : null;

  const logoH = compact ? 16 : 19;
  const commFontSize = compact ? 9.5 : 10.5;
  const commRowH = compact ? 13 : 14;
  const micSize = compact ? 9 : 10;
  const padH = compact ? 6 : 7;
  const padV = compact ? 4 : 5;
  const rowGap = hasChannel && hasCommentator ? (compact ? 3 : 4) : 0;
  const radius = compact ? 7 : 8;
  const maxInnerW = Math.max(88, maxWidth - padH * 2);

  ctx.save();

  // Measure channel logo width
  let logoW = 0;
  if (brand) {
    const pFont = Math.round(logoH * (brand.isRtlPrimary ? 0.56 : 0.58));
    const sFont = Math.round(logoH * (brand.isRtlSecondary ? 0.54 : 0.5));
    const padX1 = Math.max(5, Math.round(logoH * 0.3));
    const padX2 = Math.max(6, Math.round(logoH * 0.32));
    ctx.font = `900 ${pFont}px ${brand.isRtlPrimary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
    const w1 = Math.max(Math.round(logoH * 1.1), Math.ceil(ctx.measureText(brand.primaryMark).width) + padX1 * 2);
    ctx.font = `800 ${sFont}px ${brand.isRtlSecondary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
    const rawW2 = brand.secondaryMark
      ? Math.ceil(ctx.measureText(brand.secondaryMark).width) + padX2 * 2
      : 0;
    const w2 = rawW2 > 0 ? Math.min(116, Math.max(26, rawW2)) : 0;
    logoW = w1 + w2;
  }

  // Measure commentator text width
  const maxCommTextW = Math.max(56, maxInnerW - micSize - 5);
  let commTextW = 0;
  if (hasCommentator) {
    ctx.font = `800 ${commFontSize}px "Cairo", sans-serif`;
    commTextW = Math.min(maxCommTextW, Math.ceil(ctx.measureText(commentatorName).width));
  }

  const logoDrawScale = logoW > maxInnerW ? maxInnerW / logoW : 1;
  const renderedLogoW = logoW * logoDrawScale;
  const renderedLogoH = logoH * logoDrawScale;

  const innerW = Math.min(
    maxInnerW,
    Math.max(renderedLogoW, hasCommentator ? commTextW + micSize + 4 : 0)
  );
  const boxW = innerW + padH * 2;
  const boxH =
    padV * 2 +
    (hasChannel ? renderedLogoH : 0) +
    rowGap +
    (hasCommentator ? commRowH : 0);

  const bx = centerX - boxW / 2;
  const by = bottomY - boxH;

  // High-contrast dark glassmorphic pill container
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.68)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  drawRoundedRectLocal(ctx, bx, by, boxW, boxH, radius);
  ctx.fillStyle = 'rgba(8, 10, 16, 0.86)';
  ctx.fill();
  ctx.restore();

  drawRoundedRectLocal(ctx, bx, by, boxW, boxH, radius);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  let cursorY = by + padV;
  if (brand) {
    const lx = bx + (boxW - renderedLogoW) / 2;
    ctx.save();
    ctx.translate(lx, cursorY);
    if (logoDrawScale < 1) {
      ctx.scale(logoDrawScale, logoDrawScale);
    }
    drawBroadcastChannelLogoCanvas(ctx, brand, 0, 0, logoH);
    ctx.restore();
    cursorY += renderedLogoH + rowGap;
  }

  if (hasCommentator) {
    const rowCy = cursorY + commRowH / 2;
    const totalRowW = commTextW + micSize + 4;
    const rowStartX = bx + (boxW - totalRowW) / 2;
    const micCx = rowStartX + totalRowW - micSize / 2;
    drawMicIconCanvas(ctx, micCx, rowCy, micSize, brand?.accent || '#FBBF24');

    ctx.direction = 'rtl';
    ctx.font = `800 ${commFontSize}px "Cairo", sans-serif`;
    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(commentatorName, micCx - micSize / 2 - 4, rowCy + 0.5, maxCommTextW);
  }

  ctx.restore();
}
