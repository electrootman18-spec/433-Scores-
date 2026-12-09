import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  AspectFormat,
  PosterConfig,
  ThemeTemplateId,
} from '../types/poster';
import { ExtractedPortraits } from './portraitExtractor';
import {
  ensureProxiedUrl,
  getStandingsRenderData,
  resolvePosterVisuals,
} from '../components/BroadcastPoster';
import { renderPosterToCanvas } from './exportPosterPng';

export type ReelMotionStyle = 'cinematic' | 'broadcast' | 'zoom-pulse' | 'cascade';

export interface ReelRenderOptions {
  style: ReelMotionStyle;
  durationSec: number;
  aspect: AspectFormat;
  enableParticles: boolean;
  enableSheen: boolean;
  motionSpeed?: number;
  fps?: number;
}

export interface MotionBand {
  y0: number; // normalized [0..1]
  y1: number; // normalized [0..1]
  kind: 'header' | 'hero' | 'row' | 'footer';
  index: number;
}

interface FloatingParticle {
  x: number;
  y: number;
  r: number;
  speedY: number;
  driftX: number;
  phase: number;
  alpha: number;
}

export interface ReelsPreparedAssets {
  width: number;
  height: number;
  logicalW: number;
  logicalH: number;
  scale: number;
  template: ThemeTemplateId;
  bgCanvas: HTMLCanvasElement;
  fgCanvas: HTMLCanvasElement;
  sidePlayerImg: HTMLImageElement | null;
  sidePlayerTransform: { scale: number; x: number; y: number; flipX: boolean };
  accentColor: string;
  glowColor: string;
  isLight: boolean;
  bands: MotionBand[];
  particles: FloatingParticle[];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutSine(t: number): number {
  const x = clamp01(t);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

function loadImgSafe(src?: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function createDeterministicParticles(count: number): FloatingParticle[] {
  const list: FloatingParticle[] = [];
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    list.push({
      x: rand(),
      y: rand(),
      r: 1.5 + rand() * 4.2,
      speedY: 0.03 + rand() * 0.075,
      driftX: (rand() - 0.5) * 0.04,
      phase: rand() * Math.PI * 2,
      alpha: 0.16 + rand() * 0.44,
    });
  }
  return list;
}

function computeTemplateMotionBands(
  config: PosterConfig,
  logicalH: number
): MotionBand[] {
  const isStory = config.aspect === '9:16';
  const isSquare = config.aspect === '1:1';
  const tpl = config.template;

  if (tpl === 'matchday-hero') {
    const topBarH = isStory ? 76 : 66;
    const footerBarH = isStory ? 84 : 68;
    const h0 = topBarH / logicalH;
    const f0 = (logicalH - footerBarH) / logicalH;
    return [
      { y0: 0, y1: h0, kind: 'header', index: 0 },
      { y0: h0, y1: f0, kind: 'hero', index: 1 },
      { y0: f0, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'neon-matchday-frame') {
    return [
      { y0: 0, y1: 0.28, kind: 'header', index: 0 },
      { y0: 0.28, y1: 0.84, kind: 'hero', index: 1 },
      { y0: 0.84, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'knockout-bracket') {
    return [
      { y0: 0, y1: 0.31, kind: 'header', index: 0 },
      { y0: 0.31, y1: 0.67, kind: 'hero', index: 1 },
      { y0: 0.67, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'gold-vs-matchcard') {
    return [
      { y0: 0, y1: 0.3, kind: 'header', index: 0 },
      { y0: 0.3, y1: 0.68, kind: 'hero', index: 1 },
      { y0: 0.68, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'cyan-split-matchday') {
    return [
      { y0: 0, y1: 0.09, kind: 'header', index: 0 },
      { y0: 0.09, y1: 0.52, kind: 'hero', index: 1 },
      { y0: 0.52, y1: 1, kind: 'row', index: 2 },
    ];
  }

  if (tpl === 'purple-gold-matchday') {
    return [
      { y0: 0, y1: 0.48, kind: 'hero', index: 0 },
      { y0: 0.48, y1: 0.78, kind: 'row', index: 1 },
      { y0: 0.78, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'team-results-pro') {
    const n = Math.max(1, Math.min(15, config.matches.length));
    const padTop = isStory ? 44 : isSquare ? 14 : 26;
    const titleH = isSquare ? 34 : isStory ? 46 : 42;
    const titleGap = isSquare ? 8 : isStory ? 14 : 12;
    const padBottom = isStory ? 34 : isSquare ? 12 : 18;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 5 : 7;
    const availH = logicalH - padTop - titleH - titleGap - padBottom;
    const rawRowH = Math.floor((availH - Math.max(0, n - 1) * rowGap) / n);
    const maxRowH = isStory ? 54 : isSquare ? 44 : 46;
    const rowH = Math.max(26, Math.min(maxRowH, rawRowH));

    const headerEnd = (padTop + titleH + titleGap * 0.5) / logicalH;
    const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
    let curY = padTop + titleH + titleGap;
    for (let i = 0; i < n; i++) {
      const top = Math.max(headerEnd, (curY - rowGap * 0.5) / logicalH);
      const bottom =
        i === n - 1
          ? 1
          : Math.min(1, (curY + rowH + rowGap * 0.5) / logicalH);
      bands.push({ y0: top, y1: bottom, kind: 'row', index: i + 1 });
      curY += rowH + rowGap;
    }
    return bands;
  }

  if (tpl === 'scores-gold-strip') {
    const n = Math.max(1, Math.min(15, config.matches.length));
    const padTop = isStory ? 44 : 10;
    const padBottom = isStory ? 40 : 10;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 6 : 8;
    const availH = logicalH - padTop - padBottom;
    const rawRowH = Math.floor((availH - Math.max(0, n - 1) * rowGap) / n);
    const maxRowH = isSquare ? 72 : isStory ? 96 : 82;
    const rowH = Math.max(28, Math.min(maxRowH, rawRowH));
    const stackH = n * rowH + Math.max(0, n - 1) * rowGap;
    const startY = Math.max(padTop, Math.round((logicalH - stackH) / 2));

    const bands: MotionBand[] = [];
    let curY = startY;
    for (let i = 0; i < n; i++) {
      const top = i === 0 ? 0 : Math.max(0, (curY - rowGap * 0.5) / logicalH);
      const bottom =
        i === n - 1
          ? 1
          : Math.min(1, (curY + rowH + rowGap * 0.5) / logicalH);
      bands.push({ y0: top, y1: bottom, kind: 'row', index: i });
      curY += rowH + rowGap;
    }
    return bands;
  }

  if (tpl === 'standings-orange-pills') {
    const renderData = getStandingsRenderData(config);
    const rowsCount = Math.max(1, Math.min(20, renderData.rows.length));
    const sliceCount = Math.min(rowsCount, 12);
    const bands: MotionBand[] = [];
    for (let i = 0; i < sliceCount; i++) {
      bands.push({
        y0: i / sliceCount,
        y1: (i + 1) / sliceCount,
        kind: 'row',
        index: i,
      });
    }
    return bands;
  }

  if (tpl === 'league-standings' || tpl === 'standings-yellow-overlay') {
    const renderData = getStandingsRenderData(config);
    const rowsCount = Math.max(1, Math.min(20, renderData.rows.length));
    const headerEnd =
      tpl === 'standings-yellow-overlay'
        ? rowsCount <= 6
          ? isStory
            ? 0.42
            : isSquare
            ? 0.34
            : 0.46
          : isStory
          ? 0.24
          : 0.22
        : isStory
        ? 0.19
        : isSquare
        ? 0.23
        : 0.21;
    const footerStart =
      tpl === 'standings-yellow-overlay' && rowsCount <= 6
        ? 0.88
        : isStory
        ? 0.94
        : 0.93;
    const sliceCount = Math.min(rowsCount, 12);
    const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
    const bodySpan = footerStart - headerEnd;
    for (let i = 0; i < sliceCount; i++) {
      bands.push({
        y0: headerEnd + (bodySpan * i) / sliceCount,
        y1: headerEnd + (bodySpan * (i + 1)) / sliceCount,
        kind: 'row',
        index: i + 1,
      });
    }
    bands.push({ y0: footerStart, y1: 1, kind: 'footer', index: sliceCount + 1 });
    return bands;
  }

  if (tpl === 'league-top-scorers' || tpl === 'top-scorers-gold-cards') {
    const defaultLim = tpl === 'top-scorers-gold-cards' ? 5 : 10;
    const limit = Math.max(3, Math.min(15, config.topScorersLimit ?? defaultLim));
    const rowsCount = Math.max(1, Math.min(limit, (config.topScorers || []).length));
    const headerEnd =
      tpl === 'top-scorers-gold-cards'
        ? isStory
          ? 0.16
          : isSquare
          ? 0.2
          : 0.18
        : isStory
        ? 0.17
        : isSquare
        ? 0.21
        : 0.19;
    const footerStart = isStory ? 0.94 : 0.93;
    const sliceCount = Math.min(rowsCount, 12);
    const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
    const bodySpan = footerStart - headerEnd;
    for (let i = 0; i < sliceCount; i++) {
      bands.push({
        y0: headerEnd + (bodySpan * i) / sliceCount,
        y1: headerEnd + (bodySpan * (i + 1)) / sliceCount,
        kind: 'row',
        index: i + 1,
      });
    }
    bands.push({ y0: footerStart, y1: 1, kind: 'footer', index: sliceCount + 1 });
    return bands;
  }

  if (tpl === 'emerald-dual-time') {
    const count = Math.max(1, Math.min(8, config.matches.length));
    const headerEnd = isStory ? 0.16 : isSquare ? 0.19 : 0.17;
    const footerStart = 0.96;
    const bodySpan = footerStart - headerEnd;
    const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
    for (let i = 0; i < count; i++) {
      bands.push({
        y0: headerEnd + (bodySpan * i) / count,
        y1: headerEnd + (bodySpan * (i + 1)) / count,
        kind: 'row',
        index: i + 1,
      });
    }
    bands.push({ y0: footerStart, y1: 1, kind: 'footer', index: count + 1 });
    return bands;
  }

  if (
    tpl === 'expected-lineup' ||
    tpl === 'official-lineup-blue' ||
    tpl === 'lineup-ucl-navy'
  ) {
    const headerEnd =
      tpl === 'lineup-ucl-navy'
        ? isStory
          ? 0.28
          : isSquare
          ? 0.31
          : 0.3
        : tpl === 'official-lineup-blue'
        ? isStory
          ? 0.215
          : isSquare
          ? 0.24
          : 0.225
        : isStory
        ? 0.16
        : isSquare
        ? 0.19
        : 0.17;
    const footerStart = 0.96;
    const bodySpan = footerStart - headerEnd;
    const slices = 5; // Header -> Attack -> Midfield -> Defense -> GK -> Footer
    const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
    for (let i = 0; i < slices; i++) {
      bands.push({
        y0: headerEnd + (bodySpan * i) / slices,
        y1: headerEnd + (bodySpan * (i + 1)) / slices,
        kind: 'row',
        index: i + 1,
      });
    }
    bands.push({ y0: footerStart, y1: 1, kind: 'footer', index: slices + 1 });
    return bands;
  }

  if (tpl === 'fulltime-result-frame') {
    const frameTop = isStory ? 0.56 : isSquare ? 0.48 : 0.54;
    const scorersTop = isStory ? 0.77 : isSquare ? 0.73 : 0.76;
    return [
      { y0: 0, y1: frameTop, kind: 'hero', index: 0 },
      { y0: frameTop, y1: scorersTop, kind: 'row', index: 1 },
      { y0: scorersTop, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  if (tpl === 'afcon-emerald') {
    const headerH = isStory ? 74 : isSquare ? 58 : 64;
    const footerH = isStory ? 92 : isSquare ? 76 : 82;
    const h0 = (headerH + 4) / logicalH;
    const f0 = (logicalH - footerH - 4) / logicalH;
    return [
      { y0: 0, y1: h0, kind: 'header', index: 0 },
      { y0: h0, y1: f0, kind: 'hero', index: 1 },
      { y0: f0, y1: 1, kind: 'footer', index: 2 },
    ];
  }

  // serie-a-fixtures, weekend-schedule-gold
  const count = Math.max(1, Math.min(10, config.matches.length));
  const headerEnd = isStory ? 0.19 : isSquare ? 0.22 : 0.2;
  const footerStart = isStory ? 0.93 : 0.92;
  const sliceCount = Math.min(count, 8);
  const bodySpan = footerStart - headerEnd;
  const bands: MotionBand[] = [{ y0: 0, y1: headerEnd, kind: 'header', index: 0 }];
  for (let i = 0; i < sliceCount; i++) {
    bands.push({
      y0: headerEnd + (bodySpan * i) / sliceCount,
      y1: headerEnd + (bodySpan * (i + 1)) / sliceCount,
      kind: 'row',
      index: i + 1,
    });
  }
  bands.push({ y0: footerStart, y1: 1, kind: 'footer', index: sliceCount + 1 });
  return bands;
}

/**
 * Ensures transparent-background posters get a rich opaque studio background in Reels video mode.
 */
function buildReelPosterConfig(config: PosterConfig, aspect: AspectFormat): PosterConfig {
  const tplBg = config.templateBackgrounds?.[config.template];
  const needsOpaqueBg = tplBg?.colorPreset === 'transparent';
  return {
    ...config,
    aspect,
    ...(needsOpaqueBg
      ? {
          templateBackgrounds: {
            ...(config.templateBackgrounds || {}),
            [config.template]: {
              ...tplBg,
              colorPreset: 'default' as const,
            },
          },
        }
      : {}),
  };
}

/**
 * Pre-renders the background and foreground layers once at Full HD (scale=2 -> 1080x1920 for 9:16)
 * so real-time 30fps preview and video recording run butter-smooth across all 8 templates.
 */
export async function prepareReelsAssets(
  baseConfig: PosterConfig,
  portraits: ExtractedPortraits,
  aspect: AspectFormat,
  scale = 2
): Promise<ReelsPreparedAssets | null> {
  const reelConfig = buildReelPosterConfig(baseConfig, aspect);
  const logicalW = 540;
  const logicalH = aspect === '9:16' ? 960 : aspect === '1:1' ? 540 : 675;
  const visuals = resolvePosterVisuals(reelConfig);

  // For team-results-pro, separate the right-side player cutout so it animates smoothly
  // without shearing while the left-side match rows cascade in one by one!
  const hasSeparateSidePlayer =
    reelConfig.template === 'team-results-pro' && Boolean(reelConfig.teamResultsPlayerUrl);
  const fgConfig: PosterConfig = hasSeparateSidePlayer
    ? { ...reelConfig, teamResultsPlayerUrl: undefined }
    : reelConfig;

  const sidePlayerUrl = hasSeparateSidePlayer
    ? ensureProxiedUrl(reelConfig.teamResultsPlayerUrl) || reelConfig.teamResultsPlayerUrl
    : undefined;

  const [bgCanvas, fgCanvas, sidePlayerImg] = await Promise.all([
    renderPosterToCanvas(reelConfig, portraits, {
      scale,
      layerMode: 'background-only',
    }),
    renderPosterToCanvas(fgConfig, portraits, {
      scale,
      layerMode: 'foreground-only',
    }),
    loadImgSafe(sidePlayerUrl),
  ]);

  if (!bgCanvas || !fgCanvas) return null;

  const rawPt = reelConfig.teamResultsPlayerTransform;
  return {
    width: logicalW * scale,
    height: logicalH * scale,
    logicalW,
    logicalH,
    scale,
    template: reelConfig.template,
    bgCanvas,
    fgCanvas,
    sidePlayerImg,
    sidePlayerTransform: {
      scale: rawPt?.scale ?? 1,
      x: rawPt?.x ?? 0,
      y: rawPt?.y ?? 0,
      flipX: Boolean(rawPt?.flipX),
    },
    accentColor: visuals.palette.accent,
    glowColor: visuals.glowColor,
    isLight: visuals.palette.isLight,
    bands: computeTemplateMotionBands(reelConfig, logicalH),
    particles: createDeterministicParticles(34),
  };
}

/**
 * Deterministic frame renderer for any timestamp `timeSec` in `[0, durationSec]`.
 * Used identically for live studio preview AND high-bitrate video recording.
 */
export function drawReelFrame(
  ctx: CanvasRenderingContext2D,
  assets: ReelsPreparedAssets,
  options: ReelRenderOptions,
  timeSec: number
): void {
  const { width: W, height: H, logicalW, logicalH, scale } = assets;
  const duration = Math.max(3, Math.min(60, options.durationSec));
  const tReal = Math.max(0, Math.min(duration, timeSec));
  const speed = Math.max(0.35, Math.min(3, options.motionSpeed ?? 1));
  const t = tReal * speed;
  const progress = tReal / duration;
  // Continuous smooth breath cycle so 30s–60s Reels stay alive and respond clearly to speed
  const breathCycle = 0.5 - 0.5 * Math.cos(t * 0.68);

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // 1. Animated Background Layer (Smooth Ken Burns camera drift + subtle zoom)
  const bgZoom =
    options.style === 'zoom-pulse'
      ? 1.03 + 0.055 * breathCycle + 0.014 * Math.sin(t * Math.PI * 2.0)
      : 1.0 + 0.075 * breathCycle;
  const bgPanX = Math.sin(t * 0.55) * W * 0.015;
  const bgPanY = -Math.sin(t * 0.38) * H * 0.014;

  ctx.save();
  ctx.translate(W / 2 + bgPanX, H / 2 + bgPanY);
  ctx.scale(bgZoom, bgZoom);
  ctx.drawImage(assets.bgCanvas, -W / 2, -H / 2, W, H);
  ctx.restore();

  // 2. Drifting Stadium Spotlight Aura
  const spotX = W * (0.5 + 0.24 * Math.sin(t * 0.75));
  const spotY = H * (0.22 + 0.08 * Math.cos(t * 0.55));
  const pulseMul =
    options.style === 'zoom-pulse'
      ? 0.22 + 0.14 * Math.pow(Math.max(0, Math.sin(t * Math.PI * 2)), 2)
      : 0.2 + 0.07 * Math.sin(t * 1.6);

  ctx.save();
  ctx.globalCompositeOperation = assets.isLight ? 'multiply' : 'screen';
  ctx.globalAlpha = pulseMul;
  const aura = ctx.createRadialGradient(spotX, spotY, W * 0.04, spotX, spotY, W * 0.78);
  aura.addColorStop(0, assets.accentColor);
  aura.addColorStop(0.55, assets.glowColor);
  aura.addColorStop(1, 'transparent');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 3. Background Atmospheric Floating Bokeh / Ember Particles
  if (options.enableParticles) {
    ctx.save();
    ctx.globalCompositeOperation = assets.isLight ? 'source-over' : 'screen';
    for (const p of assets.particles) {
      const py = ((p.y - t * p.speedY) % 1 + 1) % 1;
      const px = ((p.x + Math.sin(t * 1.1 + p.phase) * 0.035 + t * p.driftX) % 1 + 1) % 1;
      const twinkle = 0.55 + 0.45 * Math.sin(t * 2.8 + p.phase);
      const rad = p.r * scale;
      const cx = px * W;
      const cy = py * H;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad * 2.2);
      grad.addColorStop(0, assets.isLight ? 'rgba(180,130,30,0.55)' : '#FFFFFF');
      grad.addColorStop(0.45, assets.accentColor);
      grad.addColorStop(1, 'transparent');
      ctx.globalAlpha = p.alpha * twinkle * (assets.isLight ? 0.35 : 0.75);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Separate Right-Side Player Cutout for team-results-pro (smooth glide & breathing zoom)
  if (assets.sidePlayerImg && assets.sidePlayerImg.width > 0) {
    const pEnter = easeOutCubic((t - 0.25) / 0.9);
    const pt = assets.sidePlayerTransform;
    const playerBoxW = 244 * scale;
    const playerBoxH = Math.round(logicalH * 0.7) * scale;
    const playerBottom = Math.round(logicalH * 0.06) * scale;
    const boxLeft = W - playerBoxW + 8 * scale;
    const boxBottomY = H - playerBottom;
    const anchorX = boxLeft + playerBoxW / 2;
    const anchorY = boxBottomY;

    const fitScale = Math.min(
      playerBoxW / assets.sidePlayerImg.width,
      playerBoxH / assets.sidePlayerImg.height
    );
    const drawW = assets.sidePlayerImg.width * fitScale;
    const drawH = assets.sidePlayerImg.height * fitScale;

    const breathScale = 1 + 0.025 * breathCycle;
    const slideX = (1 - pEnter) * 56 * scale;
    const scaleIntro = 0.94 + 0.06 * pEnter;

    ctx.save();
    ctx.globalAlpha = pEnter;
    ctx.translate(anchorX + pt.x * scale + slideX, anchorY - pt.y * scale);
    ctx.scale(
      (pt.flipX ? -pt.scale : pt.scale) * scaleIntro * breathScale,
      pt.scale * scaleIntro * breathScale
    );
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 8 * scale;
    ctx.drawImage(assets.sidePlayerImg, -drawW / 2, -drawH, drawW, drawH);
    ctx.restore();
  }

  // 5. Animated Foreground Poster Layer (Template-Aware Motion Bands)
  const introBudget = Math.min(2.6, duration * 0.42);
  const rowBands = assets.bands.filter((b) => b.kind === 'row');
  const rowCount = Math.max(1, rowBands.length);

  // Broadcast diagonal wipe helper
  const broadcastWipeProgress =
    options.style === 'broadcast' ? easeOutCubic(t / 1.15) : 1;

  for (const band of assets.bands) {
    const sy = Math.floor(band.y0 * H);
    const sh = Math.max(1, Math.ceil((band.y1 - band.y0) * H));

    let startDelay = 0.1;
    let bandDur = 0.65;

    if (band.kind === 'header') {
      startDelay = 0.08;
      bandDur = 0.6;
    } else if (band.kind === 'hero') {
      startDelay = 0.22;
      bandDur = 0.85;
    } else if (band.kind === 'footer') {
      startDelay = Math.min(introBudget * 0.72, 1.45);
      bandDur = 0.55;
    } else {
      const rowPos = rowBands.findIndex((b) => b === band);
      const staggerSpan =
        options.style === 'cascade'
          ? Math.min(2.2, duration * 0.38)
          : Math.min(1.5, duration * 0.28);
      startDelay = 0.34 + (staggerSpan * Math.max(0, rowPos)) / Math.max(1, rowCount);
      bandDur = options.style === 'broadcast' ? 0.42 : 0.54;
    }

    const rawP = clamp01((t - startDelay) / bandDur);
    if (rawP <= 0) continue;

    const p =
      options.style === 'zoom-pulse' && band.kind !== 'header'
        ? easeOutBack(rawP)
        : easeOutCubic(rawP);
    const alpha = easeOutCubic(Math.min(1, rawP * 1.25));

    let dx = 0;
    let dy = 0;
    let sc = 1;

    if (band.kind === 'header') {
      dy = -(1 - p) * 28 * scale;
    } else if (band.kind === 'footer') {
      dy = (1 - p) * 24 * scale;
    } else if (band.kind === 'hero') {
      sc =
        options.style === 'zoom-pulse'
          ? 1.1 - 0.1 * p + 0.015 * Math.sin(t * Math.PI * 1.5)
          : 0.93 + 0.07 * p + 0.02 * breathCycle;
      dy = (1 - p) * 18 * scale;
    } else {
      // Match / Standings / Results Row Animation
      if (options.style === 'broadcast') {
        const dir = band.index % 2 === 0 ? 1 : -1;
        dx = dir * (1 - p) * 65 * scale;
      } else if (options.style === 'zoom-pulse') {
        sc = 0.9 + 0.1 * p;
        dy = (1 - p) * 20 * scale;
      } else if (options.style === 'cascade') {
        dy = (1 - p) * 32 * scale;
        dx = -(1 - p) * 18 * scale;
      } else {
        // cinematic
        dy = (1 - p) * 24 * scale;
      }
    }

    ctx.save();
    if (options.style === 'broadcast' && broadcastWipeProgress < 1) {
      const revealH = H * broadcastWipeProgress;
      ctx.beginPath();
      ctx.rect(0, 0, W, revealH + 120 * scale);
      ctx.clip();
    }

    ctx.globalAlpha = alpha;
    const cx = W / 2;
    const cy = sy + sh / 2;
    ctx.translate(cx + dx, cy + dy);
    if (sc !== 1) ctx.scale(sc, sc);
    ctx.drawImage(assets.fgCanvas, 0, sy, W, sh, -W / 2, -sh / 2, W, sh);
    ctx.restore();
  }

  // 6. Broadcast Horizontal Laser Scan Accent during intro wipe
  if (options.style === 'broadcast' && t < 1.25) {
    const scanY = H * broadcastWipeProgress;
    const scanAlpha = (1 - t / 1.25) * 0.85;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = scanAlpha;
    const laserGrad = ctx.createLinearGradient(0, scanY - 22 * scale, 0, scanY + 22 * scale);
    laserGrad.addColorStop(0, 'transparent');
    laserGrad.addColorStop(0.5, assets.accentColor);
    laserGrad.addColorStop(1, 'transparent');
    ctx.fillStyle = laserGrad;
    ctx.fillRect(0, scanY - 22 * scale, W, 44 * scale);
    ctx.restore();
  }

  // 7. Periodic Diagonal Cinematic Metallic Glass Sheen Sweep
  if (options.enableSheen && t > 1.2) {
    const cycle = (t - 1.2) % 3.4;
    if (cycle < 1.15) {
      const sp = easeInOutSine(cycle / 1.15);
      const sheenX = -W * 0.6 + sp * (W * 2.2);
      ctx.save();
      ctx.globalCompositeOperation = assets.isLight ? 'overlay' : 'screen';
      ctx.globalAlpha = assets.isLight ? 0.16 : 0.14;
      ctx.translate(sheenX, H / 2);
      ctx.rotate(-22 * (Math.PI / 180));
      const bandW = W * 0.24;
      const sg = ctx.createLinearGradient(-bandW / 2, 0, bandW / 2, 0);
      sg.addColorStop(0, 'transparent');
      sg.addColorStop(0.5, '#FFFFFF');
      sg.addColorStop(1, 'transparent');
      ctx.fillStyle = sg;
      ctx.fillRect(-bandW / 2, -H, bandW, H * 2);
      ctx.restore();
    }
  }

  // 8. Subtle Top & Bottom Cinematic Vignette Polish (Dark Themes)
  if (!assets.isLight) {
    ctx.save();
    const vig = ctx.createLinearGradient(0, 0, 0, H);
    vig.addColorStop(0, 'rgba(0,0,0,0.16)');
    vig.addColorStop(0.12, 'transparent');
    vig.addColorStop(0.88, 'transparent');
    vig.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Subtle initial fade-from-black (first 0.22s real time) and end fade-out polish
  if (tReal < 0.22) {
    const fadeAlpha = 1 - tReal / 0.22;
    ctx.save();
    ctx.fillStyle = assets.isLight
      ? `rgba(255,255,255,${fadeAlpha * 0.7})`
      : `rgba(0,0,0,${fadeAlpha * 0.85})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else if (progress > 0.97 && duration >= 6) {
    const outAlpha = ((progress - 0.97) / 0.03) * 0.35;
    ctx.save();
    ctx.fillStyle = assets.isLight
      ? `rgba(255,255,255,${outAlpha})`
      : `rgba(0,0,0,${outAlpha})`;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  ctx.restore();
}

function pickMediaRecorderMimeType(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
} {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm' };
  }
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.4D401E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const cand of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(cand.mimeType)) {
        return cand;
      }
    } catch {
      // continue checking next codec
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export function pickSupportedReelMimeType(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
} {
  // Both WebCodecs+mp4-muxer and server FFmpeg finalizer output standard MP4
  return { mimeType: 'video/mp4', extension: 'mp4' };
}

export interface ExportReelVideoParams {
  assets: ReelsPreparedAssets;
  options: ReelRenderOptions;
  audioFile?: File | null;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface ExportReelVideoResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
  filename: string;
}

async function finalizeViaServerFfmpeg(
  rawBlob: Blob,
  durationSec: number,
  fps: number,
  copyVideo: boolean,
  signal?: AbortSignal
): Promise<Blob | null> {
  try {
    const qs = new URLSearchParams({
      duration: durationSec.toFixed(2),
      fps: String(fps),
      ...(copyVideo ? { copyVideo: '1' } : {}),
    });
    const res = await fetch(`/api/reels/finalize-mp4?${qs.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': rawBlob.type || 'application/octet-stream',
      },
      body: rawBlob,
      signal,
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('video/mp4')) return null;
    const mp4Blob = await res.blob();
    return mp4Blob.size > 512 ? mp4Blob : null;
  } catch (err) {
    if (signal?.aborted) throw new Error('ABORTED');
    return null;
  }
}

async function prepareStereoPcmForDuration(
  audioFile: File | null | undefined,
  durationSec: number,
  sampleRate: number
): Promise<{ left: Float32Array; right: Float32Array }> {
  const totalSamples = Math.ceil(durationSec * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  if (!audioFile) {
    return { left, right };
  }

  const AudioCtxCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtxCtor();
  try {
    const rawBuf = await audioFile.arrayBuffer();
    const decoded = await decodeCtx.decodeAudioData(rawBuf);

    // Resample cleanly to target sampleRate (48kHz stereo) using OfflineAudioContext
    const OfflineCtor =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    const offline = new OfflineCtor(2, totalSamples, sampleRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.loop = decoded.duration < durationSec;

    const gain = offline.createGain();
    gain.gain.setValueAtTime(0.01, 0);
    gain.gain.linearRampToValueAtTime(0.95, Math.min(0.35, durationSec * 0.2));
    gain.gain.setValueAtTime(0.95, Math.max(0.5, durationSec - 0.75));
    gain.gain.linearRampToValueAtTime(0.01, durationSec);

    src.connect(gain);
    gain.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    left.set(rendered.getChannelData(0).subarray(0, totalSamples));
    right.set(
      (rendered.numberOfChannels > 1
        ? rendered.getChannelData(1)
        : rendered.getChannelData(0)
      ).subarray(0, totalSamples)
    );
  } finally {
    decodeCtx.close().catch(() => {});
  }

  return { left, right };
}

/**
 * Tier 1: Hardware-accelerated WebCodecs + mp4-muxer (fastStart: 'in-memory').
 * Produces a 100% Facebook / Instagram / TikTok / WhatsApp compliant non-fragmented
 * standard MP4 (H.264 + AAC + exact moov duration metadata) faster than real-time.
 */
async function tryExportWithWebCodecs({
  assets,
  options,
  audioFile,
  onProgress,
  signal,
}: ExportReelVideoParams): Promise<ExportReelVideoResult | null> {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof VideoEncoder.isConfigSupported !== 'function'
  ) {
    return null;
  }

  const fps = options.fps ?? 30;
  // Minimum 3.5s ensures Facebook's strict ">= 3 seconds" check never rejects rounding
  const durationSec = Math.max(3.5, Math.min(60, options.durationSec));
  const width = assets.width & ~1;
  const height = assets.height & ~1;
  const videoBitrate = durationSec > 25 ? 5_200_000 : 6_200_000;

  // Pick best supported H.264 AVC profile for target resolution
  const h264Candidates = [
    'avc1.640028', // High Profile L4.0 (1080p)
    'avc1.4d002a', // Main Profile L4.2 (1080p)
    'avc1.42002a', // Baseline L4.2 (1080p)
    'avc1.42001f', // Baseline L3.1
  ];
  let chosenVideoConfig: VideoEncoderConfig | null = null;
  for (const codec of h264Candidates) {
    const cfg: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate: videoBitrate,
      framerate: fps,
      avc: { format: 'avc' },
    };
    try {
      const support = await VideoEncoder.isConfigSupported(cfg);
      if (support.supported) {
        chosenVideoConfig = cfg;
        break;
      }
    } catch {
      // try next profile
    }
  }
  if (!chosenVideoConfig) return null;

  // Probe AAC AudioEncoder support
  const sampleRate = 48000;
  let canEncodeAac = false;
  if (
    typeof AudioEncoder !== 'undefined' &&
    typeof AudioData !== 'undefined' &&
    typeof AudioEncoder.isConfigSupported === 'function'
  ) {
    try {
      const audioSupport = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate,
        bitrate: 128_000,
      });
      canEncodeAac = Boolean(audioSupport.supported);
    } catch {
      canEncodeAac = false;
    }
  }

  // If user attached music but device lacks client AAC encoder, let Tier 2 (MediaRecorder + FFmpeg) handle it
  if (audioFile && !canEncodeAac) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    ...(canEncodeAac
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate,
          },
        }
      : {}),
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  let audioEncoder: AudioEncoder | null = null;
  if (canEncodeAac) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });
  }

  try {
    videoEncoder.configure(chosenVideoConfig);
    if (audioEncoder) {
      audioEncoder.configure({
        codec: 'mp4a.40.2',
        numberOfChannels: 2,
        sampleRate,
        bitrate: 128_000,
      });
    }

    const totalFrames = Math.ceil(durationSec * fps);
    const frameDurUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) throw new Error('ABORTED');
      if (encoderError) throw encoderError;

      const tSec = Math.min(durationSec, i / fps);
      drawReelFrame(ctx, assets, options, tSec);

      const timestamp = Math.round((i * 1_000_000) / fps);
      const frame = new VideoFrame(canvas, {
        timestamp,
        duration: frameDurUs,
      });
      videoEncoder.encode(frame, { keyFrame: i % fps === 0 });
      frame.close();

      while (videoEncoder.encodeQueueSize > 8) {
        if (signal?.aborted) throw new Error('ABORTED');
        await new Promise((r) => setTimeout(r, 12));
      }

      if (i % 4 === 0 || i === totalFrames - 1) {
        const pct = Math.min(86, Math.round(((i + 1) / totalFrames) * 86));
        onProgress?.(pct);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    if (encoderError) throw encoderError;

    // Encode AAC audio track (user music OR clean silent stereo track for Facebook/Instagram compatibility)
    if (audioEncoder) {
      onProgress?.(90);
      const { left, right } = await prepareStereoPcmForDuration(
        audioFile,
        durationSec,
        sampleRate
      );
      const chunkFrames = 1024;
      const totalSamples = left.length;

      for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
        if (signal?.aborted) throw new Error('ABORTED');
        if (encoderError) throw encoderError;

        const count = Math.min(chunkFrames, totalSamples - offset);
        const planar = new Float32Array(count * 2);
        planar.set(left.subarray(offset, offset + count), 0);
        planar.set(right.subarray(offset, offset + count), count);

        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: count,
          numberOfChannels: 2,
          timestamp: Math.round((offset * 1_000_000) / sampleRate),
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();

        if (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 8));
        }
      }

      await audioEncoder.flush();
      if (encoderError) throw encoderError;
    }

    onProgress?.(96);
    muxer.finalize();

    let finalBlob = new Blob([target.buffer], { type: 'video/mp4' });
    if (finalBlob.size < 1024) return null;

    // If client couldn't encode AAC, quickly stream-copy video + inject silent AAC via server FFmpeg
    if (!canEncodeAac) {
      const withAudio = await finalizeViaServerFfmpeg(
        finalBlob,
        durationSec,
        fps,
        true,
        signal
      );
      if (withAudio) finalBlob = withAudio;
    }

    onProgress?.(100);
    return {
      blob: finalBlob,
      extension: 'mp4',
      mimeType: 'video/mp4',
      filename: `reel-${assets.template}-${options.aspect.replace(':', 'x')}.mp4`,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      throw err;
    }
    return null;
  } finally {
    try {
      if (videoEncoder.state !== 'closed') videoEncoder.close();
    } catch {}
    try {
      if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
    } catch {}
  }
}

/**
 * Tier 2: MediaRecorder capture followed by server-side FFmpeg MP4 finalization
 * (H.264 yuv420p + AAC + faststart + exact duration metadata).
 */
async function exportWithMediaRecorderAndFinalize({
  assets,
  options,
  audioFile,
  onProgress,
  signal,
}: ExportReelVideoParams): Promise<ExportReelVideoResult> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('المتصفح الحالي لا يدعم تصدير الفيديو.');
  }

  const fps = options.fps ?? 30;
  const durationSec = Math.max(3.5, Math.min(60, options.durationSec));
  const recordDurationSec = durationSec + 0.25;
  const { mimeType, extension } = pickMediaRecorderMimeType();

  const canvas = document.createElement('canvas');
  canvas.width = assets.width & ~1;
  canvas.height = assets.height & ~1;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة محرك الرسم لتصدير الفيديو.');
  }

  drawReelFrame(ctx, assets, options, 0);

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream();
  canvasStream.getVideoTracks().forEach((tr) => combinedStream.addTrack(tr));

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (audioFile) {
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtx = new AudioCtxCtor();
      const arrayBuf = await audioFile.arrayBuffer();
      const audioBuf = await audioCtx.decodeAudioData(arrayBuf);
      const dest = audioCtx.createMediaStreamDestination();
      const gainNode = audioCtx.createGain();
      const now = audioCtx.currentTime;
      gainNode.gain.setValueAtTime(0.01, now);
      gainNode.gain.linearRampToValueAtTime(0.95, now + 0.35);
      gainNode.gain.setValueAtTime(0.95, now + Math.max(0.5, durationSec - 0.75));
      gainNode.gain.linearRampToValueAtTime(0.01, now + durationSec);

      audioSource = audioCtx.createBufferSource();
      audioSource.buffer = audioBuf;
      audioSource.loop = audioBuf.duration < recordDurationSec;
      audioSource.connect(gainNode);
      gainNode.connect(dest);

      dest.stream.getAudioTracks().forEach((tr) => combinedStream.addTrack(tr));
    } catch {
      if (audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtx = null;
      }
    }
  }

  const recorderOpts: MediaRecorderOptions = {
    videoBitsPerSecond: durationSec > 20 ? 5_500_000 : 6_500_000,
    ...(mimeType ? { mimeType } : {}),
  };
  const recorder = new MediaRecorder(combinedStream, recorderOpts);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const rawResult = await new Promise<{ blob: Blob; mimeType: string; ext: 'mp4' | 'webm' }>(
    (resolve, reject) => {
      let rafId = 0;
      let finished = false;

      const cleanup = () => {
        if (rafId) cancelAnimationFrame(rafId);
        try {
          audioSource?.stop();
        } catch {}
        if (audioCtx) {
          audioCtx.close().catch(() => {});
        }
        combinedStream.getTracks().forEach((tr) => tr.stop());
      };

      const handleAbort = () => {
        if (finished) return;
        finished = true;
        cleanup();
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {}
        reject(new Error('ABORTED'));
      };

      if (signal) {
        if (signal.aborted) {
          handleAbort();
          return;
        }
        signal.addEventListener('abort', handleAbort, { once: true });
      }

      recorder.onerror = () => {
        if (finished) return;
        finished = true;
        cleanup();
        reject(new Error('حدث خطأ أثناء تسجيل فيديو الريلز.'));
      };

      recorder.onstop = () => {
        if (finished) return;
        finished = true;
        cleanup();
        const finalMime = recorder.mimeType || mimeType || `video/${extension}`;
        const finalExt: 'mp4' | 'webm' = finalMime.includes('mp4') ? 'mp4' : 'webm';
        resolve({
          blob: new Blob(chunks, { type: finalMime }),
          mimeType: finalMime,
          ext: finalExt,
        });
      };

      recorder.start(250);
      if (audioSource && audioCtx) {
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }
        audioSource.start(0);
      }

      const startPerf = performance.now();
      const tick = (nowPerf: number) => {
        if (finished) return;
        const elapsedSec = (nowPerf - startPerf) / 1000;
        const clampedSec = Math.min(durationSec, elapsedSec);

        drawReelFrame(ctx, assets, options, clampedSec);
        onProgress?.(Math.min(82, Math.round((elapsedSec / recordDurationSec) * 82)));

        if (elapsedSec >= recordDurationSec) {
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            finished = true;
            cleanup();
            reject(new Error('تعذر إنهاء تسجيل الفيديو.'));
          }
          return;
        }
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    }
  );

  // Finalize through server FFmpeg so the MP4 has proper moov/mvhd duration, H.264 yuv420p, and AAC audio
  onProgress?.(88);
  const finalizedMp4 = await finalizeViaServerFfmpeg(
    rawResult.blob,
    durationSec,
    fps,
    false,
    signal
  );

  onProgress?.(100);
  if (finalizedMp4) {
    return {
      blob: finalizedMp4,
      extension: 'mp4',
      mimeType: 'video/mp4',
      filename: `reel-${assets.template}-${options.aspect.replace(':', 'x')}.mp4`,
    };
  }

  return {
    blob: rawResult.blob,
    extension: rawResult.ext,
    mimeType: rawResult.mimeType,
    filename: `reel-${assets.template}-${options.aspect.replace(':', 'x')}.${rawResult.ext}`,
  };
}

/**
 * Exports a 100% Facebook / Instagram / TikTok / WhatsApp ready Full HD MP4 Reels video.
 */
export async function exportReelVideo(
  params: ExportReelVideoParams
): Promise<ExportReelVideoResult> {
  const webCodecsResult = await tryExportWithWebCodecs(params);
  if (webCodecsResult) {
    return webCodecsResult;
  }
  return exportWithMediaRecorderAndFinalize(params);
}
