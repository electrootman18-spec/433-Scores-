import { ExtractedPortraits } from './portraitExtractor';
import { drawFlagOnCanvas, isCircularFlagUrl } from '../components/TeamFlag';
import {
  ensureProxiedUrl,
  getInnerAlignTransform,
  getOptional433BadgeMetrics,
  getStandingsOverlayRankStyle,
  getStandingsRenderData,
  getStandingZoneHex,
  getTemplateLogoScale,
  getTemplateToneAdjustment,
  resolveCenteredBlockShiftX,
  resolvePosterVisuals,
  resolveSplitContentLeft,
  resolveStandingsMatchBar,
  toLatinDigits,
} from '../components/BroadcastPoster';
import {
  MatchItem,
  PosterConfig,
  resolveCornerBrandBadge,
} from '../types/poster';
import {
  drawBroadcastChannelLogoCanvas,
  drawBroadcastOverlayBadgeOnCanvas,
  drawMicIconCanvas,
  drawPerPlayerBroadcastBadgeCanvas,
  isChannelBadgeEnabled,
  isCommentatorBadgeEnabled,
  resolveBroadcastChannelBrand,
} from './broadcastChannelBrand';
import {
  LKOOORA_ONE_BADGE_CROP,
  LKOOORA_ONE_BADGE_URL,
} from '../data/defaults';
import {
  formatShortMatchDate,
  resolveFocusTeam,
  resolveMatchOutcome,
  TeamResultOutcome,
} from './teamResultsUtils';
import {
  buildDualCardHeaderTitle,
  computeSelectedAndMakkahTimes,
  formatPosterTeamName,
  resolveDualCardTeamVisual,
} from './dualTimeHelper';
import {
  computeKnockoutBracketLayout,
  GOLDEN_TROPHY_DATA_URI,
  resolveKnockoutBracket,
  resolveKnockoutSlotVisual,
} from '../data/knockoutBracketDefaults';
import { getTimezonePreset } from '../timezone';
import {
  deriveJerseyTrimColor,
  extractLineupKickoffTime,
  formatOfficialLineupBannerText,
  getBluePitchMetrics,
  getDefaultLineupHeadline,
  isLineupOfficial,
  getLineupFontDef,
  getPlayerRatingBadgeStyle,
  getSlotCoords,
  getTopLineupRating,
  getUclNavyPitchMetrics,
  inferLineupFlagId,
  LINEUP_PITCH_THEMES,
  mapSlotCoordsToBluePitchUV,
  mapSlotCoordsToUclNavyUV,
  projectBluePitchPoint,
  projectUclNavyPitchPoint,
  resolveExpectedLineup,
} from '../data/lineupFormations';
import { resolveFulltimeResultConfig } from '../data/fulltimeResultDefaults';
import {
  formatVenueArabic,
  isNotStartedStatusLabel,
} from './arabicVenueNames';
import {
  generateAutoExportMeta,
  GeneratedExportMeta,
} from './exportTitleGenerator';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = ensureProxiedUrl(src) || src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawLineupRatingPillCanvas(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  badge: {
    label: string;
    bg: string;
    text: string;
    border: string;
    isStar: boolean;
  },
  fontSize: number
) {
  const pillH = Math.max(15, Math.round(fontSize * 1.52));
  const labelText = badge.isStar ? `★ ${badge.label}` : badge.label;
  ctx.save();
  ctx.direction = 'ltr';
  ctx.font = `900 ${fontSize}px "Barlow Condensed", "Cairo", sans-serif`;
  const textW = ctx.measureText(labelText).width;
  const pillW = Math.max(badge.isStar ? 33 : 26, Math.ceil(textW) + 10);
  const rx = centerX - pillW / 2;
  const ry = centerY - pillH / 2;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  drawRoundedRect(ctx, rx, ry, pillW, pillH, pillH / 2);
  ctx.fillStyle = badge.bg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = badge.border;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textBaseline = 'middle';
  if (badge.isStar) {
    const starW = ctx.measureText('★ ').width;
    const numW = ctx.measureText(badge.label).width;
    const startX = centerX - (starW + numW) / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FACC15';
    ctx.fillText('★', startX, centerY + 0.5);
    ctx.fillStyle = badge.text;
    ctx.fillText(badge.label, startX + starW, centerY + 0.5);
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = badge.text;
    ctx.fillText(badge.label, centerX, centerY + 0.5);
  }
  ctx.restore();
}

function drawOutcomeGlyphOnCanvas(
  ctx: CanvasRenderingContext2D,
  outcome: TeamResultOutcome,
  cx: number,
  cy: number,
  size: number
) {
  const s = size * 0.28;
  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1.8, size * 0.14);
  if (outcome === 'W') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 1.05, cy + s * 0.05);
    ctx.lineTo(cx - s * 0.2, cy + s * 0.85);
    ctx.lineTo(cx + s * 1.15, cy - s * 0.8);
    ctx.stroke();
  } else if (outcome === 'L') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.85, cy - s * 0.85);
    ctx.lineTo(cx + s * 0.85, cy + s * 0.85);
    ctx.moveTo(cx + s * 0.85, cy - s * 0.85);
    ctx.lineTo(cx - s * 0.85, cy + s * 0.85);
    ctx.stroke();
  } else if (outcome === 'D') {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.9, cy - s * 0.42);
    ctx.lineTo(cx + s * 0.9, cy - s * 0.42);
    ctx.moveTo(cx - s * 0.9, cy + s * 0.42);
    ctx.lineTo(cx + s * 0.9, cy + s * 0.42);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, s * 1.0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - s * 0.55);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + s * 0.45, cy + s * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

function applyToneAdjustmentToCanvas(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  brightness: number,
  contrast: number
) {
  if (brightness === 100 && contrast === 100) return;

  const b = brightness / 100;
  const c = contrast / 100;
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const brightened = i * b;
    const contrasted = (brightened - 127.5) * c + 127.5;
    lut[i] = contrasted < 0 ? 0 : contrasted > 255 ? 255 : Math.round(contrasted);
  }

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    data[i] = lut[data[i]];
    data[i + 1] = lut[data[i + 1]];
    data[i + 2] = lut[data[i + 2]];
  }
  ctx.putImageData(imageData, 0, 0);
}

export interface RenderPosterCanvasOptions {
  scale?: number;
  layerMode?: 'full' | 'background-only' | 'foreground-only';
}

async function renderPosterToCanvasCore(
  config: PosterConfig,
  portraits: ExtractedPortraits,
  options?: RenderPosterCanvasOptions
): Promise<HTMLCanvasElement | null> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const SCALE = options?.scale ?? 4;
  const layerMode = options?.layerMode ?? 'full';
  const logicalW = 540;
  const logicalH =
    config.aspect === '9:16' ? 960 : config.aspect === '1:1' ? 540 : 675;
  const W = logicalW * SCALE;
  const H = logicalH * SCALE;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(SCALE, SCALE);

  const visuals = resolvePosterVisuals(config);
  const {
    palette,
    isDefaultColor,
    bgStops,
    glowColor,
    isCustomBackdrop,
    heroBarBg,
    heroBarText,
    heroBarBorder,
    heroBarTitleColor,
  } = visuals;
  const isTransparent =
    layerMode === 'foreground-only' ? true : visuals.isTransparent;
  const shouldShowBackdrop =
    layerMode === 'foreground-only' ? false : visuals.shouldShowBackdrop;
  const tone = getTemplateToneAdjustment(config);
  const logoScale = getTemplateLogoScale(config);
  const isStory = config.aspect === '9:16';
  const isSquare = config.aspect === '1:1';

  // Background-only layer for animated Reels compositing (gradient + glow + backdrop image)
  if (layerMode === 'background-only') {
    if (!visuals.isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.52, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const radGlow = ctx.createRadialGradient(
        logicalW * 0.5,
        logicalH * 0.24,
        12,
        logicalW * 0.5,
        logicalH * 0.24,
        logicalW * 0.72
      );
      radGlow.addColorStop(0, glowColor);
      radGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = radGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (visuals.shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg && bgImg.width > 0 && bgImg.height > 0) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1.04 : 1.22;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for knockout-bracket (Symmetrical 32/16-Team Knockout Tree)
  if (config.template === 'knockout-bracket') {
    const bracket = resolveKnockoutBracket(
      config.knockoutBracket,
      config.lang || 'ar'
    );
    const layout = computeKnockoutBracketLayout(
      logicalW,
      logicalH,
      bracket.mode,
      bracket.showThirdPlace
    );
    const isFr = config.lang === 'fr';
    const textMain = palette.isLight ? '#0B1733' : '#FFFFFF';
    const lineStroke = palette.isLight
      ? 'rgba(11, 23, 51, 0.55)'
      : 'rgba(255, 255, 255, 0.68)';
    const boxBorder = palette.isLight ? '#0B1733' : '#FFFFFF';
    const emptyFill = palette.isLight
      ? 'rgba(11, 23, 51, 0.08)'
      : 'rgba(10, 32, 70, 0.36)';

    if (!isTransparent) {
      if (isDefaultColor) {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, '#164080');
        bgGrad.addColorStop(0.48, '#1B4E96');
        bgGrad.addColorStop(1, '#133A73');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);

        const glow = ctx.createRadialGradient(
          logicalW * 0.5,
          logicalH * 0.24,
          12,
          logicalW * 0.5,
          logicalH * 0.24,
          logicalW * 0.65
        );
        glow.addColorStop(0, 'rgba(44, 108, 196, 0.42)');
        glow.addColorStop(1, 'rgba(44, 108, 196, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, logicalW, logicalH);

        // Subtle aerial stadium seating tiers & football pitch geometry
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.lineWidth = 1;
        for (let idx = 0; idx < 10; idx++) {
          const y = 16 + idx * 14;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(logicalW, y);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(28, logicalH * 0.44, logicalW - 56, logicalH * 0.52);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
        ctx.beginPath();
        ctx.moveTo(28, layout.centerPitchY);
        ctx.lineTo(logicalW - 28, layout.centerPitchY);
        ctx.stroke();

        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(logicalW / 2, layout.centerPitchY, layout.centerPitchR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.beginPath();
        ctx.arc(logicalW / 2, layout.centerPitchY, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.5, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      if (visuals.shouldShowBackdrop && palette.backdropImage) {
        const bdImg = await loadImage(palette.backdropImage);
        if (bdImg && bdImg.width > 0 && bdImg.height > 0) {
          ctx.save();
          ctx.globalAlpha = palette.backdropOpacity;
          const imgRatio = bdImg.width / bdImg.height;
          const boxRatio = logicalW / logicalH;
          let dw = logicalW;
          let dh = logicalH;
          if (boxRatio > imgRatio) dh = dw / imgRatio;
          else dw = dh * imgRatio;
          ctx.drawImage(bdImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
          ctx.restore();
        }
      }
    }

    // Preload all unique team flags/logos + trophy + corner logo in parallel
    const uniqueUrls = new Set<string>();
    for (const box of layout.boxes) {
      const slot = bracket[box.round][box.index];
      const vis = resolveKnockoutSlotVisual(slot);
      if (vis.url) uniqueUrls.add(vis.url);
    }
    const trophySrc =
      (bracket.customTrophyUrl
        ? ensureProxiedUrl(bracket.customTrophyUrl)
        : undefined) || GOLDEN_TROPHY_DATA_URI;
    if (bracket.showTrophy && trophySrc) uniqueUrls.add(trophySrc);
    const cornerLogoUrl =
      (config.leagueLogo ? ensureProxiedUrl(config.leagueLogo) : undefined) || '';
    if (cornerLogoUrl) uniqueUrls.add(cornerLogoUrl);

    const loadedImages = new Map<string, HTMLImageElement | null>();
    await Promise.all(
      Array.from(uniqueUrls).map(async (u) => {
        const img = await loadImage(u);
        loadedImages.set(u, img);
      })
    );

    const kbAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (kbAlign.scale !== 1) {
      ctx.save();
      ctx.translate(kbAlign.tx, kbAlign.ty);
      ctx.scale(kbAlign.scale, kbAlign.scale);
    }

    // Optional Top-Left Competition Logo & Top-Right Brand
    if (cornerLogoUrl) {
      const cImg = loadedImages.get(cornerLogoUrl);
      if (cImg && cImg.width && cImg.height) {
        const cornerSize = Math.round(38 * logoScale);
        const sc = Math.min(cornerSize / cImg.width, cornerSize / cImg.height);
        const dw = cImg.width * sc;
        const dh = cImg.height * sc;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.drawImage(
          cImg,
          22 + (cornerSize - dw) / 2,
          18 + (cornerSize - dh) / 2,
          dw,
          dh
        );
        ctx.restore();
      }
    }
    const cornerBrand = (config.brandName || config.socialHandle || '').trim();
    if (cornerBrand) {
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(cornerBrand) ? 'rtl' : 'ltr';
      ctx.font = '900 13px "Cairo", "Barlow Condensed", sans-serif';
      ctx.fillStyle = textMain;
      ctx.globalAlpha = 0.9;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(cornerBrand, logicalW - 22, 22, 160);
      ctx.restore();
    }

    // Draw Bracket Connector Lines
    ctx.save();
    ctx.strokeStyle = lineStroke;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (const ln of layout.lines) {
      ctx.moveTo(ln.x1, ln.y1);
      ctx.lineTo(ln.x2, ln.y2);
    }
    ctx.stroke();
    ctx.restore();

    // Draw Center Golden Trophy
    if (bracket.showTrophy) {
      const tImg = loadedImages.get(trophySrc);
      if (tImg && tImg.width && tImg.height) {
        const sc = Math.min(
          layout.trophyRect.w / tImg.width,
          layout.trophyRect.h / tImg.height
        );
        const dw = tImg.width * sc;
        const dh = tImg.height * sc;
        ctx.drawImage(
          tImg,
          layout.trophyRect.x + (layout.trophyRect.w - dw) / 2,
          layout.trophyRect.y + (layout.trophyRect.h - dh) / 2,
          dw,
          dh
        );
      }
    }

    // Draw FINAL Heading
    if (bracket.finalTitle.trim()) {
      const ft = bracket.finalTitle.trim();
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(ft) ? 'rtl' : 'ltr';
      ctx.font = `900 ${layout.finalLabelPos.fontSize}px "Cairo", "Barlow Condensed", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (!palette.isLight) {
        ctx.shadowColor = 'rgba(4, 16, 40, 0.55)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 2;
      }
      ctx.fillText(ft, layout.finalLabelPos.x, layout.finalLabelPos.y, 170);
      ctx.restore();
    }

    // Draw THIRD PLACE PLAY-OFF Heading
    if (bracket.showThirdPlace && bracket.thirdPlaceTitle.trim()) {
      const tpt = bracket.thirdPlaceTitle.trim();
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(tpt) ? 'rtl' : 'ltr';
      ctx.font = `800 ${layout.thirdPlaceLabelPos.fontSize}px "Cairo", "Barlow Condensed", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.globalAlpha = 0.94;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        tpt,
        layout.thirdPlaceLabelPos.x,
        layout.thirdPlaceLabelPos.y,
        168
      );
      ctx.restore();
    }

    // Draw All Bracket Boxes & Team Flags/Crests
    for (const box of layout.boxes) {
      const slot = bracket[box.round][box.index];
      const vis = resolveKnockoutSlotVisual(slot);
      const isFinalBox = box.round === 'final';
      const borderW = isFinalBox ? 2 : 1.4;
      const radius = isFinalBox ? 3 : 2;
      const crestScaleFrac = Math.max(0.62, Math.min(1.42, 0.96 * logoScale));
      const allowCrestOverflow = !vis.isRectFlag && crestScaleFrac > 0.92;

      ctx.save();
      ctx.shadowColor = isFinalBox
        ? 'rgba(4, 15, 38, 0.45)'
        : 'rgba(4, 15, 38, 0.3)';
      ctx.shadowBlur = isFinalBox ? 14 : 6;
      ctx.shadowOffsetY = isFinalBox ? 4 : 2;
      drawRoundedRect(ctx, box.x, box.y, box.w, box.h, radius);
      ctx.fillStyle = vis.url
        ? vis.isRectFlag
          ? '#0B2248'
          : 'rgba(9, 28, 62, 0.82)'
        : emptyFill;
      ctx.fill();
      ctx.restore();

      const drawBoxBorder = () => {
        ctx.save();
        drawRoundedRect(ctx, box.x, box.y, box.w, box.h, radius);
        ctx.strokeStyle = boxBorder;
        ctx.lineWidth = borderW;
        ctx.stroke();
        ctx.restore();
      };

      if (vis.url) {
        const img = loadedImages.get(vis.url) || null;
        if (img && img.width && img.height) {
          if (vis.isRectFlag) {
            ctx.save();
            drawRoundedRect(ctx, box.x, box.y, box.w, box.h, radius);
            ctx.clip();
            const imgRatio = img.width / img.height;
            const boxRatio = box.w / box.h;
            let dw = box.w;
            let dh = box.h;
            if (boxRatio > imgRatio) dh = dw / imgRatio;
            else dw = dh * imgRatio;
            ctx.drawImage(
              img,
              box.x + (box.w - dw) / 2,
              box.y + (box.h - dh) / 2,
              dw,
              dh
            );
            ctx.restore();
            drawBoxBorder();
          } else {
            if (allowCrestOverflow) {
              drawBoxBorder();
            }
            ctx.save();
            if (!allowCrestOverflow) {
              drawRoundedRect(ctx, box.x, box.y, box.w, box.h, radius);
              ctx.clip();
            }
            ctx.shadowColor = 'rgba(4, 14, 34, 0.55)';
            ctx.shadowBlur = 3;
            ctx.shadowOffsetY = 1;
            const maxW = box.w * crestScaleFrac;
            const maxH = box.h * crestScaleFrac;
            const sc = Math.min(maxW / img.width, maxH / img.height);
            const dw = img.width * sc;
            const dh = img.height * sc;
            ctx.drawImage(
              img,
              box.x + (box.w - dw) / 2,
              box.y + (box.h - dh) / 2,
              dw,
              dh
            );
            ctx.restore();
            if (!allowCrestOverflow) {
              drawBoxBorder();
            }
          }
        } else {
          drawBoxBorder();
        }
      } else {
        if (slot?.name) {
          ctx.save();
          ctx.direction = isFr ? 'ltr' : 'rtl';
          ctx.font = `700 ${Math.max(7, Math.round(box.h * 0.4))}px "Cairo", sans-serif`;
          ctx.fillStyle = textMain;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(slot.name, box.x + box.w / 2, box.y + box.h / 2, box.w - 4);
          ctx.restore();
        }
        drawBoxBorder();
      }
    }

    if (kbAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for cyan-split-matchday (Dual Split Navy/Plum + Glowing Cyan Divider + Player Cutouts)
  if (config.template === 'cyan-split-matchday') {
    const visibleFixtures = config.matches.slice(0, 3);
    const n = Math.max(1, visibleFixtures.length);
    const cyanBarColor = config.accentColorOverride || '#00F0FF';
    const timeGoldColor = '#F7C600';
    const limeBadgeBg = '#E2FA1C';
    const isFr = config.lang === 'fr';
    const rawBrand = (config.brandName || config.socialHandle || '').trim();
    const activeCornerBadge = resolveCornerBrandBadge(config);
    const show433 = activeCornerBadge === '433';
    const showLkoooraOne = activeCornerBadge === 'lkooora-one';
    const hasCornerBadge = activeCornerBadge !== 'none';
    const effectiveBarBrand =
      rawBrand ||
      (showLkoooraOne ? 'LKOOORA-ONE' : show433 ? '433-SCORES' : '');
    const headerTitle = (
      config.tournamentTitle ||
      config.kickerTitle ||
      visibleFixtures[0]?.leagueName ||
      (isFr ? 'MATCHS DU JOUR' : 'مباريات اليوم')
    ).trim();
    const topLeagueLogo = config.leagueLogo || visibleFixtures[0]?.leagueLogo || '';
    const hasTopRightBadge = Boolean(topLeagueLogo || rawBrand);

    const dividerH = effectiveBarBrand ? (n >= 3 ? 6.5 : 7.5) : 4;
    const topHeaderY = isStory ? 26 : 10;
    const topHeaderH = isSquare && n >= 3 ? 26 : 30;
    const headerReserved = topHeaderY + topHeaderH + (n >= 3 ? 3 : 5);
    const totalDividerH = Math.max(0, n - 1) * dividerH;
    const contentAvailH = logicalH - headerReserved - totalDividerH;
    const bandH = contentAvailH / n;

    const stageW = Math.round(logicalW * 0.59);
    const flagSize = Math.round(
      Math.min(92, Math.max(54, bandH * (isSquare ? 0.305 : 0.282))) * logoScale
    );
    const flagR = flagSize / 2;
    const vsSize = Math.round(flagSize * 0.4);
    const teamColW = Math.round(
      Math.min(132, Math.max(86, flagSize + (isSquare ? 18 : 26)))
    );
    const roundFontSize = Math.round(Math.max(12, Math.min(17, bandH * 0.055)));
    const baseTeamFontSize = Math.round(
      Math.max(11.5, Math.min(16, bandH * 0.052))
    );
    const timeFontSize = Math.round(Math.max(22, Math.min(34, bandH * 0.105)));
    const datePillW = Math.round(stageW * 0.81);
    const datePillH = Math.round(Math.max(24, Math.min(34, bandH * 0.106)));
    const dateFontSize = Math.round(Math.max(11.5, Math.min(15, bandH * 0.048)));
    const venueFontSize = Math.round(Math.max(9.5, Math.min(12.5, bandH * 0.039)));
    const topBadgeSize = isSquare ? 32 : 35;

    const getDynamicTeamFont = (name: string) => {
      const len = name.trim().length;
      if (len > 18) return Math.max(10.5, baseTeamFontSize - 3.5);
      if (len > 13) return Math.max(11.5, baseTeamFontSize - 2);
      return baseTeamFontSize;
    };

    // 1. Background gradient + dual right-stage radial glows + diagonal stripes
    if (!isTransparent) {
      if (isDefaultColor) {
        const bgGrad = ctx.createLinearGradient(0, 0, logicalW, logicalH * 0.28);
        bgGrad.addColorStop(0, '#010208');
        bgGrad.addColorStop(0.34, '#03091B');
        bgGrad.addColorStop(0.68, '#0B1E52');
        bgGrad.addColorStop(1, '#07143A');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);

        const glow1 = ctx.createRadialGradient(
          logicalW * 0.74,
          logicalH * 0.3,
          10,
          logicalW * 0.74,
          logicalH * 0.3,
          logicalW * 0.56
        );
        glow1.addColorStop(0, 'rgba(20, 56, 138, 0.62)');
        glow1.addColorStop(1, 'transparent');
        ctx.fillStyle = glow1;
        ctx.fillRect(0, 0, logicalW, logicalH);

        const glow2 = ctx.createRadialGradient(
          logicalW * 0.74,
          logicalH * 0.78,
          10,
          logicalW * 0.74,
          logicalH * 0.78,
          logicalW * 0.56
        );
        glow2.addColorStop(0, 'rgba(18, 52, 132, 0.58)');
        glow2.addColorStop(1, 'transparent');
        ctx.fillStyle = glow2;
        ctx.fillRect(0, 0, logicalW, logicalH);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.52, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      // Subtle diagonal broadcast stripes (-40deg)
      ctx.save();
      ctx.strokeStyle = 'rgba(130, 185, 255, 0.055)';
      ctx.lineWidth = 1.5;
      const step = 5.5;
      const diagSpan = logicalW + logicalH;
      ctx.beginPath();
      for (let d = -logicalH; d < diagSpan; d += step) {
        ctx.moveTo(d, 0);
        ctx.lineTo(d + logicalH * 0.84, logicalH);
      }
      ctx.stroke();
      ctx.restore();
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg && bgImg.width && bgImg.height) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    const [topLeagueImg, lkoooraMedallionImg] = await Promise.all([
      topLeagueLogo ? loadImage(topLeagueLogo) : Promise.resolve(null),
      showLkoooraOne && !rawBrand
        ? loadImage(LKOOORA_ONE_BADGE_URL)
        : Promise.resolve(null),
    ]);

    // 2. Render each stacked split match section
    for (let mi = 0; mi < visibleFixtures.length; mi++) {
      const m = visibleFixtures[mi];
      const isFirst = mi === 0;
      const isLast = mi === visibleFixtures.length - 1;
      const panelTopY = isFirst
        ? 0
        : headerReserved + mi * bandH + (mi - 1) * dividerH + dividerH;
      const contentTopY = isFirst ? headerReserved : panelTopY;
      const panelBottomY = isLast
        ? logicalH
        : headerReserved + (mi + 1) * bandH + mi * dividerH;
      const panelTotalH = panelBottomY - panelTopY;
      const contentH = panelBottomY - contentTopY;

      const pSrc =
        m.awayPlayerUrl ||
        m.homePlayerUrl ||
        (m.portraitSource === 'custom' && m.customPortraitUrl
          ? m.customPortraitUrl
          : '');

      const [pImg, homeLogoImg, awayLogoImg] = await Promise.all([
        pSrc ? loadImage(pSrc) : Promise.resolve(null),
        m.homeCustomLogo ? loadImage(m.homeCustomLogo) : Promise.resolve(null),
        m.awayCustomLogo ? loadImage(m.awayCustomLogo) : Promise.resolve(null),
      ]);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, panelTopY, logicalW, panelTotalH);
      ctx.clip();

      // Player Cutout (kept empty when no player image is set; mirrors left when content is right)
      const cyanColLeft = resolveSplitContentLeft(config.contentAlign, logicalW, stageW, 0);
      if (pImg && pImg.width && pImg.height) {
        const playerW = Math.round(
          Math.min(logicalW * 0.48, Math.max(165, bandH * 0.92))
        );
        const playerH = Math.round(
          Math.min(panelTotalH * 1.02, bandH * 1.08)
        );
        const pTransform = m.homePlayerTransform;
        const pScale =
          (config.purplePlayerScale ?? 1) * (pTransform?.scale ?? 1);
        const pTx = pTransform?.x ?? 0;
        const pTy = pTransform?.y ?? 0;
        const pFlipX = Boolean(pTransform?.flipX);

        const baseScale = Math.min(playerW / pImg.width, playerH / pImg.height);
        const dw = pImg.width * baseScale * pScale;
        const dh = pImg.height * baseScale * pScale;
        const anchorX =
          config.contentAlign === 'right' ? playerW / 2 : logicalW - playerW / 2;
        const anchorY = panelBottomY;

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 22;
        ctx.shadowOffsetY = 8;
        ctx.translate(anchorX + pTx, anchorY - pTy);
        ctx.scale(pFlipX ? -1 : 1, 1);
        ctx.drawImage(pImg, -dw / 2, -dh, dw, dh);
        ctx.restore();
      }

      // Matchup Column coordinates (Left by default, or Center / Right)
      const cyanPadL =
        config.contentAlign === 'center'
          ? 7
          : config.contentAlign === 'right'
          ? 4
          : 10;
      const cyanPadR =
        config.contentAlign === 'center'
          ? 7
          : config.contentAlign === 'right'
          ? 10
          : 4;
      const colCenterX = cyanColLeft + cyanPadL + (stageW - cyanPadL - cyanPadR) / 2;
      const gap = n >= 3 ? 3 : isSquare ? 5 : 7;
      const hasScore =
        typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const roundLabel = toLatinDigits(
        (
          m.roundLabel ||
          (isFirst ? config.roundHeading : '') ||
          (isFr ? `Journée ${mi + 1}` : `الجولة ${mi + 1}`)
        ).trim()
      );
      const dateLabel = toLatinDigits(
        (
          m.matchDate ||
          config.dateHeading ||
          (isFr ? "Aujourd'hui" : 'اليوم')
        ).trim()
      );
      const venueLabel = toLatinDigits(
        formatVenueArabic(m.venue, config.lang).trim()
      );
      const effectiveVenueFontSize =
        venueLabel.length > 28 ? Math.max(9, venueFontSize - 1.5) : venueFontSize;
      const venueIconSize = Math.round(effectiveVenueFontSize * 1.45);
      const centerTimeText = hasScore
        ? toLatinDigits(`${m.awayScore} - ${m.homeScore}`)
        : toLatinDigits((m.kickoffTime || '16:00').trim());

      const usableH = contentH - (isLast && effectiveBarBrand ? 16 : 0);
      const roundH = roundLabel ? roundFontSize : 0;
      const namesH = Math.round(baseTeamFontSize * 1.25);
      const timeH = Math.round(timeFontSize * 1.02);
      const dateH = dateLabel ? datePillH : 0;
      const venueH = venueLabel
        ? Math.max(Math.round(effectiveVenueFontSize * 1.25), venueIconSize)
        : 0;
      const venueGapAdjust = venueLabel ? (n >= 3 ? -1 : -2) : 0;
      const blockCount =
        (roundLabel ? 1 : 0) +
        1 +
        1 +
        1 +
        (dateLabel ? 1 : 0) +
        (venueLabel ? 1 : 0);
      const totalBlockH =
        roundH +
        flagSize +
        namesH +
        timeH +
        dateH +
        venueH +
        Math.max(0, blockCount - 1) * gap +
        venueGapAdjust;
      let curY = contentTopY + Math.max(4, (usableH - totalBlockH) / 2);

      // Round Heading
      if (roundLabel) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.font = `900 ${roundFontSize}px "Cairo", sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 2;
        ctx.fillText(roundLabel, colCenterX, curY + roundH / 2, stageW - 16);
        ctx.restore();
        curY += roundH + gap;
      }

      // Two White-Circled Crests + Center Translucent Watermark Medallion
      const crestCenterY = curY + flagR;
      const crestGap = isSquare ? 8 : 11;
      const crestOffsetX = vsSize / 2 + crestGap + flagR;
      const leftCx = colCenterX - crestOffsetX;
      const rightCx = colCenterX + crestOffsetX;

      const drawWhiteCrestCircle = (
        cx: number,
        cy: number,
        img: HTMLImageElement | null,
        customUrl: string | undefined,
        flag: typeof m.homeFlag
      ) => {
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, flagR, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.restore();

        const isCircFlag = Boolean(customUrl && isCircularFlagUrl(customUrl));
        if (img && img.width && img.height && !isCircFlag) {
          const pad = Math.round(flagSize * 0.085);
          const innerSize = flagSize - pad * 2;
          const s = Math.min(innerSize / img.width, innerSize / img.height);
          const dw = img.width * s;
          const dh = img.height * s;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, flagR - 1.5, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          ctx.restore();
        } else {
          drawFlagOnCanvas(ctx, flag, cx, cy, flagR - 1.5, img);
        }

        // Crisp ice-cyan outer rim
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, flagR - 1, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(110, 224, 255, 0.72)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      };

      if (config.showFlags) {
        // Left = Away Team, Right = Home Team (matching RTL reading order)
        drawWhiteCrestCircle(leftCx, crestCenterY, awayLogoImg, m.awayCustomLogo, m.awayFlag);
        drawWhiteCrestCircle(rightCx, crestCenterY, homeLogoImg, m.homeCustomLogo, m.homeFlag);
      }

      // Center dark translucent watermark / VS circle
      ctx.save();
      ctx.beginPath();
      ctx.arc(colCenterX, crestCenterY, vsSize / 2, 0, Math.PI * 2);
      ctx.fillStyle =
        show433 && !rawBrand
          ? 'rgba(54, 86, 56, 0.72)'
          : showLkoooraOne && !rawBrand
          ? 'rgba(8, 12, 18, 0.84)'
          : 'rgba(18, 46, 52, 0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (showLkoooraOne && !rawBrand && lkoooraMedallionImg && lkoooraMedallionImg.width) {
        const sx = (LKOOORA_ONE_BADGE_CROP.sx / LKOOORA_ONE_BADGE_CROP.origW) * lkoooraMedallionImg.width;
        const sy = (LKOOORA_ONE_BADGE_CROP.sy / LKOOORA_ONE_BADGE_CROP.origH) * lkoooraMedallionImg.height;
        const sw = (LKOOORA_ONE_BADGE_CROP.sw / LKOOORA_ONE_BADGE_CROP.origW) * lkoooraMedallionImg.width;
        const sh = (LKOOORA_ONE_BADGE_CROP.sh / LKOOORA_ONE_BADGE_CROP.origH) * lkoooraMedallionImg.height;
        ctx.save();
        ctx.beginPath();
        ctx.arc(colCenterX, crestCenterY, vsSize / 2 - 0.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.globalAlpha = 0.75;
        ctx.drawImage(
          lkoooraMedallionImg,
          sx,
          sy,
          sw,
          sh,
          colCenterX - vsSize / 2,
          crestCenterY - vsSize / 2,
          vsSize,
          vsSize
        );
        ctx.restore();
      } else if (show433 && !rawBrand) {
        const numSz = Math.max(8, Math.round(vsSize * 0.31));
        const subSz = Math.max(4, Math.round(vsSize * 0.13));
        ctx.font = `italic 900 ${numSz}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillStyle = 'rgba(8, 14, 16, 0.88)';
        ctx.fillText('433', colCenterX, crestCenterY - subSz * 0.55, vsSize - 6);
        ctx.font = `900 ${subSz}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillStyle = 'rgba(8, 14, 16, 0.82)';
        ctx.fillText('SCORES', colCenterX, crestCenterY + numSz * 0.42, vsSize - 6);
      } else {
        ctx.font = `italic 900 ${
          rawBrand
            ? Math.max(6.5, Math.round(vsSize * 0.22))
            : Math.max(9, Math.round(vsSize * 0.34))
        }px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillStyle = rawBrand
          ? 'rgba(14, 18, 22, 0.75)'
          : 'rgba(195, 244, 255, 0.65)';
        ctx.fillText(
          rawBrand ? rawBrand.slice(0, 6).toUpperCase() : 'VS',
          colCenterX,
          crestCenterY + 0.5,
          vsSize - 6
        );
      }
      ctx.restore();

      curY += flagSize + gap;

      // Team Names directly under each circle
      const nameCenterY = curY + namesH / 2;
      const nameHalfGap = (isSquare ? 14 : 20) / 2;
      const awayNameX = colCenterX - nameHalfGap - teamColW / 2;
      const homeNameX = colCenterX + nameHalfGap + teamColW / 2;

      ctx.save();
      ctx.direction = 'rtl';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.font = `900 ${getDynamicTeamFont(m.awayTeam)}px "Cairo", sans-serif`;
      ctx.fillText(m.awayTeam, awayNameX, nameCenterY, teamColW);
      ctx.font = `900 ${getDynamicTeamFont(m.homeTeam)}px "Cairo", sans-serif`;
      ctx.fillText(m.homeTeam, homeNameX, nameCenterY, teamColW);
      ctx.restore();

      curY += namesH + gap;

      // Golden-Yellow Kickoff Time or Score
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `900 ${timeFontSize}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillStyle = timeGoldColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.7)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
      ctx.fillText(centerTimeText, colCenterX, curY + timeH / 2 + 1, stageW - 20);
      ctx.restore();

      curY += timeH + gap;

      // Deep Plum-Purple Gradient Date Bar
      if (dateLabel) {
        const dpX = colCenterX - datePillW / 2;
        const dpY = curY;
        ctx.save();
        const dpGrad = ctx.createLinearGradient(dpX, dpY, dpX + datePillW, dpY);
        dpGrad.addColorStop(0, 'rgba(32, 4, 42, 0.32)');
        dpGrad.addColorStop(0.5, 'rgba(88, 10, 88, 0.94)');
        dpGrad.addColorStop(1, 'rgba(32, 4, 42, 0.32)');
        drawRoundedRect(ctx, dpX, dpY, datePillW, datePillH, 3);
        ctx.fillStyle = dpGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(200, 60, 210, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(dpX, dpY + 0.5);
        ctx.lineTo(dpX + datePillW, dpY + 0.5);
        ctx.moveTo(dpX, dpY + datePillH - 0.5);
        ctx.lineTo(dpX + datePillW, dpY + datePillH - 0.5);
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.font = `800 ${dateFontSize}px "Cairo", sans-serif`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dateLabel, colCenterX, dpY + datePillH / 2 + 0.5, datePillW - 18);
        ctx.restore();
        curY += datePillH + gap;
      }

      // Stadium Icon + Venue Name below date bar (when available)
      if (venueLabel) {
        const vY = curY + venueGapAdjust;
        const vCenterY = vY + venueH / 2;
        const venueIconGap = 5;
        const venueMaxTextW = Math.max(
          40,
          datePillW + 18 - venueIconSize - venueIconGap
        );

        ctx.save();
        ctx.direction = isFr ? 'ltr' : 'rtl';
        ctx.font = `700 ${effectiveVenueFontSize}px "Cairo", sans-serif`;
        const measuredTextW = Math.min(
          venueMaxTextW,
          ctx.measureText(venueLabel).width
        );
        const groupW = measuredTextW + venueIconGap + venueIconSize;
        const groupLeftX = colCenterX - groupW / 2;
        const iconCenterX = isFr
          ? groupLeftX + venueIconSize / 2
          : groupLeftX + measuredTextW + venueIconGap + venueIconSize / 2;
        const textCenterX = isFr
          ? groupLeftX + venueIconSize + venueIconGap + measuredTextW / 2
          : groupLeftX + measuredTextW / 2;

        ctx.fillStyle = 'rgba(218, 240, 255, 0.94)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,0.7)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        ctx.fillText(venueLabel, textCenterX, vCenterY, venueMaxTextW);
        ctx.restore();

        // Miniature broadcast stadium emblem
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.translate(
          iconCenterX - venueIconSize / 2,
          vCenterY - venueIconSize / 2
        );
        const sScale = venueIconSize / 28;
        ctx.scale(sScale, sScale);
        // Floodlight masts
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(6, 6);
        ctx.lineTo(7.5, 10.5);
        ctx.moveTo(22, 6);
        ctx.lineTo(20.5, 10.5);
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        for (const [lx, ly, lr] of [
          [6, 5.5, 1.4],
          [22, 5.5, 1.4],
          [14, 4.2, 1.1],
        ]) {
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
          ctx.fill();
        }
        // Stadium outer shell
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.ellipse(14, 17.5, 11.5, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        // Upper bowl rim
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(14, 13.5, 11.5, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Inner dark stands
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.ellipse(14, 14, 9, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Emerald green pitch
        ctx.fillStyle = '#16A34A';
        ctx.beginPath();
        ctx.ellipse(14, 14.6, 7, 2.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#86EFAC';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(14, 12);
        ctx.lineTo(14, 17.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(14, 14.6, 1.1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Per-Player TV Channel Logo + Commentator Badge underneath each player (optional)
      const cyanBroadcaster = isChannelBadgeEnabled(config)
        ? (m.broadcaster || '').trim()
        : '';
      const cyanCommentator = isCommentatorBadgeEnabled(config)
        ? (m.commentatorName || '').trim()
        : '';
      if (cyanBroadcaster || cyanCommentator) {
        const badgePlayerW = Math.round(
          Math.min(logicalW * 0.48, Math.max(165, bandH * 0.92))
        );
        const badgeMaxW = Math.min(184, Math.max(132, badgePlayerW - 14));
        const rawCenterX =
          config.contentAlign === 'right'
            ? badgePlayerW / 2
            : logicalW - badgePlayerW / 2;
        const badgeCenterX = Math.max(
          badgeMaxW / 2 + 8,
          Math.min(logicalW - badgeMaxW / 2 - 8, rawCenterX)
        );
        const badgeBottomOffset =
          isLast && effectiveBarBrand
            ? 20
            : isLast
            ? isStory
              ? 12
              : 7
            : 6;
        drawPerPlayerBroadcastBadgeCanvas(
          ctx,
          cyanBroadcaster,
          cyanBroadcaster ? m.channelNumber : '',
          cyanCommentator,
          badgeCenterX,
          panelBottomY - badgeBottomOffset,
          badgeMaxW,
          n >= 3 || isSquare
        );
      }

      ctx.restore(); // end panel clip

      // Slim Glowing Cyan Horizontal Divider Bar between panels
      if (!isLast) {
        ctx.save();
        ctx.shadowColor = cyanBarColor;
        ctx.shadowBlur = 10;
        ctx.fillStyle = cyanBarColor;
        ctx.fillRect(0, panelBottomY, logicalW, dividerH);
        ctx.restore();

        if (effectiveBarBrand) {
          ctx.save();
          ctx.direction = 'ltr';
          ctx.font = `italic 900 ${Math.max(5.5, dividerH - 1.5)}px "Barlow Condensed", "Cairo", sans-serif`;
          ctx.fillStyle = '#04101A';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(
            effectiveBarBrand.toUpperCase(),
            logicalW / 2,
            panelBottomY + dividerH / 2 + 0.3,
            logicalW - 40
          );
          ctx.restore();
        }
      }
    }

    // 3. Top Plum-Purple Tournament Ribbon + Corner Badge (drawn above top panel)
    const ribbonLeft = hasCornerBadge ? 58 : 34;
    const ribbonRight = hasTopRightBadge ? 62 : 34;
    const ribbonW = logicalW - ribbonLeft - ribbonRight;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    const ribGrad = ctx.createLinearGradient(ribbonLeft, 0, ribbonLeft + ribbonW, 0);
    ribGrad.addColorStop(0, 'rgba(28, 4, 38, 0.06)');
    ribGrad.addColorStop(0.28, 'rgba(74, 10, 80, 0.9)');
    ribGrad.addColorStop(0.86, 'rgba(96, 14, 102, 0.96)');
    ribGrad.addColorStop(1, 'rgba(84, 12, 92, 0.88)');
    drawRoundedRect(ctx, ribbonLeft, topHeaderY, ribbonW, topHeaderH, 4);
    ctx.fillStyle = ribGrad;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.direction = 'rtl';
    const headerFontSz =
      headerTitle.length > 36 ? 14 : headerTitle.length > 26 ? 15.5 : 17.5;
    ctx.font = `900 ${headerFontSz}px "Cairo", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.fillText(
      headerTitle,
      ribbonLeft + ribbonW / 2,
      topHeaderY + topHeaderH / 2 + 0.5,
      ribbonW - 24
    );
    ctx.restore();

    // Top-right competition crest or lime brand badge
    const badgeCx = logicalW - 14 - topBadgeSize / 2;
    const badgeCy = topHeaderY + topHeaderH / 2;
    const badgeR = topBadgeSize / 2;
    if (topLeagueImg && topLeagueImg.width && topLeagueImg.height) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
      ctx.restore();

      const innerSz = topBadgeSize - 8;
      const s = Math.min(innerSz / topLeagueImg.width, innerSz / topLeagueImg.height);
      const dw = topLeagueImg.width * s;
      const dh = topLeagueImg.height * s;
      ctx.save();
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR - 1.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(topLeagueImg, badgeCx - dw / 2, badgeCy - dh / 2, dw, dh);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR - 0.75, 0, Math.PI * 2);
      ctx.strokeStyle = cyanBarColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else if (rawBrand) {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, badgeR, 0, Math.PI * 2);
      ctx.fillStyle = limeBadgeBg;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `italic 900 ${rawBrand.length > 6 ? 7.5 : 9.5}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillStyle = '#07090C';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rawBrand.slice(0, 10).toUpperCase(), badgeCx, badgeCy + 0.5, topBadgeSize - 6);
      ctx.restore();
    }

    // 4. Bottom Centered Italic Brand Footer
    if (effectiveBarBrand) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `italic 900 11px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillText(
        effectiveBarBrand.toUpperCase(),
        logicalW / 2,
        logicalH - (isStory ? 18 : 11),
        logicalW - 40
      );
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for gold-vs-matchcard (Black + Gold Frame + Navy Crest Cards + White/Red Split Pill)
  if (config.template === 'gold-vs-matchcard') {
    const heroMatch = config.matches[0];
    const goldAccent = config.accentColorOverride || '#F5B800';
    const crimsonBg = '#530206';
    const cardNavyBg = '#030833';
    const cardBlueBorder = '#1A3CF2';
    const redTimeBg = '#ED0000';
    const limeBrandBg = '#DDF916';
    const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
    const frameInset = isStory ? 18 : isSquare ? 15 : 16;
    const isFr = config.lang === 'fr';
    const hasScore =
      heroMatch &&
      typeof heroMatch.homeScore === 'number' &&
      typeof heroMatch.awayScore === 'number';

    if (!isTransparent) {
      if (isDefaultColor) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, logicalW, logicalH);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.5, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.1;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.showWatermark && config.brandName.trim()) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.025;
      ctx.fillStyle = textMain;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(config.brandName.trim(), 0, 0);
      ctx.restore();
    }

    // Crisp Golden-Yellow Outer Rounded Frame
    ctx.save();
    drawRoundedRect(
      ctx,
      frameInset,
      frameInset,
      logicalW - frameInset * 2,
      logicalH - frameInset * 2,
      10
    );
    ctx.strokeStyle = goldAccent;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    const gAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      frameInset + 4
    );
    if (gAlign.scale !== 1) {
      ctx.save();
      ctx.translate(gAlign.tx, gAlign.ty);
      ctx.scale(gAlign.scale, gAlign.scale);
    }

    const rawTourney = (
      config.tournamentTitle ||
      heroMatch?.leagueName ||
      (isFr ? 'BOTOLA PRO INWI' : 'البطولة الوطنية الاحترافية إنوي')
    ).trim();
    const rawRound = (
      heroMatch?.roundLabel ||
      config.roundHeading ||
      ''
    ).trim();

    let formattedDate = toLatinDigits((config.dateHeading || '').trim());
    if (!formattedDate && heroMatch?.kickoffIso) {
      const dt = new Date(heroMatch.kickoffIso);
      if (!Number.isNaN(dt.getTime())) {
        try {
          formattedDate = toLatinDigits(
            new Intl.DateTimeFormat(isFr ? 'fr-FR' : 'ar-MA', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            }).format(dt)
          );
        } catch {
          formattedDate = '';
        }
      }
    }

    const homeDisplayName = heroMatch
      ? formatPosterTeamName(heroMatch.homeTeam) || heroMatch.homeTeam
      : isFr
      ? 'Équipe Dom.'
      : 'الفريق المستضيف';
    const awayDisplayName = heroMatch
      ? formatPosterTeamName(heroMatch.awayTeam) || heroMatch.awayTeam
      : isFr
      ? 'Équipe Ext.'
      : 'الفريق الضيف';

    const mainTimeOrScore = heroMatch
      ? hasScore
        ? `${heroMatch.homeScore} - ${heroMatch.awayScore}`
        : toLatinDigits(heroMatch.kickoffTime || '18:00')
      : '18:00';

    const venueLabel = formatVenueArabic(heroMatch?.venue, config.lang) || '';
    const brandLabel = (config.brandName || config.socialHandle || '').trim();
    const brandParts = brandLabel
      ? brandLabel.split(/[-_\s]+/).filter(Boolean)
      : [];
    const leagueLogoUrl = config.leagueLogo || heroMatch?.leagueLogo || '';

    const headerCenterY = isStory ? 126 : isSquare ? 61 : 76;
    const roundCenterY = isStory ? 212 : isSquare ? 114 : 144;
    const cardsCenterY = isStory ? 424 : isSquare ? 248 : 304;
    const dateCenterY = isStory ? 590 : isSquare ? 358 : 432;
    const pillCenterY = isStory ? 676 : isSquare ? 414 : 500;
    const venueCenterY = isStory ? 758 : isSquare ? 468 : 566;
    const footerCenterY = isStory ? 868 : isSquare ? 504 : 622;

    const cardSize = isStory ? 168 : isSquare ? 156 : 162;
    const leftCardX = isStory ? 52 : isSquare ? 56 : 54;
    const rightCardX = logicalW - leftCardX - cardSize;
    const vsSize = isStory ? 84 : isSquare ? 78 : 82;

    const whiteBarW = logicalW - (frameInset + 48) * 2;
    const whiteBarH = isStory ? 62 : isSquare ? 56 : 58;
    const redBoxW = isStory ? 116 : 108;
    const redBoxH = isStory ? 70 : isSquare ? 62 : 66;
    const sideTextW = (whiteBarW - redBoxW) / 2;

    const fitTeamFont = (name: string) => {
      const len = name.length;
      if (len >= 20) return 13.5;
      if (len >= 16) return 15;
      if (len >= 13) return 17;
      return isStory ? 20 : 18.5;
    };

    const [homeImg, awayImg, leagueImg] = await Promise.all([
      heroMatch?.homeCustomLogo
        ? loadImage(heroMatch.homeCustomLogo)
        : Promise.resolve(null),
      heroMatch?.awayCustomLogo
        ? loadImage(heroMatch.awayCustomLogo)
        : Promise.resolve(null),
      leagueLogoUrl ? loadImage(leagueLogoUrl) : Promise.resolve(null),
    ]);

    // 1. Top-Left Lime Brand Circle (if brandLabel entered)
    if (brandLabel) {
      const cx = frameInset + 20 + 23;
      const cy = headerCenterY;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = limeBrandBg;
      ctx.fill();
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.direction = 'ltr';
      if (brandParts.length >= 2) {
        const topF = brandParts[0].length <= 4 ? 14 : 11;
        ctx.font = `italic 900 ${topF}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText(brandParts[0], cx, cy - 4, 36);
        ctx.font = '900 7.5px "Cairo", "Barlow Condensed", sans-serif';
        ctx.fillText(brandParts.slice(1).join(' ').toUpperCase(), cx, cy + 7.5, 36);
      } else {
        const singleF = brandLabel.length <= 4 ? 13 : 9.5;
        ctx.font = `900 ${singleF}px "Cairo", "Barlow Condensed", sans-serif`;
        ctx.fillText(brandLabel, cx, cy + 0.5, 36);
      }
      ctx.restore();
    }

    // 2. Center Deep Crimson Tournament Pill
    const tourneyFont =
      rawTourney.length > 30
        ? 16
        : rawTourney.length > 24
        ? 18
        : isStory
        ? 22
        : 20;
    ctx.save();
    ctx.direction = /[\u0600-\u06FF]/.test(rawTourney) ? 'rtl' : 'ltr';
    ctx.font = `900 ${tourneyFont}px "Cairo", sans-serif`;
    const measuredT = ctx.measureText(rawTourney).width;
    const pillW = Math.min(336, Math.max(150, measuredT + 34));
    const pillH = 40;
    drawRoundedRect(
      ctx,
      logicalW / 2 - pillW / 2,
      headerCenterY - pillH / 2,
      pillW,
      pillH,
      10
    );
    ctx.fillStyle = crimsonBg;
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rawTourney, logicalW / 2, headerCenterY + 1, pillW - 18);
    ctx.restore();

    // 3. Top-Right Competition / League Logo
    if (leagueImg && leagueImg.width && leagueImg.height) {
      const lSize = Math.min(54, Math.max(32, Math.round(44 * logoScale)));
      const sc = Math.min(lSize / leagueImg.width, lSize / leagueImg.height);
      const dw = leagueImg.width * sc;
      const dh = leagueImg.height * sc;
      const lcx = logicalW - frameInset - 20 - 23;
      ctx.drawImage(leagueImg, lcx - dw / 2, headerCenterY - dh / 2, dw, dh);
    }

    // 4. Round Heading
    if (rawRound) {
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(rawRound) ? 'rtl' : 'ltr';
      ctx.font = `800 ${isStory ? 28 : isSquare ? 24 : 26}px "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rawRound, logicalW / 2, roundCenterY, logicalW - frameInset * 2 - 36);
      ctx.restore();
    }

    // 5. Center Midnight Navy Crest Cards (Away on Left, Home on Right) + Golden Circular Lightning VS
    if (heroMatch) {
      const drawNavyCard = (
        x: number,
        y: number,
        img: HTMLImageElement | null,
        customUrl: string | undefined,
        flag: MatchItem['homeFlag']
      ) => {
        ctx.save();
        drawRoundedRect(ctx, x, y, cardSize, cardSize, 15);
        ctx.fillStyle = cardNavyBg;
        ctx.fill();
        ctx.strokeStyle = cardBlueBorder;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        const cx = x + cardSize / 2;
        const cy = y + cardSize / 2;
        const innerClubPx = Math.min(
          cardSize - 10,
          Math.max(76, Math.round(cardSize * 0.85 * logoScale))
        );
        const innerFlagPx = Math.min(
          cardSize - 18,
          Math.max(70, Math.round(cardSize * 0.76 * logoScale))
        );

        if (img && customUrl && !isCircularFlagUrl(customUrl)) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 4;
          const sc = Math.min(innerClubPx / img.width, innerClubPx / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          ctx.restore();
        } else {
          const r = innerFlagPx / 2;
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
          ctx.shadowBlur = 12;
          ctx.shadowOffsetY = 4;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          if (img) {
            const sc = Math.max((r * 2) / img.width, (r * 2) / img.height);
            const dw = img.width * sc;
            const dh = img.height * sc;
            ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          } else {
            drawFlagOnCanvas(ctx, flag, cx, cy, r);
          }
          ctx.restore();
        }
      };

      const cardTopY = cardsCenterY - cardSize / 2;
      drawNavyCard(leftCardX, cardTopY, awayImg, heroMatch.awayCustomLogo, heroMatch.awayFlag);
      drawNavyCard(rightCardX, cardTopY, homeImg, heroMatch.homeCustomLogo, heroMatch.homeFlag);

      // Center Golden Circular Lightning VS Emblem (100x100 scaled to vsSize)
      ctx.save();
      ctx.translate(logicalW / 2 - vsSize / 2, cardsCenterY - vsSize / 2);
      ctx.scale(vsSize / 100, vsSize / 100);
      ctx.strokeStyle = goldAccent;
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      // Upper-Left arc (141deg -> -51deg clockwise)
      ctx.beginPath();
      ctx.arc(50, 50, 39, (141 * Math.PI) / 180, (309 * Math.PI) / 180, false);
      ctx.stroke();
      // Lower-Right arc (-39deg -> 129deg clockwise)
      ctx.beginPath();
      ctx.arc(50, 50, 39, (-39 * Math.PI) / 180, (129 * Math.PI) / 180, false);
      ctx.stroke();
      // Diagonal Lightning Bolt
      ctx.fillStyle = goldAccent;
      ctx.beginPath();
      ctx.moveTo(85, 12);
      ctx.lineTo(43, 53);
      ctx.lineTo(53, 53);
      ctx.lineTo(16, 90);
      ctx.lineTo(59, 46);
      ctx.lineTo(49, 46);
      ctx.closePath();
      ctx.fill();
      // V & S
      ctx.direction = 'ltr';
      ctx.font = 'italic 900 36px "Barlow Condensed", "Cairo", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('V', 37, 47);
      ctx.fillText('S', 63, 76);
      ctx.restore();
    }

    // 6. Match Date Line
    if (formattedDate) {
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(formattedDate) ? 'rtl' : 'ltr';
      ctx.font = `800 ${isStory ? 24 : isSquare ? 21 : 22}px "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formattedDate, logicalW / 2, dateCenterY, logicalW - frameInset * 2 - 36);
      ctx.restore();
    }

    // 7. White Capsule + Overlapping Center Red Kickoff/Score Box
    const barX = (logicalW - whiteBarW) / 2;
    const barY = pillCenterY - whiteBarH / 2;
    ctx.save();
    drawRoundedRect(ctx, barX, barY, whiteBarW, whiteBarH, 15);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.restore();

    // Left White Text: Away Team
    ctx.save();
    ctx.direction = /[\u0600-\u06FF]/.test(awayDisplayName) ? 'rtl' : 'ltr';
    ctx.font = `900 ${fitTeamFont(awayDisplayName)}px "Cairo", sans-serif`;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(awayDisplayName, barX + sideTextW / 2, pillCenterY + 1, sideTextW - 14);
    ctx.restore();

    // Right White Text: Home Team
    ctx.save();
    ctx.direction = /[\u0600-\u06FF]/.test(homeDisplayName) ? 'rtl' : 'ltr';
    ctx.font = `900 ${fitTeamFont(homeDisplayName)}px "Cairo", sans-serif`;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      homeDisplayName,
      barX + sideTextW + redBoxW + sideTextW / 2,
      pillCenterY + 1,
      sideTextW - 14
    );
    ctx.restore();

    // Center Red Box
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    drawRoundedRect(
      ctx,
      logicalW / 2 - redBoxW / 2,
      pillCenterY - redBoxH / 2,
      redBoxW,
      redBoxH,
      13
    );
    ctx.fillStyle = redTimeBg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = `900 ${hasScore ? (isStory ? 32 : 29) : isStory ? 37 : 34}px "Barlow Condensed", "Cairo", sans-serif`;
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mainTimeOrScore, logicalW / 2, pillCenterY + 2, redBoxW - 10);
    ctx.restore();

    // 8. Stadium / Venue Line
    if (venueLabel) {
      ctx.save();
      ctx.direction = /[\u0600-\u06FF]/.test(venueLabel) ? 'rtl' : 'ltr';
      ctx.font = `700 ${isStory ? 21 : isSquare ? 18 : 19}px "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(venueLabel, logicalW / 2, venueCenterY, logicalW - frameInset * 2 - 36);
      ctx.restore();
    }

    // 9. Footer Italic Brand Wordmark
    if (brandLabel) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `italic 900 ${isStory ? 22 : isSquare ? 19 : 20}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandLabel, logicalW / 2, footerCenterY, logicalW - frameInset * 2 - 36);
      ctx.restore();
    }

    if (gAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for neon-matchday-frame
  if (config.template === 'neon-matchday-frame') {
    const heroMatch = config.matches[0];
    const neonAccent = config.accentColorOverride || '#B5FF00';
    const goldYellow = '#F5C400';
    const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
    const frameInset = 21;

    if (!isTransparent) {
      if (isDefaultColor) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, logicalW, logicalH);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.5, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.1;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.showWatermark && config.brandName.trim()) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.025;
      ctx.fillStyle = textMain;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(config.brandName.trim(), 0, 0);
      ctx.restore();
    }

    // Glowing Neon Lime-Green Outer Rounded Border Frame
    const frameX = frameInset;
    const frameY = frameInset;
    const frameW = logicalW - frameInset * 2;
    const frameH = logicalH - frameInset * 2;

    ctx.save();
    drawRoundedRect(ctx, frameX, frameY, frameW, frameH, 10);
    ctx.strokeStyle = neonAccent;
    ctx.lineWidth = 2.6;
    ctx.shadowColor = neonAccent;
    ctx.shadowBlur = 14;
    ctx.stroke();
    ctx.shadowBlur = 5;
    ctx.stroke();
    ctx.restore();

    const nAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      frameInset + 4
    );
    if (nAlign.scale !== 1) {
      ctx.save();
      ctx.translate(nAlign.tx, nAlign.ty);
      ctx.scale(nAlign.scale, nAlign.scale);
    }

    // Header Yellow Banner
    const rawTourney = (
      config.tournamentTitle ||
      heroMatch?.leagueName ||
      (config.lang === 'fr' ? 'LIGA' : 'الدوري الإسباني')
    ).trim();
    const rawRound = (heroMatch?.roundLabel || config.roundHeading || '').trim();
    const headerBannerText =
      rawRound && !rawTourney.includes(rawRound)
        ? `${rawTourney} - ${rawRound}`
        : rawTourney;

    const bannerTopY = frameInset + (isStory ? 64 : isSquare ? 22 : 38);
    const bannerFontSize = isStory ? 28 : isSquare ? 25 : 27;
    const bannerPadX = isStory ? 22 : 18;
    const bannerH = isStory ? 48 : isSquare ? 42 : 44;

    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `900 ${bannerFontSize}px "Cairo", sans-serif`;
    const measuredBannerW = ctx.measureText(headerBannerText).width;
    const maxBannerW = frameW - 36;
    const bannerW = Math.min(maxBannerW, measuredBannerW + bannerPadX * 2);
    const bannerX = (logicalW - bannerW) / 2;

    drawRoundedRect(ctx, bannerX, bannerTopY, bannerW, bannerH, 5);
    ctx.fillStyle = goldYellow;
    ctx.fill();

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      headerBannerText,
      logicalW / 2,
      bannerTopY + bannerH / 2 + 1,
      bannerW - 18
    );
    ctx.restore();

    // Sub-heading ("اليوم")
    const rawKicker = (config.kickerTitle || '').trim();
    const dayHeading =
      !rawKicker ||
      rawKicker === 'مباريات اليوم' ||
      rawKicker === 'مباراة اليوم' ||
      rawKicker === 'Match du jour' ||
      rawKicker === 'Matchs du jour'
        ? config.lang === 'fr'
          ? 'AUJOURD’HUI'
          : 'اليوم'
        : rawKicker;

    const dayFontSize = isStory ? 34 : isSquare ? 27 : 30;
    const dayY = bannerTopY + bannerH + (isStory ? 52 : isSquare ? 34 : 44);
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `700 ${dayFontSize}px "Cairo", sans-serif`;
    ctx.fillStyle = textMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dayHeading, logicalW / 2, dayY, frameW - 40);
    ctx.restore();

    if (heroMatch) {
      const hasScore =
        typeof heroMatch.homeScore === 'number' &&
        typeof heroMatch.awayScore === 'number';

      const crestSize = Math.min(
        168,
        Math.max(82, Math.round((isSquare ? 132 : isStory ? 144 : 138) * logoScale))
      );
      const leagueSize = Math.min(
        116,
        Math.max(54, Math.round((isSquare ? 82 : isStory ? 94 : 88) * logoScale))
      );

      const crestsCenterY = isStory
        ? logicalH * 0.455
        : isSquare
        ? logicalH * 0.465
        : logicalH * 0.46;
      const leftTeamX = logicalW * 0.255;
      const rightTeamX = logicalW * 0.745;

      const [homeImg, awayImg, leagueImg] = await Promise.all([
        heroMatch.homeCustomLogo ? loadImage(heroMatch.homeCustomLogo) : Promise.resolve(null),
        heroMatch.awayCustomLogo ? loadImage(heroMatch.awayCustomLogo) : Promise.resolve(null),
        config.leagueLogo || heroMatch.leagueLogo
          ? loadImage(config.leagueLogo || heroMatch.leagueLogo || '')
          : Promise.resolve(null),
      ]);

      const drawMatchCrest = (
        img: HTMLImageElement | null,
        customUrl: string | undefined,
        flag: MatchItem['homeFlag'],
        cx: number,
        cy: number
      ) => {
        if (img && customUrl && !isCircularFlagUrl(customUrl)) {
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 6;
          const s = Math.min(crestSize / img.width, crestSize / img.height);
          const dw = img.width * s;
          const dh = img.height * s;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          ctx.restore();
        } else {
          const r = (crestSize * 0.88) / 2;
          ctx.save();
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 6;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          if (img) {
            const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
            const dw = img.width * s;
            const dh = img.height * s;
            ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          } else {
            drawFlagOnCanvas(ctx, flag, cx, cy, r);
          }
          ctx.restore();
        }
      };

      drawMatchCrest(
        homeImg,
        heroMatch.homeCustomLogo,
        heroMatch.homeFlag,
        leftTeamX,
        crestsCenterY
      );
      drawMatchCrest(
        awayImg,
        heroMatch.awayCustomLogo,
        heroMatch.awayFlag,
        rightTeamX,
        crestsCenterY
      );

      // Center Competition Logo
      if (leagueImg) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        const s = Math.min(
          leagueSize / leagueImg.width,
          leagueSize / leagueImg.height
        );
        const dw = leagueImg.width * s;
        const dh = leagueImg.height * s;
        ctx.drawImage(
          leagueImg,
          logicalW / 2 - dw / 2,
          crestsCenterY - dh / 2,
          dw,
          dh
        );
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = goldYellow;
        ctx.font = `900 ${isStory ? 28 : 24}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          config.leagueBadgeText.trim() || 'VS',
          logicalW / 2,
          crestsCenterY
        );
        ctx.restore();
      }

      // Team Names underneath crests
      const nameY = crestsCenterY + crestSize / 2 + (isStory ? 28 : 22);
      const nameFontSize = isStory ? 24 : isSquare ? 20 : 22;
      ctx.save();
      ctx.direction = 'rtl';
      ctx.font = `700 ${nameFontSize}px "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(formatPosterTeamName(heroMatch.homeTeam), leftTeamX, nameY, 175);
      ctx.fillText(formatPosterTeamName(heroMatch.awayTeam), rightTeamX, nameY, 175);
      ctx.restore();

      // Golden Kickoff Time / Score + White Timezone
      const mainTimeOrScore = hasScore
        ? `${heroMatch.homeScore} - ${heroMatch.awayScore}`
        : toLatinDigits(heroMatch.kickoffTime || '15:15');
      const activeTzPreset =
        config.timezoneId && config.timezoneId !== 'local'
          ? getTimezonePreset(config.timezoneId)
          : null;
      const defaultNeonTzLabel = activeTzPreset
        ? config.lang === 'fr'
          ? activeTzPreset.posterLabelFr
          : activeTzPreset.posterLabelAr
        : config.lang === 'fr'
        ? 'GMT'
        : 'غرينتش';
      const subTimeLabel = hasScore
        ? (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') || (config.lang === 'fr' ? 'SCORE FINAL' : 'نهاية المباراة')
        : config.timezoneNote?.trim() || defaultNeonTzLabel;

      const timeY = nameY + (isStory ? 76 : isSquare ? 42 : 60);
      const timeFontSize = isStory ? 52 : isSquare ? 40 : 44;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `900 ${timeFontSize}px "Cairo", "Barlow Condensed", sans-serif`;
      ctx.fillStyle = goldYellow;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mainTimeOrScore, logicalW / 2, timeY);
      ctx.restore();

      const tzY = timeY + (isStory ? 42 : isSquare ? 34 : 38);
      const tzFontSize = isStory ? 26 : isSquare ? 21 : 23;
      ctx.save();
      ctx.direction = 'rtl';
      ctx.font = `700 ${tzFontSize}px "Cairo", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(subTimeLabel, logicalW / 2, tzY);
      ctx.restore();
    }

    // Bottom 3-Column Footer inside neon frame
    const footerY =
      logicalH - frameInset - (isStory ? 38 : isSquare ? 24 : 30);
    const leftEdgeX = frameInset + 20;
    const rightEdgeX = logicalW - frameInset - 20;

    // Left: Sporty Italic Brand Handle
    const brandLabel = (config.socialHandle || config.brandName || '').trim();
    if (brandLabel) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `italic 900 ${isStory ? 18 : 16}px "Barlow Condensed", sans-serif`;
      ctx.fillStyle = textMain;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(brandLabel, leftEdgeX, footerY, 130);
      ctx.restore();
    }

    // Center: Stadium Icon (to the right of Arabic text) + Bold Arabic Stadium Name
    const venueLabel =
      formatVenueArabic(heroMatch?.venue, config.lang) ||
      (config.lang === 'fr' ? 'Stade du match' : 'اسم ملعب المباراة');
    const venueFontSize = isStory ? 18 : 15.5;
    const iconSize = isStory ? 24 : 21;
    const iconGap = 6;

    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `900 ${venueFontSize}px "Cairo", sans-serif`;
    const venueTextW = Math.min(195, ctx.measureText(venueLabel).width);
    const groupW = venueTextW + iconGap + iconSize;
    const groupLeftX = logicalW / 2 - groupW / 2;
    const textCenterX = groupLeftX + venueTextW / 2;
    const iconCenterX = groupLeftX + venueTextW + iconGap + iconSize / 2;

    ctx.fillStyle = textMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(venueLabel, textCenterX, footerY + 1, 195);
    ctx.restore();

    // Draw miniature broadcast stadium emblem at (iconCenterX, footerY)
    ctx.save();
    ctx.translate(iconCenterX - iconSize / 2, footerY - iconSize / 2);
    const sScale = iconSize / 28;
    ctx.scale(sScale, sScale);
    // Floodlight masts
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(6, 6);
    ctx.lineTo(7.5, 10.5);
    ctx.moveTo(22, 6);
    ctx.lineTo(20.5, 10.5);
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    for (const [lx, ly, lr] of [
      [6, 5.5, 1.4],
      [22, 5.5, 1.4],
      [14, 4.2, 1.1],
    ]) {
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Stadium outer shell
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.ellipse(14, 17.5, 11.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Upper bowl rim
    ctx.fillStyle = '#94A3B8';
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(14, 13.5, 11.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Inner dark stands
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(14, 14, 9, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
    // Emerald green pitch
    ctx.fillStyle = '#16A34A';
    ctx.beginPath();
    ctx.ellipse(14, 14.6, 7, 2.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#86EFAC';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(14, 12);
    ctx.lineTo(14, 17.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(14, 14.6, 1.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Right: Neon Lime-Green Broadcaster Channel
    const channelLabel = heroMatch
      ? [
          heroMatch.broadcaster?.trim() || 'beIN SPORTS',
          heroMatch.channelNumber?.trim() || '',
        ]
          .filter(Boolean)
          .join(' ')
      : 'beIN SPORTS 1';
    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = `900 ${isStory ? 18 : 15.5}px "Cairo", "Inter", sans-serif`;
    ctx.fillStyle = neonAccent;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(channelLabel, rightEdgeX, footerY, 145);
    ctx.restore();

    if (nAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for matchday-hero
  if (config.template === 'matchday-hero') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.48, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      if (!isDefaultColor) {
        const radGlow = ctx.createRadialGradient(
          logicalW * 0.35,
          logicalH * 0.3,
          10,
          logicalW * 0.35,
          logicalH * 0.3,
          logicalW * 0.6
        );
        radGlow.addColorStop(0, glowColor);
        radGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = radGlow;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.15;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.showWatermark && config.brandName.trim()) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.025;
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(config.brandName.trim(), 0, 0);
      ctx.restore();
    }

    const topBarH = isStory ? 76 : 66;
    const footerBarH = isStory ? 84 : 68;

    // Top Themeable Header Bar
    ctx.fillStyle = heroBarBg;
    ctx.fillRect(0, 0, logicalW, topBarH);
    ctx.strokeStyle = heroBarBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, topBarH);
    ctx.lineTo(logicalW, topBarH);
    ctx.stroke();

    // Top Right (RTL start): Large High-Contrast League Logo
    const lBoxSize = Math.min(topBarH - 6, Math.round(52 * logoScale));
    const lBoxX = logicalW - 16 - lBoxSize;
    const lBoxY = (topBarH - lBoxSize) / 2;
    const leagueLogoImg = config.leagueLogo ? await loadImage(config.leagueLogo) : null;
    if (leagueLogoImg) {
      const padLogo = Math.min(topBarH - 8, Math.round(50 * logoScale));
      const s = Math.min(padLogo / leagueLogoImg.width, padLogo / leagueLogoImg.height);
      const dw = leagueLogoImg.width * s;
      const dh = leagueLogoImg.height * s;
      ctx.drawImage(
        leagueLogoImg,
        lBoxX + (lBoxSize - dw) / 2,
        lBoxY + (lBoxSize - dh) / 2,
        dw,
        dh
      );
    } else if (config.leagueBadgeText.trim()) {
      ctx.fillStyle = heroBarTitleColor;
      ctx.font = '800 12px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        config.leagueBadgeText.trim(),
        lBoxX + lBoxSize / 2,
        lBoxY + lBoxSize / 2 + 1
      );
    }

    // Top Center: Bold Tournament Title
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = heroBarTitleColor;
    ctx.font = `900 ${isStory ? 26 : 25}px "Cairo", sans-serif`;
    ctx.fillText(config.tournamentTitle, logicalW / 2, topBarH / 2, logicalW - 144);
    ctx.restore();

    const heroMatch = config.matches[0];
    if (heroMatch) {
      const stageTop = topBarH;
      const stageBottom = logicalH - footerBarH;
      const stageH = stageBottom - stageTop;

      const pUrl =
        heroMatch.portraitSource === 'custom' && heroMatch.customPortraitUrl
          ? heroMatch.customPortraitUrl
          : heroMatch.awayPlayerUrl || heroMatch.homePlayerUrl || '';
      const pImg = pUrl ? await loadImage(pUrl) : null;
      const hasPortrait = Boolean(pImg);
      const portraitW = isStory ? 236 : 230;
      const infoW = logicalW - portraitW;
      const infoLeftX = resolveSplitContentLeft(config.contentAlign, logicalW, infoW, 0);

      if (hasPortrait && pImg) {
        const portraitX = config.contentAlign === 'right' ? 0 : logicalW - portraitW;
        ctx.save();
        if (config.portraitStyle === 'framed') {
          drawRoundedRect(
            ctx,
            portraitX + 12,
            stageTop + 12,
            portraitW - 24,
            stageH - 24,
            16
          );
          ctx.fillStyle = 'rgba(255,255,255,0.04)';
          ctx.fill();
          ctx.strokeStyle = palette.flagRing;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.clip();
          const boxW = portraitW - 24;
          const boxH = stageH - 24;
          const s = Math.max(boxW / pImg.width, boxH / pImg.height);
          const dw = pImg.width * s;
          const dh = pImg.height * s;
          ctx.drawImage(
            pImg,
            portraitX + 12 + (boxW - dw) / 2,
            stageTop + 12,
            dw,
            dh
          );
        } else {
          const targetH = stageH * 0.95;
          const s = Math.min(portraitW / pImg.width, targetH / pImg.height);
          const dw = pImg.width * s;
          const dh = pImg.height * s;
          ctx.drawImage(
            pImg,
            portraitX + (portraitW - dw) / 2,
            stageBottom - dh,
            dw,
            dh
          );
        }
        ctx.restore();
      }

      const infoCenterX = infoLeftX + infoW / 2;
      const crestSize = Math.round((isSquare ? 92 : 98) * logoScale);
      const crestR = crestSize / 2;
      const roundY = stageTop + stageH * 0.12;
      const crestsY = stageTop + stageH * 0.44;
      const timeY = stageTop + stageH * 0.78;

      // Round Label
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 ${isSquare ? 17 : 19}px "Cairo", sans-serif`;
      ctx.fillText(
        heroMatch.roundLabel || config.roundHeading,
        infoCenterX,
        roundY
      );
      ctx.restore();

      // Home (right of info area) & Away (left of info area)
      const spreadX = infoW * 0.3;
      const homeCx = infoCenterX + spreadX;
      const awayCx = infoCenterX - spreadX;

      const homeLogoImg = heroMatch.homeCustomLogo
        ? await loadImage(heroMatch.homeCustomLogo)
        : null;
      const awayLogoImg = heroMatch.awayCustomLogo
        ? await loadImage(heroMatch.awayCustomLogo)
        : null;

      // Home crest (transparent PNG crest floats directly; circular/fallback flag keeps cyan ring)
      if (!homeLogoImg || isCircularFlagUrl(heroMatch.homeCustomLogo)) {
        ctx.beginPath();
        ctx.arc(homeCx, crestsY, crestR + 2, 0, Math.PI * 2);
        ctx.fillStyle = palette.flagRing;
        ctx.fill();
      }
      drawFlagOnCanvas(ctx, heroMatch.homeFlag, homeCx, crestsY, crestR, homeLogoImg);

      // Away crest
      if (!awayLogoImg || isCircularFlagUrl(heroMatch.awayCustomLogo)) {
        ctx.beginPath();
        ctx.arc(awayCx, crestsY, crestR + 2, 0, Math.PI * 2);
        ctx.fillStyle = palette.flagRing;
        ctx.fill();
      }
      drawFlagOnCanvas(ctx, heroMatch.awayFlag, awayCx, crestsY, crestR, awayLogoImg);

      // Classic Serif VS
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '900 25px Georgia, "Times New Roman", serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('VS', infoCenterX, crestsY);

      // Team Names under Crests
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 16px "Cairo", sans-serif';
      ctx.fillText(
        formatPosterTeamName(heroMatch.homeTeam),
        homeCx,
        crestsY + crestR + 22,
        spreadX * 1.15
      );
      ctx.fillText(
        formatPosterTeamName(heroMatch.awayTeam),
        awayCx,
        crestsY + crestR + 22,
        spreadX * 1.15
      );
      ctx.restore();

      // Big Golden Kickoff / Score + Bold White Subtitle
      const hasScore =
        typeof heroMatch.homeScore === 'number' &&
        typeof heroMatch.awayScore === 'number';
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.accent;
      ctx.font = '900 44px "Cairo", "Barlow Condensed", sans-serif';
      ctx.fillText(
        hasScore
          ? `${heroMatch.awayScore} - ${heroMatch.homeScore}`
          : heroMatch.kickoffTime,
        infoCenterX,
        timeY
      );

      const heroSubtitle = hasScore
        ? (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') || heroMatch.kickoffTime
        : heroMatch.commentatorName?.trim() ||
          (!isNotStartedStatusLabel(heroMatch.statusLabelAr)
            ? heroMatch.statusLabelAr
            : '') ||
          config.timezoneNote?.trim() ||
          '';

      if (heroSubtitle) {
        ctx.direction = 'rtl';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = '800 18px "Cairo", sans-serif';
        ctx.fillText(heroSubtitle, infoCenterX, timeY + 34);
      }
      ctx.restore();
    }

    // Bottom Themeable Footer Bar
    const footerTop = logicalH - footerBarH;
    ctx.fillStyle = heroBarBg;
    ctx.fillRect(0, footerTop, logicalW, footerBarH);
    ctx.strokeStyle = heroBarBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, footerTop);
    ctx.lineTo(logicalW, footerTop);
    ctx.stroke();

    const footerMidY = footerTop + footerBarH / 2;
    const formattedVenue = formatVenueArabic(heroMatch?.venue, config.lang);
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = heroBarText;
    ctx.textAlign = 'right';
    ctx.font = '800 17px "Cairo", sans-serif';
    ctx.fillText(
      toLatinDigits(heroMatch?.matchDate || config.dateHeading),
      logicalW - 16,
      footerMidY,
      logicalW * 0.42
    );

    if (formattedVenue) {
      ctx.textAlign = 'center';
      ctx.fillStyle = heroBarText;
      ctx.font = '700 14px "Cairo", sans-serif';
      ctx.fillText(`🏟️ ${formattedVenue}`, logicalW / 2, footerMidY, logicalW * 0.34);
    }

    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    const heroBroadcaster = isChannelBadgeEnabled(config)
      ? (heroMatch?.broadcaster || '').trim()
      : '';
    const heroCommentator = isCommentatorBadgeEnabled(config)
      ? (heroMatch?.commentatorName || '').trim()
      : '';
    if (heroBroadcaster || heroCommentator) {
      const logoH = 19;
      let drawnW = 76;
      if (heroBroadcaster) {
        const hBrand = resolveBroadcastChannelBrand(
          heroBroadcaster,
          heroMatch?.channelNumber
        );
        const logoY = heroCommentator ? footerMidY - logoH + 1 : footerMidY - logoH / 2;
        const dims = drawBroadcastChannelLogoCanvas(ctx, hBrand, 14, logoY, logoH);
        drawnW = dims.width;
      }
      if (heroCommentator) {
        const commY = heroBroadcaster ? footerMidY + 10 : footerMidY;
        const micSz = 9.5;
        const cx = 14 + drawnW / 2;
        ctx.font = '800 11.5px "Cairo", sans-serif';
        const tw = Math.min(110, ctx.measureText(heroCommentator).width);
        const totalW = tw + micSz + 4;
        const startX = Math.max(14, cx - totalW / 2);
        const micCx = startX + totalW - micSz / 2;
        drawMicIconCanvas(ctx, micCx, commY, micSz, heroBarTitleColor);
        ctx.direction = 'rtl';
        ctx.fillStyle = heroBarText;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(heroCommentator, micCx - micSz / 2 - 4, commY + 0.5, 110);
      }
    } else if (config.socialHandle.trim()) {
      ctx.fillStyle = heroBarTitleColor;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, 16, footerMidY);
    }
    ctx.restore();

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for weekend-schedule-gold
  if (config.template === 'weekend-schedule-gold') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.58, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      // Subtle Crimson Diagonal Slash when using default color
      if (isDefaultColor) {
        ctx.save();
        ctx.fillStyle = 'rgba(185, 28, 28, 0.34)';
        ctx.beginPath();
        ctx.moveTo(0, logicalH * 0.56);
        ctx.lineTo(logicalW, logicalH * 0.31);
        ctx.lineTo(logicalW, logicalH * 0.44);
        ctx.lineTo(0, logicalH * 0.69);
        ctx.closePath();
        ctx.fill();

        const radGlow = ctx.createRadialGradient(
          logicalW * 0.5,
          logicalH * 0.25,
          10,
          logicalW * 0.5,
          logicalH * 0.25,
          logicalW * 0.6
        );
        radGlow.addColorStop(0, 'rgba(185, 28, 28, 0.16)');
        radGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = radGlow;
        ctx.fillRect(0, 0, logicalW, logicalH);
        ctx.restore();
      } else {
        const radGlow = ctx.createRadialGradient(
          logicalW * 0.5,
          logicalH * 0.22,
          10,
          logicalW * 0.5,
          logicalH * 0.22,
          logicalW * 0.6
        );
        radGlow.addColorStop(0, glowColor);
        radGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = radGlow;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      // Subtle Hexagonal Mesh Overlay
      ctx.save();
      ctx.strokeStyle = palette.isLight ? '#141210' : '#FFFFFF';
      ctx.globalAlpha = palette.isLight ? 0.025 : 0.04;
      ctx.lineWidth = 1;
      const hexW = 36;
      const hexH = 31.18;
      for (let hy = -hexH; hy < logicalH + hexH; hy += hexH) {
        for (let hx = -hexW; hx < logicalW + hexW; hx += hexW) {
          ctx.beginPath();
          ctx.moveTo(hx + 18, hy + 1);
          ctx.lineTo(hx + 35, hy + 9.5);
          ctx.lineTo(hx + 35, hy + 22);
          ctx.lineTo(hx + 18, hy + 30.2);
          ctx.lineTo(hx + 1, hy + 22);
          ctx.lineTo(hx + 1, hy + 9.5);
          ctx.closePath();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.1;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.showWatermark && (config.leagueBadgeText || config.brandName).trim()) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.035;
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 118px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.leagueBadgeText || config.brandName).trim(), 0, 0);
      ctx.restore();
    }

    const wAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.84,
      12
    );
    if (wAlign.scale !== 1) {
      ctx.save();
      ctx.translate(wAlign.tx, wAlign.ty);
      ctx.scale(wAlign.scale, wAlign.scale);
    }

    const visibleFixtures = config.matches.slice(0, 15);
    const groups: Array<{ dateLabel: string; items: MatchItem[] }> = [];
    for (const m of visibleFixtures) {
      const label = toLatinDigits(
        (m.matchDate || config.dateHeading || (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')).trim()
      );
      const existing = groups.find((g) => g.dateLabel === label);
      if (existing) existing.items.push(m);
      else groups.push({ dateLabel: label, items: [m] });
    }

    const hasTopEmblem = Boolean(config.leagueLogo || config.brandName.trim());
    const n = visibleFixtures.length;
    const g = groups.length;
    const topPad = isStory ? 22 : 12;
    const bottomPad = isStory ? 18 : 10;
    const badgeH = hasTopEmblem ? 44 : 0;
    const footerH = 22;
    const availH = logicalH - topPad - (hasTopEmblem ? badgeH + 10 : 0) - bottomPad - footerH;
    const headerH = n > 10 ? 17 : 21;
    const rowGap = n > 11 ? 3 : n > 7 ? 5 : 8;
    const groupGap = n > 11 ? 5 : 8;
    const totalFixed =
      g * headerH + Math.max(0, g - 1) * groupGap + Math.max(0, n - g) * rowGap;
    const rawRowH = Math.floor((availH - totalFixed) / Math.max(1, n));
    const rowH = Math.max(24, Math.min(isStory ? 54 : 46, rawRowH));
    const logoSize = Math.max(14, Math.min(Math.round(rowH * 1.12), Math.round(rowH * 0.78 * logoScale)));
    const timeW = Math.round(Math.max(82, Math.min(108, rowH * 2.5)));
    const timeFont = Math.round(Math.max(14, Math.min(22, rowH * 0.56)));
    const teamFont = Math.round(Math.max(11, Math.min(15, rowH * 0.38)));
    const padX = 20;
    const rowW = logicalW - padX * 2;

    if (hasTopEmblem) {
      // Top Center Emblem (transparent PNG logo floats directly; brand text keeps clean pill)
      const badgeSize = 44;
      const badgeX = (logicalW - badgeSize) / 2;
      const badgeY = topPad;
      const topLogoImg = config.leagueLogo ? await loadImage(config.leagueLogo) : null;
      if (topLogoImg) {
        const s = Math.min(badgeSize / topLogoImg.width, badgeSize / topLogoImg.height);
        const dw = topLogoImg.width * s;
        const dh = topLogoImg.height * s;
        ctx.drawImage(
          topLogoImg,
          badgeX + (badgeSize - dw) / 2,
          badgeY + (badgeSize - dh) / 2,
          dw,
          dh
        );
      } else {
        drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 12);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#090A0D';
        ctx.font = '800 11px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          config.brandName.trim().slice(0, 4),
          logicalW / 2,
          badgeY + badgeSize / 2 + 1
        );
      }
    }

    // Vertically centered groups + capsule rows
    const totalContentH = n * rowH + totalFixed;
    const contentTop = topPad + (hasTopEmblem ? badgeH + 10 : 0);
    let curY = contentTop + Math.max(0, (availH - totalContentH) / 2);

    for (let gi = 0; gi < groups.length; gi++) {
      const grp = groups[gi];
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 ${n > 10 ? 10.5 : 12}px "Cairo", sans-serif`;
      ctx.fillText(grp.dateLabel.toUpperCase(), logicalW / 2, curY + headerH / 2);
      ctx.restore();
      curY += headerH;

      for (let mi = 0; mi < grp.items.length; mi++) {
        const m = grp.items[mi];
        const r = rowH / 2;
        ctx.save();
        drawRoundedRect(ctx, padX, curY, rowW, rowH, r);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.clip();

        // Center Golden Oval Time Core
        const timeX = padX + (rowW - timeW) / 2;
        const tGrad = ctx.createLinearGradient(timeX, curY, timeX, curY + rowH);
        tGrad.addColorStop(0, palette.accent);
        tGrad.addColorStop(1, '#EAB308');
        drawRoundedRect(ctx, timeX, curY, timeW, rowH, r);
        ctx.fillStyle = tGrad;
        ctx.fill();

        const hasScore =
          typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
        const centerText = hasScore
          ? `${m.awayScore} - ${m.homeScore}`
          : m.kickoffTime;
        ctx.direction = 'ltr';
        ctx.fillStyle = palette.accentTextOnFill;
        ctx.font = `800 ${timeFont}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(centerText, timeX + timeW / 2, curY + rowH / 2 + 1);

        const flagR = logoSize / 2;
        const homeLogoImg = m.homeCustomLogo ? await loadImage(m.homeCustomLogo) : null;
        const awayLogoImg = m.awayCustomLogo ? await loadImage(m.awayCustomLogo) : null;

        // Home Team (Right wing in RTL)
        const rightWingEnd = padX + rowW - 8;
        if (config.showFlags) {
          const hCx = rightWingEnd - flagR;
          const hCy = curY + rowH / 2;
          drawFlagOnCanvas(ctx, m.homeFlag, hCx, hCy, flagR, homeLogoImg);
        }
        const homeWingLeft = timeX + timeW + 4;
        const homeWingRight = rightWingEnd - (config.showFlags ? logoSize + 4 : 0);
        const homeTextCenter = (homeWingLeft + homeWingRight) / 2;
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#090A0D';
        ctx.font = `800 ${teamFont}px "Cairo", sans-serif`;
        ctx.fillText(formatPosterTeamName(m.homeTeam), homeTextCenter, curY + rowH / 2 + 0.5, Math.max(40, homeWingRight - homeWingLeft - 4));
        ctx.restore();

        // Away Team (Left wing in RTL)
        const leftWingStart = padX + 8;
        if (config.showFlags) {
          const aCx = leftWingStart + flagR;
          const aCy = curY + rowH / 2;
          drawFlagOnCanvas(ctx, m.awayFlag, aCx, aCy, flagR, awayLogoImg);
        }
        const awayWingLeft = leftWingStart + (config.showFlags ? logoSize + 4 : 0);
        const awayWingRight = timeX - 4;
        const awayTextCenter = (awayWingLeft + awayWingRight) / 2;
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#090A0D';
        ctx.font = `800 ${teamFont}px "Cairo", sans-serif`;
        ctx.fillText(formatPosterTeamName(m.awayTeam), awayTextCenter, curY + rowH / 2 + 0.5, Math.max(40, awayWingRight - awayWingLeft - 4));
        ctx.restore();

        ctx.restore();
        curY += rowH + (mi < grp.items.length - 1 ? rowGap : 0);
      }

      if (gi < groups.length - 1) {
        curY += groupGap;
      }
    }

    // Centered Golden Footer Handle
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accent;
    ctx.font = '800 13px "Barlow Condensed", sans-serif';
    const footerText = [
      config.socialHandle.trim() ? `@${config.socialHandle.trim()}` : '',
      config.timezoneNote.trim(),
    ]
      .filter(Boolean)
      .join(' · ');
    if (footerText) {
      ctx.fillText(footerText, logicalW / 2, logicalH - bottomPad - footerH / 2);
    }
    ctx.restore();

    if (wAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for emerald-dual-time
  if (config.template === 'emerald-dual-time') {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.55, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg && bgImg.width && bgImg.height) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        const imgAspect = bgImg.width / bgImg.height;
        const canvasAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = logicalH;
        if (canvasAspect > imgAspect) {
          dh = dw / imgAspect;
        } else {
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    const visibleFixtures = config.matches.slice(0, 4);
    const n = Math.max(1, visibleFixtures.length);
    const topPad = isStory ? 44 : isSquare ? 22 : 28;
    const bottomPad = isStory ? 34 : isSquare ? 20 : 24;
    const maxBannerW = Math.round(logicalW * 0.88);
    const bannerFontSize = isSquare ? 18 : 19.5;
    const bannerPadX = 14;
    const bannerPadY = isSquare ? 5 : 6;
    const bannerH = Math.round(bannerFontSize + bannerPadY * 2);
    const dateTopGap = isSquare ? 8 : 10;
    const dateLineH = 24;
    const cardsTopGap = isSquare ? 14 : 18;
    const cardW = Math.round(logicalW * 0.78);
    const cardGap = n >= 4 ? 12 : n === 3 ? 16 : isStory ? 28 : isSquare ? 22 : 26;
    const availCardsH =
      logicalH - topPad - bannerH - dateTopGap - dateLineH - cardsTopGap - bottomPad;
    const idealCardH = isStory ? 196 : isSquare ? 152 : 178;
    const cardH = Math.max(
      88,
      Math.min(idealCardH, Math.floor((availCardsH - (n - 1) * cardGap) / n))
    );
    const cardRadius = cardH < 120 ? 14 : 18;
    const flagH = Math.round(Math.min(76, cardH * 0.53) * logoScale);
    const flagW = Math.round(flagH * 1.5);
    const crestSize = Math.round(Math.min(78, cardH * 0.56) * logoScale);
    const teamNameGap = Math.max(4, Math.round(cardH * 0.048));
    const teamFontSize = Math.round(Math.max(13, Math.min(20, cardH * 0.13)));
    const teamColW = Math.max(flagW + 8, 128);
    const timeFontSize = Math.round(Math.max(18, Math.min(28, cardH * 0.185)));
    const tzLabelFontSize = Math.round(Math.max(9.5, Math.min(13, cardH * 0.085)));
    const scoreFontSize = Math.round(Math.max(22, Math.min(34, cardH * 0.22)));

    const headerTitle = toLatinDigits(
      buildDualCardHeaderTitle(config.tournamentTitle || config.kickerTitle, config.roundHeading)
    );
    const headerDate = toLatinDigits(
      (
        config.dateHeading ||
        visibleFixtures[0]?.matchDate ||
        (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')
      ).trim()
    );
    const gmtLabel = config.lang === 'fr' ? 'GMT' : 'غرينتش';
    const makkahLabel = config.lang === 'fr' ? 'La Mecque' : 'مكة';

    const dualShift = resolveCenteredBlockShiftX(
      config.contentAlign,
      Math.max(0, Math.round((logicalW - cardW) / 2) - 14)
    );
    if (dualShift) {
      ctx.save();
      ctx.translate(dualShift, 0);
    }

    // Top Yellow Auto-Fit Title Banner
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `900 ${bannerFontSize}px "Cairo", sans-serif`;
    const measuredTitleW = ctx.measureText(headerTitle).width;
    ctx.restore();
    const bannerW = Math.min(
      maxBannerW,
      Math.max(40, Math.ceil(measuredTitleW) + bannerPadX * 2)
    );
    const bannerX = (logicalW - bannerW) / 2;
    const bannerY = topPad;
    drawRoundedRect(ctx, bannerX, bannerY, bannerW, bannerH, 7);
    ctx.fillStyle = palette.accent;
    ctx.fill();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accentTextOnFill;
    ctx.font = `900 ${bannerFontSize}px "Cairo", sans-serif`;
    ctx.fillText(
      headerTitle,
      logicalW / 2,
      bannerY + bannerH / 2 + 1,
      bannerW - bannerPadX * 2
    );
    ctx.restore();

    // Centered White Date Subtitle
    const dateCenterY = bannerY + bannerH + dateTopGap + dateLineH / 2;
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 ${isSquare ? 15.5 : 17}px "Cairo", sans-serif`;
    ctx.fillText(headerDate, logicalW / 2, dateCenterY, logicalW - 48);
    ctx.restore();

    // Stacked Deep-Emerald Cards
    const cardX = (logicalW - cardW) / 2;
    let curY = bannerY + bannerH + dateTopGap + dateLineH + cardsTopGap;

    for (let mi = 0; mi < visibleFixtures.length; mi++) {
      const m = visibleFixtures[mi];
      const hasScore =
        typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const dualTimes = computeSelectedAndMakkahTimes(
        m,
        config.timezoneId,
        'gmt',
        config.lang === 'fr',
        true
      );
      const homeVisual = resolveDualCardTeamVisual(m.homeFlag, m.homeCustomLogo);
      const awayVisual = resolveDualCardTeamVisual(m.awayFlag, m.awayCustomLogo);

      const [homeImg, awayImg] = await Promise.all([
        homeVisual.url ? loadImage(homeVisual.url) : Promise.resolve(null),
        awayVisual.url ? loadImage(awayVisual.url) : Promise.resolve(null),
      ]);

      // Card Fill & Emerald Border
      drawRoundedRect(ctx, cardX, curY, cardW, cardH, cardRadius);
      ctx.fillStyle = palette.cardBg;
      ctx.fill();
      ctx.strokeStyle = palette.cardBorder;
      ctx.lineWidth = 2;
      ctx.stroke();

      const cardPadX = 16;
      const leftCx = cardX + cardPadX + teamColW / 2;
      const rightCx = cardX + cardW - cardPadX - teamColW / 2;
      const centerX = logicalW / 2;
      const cardMidY = curY + cardH / 2;

      const drawTeamSide = (
        cx: number,
        teamName: string,
        flagId: MatchItem['homeFlag'],
        visual: { url?: string; isRectFlag: boolean },
        img: HTMLImageElement | null
      ) => {
        const blockH =
          (config.showFlags ? (visual.isRectFlag ? flagH : crestSize) : 0) +
          (config.showFlags ? teamNameGap : 0) +
          teamFontSize;
        const topY = cardMidY - blockH / 2;

        if (config.showFlags) {
          if (visual.isRectFlag && img && img.width && img.height) {
            const fx = cx - flagW / 2;
            const fy = topY;
            ctx.save();
            ctx.beginPath();
            ctx.rect(fx, fy, flagW, flagH);
            ctx.clip();
            const imgRatio = img.width / img.height;
            const boxRatio = flagW / flagH;
            let dw = flagW;
            let dh = flagH;
            if (boxRatio > imgRatio) {
              dh = dw / imgRatio;
            } else {
              dw = dh * imgRatio;
            }
            ctx.drawImage(img, cx - dw / 2, fy + (flagH - dh) / 2, dw, dh);
            ctx.restore();
            ctx.strokeStyle = palette.flagRing;
            ctx.lineWidth = 1;
            ctx.strokeRect(fx, fy, flagW, flagH);
          } else if (img && img.width && img.height) {
            const sc = Math.min(crestSize / img.width, crestSize / img.height);
            const dw = img.width * sc;
            const dh = img.height * sc;
            ctx.drawImage(img, cx - dw / 2, topY + (crestSize - dh) / 2, dw, dh);
          } else {
            drawFlagOnCanvas(
              ctx,
              flagId,
              cx,
              topY + flagH / 2,
              Math.min(flagW, flagH) / 2,
              null
            );
          }
        }

        const nameY =
          topY +
          (config.showFlags ? (visual.isRectFlag ? flagH : crestSize) + teamNameGap : 0) +
          teamFontSize / 2;
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 ${teamFontSize}px "Cairo", sans-serif`;
        ctx.fillText(teamName, cx, nameY, teamColW);
        ctx.restore();
      };

      drawTeamSide(leftCx, formatPosterTeamName(m.homeTeam), m.homeFlag, homeVisual, homeImg);
      drawTeamSide(rightCx, formatPosterTeamName(m.awayTeam), m.awayFlag, awayVisual, awayImg);

      // Center Dual Timezone Stack (GMT + Makkah) OR Score
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (hasScore) {
        ctx.direction = 'ltr';
        ctx.fillStyle = palette.accent;
        ctx.font = `900 ${scoreFontSize}px "Barlow Condensed", sans-serif`;
        ctx.fillText(
          `${m.homeScore} - ${m.awayScore}`,
          centerX,
          m.statusLabelAr ? cardMidY - 8 : cardMidY
        );
        if (m.statusLabelAr) {
          ctx.direction = 'rtl';
          ctx.fillStyle = palette.textPrimary;
          ctx.font = `700 ${tzLabelFontSize}px "Cairo", sans-serif`;
          ctx.fillText(
            m.statusLabelAr,
            centerX,
            cardMidY + scoreFontSize * 0.55,
            cardW - teamColW * 2 - 24
          );
        }
      } else {
        const pairGap = Math.max(4, Math.round(cardH * 0.045));
        const labelOffset = timeFontSize * 0.54 + tzLabelFontSize * 0.58;
        const blockSpan = timeFontSize * 2 + tzLabelFontSize * 2 + pairGap + 6;
        const gmtTimeY = cardMidY - blockSpan / 2 + timeFontSize / 2;
        const gmtLabelY = gmtTimeY + labelOffset;
        const makkahTimeY = gmtLabelY + tzLabelFontSize / 2 + pairGap + timeFontSize / 2;
        const makkahLabelY = makkahTimeY + labelOffset;

        ctx.direction = 'ltr';
        ctx.fillStyle = palette.accent;
        ctx.font = `900 ${timeFontSize}px "Barlow Condensed", sans-serif`;
        ctx.fillText(dualTimes.primaryTime, centerX, gmtTimeY);
        ctx.fillText(dualTimes.makkahTime, centerX, makkahTimeY);

        ctx.direction = 'rtl';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 ${tzLabelFontSize}px "Cairo", sans-serif`;
        ctx.fillText(dualTimes.primaryLabel, centerX, gmtLabelY);
        ctx.fillText(dualTimes.makkahLabel, centerX, makkahLabelY);
      }
      ctx.restore();

      curY += cardH + cardGap;
    }

    if (dualShift) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for expected-lineup
  if (config.template === 'expected-lineup') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const pitchTheme =
      LINEUP_PITCH_THEMES[lineup.pitchTheme] || LINEUP_PITCH_THEMES['emerald-classic'];
    const accentColor = config.accentColorOverride || pitchTheme.accent;
    const isFrLang = config.lang === 'fr';

    // Ensure the selected Google Font is fully loaded before drawing text on Canvas
    if (document.fonts && typeof document.fonts.load === 'function') {
      try {
        await Promise.all([
          document.fonts.load(`700 20px "${fontDef.googleFamilyName}"`),
          document.fonts.load(`800 24px "${fontDef.googleFamilyName}"`),
        ]);
      } catch {
        // Fallback silently if offline
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const topPad = isStory ? 34 : isSquare ? 14 : 20;
    const bottomPad = isStory ? 24 : isSquare ? 12 : 16;
    const sidePad = isSquare ? 16 : 20;
    const headerH = isStory ? 110 : isSquare ? 76 : 90;
    const headerGap = isSquare ? 8 : 11;
    const hasCoachLine = lineup.showCoach && Boolean(lineup.coachName.trim());
    const hasHandle = Boolean(config.socialHandle.trim());
    const footerH = hasCoachLine || hasHandle ? (isSquare ? 30 : 36) : 6;
    const pitchX = sidePad;
    const pitchY = topPad + headerH + headerGap;
    const pitchW = logicalW - sidePad * 2;
    const pitchH = logicalH - pitchY - footerH - bottomPad;
    const avatarSize = isStory ? 62 : isSquare ? 42 : 52;
    const nameFontSize = isStory ? 12.5 : isSquare ? 10 : 11;
    const nameMaxW = isSquare ? 90 : 104;
    const crestSize = Math.round((isSquare ? 48 : 58) * logoScale);

    const isHexLightLocal = (hex: string) => {
      const cleaned = hex.replace('#', '');
      if (cleaned.length !== 6) return false;
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return (r * 299 + g * 587 + b * 114) / 1000 > 165;
    };

    // Outer Background
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, visuals.isDefaultColor ? pitchTheme.outerBgTop : bgStops[0]);
      bgGrad.addColorStop(0.52, visuals.isDefaultColor ? pitchTheme.outerBgMid : bgStops[1]);
      bgGrad.addColorStop(1, visuals.isDefaultColor ? pitchTheme.outerBgBottom : bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg && bgImg.width && bgImg.height) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        const imgAspect = bgImg.width / bgImg.height;
        const canvasAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = logicalH;
        if (canvasAspect > imgAspect) dh = dw / imgAspect;
        else dw = dh * imgAspect;
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    // Subtle Stadium Top Radial Glow
    if (!isTransparent) {
      const topGlow = ctx.createRadialGradient(
        logicalW / 2,
        0,
        10,
        logicalW / 2,
        0,
        logicalW * 0.68
      );
      topGlow.addColorStop(0, `${accentColor}30`);
      topGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, logicalW, logicalH * 0.45);
    }

    // Load Team Logo & all 11 Player Photos in parallel (skip photos when jerseys-only mode is selected)
    const forceJerseysGreen = lineup.playerDisplayMode === 'jerseys';
    const [teamLogoImg, ...playerImgs] = await Promise.all([
      lineup.teamLogo ? loadImage(lineup.teamLogo) : Promise.resolve(null),
      ...lineup.players.map((p) =>
        !forceJerseysGreen && p.photoUrl ? loadImage(p.photoUrl) : Promise.resolve(null)
      ),
    ]);

    const elAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (elAlign.scale !== 1) {
      ctx.save();
      ctx.translate(elAlign.tx, elAlign.ty);
      ctx.scale(elAlign.scale, elAlign.scale);
    }

    // 1. HEADER
    const formationBoxW = isSquare ? 70 : 80;
    const formationBoxH = isSquare ? 46 : 52;
    const formationBoxX = isFrLang ? logicalW - sidePad - formationBoxW : sidePad;
    const formationBoxY = topPad + (headerH - formationBoxH) / 2;

    ctx.save();
    drawRoundedRect(ctx, formationBoxX, formationBoxY, formationBoxW, formationBoxH, 12);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fill();
    ctx.strokeStyle = `${accentColor}88`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = isFrLang ? 'ltr' : 'rtl';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
    ctx.font = `700 9.5px ${fontDef.canvasFamily}`;
    ctx.fillText(
      isFrLang ? 'SYSTÈME' : 'الخطة',
      formationBoxX + formationBoxW / 2,
      formationBoxY + 14
    );

    ctx.direction = 'ltr';
    ctx.fillStyle = accentColor;
    ctx.font = `800 ${isSquare ? 18 : 21}px "Barlow Condensed", sans-serif`;
    ctx.fillText(
      lineup.formation,
      formationBoxX + formationBoxW / 2,
      formationBoxY + formationBoxH - 16
    );
    ctx.restore();

    // Team Logo + Titles
    const hasLogo = Boolean(teamLogoImg && teamLogoImg.width > 0);
    const logoX = isFrLang ? sidePad : logicalW - sidePad - crestSize;
    const logoY = topPad + (headerH - crestSize) / 2;

    if (hasLogo && teamLogoImg) {
      ctx.save();
      drawRoundedRect(ctx, logoX, logoY, crestSize, crestSize, 14);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = `${accentColor}66`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      const padImg = 7;
      const boxS = crestSize - padImg * 2;
      const ratio = teamLogoImg.width / teamLogoImg.height;
      let dw = boxS;
      let dh = boxS;
      if (ratio > 1) dh = boxS / ratio;
      else dw = boxS * ratio;
      ctx.drawImage(
        teamLogoImg,
        logoX + (crestSize - dw) / 2,
        logoY + (crestSize - dh) / 2,
        dw,
        dh
      );
      ctx.restore();
    }

    const titleAnchorX = isFrLang
      ? sidePad + (hasLogo ? crestSize + 12 : 0)
      : logicalW - sidePad - (hasLogo ? crestSize + 12 : 0);
    const maxTextW =
      logicalW - sidePad * 2 - formationBoxW - (hasLogo ? crestSize + 24 : 14);
    const headlineText =
      lineup.headline ||
      getDefaultLineupHeadline(
        isLineupOfficial(lineup),
        isFrLang ? 'fr' : 'ar'
      );
    const teamTitleText = lineup.teamName || (isFrLang ? 'Équipe' : 'الفريق');
    const metaLine = toLatinDigits(
      [
        lineup.subHeadline.trim(),
        lineup.opponentName?.trim()
          ? `${isFrLang ? 'vs' : 'ضد'} ${lineup.opponentName.trim()}`
          : '',
        lineup.matchMeta?.trim() || '',
      ]
        .filter(Boolean)
        .join(' · ')
    );

    // Headline Accent Tag
    ctx.save();
    const tagFontSize = isSquare ? 10.5 : 12;
    ctx.font = `800 ${tagFontSize}px ${fontDef.canvasFamily}`;
    ctx.direction = isFrLang ? 'ltr' : 'rtl';
    const tagTextW = Math.min(maxTextW - 16, ctx.measureText(headlineText).width);
    const tagW = tagTextW + 16;
    const tagH = isSquare ? 18 : 21;
    const tagX = isFrLang ? titleAnchorX : titleAnchorX - tagW;
    const tagY = topPad + (metaLine ? 6 : 12);
    drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 5);
    ctx.fillStyle = accentColor;
    ctx.fill();

    ctx.fillStyle = pitchTheme.accentText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(headlineText, tagX + tagW / 2, tagY + tagH / 2 + 0.5, maxTextW - 8);

    // Team Name
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = isFrLang ? 'left' : 'right';
    ctx.font = `800 ${isSquare ? 20 : 24}px ${fontDef.canvasFamily}`;
    const teamY = tagY + tagH + (isSquare ? 15 : 18);
    ctx.fillText(teamTitleText, titleAnchorX, teamY, maxTextW);

    // Meta line
    if (metaLine) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.font = `600 ${isSquare ? 10.5 : 11.5}px ${fontDef.canvasFamily}`;
      ctx.fillText(metaLine, titleAnchorX, teamY + (isSquare ? 17 : 20), maxTextW);
    }
    ctx.restore();

    // 2. TACTICAL PITCH
    ctx.save();
    drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 18);
    ctx.clip();

    const stripeH = pitchH / 10;
    for (let s = 0; s < 10; s++) {
      ctx.fillStyle = s % 2 === 0 ? pitchTheme.pitchDark : pitchTheme.pitchLight;
      ctx.fillRect(pitchX, pitchY + s * stripeH, pitchW, stripeH + 1);
    }

    const spotGrad = ctx.createRadialGradient(
      pitchX + pitchW * 0.5,
      pitchY + pitchH * 0.46,
      12,
      pitchX + pitchW * 0.5,
      pitchY + pitchH * 0.46,
      Math.max(pitchW, pitchH) * 0.65
    );
    spotGrad.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
    spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
    ctx.fillStyle = spotGrad;
    ctx.fillRect(pitchX, pitchY, pitchW, pitchH);

    // Pitch Lines
    const pad = 12;
    const ix = pitchX + pad;
    const iy = pitchY + pad;
    const iw = pitchW - pad * 2;
    const ih = pitchH - pad * 2;
    const pcx = pitchX + pitchW / 2;
    const pcy = pitchY + pitchH / 2;
    const circleR = Math.min(iw, ih) * 0.13;
    const penW = iw * 0.56;
    const penH = ih * 0.155;
    const sixW = iw * 0.28;
    const sixH = ih * 0.062;
    const penSpotOff = ih * 0.11;
    const arcR = Math.min(iw, ih) * 0.095;

    ctx.strokeStyle = pitchTheme.pitchLine;
    ctx.fillStyle = pitchTheme.pitchLine;
    ctx.lineWidth = 1.6;
    drawRoundedRect(ctx, ix, iy, iw, ih, 4);
    ctx.stroke();

    // Halfway line & center circle
    ctx.beginPath();
    ctx.moveTo(ix, pcy);
    ctx.lineTo(ix + iw, pcy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pcx, pcy, circleR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(pcx, pcy, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Top penalty area
    ctx.strokeRect(pcx - penW / 2, iy, penW, penH);
    ctx.strokeRect(pcx - sixW / 2, iy, sixW, sixH);
    ctx.beginPath();
    ctx.arc(pcx, iy + penSpotOff, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pcx, iy + penSpotOff, arcR, Math.PI * 0.22, Math.PI * 0.78);
    ctx.stroke();

    // Bottom penalty area
    ctx.strokeRect(pcx - penW / 2, iy + ih - penH, penW, penH);
    ctx.strokeRect(pcx - sixW / 2, iy + ih - sixH, sixW, sixH);
    ctx.beginPath();
    ctx.arc(pcx, iy + ih - penSpotOff, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(pcx, iy + ih - penSpotOff, arcR, Math.PI * 1.22, Math.PI * 1.78);
    ctx.stroke();
    ctx.restore();

    // Pitch Outer Border
    ctx.save();
    drawRoundedRect(ctx, pitchX, pitchY, pitchW, pitchH, 18);
    ctx.strokeStyle = pitchTheme.pitchBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // 3. DRAW 11 PLAYERS
    const drawJerseyOnCanvas = (
      cx: number,
      cy: number,
      size: number,
      fillHex: string,
      numText: string,
      showNum: boolean
    ) => {
      const s = size / 64;
      const ox = cx - size / 2;
      const oy = cy - size / 2;
      const numCol = isHexLightLocal(fillHex) ? '#090A0D' : '#FFFFFF';
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.48)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      ctx.beginPath();
      ctx.moveTo(ox + 20 * s, oy + 10 * s);
      ctx.lineTo(ox + 26 * s, oy + 8 * s);
      ctx.bezierCurveTo(
        ox + 28.5 * s,
        oy + 12 * s,
        ox + 35.5 * s,
        oy + 12 * s,
        ox + 38 * s,
        oy + 8 * s
      );
      ctx.lineTo(ox + 44 * s, oy + 10 * s);
      ctx.lineTo(ox + 58 * s, oy + 21 * s);
      ctx.lineTo(ox + 51 * s, oy + 31 * s);
      ctx.lineTo(ox + 45 * s, oy + 27 * s);
      ctx.lineTo(ox + 45 * s, oy + 56 * s);
      ctx.lineTo(ox + 19 * s, oy + 56 * s);
      ctx.lineTo(ox + 19 * s, oy + 27 * s);
      ctx.lineTo(ox + 13 * s, oy + 31 * s);
      ctx.lineTo(ox + 6 * s, oy + 21 * s);
      ctx.closePath();
      ctx.fillStyle = fillHex;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 1.8;
      ctx.lineJoin = 'round';
      ctx.stroke();

      if (showNum && numText) {
        ctx.direction = 'ltr';
        ctx.fillStyle = numCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${Math.round(size * 0.37)}px "Barlow Condensed", sans-serif`;
        ctx.fillText(toLatinDigits(numText), cx, cy + size * 0.04);
      }
      ctx.restore();
    };

    lineup.players.forEach((player, idx) => {
      const coords = getSlotCoords(player, idx, lineup.formation);
      const isGk = idx === 0;
      const cx = pitchX + (coords.x / 100) * pitchW;
      const cy = pitchY + (coords.y / 100) * pitchH;
      const ringHex = isGk ? lineup.gkJerseyColor : accentColor;
      const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
      const pImg = playerImgs[idx];
      const avatarCy = cy - 9;
      const r = avatarSize / 2;

      if (pImg && pImg.width > 0 && pImg.height > 0) {
        // Circular top-aligned cover portrait
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 5;
        ctx.beginPath();
        ctx.arc(cx, avatarCy, r, 0, Math.PI * 2);
        const studioBg = ctx.createRadialGradient(
          cx,
          avatarCy - r * 0.44,
          r * 0.1,
          cx,
          avatarCy,
          r
        );
        studioBg.addColorStop(0, '#1E293B');
        studioBg.addColorStop(0.62, '#0D1320');
        studioBg.addColorStop(1, '#06080D');
        ctx.fillStyle = studioBg;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();

        const imgRatio = pImg.width / pImg.height;
        let dw = avatarSize;
        let dh = avatarSize;
        if (imgRatio > 1) {
          dw = avatarSize * imgRatio;
        } else {
          dh = avatarSize / imgRatio;
        }
        const dx = cx - dw / 2;
        const dy = avatarCy - r; // object-top framing for player headshots
        ctx.drawImage(pImg, dx, dy, dw, dh);
        ctx.restore();

        // Glowing Ring
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, avatarCy, r, 0, Math.PI * 2);
        ctx.strokeStyle = ringHex;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // Top-Left Jersey Number Badge (clear of nameplate)
        if (lineup.showNumbers && player.number) {
          const badgeR = Math.max(10.5, Math.round(avatarSize * 0.195));
          const bx = cx - r + badgeR * 0.35;
          const by = avatarCy - r + badgeR * 0.35;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.72)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetY = 2;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#090A0D';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = ringHex;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.direction = 'ltr';
          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${Math.max(11, Math.round(avatarSize * 0.23))}px "Barlow Condensed", sans-serif`;
          ctx.fillText(toLatinDigits(player.number), bx, by + 0.5);
          ctx.restore();
        }
      } else {
        drawJerseyOnCanvas(
          cx,
          avatarCy,
          avatarSize,
          kitHex,
          player.number,
          lineup.showNumbers
        );
      }

      // Captain Armband Badge (Top-Right)
      if (player.isCaptain) {
        const capR = Math.max(9.5, Math.round(avatarSize * 0.175));
        const capX = cx + r - capR * 0.35;
        const capY = avatarCy - r + capR * 0.35;
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        ctx.beginPath();
        ctx.arc(capX, capY, capR, 0, Math.PI * 2);
        ctx.fillStyle = '#FACC15';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = '#090A0D';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.direction = 'ltr';
        ctx.fillStyle = '#090A0D';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.max(10.5, Math.round(avatarSize * 0.22))}px "Barlow Condensed", sans-serif`;
        ctx.fillText('C', capX, capY + 0.5);
        ctx.restore();
      }

      // Player Rating Badge (Bottom-Right of Avatar)
      if (lineup.showRatings) {
        const rBadge = getPlayerRatingBadgeStyle(
          player.rating,
          getTopLineupRating(lineup.players)
        );
        if (rBadge) {
          drawLineupRatingPillCanvas(
            ctx,
            cx + r - 3,
            avatarCy + r - 5,
            rBadge,
            Math.max(10, Math.round(avatarSize * 0.21))
          );
        }
      }

      // Player Nameplate
      const labelText =
        player.name.trim() || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`;
      const posSuffix =
        lineup.showPositions && player.positionCode ? ` · ${player.positionCode}` : '';
      const fullPlateText = `${labelText}${posSuffix}`;

      ctx.save();
      ctx.font = `800 ${nameFontSize}px ${fontDef.canvasFamily}`;
      ctx.direction = isFrLang ? 'ltr' : 'rtl';
      const measuredW = ctx.measureText(fullPlateText).width;
      const plateW = Math.min(nameMaxW, Math.max(44, Math.ceil(measuredW) + 14));
      const plateH = Math.round(nameFontSize + 7);
      const plateX = cx - plateW / 2;
      const plateY = avatarCy + r + 3.5;

      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
      drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 6);
      ctx.fillStyle = pitchTheme.namePlateBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = pitchTheme.namePlateBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = pitchTheme.namePlateText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fullPlateText, cx, plateY + plateH / 2 + 0.5, plateW - 8);
      ctx.restore();
    });

    // 4. FOOTER (Coach & Handle)
    if (hasCoachLine || hasHandle) {
      const footerCy = logicalH - bottomPad - footerH / 2 + 2;
      ctx.save();
      ctx.textBaseline = 'middle';
      if (hasCoachLine) {
        const coachPrefix = isFrLang ? 'Entraîneur : ' : 'المدرب: ';
        const coachFull = `${coachPrefix}${lineup.coachName.trim()}`;
        ctx.direction = isFrLang ? 'ltr' : 'rtl';
        ctx.textAlign = isFrLang ? 'left' : 'right';
        ctx.font = `800 ${isSquare ? 12 : 13.5}px ${fontDef.canvasFamily}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(
          coachFull,
          isFrLang ? sidePad : logicalW - sidePad,
          footerCy,
          logicalW * 0.62
        );
      }
      if (hasHandle) {
        ctx.direction = 'ltr';
        ctx.textAlign = isFrLang ? 'right' : 'left';
        ctx.font = `700 ${isSquare ? 11.5 : 13}px "Barlow Condensed", sans-serif`;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.8)';
        ctx.fillText(
          `@${config.socialHandle.trim().replace(/^@/, '')}`,
          isFrLang ? logicalW - sidePad : sidePad,
          footerCy
        );
      }
      ctx.restore();
    }

    if (elAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for official-lineup-blue (3D Perspective Royal Blue Pitch + Realistic 3D Jerseys + Yellow Nameplates)
  if (config.template === 'official-lineup-blue') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const isFrLang = config.lang === 'fr';
    const yellowHex = config.accentColorOverride || '#FCE008';

    if (document.fonts && typeof document.fonts.load === 'function') {
      try {
        await Promise.all([
          document.fonts.load(`800 20px "${fontDef.googleFamilyName}"`),
          document.fonts.load(`900 24px "${fontDef.googleFamilyName}"`),
          document.fonts.load(`700 26px "Readex Pro"`),
          document.fonts.load(`800 30px "Barlow Condensed"`),
        ]);
      } catch {
        // Fallback silently
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const isHexLightLocal = (hex: string) => {
      const cleaned = hex.replace('#', '');
      if (cleaned.length !== 6) return false;
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return (r * 299 + g * 587 + b * 114) / 1000 > 165;
    };

    const adjustHexLocal = (hex: string, delta: number) => {
      const cleaned = hex.replace('#', '');
      if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return hex;
      const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
      const r = clamp(parseInt(cleaned.slice(0, 2), 16) + delta);
      const g = clamp(parseInt(cleaned.slice(2, 4), 16) + delta);
      const b = clamp(parseInt(cleaned.slice(4, 6), 16) + delta);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    };

    const yellowTextHex = isHexLightLocal(yellowHex) ? '#08080A' : '#FFFFFF';
    const bannerText = formatOfficialLineupBannerText(lineup, isFrLang ? 'fr' : 'ar');
    const kickoffTime = toLatinDigits(
      extractLineupKickoffTime(lineup, config.matches[0]?.kickoffTime)
    );
    const pitchM = getBluePitchMetrics(logicalW, logicalH, config.aspect);
    const p = (u: number, v: number) => projectBluePitchPoint(u, v, pitchM);

    // 1. OUTER STADIUM ROYAL BLUE BACKGROUND
    if (!isTransparent) {
      const bgGrad = ctx.createRadialGradient(
        logicalW * 0.5,
        logicalH * 0.06,
        12,
        logicalW * 0.5,
        logicalH * 0.25,
        logicalH * 0.92
      );
      if (visuals.isDefaultColor) {
        bgGrad.addColorStop(0, '#0B2A7A');
        bgGrad.addColorStop(0.52, '#031036');
        bgGrad.addColorStop(1, '#01071A');
      } else {
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.52, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg && bgImg.width && bgImg.height) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        const imgAspect = bgImg.width / bgImg.height;
        const canvasAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = logicalH;
        if (canvasAspect > imgAspect) dh = dw / imgAspect;
        else dw = dh * imgAspect;
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (!isTransparent) {
      const vigGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      vigGrad.addColorStop(0, 'rgba(1, 10, 38, 0.56)');
      vigGrad.addColorStop(0.28, 'rgba(2, 16, 54, 0.72)');
      vigGrad.addColorStop(1, 'rgba(1, 12, 42, 0.9)');
      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    // 2. 3D PERSPECTIVE ROYAL BLUE PITCH
    const drawPoly = (pts: Array<{ x: number; y: number }>, close = true) => {
      if (!pts.length) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (close) ctx.closePath();
    };

    const outerQuad = [p(0, 0), p(1, 0), p(1, 1), p(0, 1)];
    ctx.save();
    drawPoly(outerQuad, true);
    const pitchGrad = ctx.createLinearGradient(0, pitchM.topY, 0, pitchM.botY);
    pitchGrad.addColorStop(0, '#0042B8');
    pitchGrad.addColorStop(0.48, '#00359B');
    pitchGrad.addColorStop(1, '#002166');
    ctx.fillStyle = pitchGrad;
    ctx.fill();
    ctx.clip();

    // Alternating subtle perspective stripes
    for (let i = 0; i < 10; i++) {
      if (i % 2 === 1) {
        const v0 = i / 10;
        const v1 = (i + 1) / 10;
        drawPoly([p(0, v0), p(1, v0), p(1, v1), p(0, v1)], true);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.fill();
      }
    }

    // Center stadium spotlight
    const spot = ctx.createRadialGradient(
      logicalW * 0.5,
      pitchM.topY + (pitchM.botY - pitchM.topY) * 0.45,
      10,
      logicalW * 0.5,
      pitchM.topY + (pitchM.botY - pitchM.topY) * 0.45,
      logicalW * 0.72
    );
    spot.addColorStop(0, 'rgba(29, 120, 255, 0.28)');
    spot.addColorStop(0.72, 'rgba(0, 42, 122, 0.06)');
    spot.addColorStop(1, 'rgba(0, 18, 61, 0.34)');
    ctx.fillStyle = spot;
    ctx.fillRect(0, pitchM.topY, logicalW, pitchM.botY - pitchM.topY);
    ctx.restore();

    // White perspective pitch markings
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    drawPoly(outerQuad, true);
    ctx.stroke();

    // Halfway line
    const halfLeft = p(0, 0.45);
    const halfRight = p(1, 0.45);
    ctx.beginPath();
    ctx.moveTo(halfLeft.x, halfLeft.y);
    ctx.lineTo(halfRight.x, halfRight.y);
    ctx.stroke();

    // Center circle & spot
    const centerPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      centerPts.push(p(0.5 + 0.155 * Math.cos(a), 0.45 + 0.105 * Math.sin(a)));
    }
    drawPoly(centerPts, true);
    ctx.stroke();
    const centerDot = p(0.5, 0.45);
    ctx.beginPath();
    ctx.ellipse(centerDot.x, centerDot.y, 5.2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Top penalty & 6-yard boxes + arc
    drawPoly([p(0.23, 0), p(0.77, 0), p(0.77, 0.155), p(0.23, 0.155)], true);
    ctx.stroke();
    drawPoly([p(0.37, 0), p(0.63, 0), p(0.63, 0.056), p(0.37, 0.056)], true);
    ctx.stroke();
    const topArc: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 0.21 + (i / 28) * Math.PI * 0.58;
      topArc.push(p(0.5 + 0.12 * Math.cos(a), 0.105 + 0.08 * Math.sin(a)));
    }
    drawPoly(topArc, false);
    ctx.stroke();

    // Bottom penalty & 6-yard boxes + arc
    drawPoly([p(0.215, 0.805), p(0.785, 0.805), p(0.785, 1), p(0.215, 1)], true);
    ctx.stroke();
    drawPoly([p(0.355, 0.915), p(0.645, 0.915), p(0.645, 1), p(0.355, 1)], true);
    ctx.stroke();
    const botArc: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 1.21 + (i / 28) * Math.PI * 0.58;
      botArc.push(p(0.5 + 0.125 * Math.cos(a), 0.86 + 0.082 * Math.sin(a)));
    }
    drawPoly(botArc, false);
    ctx.stroke();

    // Corner arcs
    const strokeCornerArc = (
      cu: number,
      cv: number,
      su: number,
      sv: number,
      a0: number,
      a1: number
    ) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= 16; i++) {
        const a = a0 + (i / 16) * (a1 - a0);
        pts.push(p(cu + su * Math.cos(a), cv + sv * Math.sin(a)));
      }
      drawPoly(pts, false);
      ctx.stroke();
    };
    strokeCornerArc(0, 0, 0.055, 0.04, 0, Math.PI / 2);
    strokeCornerArc(1, 0, 0.055, 0.04, Math.PI / 2, Math.PI);
    strokeCornerArc(0.036, 1, 0.045, 0.034, -Math.PI / 2, 0);
    strokeCornerArc(0.964, 1, 0.045, 0.034, Math.PI, Math.PI * 1.5);
    ctx.restore();

    // Load logos and (unless jerseys-only mode) player images
    const displayMode = lineup.playerDisplayMode || 'photos';
    const [teamLogoImg, oppLogoImg, ...playerImgs] = await Promise.all([
      lineup.teamLogo ? loadImage(lineup.teamLogo) : Promise.resolve(null),
      lineup.opponentLogo ? loadImage(lineup.opponentLogo) : Promise.resolve(null),
      ...lineup.players.map((pl) =>
        displayMode !== 'jerseys' && pl.photoUrl
          ? loadImage(pl.photoUrl)
          : Promise.resolve(null)
      ),
    ]);

    // 3. TOP YELLOW BANNER & WHITE-BORDERED MATCHUP TIME PILL
    const topPad = isStory ? 34 : isSquare ? 8 : 11;
    const bannerH = isStory ? 40 : isSquare ? 31 : 36;
    const matchupTopGap = isStory ? 18 : isSquare ? 8 : 11;
    const matchupBoxW = isStory ? 284 : isSquare ? 248 : 264;
    const matchupBoxH = isStory ? 84 : isSquare ? 68 : 78;
    const crestCircleSize = Math.max(
      34,
      Math.min(matchupBoxH - 4, Math.round((isStory ? 64 : isSquare ? 52 : 60) * logoScale))
    );

    ctx.save();
    ctx.font = `900 ${isSquare ? 17 : 20}px ${fontDef.canvasFamily}`;
    ctx.direction = isFrLang ? 'ltr' : 'rtl';
    const measuredBannerW = ctx.measureText(bannerText).width;
    const bannerW = Math.min(
      logicalW * 0.9,
      Math.max(logicalW * 0.68, measuredBannerW + 40)
    );
    const bannerX = (logicalW - bannerW) / 2;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    drawRoundedRect(ctx, bannerX, topPad, bannerW, bannerH, 6);
    ctx.fillStyle = yellowHex;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    ctx.fillStyle = yellowTextHex;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, logicalW / 2, topPad + bannerH / 2 + 1, bannerW - 22);
    ctx.restore();

    // Matchup Box
    const olShift = resolveCenteredBlockShiftX(
      config.contentAlign,
      Math.max(0, Math.round((logicalW - matchupBoxW) / 2) - 20)
    );
    const boxX = (logicalW - matchupBoxW) / 2 + olShift;
    const boxY = topPad + bannerH + matchupTopGap;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.52)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 8;
    drawRoundedRect(ctx, boxX, boxY, matchupBoxW, matchupBoxH, 17);
    ctx.fillStyle = 'rgba(3, 12, 36, 0.86)';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const drawCircularCrestOnCanvas = (
      cx: number,
      cy: number,
      img: HTMLImageElement | null,
      rawUrl: string | undefined,
      fallbackName: string | undefined
    ) => {
      const r = crestCircleSize / 2;
      const isFlag = Boolean(rawUrl && isCircularFlagUrl(rawUrl));
      const fallbackFlag = inferLineupFlagId(fallbackName);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = img
        ? isFlag
          ? '#041233'
          : 'rgba(255, 255, 255, 0.96)'
        : '#071B4B';
      ctx.fill();
      ctx.clip();

      if (img && img.width > 0 && img.height > 0) {
        if (isFlag) {
          const ratio = img.width / img.height;
          let dw = crestCircleSize;
          let dh = crestCircleSize;
          if (ratio > 1) dw = crestCircleSize * ratio;
          else dh = crestCircleSize / ratio;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          const maxBox = crestCircleSize * 0.82;
          const ratio = img.width / img.height;
          let dw = maxBox;
          let dh = maxBox;
          if (ratio > 1) dh = maxBox / ratio;
          else dw = maxBox * ratio;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        }
      } else if (fallbackFlag) {
        drawFlagOnCanvas(ctx, fallbackFlag, cx, cy, r - 1);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(crestCircleSize * 0.36)}px "Cairo", sans-serif`;
        ctx.fillText((fallbackName || '?').trim().slice(0, 2).toUpperCase(), cx, cy + 1);
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    };

    const crestCy = boxY + matchupBoxH / 2;
    const leftCrestCx = boxX + 14 + crestCircleSize / 2;
    const rightCrestCx = boxX + matchupBoxW - 14 - crestCircleSize / 2;

    drawCircularCrestOnCanvas(
      leftCrestCx,
      crestCy,
      oppLogoImg,
      lineup.opponentLogo,
      lineup.opponentName
    );
    drawCircularCrestOnCanvas(
      rightCrestCx,
      crestCy,
      teamLogoImg,
      lineup.teamLogo,
      lineup.teamName || lineup.teamNameEn
    );

    // Kickoff Time Center
    ctx.direction = 'ltr';
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${isSquare ? 22 : 26}px "Readex Pro", "Cairo", sans-serif`;
    ctx.fillText(kickoffTime, boxX + matchupBoxW / 2, crestCy + 1);
    ctx.restore();

    // 4. REALISTIC 3D JERSEY CANVAS RENDERER
    const drawRealistic3DJerseyCanvas = (
      cx: number,
      cy: number,
      w: number,
      h: number,
      kitHex: string,
      trimHex: string,
      numText: string,
      showNum: boolean,
      isCaptain: boolean
    ) => {
      const sx = w / 100;
      const sy = h / 92;
      const ox = cx - w / 2;
      const oy = cy - h / 2;
      const px = (v: number) => ox + v * sx;
      const py = (v: number) => oy + v * sy;
      const lightKit = adjustHexLocal(kitHex, 30);
      const darkKit = adjustHexLocal(kitHex, -46);
      const deeperKit = adjustHexLocal(kitHex, -68);
      const isWhiteKit = isHexLightLocal(kitHex);
      const numCol = isWhiteKit ? '#090A0D' : '#FFFFFF';

      const traceJerseyPath = () => {
        ctx.beginPath();
        ctx.moveTo(px(35.5), py(7));
        ctx.lineTo(px(20), py(14.5));
        ctx.bezierCurveTo(px(15), py(17), px(11.5), py(23), px(8.5), py(32));
        ctx.lineTo(px(5.5), py(47.5));
        ctx.lineTo(px(20.5), py(53.5));
        ctx.lineTo(px(24), py(41.5));
        ctx.lineTo(px(23.5), py(85.5));
        ctx.quadraticCurveTo(px(50), py(90), px(76.5), py(85.5));
        ctx.lineTo(px(76), py(41.5));
        ctx.lineTo(px(79.5), py(53.5));
        ctx.lineTo(px(94.5), py(47.5));
        ctx.lineTo(px(91.5), py(32));
        ctx.bezierCurveTo(px(88.5), py(23), px(85), py(17), px(80), py(14.5));
        ctx.lineTo(px(64.5), py(7));
        ctx.bezierCurveTo(px(60), py(15.5), px(40), py(15.5), px(35.5), py(7));
        ctx.closePath();
      };

      ctx.save();
      // Back inner collar shadow
      ctx.beginPath();
      ctx.moveTo(px(36), py(7.5));
      ctx.quadraticCurveTo(px(50), py(14), px(64), py(7.5));
      ctx.quadraticCurveTo(px(50), py(18.5), px(36), py(7.5));
      ctx.fillStyle = deeperKit;
      ctx.fill();

      // Main sculpted body with drop shadow
      ctx.shadowColor = 'rgba(0, 10, 36, 0.56)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      traceJerseyPath();
      const bodyGrad = ctx.createLinearGradient(0, py(4), 0, py(90));
      bodyGrad.addColorStop(0, lightKit);
      bodyGrad.addColorStop(0.32, kitHex);
      bodyGrad.addColorStop(0.78, darkKit);
      bodyGrad.addColorStop(1, deeperKit);
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.shadowColor = 'transparent';

      // Horizontal 3D side shading + center highlight
      traceJerseyPath();
      const sideGrad = ctx.createLinearGradient(px(6), 0, px(94), 0);
      sideGrad.addColorStop(0, 'rgba(0,0,0,0.34)');
      sideGrad.addColorStop(0.22, 'rgba(0,0,0,0.06)');
      sideGrad.addColorStop(0.5, 'rgba(255,255,255,0.14)');
      sideGrad.addColorStop(0.78, 'rgba(0,0,0,0.06)');
      sideGrad.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = sideGrad;
      ctx.fill();

      ctx.strokeStyle = isWhiteKit ? 'rgba(15,23,42,0.35)' : 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Subtle underarm folds
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2.1 * sx;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(24), py(41.5));
      ctx.quadraticCurveTo(px(30), py(50), px(28), py(65));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px(76), py(41.5));
      ctx.quadraticCurveTo(px(70), py(50), px(72), py(65));
      ctx.stroke();

      // Collar trim
      ctx.beginPath();
      ctx.moveTo(px(35), py(7));
      ctx.bezierCurveTo(px(40), py(16.5), px(60), py(16.5), px(65), py(7));
      ctx.strokeStyle = trimHex;
      ctx.lineWidth = 4.4 * sx;
      ctx.stroke();

      // Sleeve cuffs
      ctx.lineCap = 'butt';
      ctx.lineWidth = 3.6 * sx;
      ctx.beginPath();
      ctx.moveTo(px(5.5), py(46.8));
      ctx.lineTo(px(20.4), py(52.8));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px(94.5), py(46.8));
      ctx.lineTo(px(79.6), py(52.8));
      ctx.stroke();

      // Subtle chest brand swoosh
      ctx.fillStyle = numCol;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(px(31.5), py(31.8));
      ctx.quadraticCurveTo(px(35), py(28.5), px(39), py(30.8));
      ctx.quadraticCurveTo(px(36.2), py(31.4), px(33.8), py(33.2));
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;

      // Mini team crest on left chest
      const crestX = px(64.5);
      const crestY = py(31.5);
      const crestR = 5.5 * sx;
      ctx.save();
      ctx.beginPath();
      ctx.arc(crestX, crestY, crestR, 0, Math.PI * 2);
      ctx.fillStyle = teamLogoImg ? '#FFFFFF' : trimHex;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.clip();
      if (teamLogoImg && teamLogoImg.width > 0 && teamLogoImg.height > 0) {
        const sBox = crestR * 1.85;
        const ratio = teamLogoImg.width / teamLogoImg.height;
        let dw = sBox;
        let dh = sBox;
        if (ratio > 1) dh = sBox / ratio;
        else dw = sBox * ratio;
        ctx.drawImage(teamLogoImg, crestX - dw / 2, crestY - dh / 2, dw, dh);
      } else {
        ctx.fillStyle = '#FCE008';
        ctx.beginPath();
        ctx.arc(crestX, crestY, crestR * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Captain sleeve armband
      if (isCaptain) {
        ctx.save();
        ctx.translate(px(86.5), py(36.5));
        ctx.rotate((-17 * Math.PI) / 180);
        drawRoundedRect(ctx, -8.5 * sx, -6.5 * sy, 17 * sx, 13 * sy, 2.5 * sx);
        ctx.fillStyle = '#FCE008';
        ctx.fill();
        ctx.strokeStyle = '#08080A';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.direction = 'ltr';
        ctx.fillStyle = '#08080A';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(10.5 * sx)}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText('C', 0, 0.5);
        ctx.restore();
      }

      // Centered Chest Number
      if (showNum && numText) {
        ctx.save();
        ctx.direction = 'ltr';
        ctx.fillStyle = numCol;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        if (!isWhiteKit) {
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 3;
          ctx.shadowOffsetY = 1.5;
        }
        ctx.font = `800 ${Math.round(31 * sx)}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText(toLatinDigits(numText), px(50), py(64));
        ctx.restore();
      }

      ctx.restore();
    };

    // 5. DRAW 11 PLAYERS SORTED BY DEPTH (v ascending so front players layer cleanly)
    const baseJerseyW = isStory ? 74 : isSquare ? 58 : 68;
    const baseNameFontSize = isStory ? 15 : isSquare ? 12 : 14;

    const sortedNodes = lineup.players
      .map((player, idx) => {
        const rawCoords = getSlotCoords(player, idx, lineup.formation);
        const uv = mapSlotCoordsToBluePitchUV(rawCoords);
        return { player, idx, uv };
      })
      .sort((a, b) => a.uv.v - b.uv.v);

    for (const { player, idx, uv } of sortedNodes) {
      const proj = projectBluePitchPoint(uv.u, uv.v, pitchM);
      const isGk = idx === 0;
      const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
      const trimHex = isGk
        ? deriveJerseyTrimColor(kitHex)
        : deriveJerseyTrimColor(kitHex, lineup.jerseyTrimColor);

      const jW = Math.round(baseJerseyW * proj.scale);
      const jH = Math.round(jW * 0.9);
      const plateFontSize = Math.max(
        10.5,
        Math.round(baseNameFontSize * (0.9 + (proj.scale - 0.87) * 0.65))
      );
      const plateH = Math.round(plateFontSize + 9);
      const plateMinW = Math.round(74 * proj.scale);
      const plateMaxW = Math.round(108 * proj.scale);

      const pImg = playerImgs[idx];
      const usePhoto = Boolean(displayMode !== 'jerseys' && pImg && pImg.width > 0);
      const pSize = Math.round(jW * 0.92);
      const totalNodeH = (usePhoto ? pSize : jH) + plateH - (usePhoto ? 5 : 4);
      const topNodeY = proj.y - totalNodeH / 2;

      if (usePhoto && pImg) {
        const r = pSize / 2;
        const pCy = topNodeY + r;
        const ringColor = isGk ? '#38BDF8' : '#FFFFFF';
        ctx.save();
        ctx.shadowColor = 'rgba(0, 8, 30, 0.62)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(proj.x, pCy, r, 0, Math.PI * 2);
        const studioGrad = ctx.createRadialGradient(
          proj.x,
          pCy - r * 0.48,
          r * 0.1,
          proj.x,
          pCy,
          r
        );
        studioGrad.addColorStop(0, '#1344AD');
        studioGrad.addColorStop(0.62, '#051B52');
        studioGrad.addColorStop(1, '#020A22');
        ctx.fillStyle = studioGrad;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();
        const imgRatio = pImg.width / pImg.height;
        let dw = pSize;
        let dh = pSize;
        if (imgRatio > 1) dw = pSize * imgRatio;
        else dh = pSize / imgRatio;
        ctx.drawImage(pImg, proj.x - dw / 2, pCy - r, dw, dh);
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.arc(proj.x, pCy, r, 0, Math.PI * 2);
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();

        // Top-left Jersey Number Badge (unobstructed above nameplate)
        if (lineup.showNumbers && player.number) {
          const badgeR = Math.max(11, Math.round(pSize * 0.19));
          const bx = proj.x - r + badgeR * 0.35;
          const by = pCy - r + badgeR * 0.35;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.78)';
          ctx.shadowBlur = 7;
          ctx.shadowOffsetY = 2.5;
          ctx.beginPath();
          ctx.arc(bx, by, badgeR, 0, Math.PI * 2);
          ctx.fillStyle = '#031036';
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = yellowHex;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.direction = 'ltr';
          ctx.fillStyle = yellowHex;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${Math.max(11.5, Math.round(pSize * 0.22))}px "Barlow Condensed", sans-serif`;
          ctx.fillText(toLatinDigits(player.number), bx, by + 0.5);
          ctx.restore();
        }

        // Top-right Captain Armband Badge
        if (player.isCaptain) {
          const capR = Math.max(9.5, Math.round(pSize * 0.165));
          const capX = proj.x + r - capR * 0.35;
          const capY = pCy - r + capR * 0.35;
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetY = 2;
          ctx.beginPath();
          ctx.arc(capX, capY, capR, 0, Math.PI * 2);
          ctx.fillStyle = yellowHex;
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = '#08080A';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.direction = 'ltr';
          ctx.fillStyle = '#08080A';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${Math.max(10.5, Math.round(pSize * 0.2))}px "Barlow Condensed", sans-serif`;
          ctx.fillText('C', capX, capY + 0.5);
          ctx.restore();
        }
      } else {
        drawRealistic3DJerseyCanvas(
          proj.x,
          topNodeY + jH / 2,
          jW,
          jH,
          kitHex,
          trimHex,
          player.number,
          lineup.showNumbers,
          Boolean(player.isCaptain)
        );
      }

      // Vivid Yellow Nameplate directly below player portrait/jersey
      const labelText =
        player.name.trim() || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`;
      ctx.save();
      ctx.font = `900 ${plateFontSize}px ${fontDef.canvasFamily}`;
      ctx.direction = isFrLang ? 'ltr' : 'rtl';
      const measuredW = ctx.measureText(labelText).width;
      const plateW = Math.min(plateMaxW, Math.max(plateMinW, Math.ceil(measuredW) + 20));
      const plateX = proj.x - plateW / 2;
      const plateY = topNodeY + (usePhoto ? pSize - 5 : jH - 4);

      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 4;
      drawRoundedRect(ctx, plateX, plateY, plateW, plateH, 3);
      ctx.fillStyle = yellowHex;
      ctx.fill();
      ctx.shadowColor = 'transparent';

      ctx.fillStyle = yellowTextHex;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, proj.x, plateY + plateH / 2 + 0.5, plateW - 10);
      ctx.restore();

      // Player Rating Badge (Bottom-Right above Yellow Nameplate, layered on top)
      if (lineup.showRatings) {
        const rBadge = getPlayerRatingBadgeStyle(
          player.rating,
          getTopLineupRating(lineup.players)
        );
        if (rBadge) {
          const rFont = Math.max(10, Math.round(pSize * 0.2));
          const rCx = usePhoto ? proj.x + pSize / 2 - 2 : proj.x + jW / 2 - 4;
          const rCy = usePhoto ? topNodeY + pSize - 11 : topNodeY + jH - 11;
          drawLineupRatingPillCanvas(ctx, rCx, rCy, rBadge, rFont);
        }
      }
    }

    // Optional social handle
    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '700 11.5px "Barlow Condensed", sans-serif';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.fillText(`@${config.socialHandle.trim().replace(/^@/, '')}`, 12, logicalH - 6);
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for lineup-ucl-navy (Night Stadium Royal-Blue / Midnight-Navy Curved Perspective Pitch + Gold Title + Crescent-Underlined Player Busts)
  if (config.template === 'lineup-ucl-navy') {
    const lineup = resolveExpectedLineup(config);
    const fontDef = getLineupFontDef(lineup.fontFamily);
    const isFrLang = config.lang === 'fr';
    const goldHex = config.accentColorOverride || '#ECCB6E';

    if (document.fonts && typeof document.fonts.load === 'function') {
      try {
        await Promise.all([
          document.fonts.load(`800 22px "${fontDef.googleFamilyName}"`),
          document.fonts.load(`900 44px "${fontDef.googleFamilyName}"`),
          document.fonts.load(`800 44px "Barlow Condensed"`),
          document.fonts.load(`900 22px "Cairo"`),
        ]);
      } catch {
        // Fallback silently
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const adjustHexUcl = (hex: string, delta: number) => {
      const cleaned = hex.replace('#', '');
      if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return hex;
      const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
      const r = clamp(parseInt(cleaned.slice(0, 2), 16) + delta);
      const g = clamp(parseInt(cleaned.slice(2, 4), 16) + delta);
      const b = clamp(parseInt(cleaned.slice(4, 6), 16) + delta);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    };

    const isHexLightUcl = (hex: string) => {
      const cleaned = hex.replace('#', '');
      if (cleaned.length !== 6) return false;
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      return (r * 299 + g * 587 + b * 114) / 1000 > 165;
    };

    const rawHeadline = (
      lineup.headline ||
      getDefaultLineupHeadline(
        isLineupOfficial(lineup),
        isFrLang ? 'fr' : 'ar'
      )
    ).trim();
    const isHeadlineLatin = !/[\u0600-\u06FF]/.test(rawHeadline);
    const headlineText = isHeadlineLatin ? rawHeadline.toUpperCase() : rawHeadline;

    const pitchM = getUclNavyPitchMetrics(logicalW, logicalH, config.aspect);
    const p = (u: number, v: number) => projectUclNavyPitchPoint(u, v, pitchM);

    const sampleLine = (
      u0: number,
      v0: number,
      u1: number,
      v1: number,
      steps = 20
    ) => {
      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        pts.push(p(u0 + (u1 - u0) * f, v0 + (v1 - v0) * f));
      }
      return pts;
    };

    const drawPolyPts = (pts: Array<{ x: number; y: number }>, close = true) => {
      if (!pts.length) return;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      if (close) ctx.closePath();
    };

    const displayMode = lineup.playerDisplayMode || 'photos';
    const [bgImg, leagueLogoImg, teamLogoImg, oppLogoImg, ...playerImgs] =
      await Promise.all([
        shouldShowBackdrop && palette.backdropImage
          ? loadImage(palette.backdropImage)
          : Promise.resolve(null),
        config.leagueLogo ? loadImage(config.leagueLogo) : Promise.resolve(null),
        lineup.teamLogo ? loadImage(lineup.teamLogo) : Promise.resolve(null),
        lineup.opponentLogo ? loadImage(lineup.opponentLogo) : Promise.resolve(null),
        ...lineup.players.map((pl) =>
          displayMode !== 'jerseys' && pl.photoUrl
            ? loadImage(pl.photoUrl)
            : Promise.resolve(null)
        ),
      ]);

    // 1. DEEP ROYAL NIGHT SKY BACKGROUND
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      if (visuals.isDefaultColor) {
        bgGrad.addColorStop(0, '#06144A');
        bgGrad.addColorStop(0.24, '#0D2578');
        bgGrad.addColorStop(0.56, '#0B2064');
        bgGrad.addColorStop(1, '#06133D');
      } else {
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.5, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    // 2. ROYAL-BLUE LIT NIGHT STADIUM STANDS PANORAMA
    const stadiumTopY = Math.round(pitchM.topY - (isStory ? 102 : isSquare ? 68 : 82));
    const stadiumH = Math.round(logicalH * 0.48);
    if (bgImg && bgImg.width && bgImg.height) {
      const offCanvas = document.createElement('canvas');
      offCanvas.width = logicalW;
      offCanvas.height = stadiumH;
      const octx = offCanvas.getContext('2d');
      if (octx) {
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / stadiumH;
        let dw = logicalW;
        let dh = stadiumH;
        if (boxAspect > imgAspect) dh = dw / imgAspect;
        else dw = dh * imgAspect;
        octx.drawImage(bgImg, (logicalW - dw) / 2, (stadiumH - dh) / 2, dw, dh);

        octx.globalCompositeOperation = 'color';
        octx.fillStyle = '#1242D4';
        octx.fillRect(0, 0, logicalW, stadiumH);

        octx.globalCompositeOperation = 'destination-in';
        const fadeMask = octx.createLinearGradient(0, 0, 0, stadiumH);
        fadeMask.addColorStop(0, 'rgba(0,0,0,0)');
        fadeMask.addColorStop(0.22, 'rgba(0,0,0,0.92)');
        fadeMask.addColorStop(0.7, 'rgba(0,0,0,0.95)');
        fadeMask.addColorStop(1, 'rgba(0,0,0,0)');
        octx.fillStyle = fadeMask;
        octx.fillRect(0, 0, logicalW, stadiumH);

        ctx.save();
        ctx.globalAlpha = Math.min(0.68, palette.backdropOpacity + 0.14);
        ctx.drawImage(offCanvas, 0, stadiumTopY);
        ctx.restore();
      }
    }

    // 3. BRIGHT STADIUM ROOF FLOODLIGHTS
    if (!isTransparent) {
      for (const fx of [0.08, 0.24, 0.41, 0.59, 0.76, 0.92]) {
        const archOffset = Math.pow((fx - 0.5) * 2, 2) * 14;
        const fy = pitchM.topY - (isStory ? 54 : isSquare ? 36 : 44) - archOffset;
        const cx = logicalW * fx;
        const rx = logicalW * 0.16;
        const ry = isSquare ? 26 : 34;

        ctx.save();
        ctx.translate(cx, fy);
        ctx.scale(1, ry / rx);
        const fGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
        fGrad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        fGrad.addColorStop(0.28, 'rgba(186, 230, 253, 0.58)');
        fGrad.addColorStop(0.65, 'rgba(37, 99, 235, 0.22)');
        fGrad.addColorStop(1, 'rgba(29, 78, 216, 0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.ellipse(cx, fy, logicalW * 0.055, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. 3D PERSPECTIVE CURVED-BOTTOM MIDNIGHT-NAVY PITCH
    const outerBoundaryPts: Array<{ x: number; y: number }> = [
      ...sampleLine(0, 0, 1, 0, 14),
      ...sampleLine(1, 0, 1, 1, 14).slice(1),
      ...sampleLine(1, 1, 0, 1, 48).slice(1),
      ...sampleLine(0, 1, 0, 0, 14).slice(1, -1),
    ];

    ctx.save();
    drawPolyPts(outerBoundaryPts, true);
    const pitchGrad = ctx.createLinearGradient(
      0,
      pitchM.topY,
      0,
      pitchM.botEdgeY + pitchM.botCurveSag
    );
    pitchGrad.addColorStop(0, '#12224B');
    pitchGrad.addColorStop(0.44, '#0C1735');
    pitchGrad.addColorStop(1, '#070E23');
    ctx.fillStyle = pitchGrad;
    ctx.fill();
    ctx.clip();

    for (let i = 0; i < 10; i++) {
      if (i % 2 === 1) {
        const v0 = i / 10;
        const v1 = (i + 1) / 10;
        drawPolyPts(
          [...sampleLine(0, v0, 1, v0, 18), ...sampleLine(1, v1, 0, v1, 18)],
          true
        );
        ctx.fillStyle = 'rgba(147, 197, 253, 0.032)';
        ctx.fill();
      }
    }

    const topGlow = ctx.createRadialGradient(
      logicalW * 0.5,
      pitchM.topY,
      10,
      logicalW * 0.5,
      pitchM.topY,
      logicalW * 0.72
    );
    topGlow.addColorStop(0, 'rgba(59, 130, 246, 0.26)');
    topGlow.addColorStop(0.55, 'rgba(30, 58, 138, 0.06)');
    topGlow.addColorStop(1, 'rgba(5, 10, 26, 0.25)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(0, pitchM.topY, logicalW, logicalH - pitchM.topY);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = 'rgba(226, 237, 255, 0.86)';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    drawPolyPts(outerBoundaryPts, true);
    ctx.stroke();

    drawPolyPts(sampleLine(0, 0.455, 1, 0.455, 24), false);
    ctx.stroke();

    const centerCirclePts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      centerCirclePts.push(p(0.5 + 0.16 * Math.cos(a), 0.455 + 0.105 * Math.sin(a)));
    }
    drawPolyPts(centerCirclePts, true);
    ctx.stroke();

    drawPolyPts(
      [
        ...sampleLine(0.24, 0, 0.76, 0, 8),
        ...sampleLine(0.76, 0, 0.76, 0.145, 6).slice(1),
        ...sampleLine(0.76, 0.145, 0.24, 0.145, 12).slice(1),
        ...sampleLine(0.24, 0.145, 0.24, 0, 6).slice(1, -1),
      ],
      true
    );
    ctx.stroke();
    drawPolyPts(
      [
        ...sampleLine(0.375, 0, 0.625, 0, 6),
        ...sampleLine(0.625, 0, 0.625, 0.055, 4).slice(1),
        ...sampleLine(0.625, 0.055, 0.375, 0.055, 8).slice(1),
        ...sampleLine(0.375, 0.055, 0.375, 0, 4).slice(1, -1),
      ],
      true
    );
    ctx.stroke();
    const topArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * 0.21 + (i / 28) * Math.PI * 0.58;
      topArcPts.push(p(0.5 + 0.115 * Math.cos(a), 0.1 + 0.075 * Math.sin(a)));
    }
    drawPolyPts(topArcPts, false);
    ctx.stroke();

    drawPolyPts(
      [
        ...sampleLine(0.195, 0.725, 0.805, 0.725, 16),
        ...sampleLine(0.805, 0.725, 0.805, 1, 8).slice(1),
        ...sampleLine(0.805, 1, 0.195, 1, 24).slice(1),
        ...sampleLine(0.195, 1, 0.195, 0.725, 8).slice(1, -1),
      ],
      true
    );
    ctx.stroke();
    drawPolyPts(
      [
        ...sampleLine(0.335, 0.865, 0.665, 0.865, 12),
        ...sampleLine(0.665, 0.865, 0.665, 1, 6).slice(1),
        ...sampleLine(0.665, 1, 0.335, 1, 16).slice(1),
        ...sampleLine(0.335, 1, 0.335, 0.865, 6).slice(1, -1),
      ],
      true
    );
    ctx.stroke();
    const botArcPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI * 1.19 + (i / 32) * Math.PI * 0.62;
      botArcPts.push(p(0.5 + 0.135 * Math.cos(a), 0.78 + 0.088 * Math.sin(a)));
    }
    drawPolyPts(botArcPts, false);
    ctx.stroke();
    ctx.restore();

    // 5. TOP CENTERED FROSTED-GLASS HEADER STRIP
    const topBarY = isStory ? 30 : isSquare ? 12 : 16;
    const topBoxH = Math.max(26, Math.min(58, Math.round((isStory ? 44 : isSquare ? 34 : 40) * logoScale)));
    const compBoxW = isSquare ? 104 : 122;
    const dividerGap = 12;
    const clubGap = 8;
    const totalTopW = compBoxW + dividerGap + 1.5 + dividerGap + topBoxH * 2 + clubGap;
    const uclShift = resolveCenteredBlockShiftX(config.contentAlign, 68);
    const startTopX = (logicalW - totalTopW) / 2 + uclShift;

    const drawGlassBox = (x: number, y: number, w: number, h: number) => {
      drawRoundedRect(ctx, x, y, w, h, 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    const drawContainImageInBox = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number,
      pad = 5
    ) => {
      const maxW = w - pad * 2;
      const maxH = h - pad * 2;
      const ratio = img.width / img.height;
      let dw = maxW;
      let dh = maxW / ratio;
      if (dh > maxH) {
        dh = maxH;
        dw = maxH * ratio;
      }
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    ctx.save();
    drawGlassBox(startTopX, topBarY, compBoxW, topBoxH);
    if (leagueLogoImg && leagueLogoImg.width > 0) {
      drawContainImageInBox(leagueLogoImg, startTopX, topBarY, compBoxW, topBoxH, 5);
    } else {
      const compLabel = (
        lineup.subHeadline ||
        config.leagueBadgeText ||
        config.tournamentTitle ||
        'CHAMPIONS LEAGUE'
      ).trim();
      ctx.fillStyle = '#FFFFFF';
      ctx.direction = isFrLang ? 'ltr' : 'rtl';
      ctx.font = `900 ${isSquare ? 10.5 : 11.5}px ${fontDef.canvasFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(compLabel, startTopX + compBoxW / 2, topBarY + topBoxH / 2 + 0.5, compBoxW - 14);
    }

    const divX = startTopX + compBoxW + dividerGap;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillRect(divX, topBarY, 1.5, topBoxH);

    const drawClubGlassBox = (
      bx: number,
      img: HTMLImageElement | null,
      rawUrl: string | undefined,
      fallbackName?: string
    ) => {
      drawGlassBox(bx, topBarY, topBoxH, topBoxH);
      const cx = bx + topBoxH / 2;
      const cy = topBarY + topBoxH / 2;
      const fallbackFlag = inferLineupFlagId(fallbackName);
      if (img && img.width > 0) {
        if (rawUrl && isCircularFlagUrl(rawUrl)) {
          const r = topBoxH * 0.34;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.clip();
          const ratio = img.width / img.height;
          let dw = r * 2;
          let dh = r * 2;
          if (ratio > 1) dw = r * 2 * ratio;
          else dh = (r * 2) / ratio;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
          ctx.restore();
        } else {
          drawContainImageInBox(img, bx, topBarY, topBoxH, topBoxH, 4.5);
        }
      } else if (fallbackFlag) {
        drawFlagOnCanvas(ctx, fallbackFlag, cx, cy, topBoxH * 0.34);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 12px "Cairo", sans-serif`;
        ctx.fillText((fallbackName || '?').trim().slice(0, 2).toUpperCase(), cx, cy + 0.5);
      }
    };

    const oppBoxX = divX + 1.5 + dividerGap;
    const teamBoxX = oppBoxX + topBoxH + clubGap;
    drawClubGlassBox(oppBoxX, oppLogoImg, lineup.opponentLogo, lineup.opponentName);
    drawClubGlassBox(
      teamBoxX,
      teamLogoImg,
      lineup.teamLogo,
      lineup.teamName || lineup.teamNameEn
    );
    ctx.restore();

    // 6. HERO BRUSHED CHAMPAGNE-GOLD METALLIC DISPLAY TITLE
    const titleTopY = topBarY + topBoxH + (isStory ? 14 : isSquare ? 6 : 10);
    const baseTitleSize = isStory ? 48 : isSquare ? 38 : 45;
    const headlineFontSize =
      headlineText.length > 22
        ? Math.round(baseTitleSize * 0.68)
        : headlineText.length > 16
        ? Math.round(baseTitleSize * 0.82)
        : baseTitleSize;

    ctx.save();
    ctx.direction = isHeadlineLatin ? 'ltr' : isFrLang ? 'ltr' : 'rtl';
    ctx.font = `900 ${headlineFontSize}px ${
      isHeadlineLatin ? '"Barlow Condensed", "Cairo", sans-serif' : fontDef.canvasFamily
    }`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    const titleGrad = ctx.createLinearGradient(0, titleTopY, 0, titleTopY + headlineFontSize);
    if (config.accentColorOverride) {
      titleGrad.addColorStop(0, '#FFFDF2');
      titleGrad.addColorStop(0.52, goldHex);
      titleGrad.addColorStop(1, adjustHexUcl(goldHex, -36));
    } else {
      titleGrad.addColorStop(0, '#FCF3C4');
      titleGrad.addColorStop(0.44, '#E8C96D');
      titleGrad.addColorStop(0.8, '#C29839');
      titleGrad.addColorStop(1, '#EBD182');
    }
    ctx.shadowColor = 'rgba(0, 6, 26, 0.78)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = titleGrad;
    ctx.fillText(headlineText, logicalW / 2, titleTopY + 2, logicalW - 28);
    ctx.restore();

    // 7. 11 PLAYERS — OPEN-TOP PORTRAIT BUSTS + BRIGHT WHITE CRESCENT RIM + GOLD NAMES
    const baseBustW = isStory ? 78 : isSquare ? 55 : 68;
    const baseNameSize = isStory ? 13 : isSquare ? 10.5 : 12;

    const sortedNodes = lineup.players
      .map((player, idx) => {
        const rawCoords = getSlotCoords(player, idx, lineup.formation);
        const uv = mapSlotCoordsToUclNavyUV(rawCoords);
        return { player, idx, uv };
      })
      .sort((a, b) => a.uv.v - b.uv.v);

    for (const { player, idx, uv } of sortedNodes) {
      const proj = projectUclNavyPitchPoint(uv.u, uv.v, pitchM);
      const isGk = idx === 0;
      const kitHex = isGk ? lineup.gkJerseyColor : lineup.jerseyColor;
      const trimHex = isGk
        ? deriveJerseyTrimColor(kitHex)
        : deriveJerseyTrimColor(kitHex, lineup.jerseyTrimColor);
      const lightKit = adjustHexUcl(kitHex, 26);
      const darkKit = adjustHexUcl(kitHex, -42);
      const isWhiteKit = isHexLightUcl(kitHex);
      const numCol = isWhiteKit ? '#0B132B' : '#FFFFFF';

      const bustW = Math.round(baseBustW * proj.scale);
      const bustH = Math.round(bustW * 0.79);
      const sx = bustW / 100;
      const sy = bustH / 79;

      const nameSize = Math.max(
        10,
        Math.round(baseNameSize * (0.94 + (proj.scale - 0.9) * 0.5))
      );
      const totalH = bustH + nameSize + 3;
      const ox = proj.x - bustW / 2;
      const oy = proj.y - totalH / 2;
      const bx = (v: number) => ox + v * sx;
      const by = (v: number) => oy + v * sy;

      const pImg = playerImgs[idx];
      const usePhoto = Boolean(displayMode !== 'jerseys' && pImg && pImg.width > 0);

      const traceBustClip = () => {
        ctx.beginPath();
        ctx.moveTo(bx(4), by(30));
        ctx.bezierCurveTo(bx(4), by(4), bx(24), by(0), bx(50), by(0));
        ctx.bezierCurveTo(bx(76), by(0), bx(96), by(4), bx(96), by(30));
        ctx.lineTo(bx(96), by(63));
        ctx.quadraticCurveTo(bx(50), by(83), bx(4), by(63));
        ctx.closePath();
      };

      ctx.save();
      traceBustClip();
      ctx.clip();

      if (usePhoto && pImg) {
        const boxW = 92 * sx;
        const boxH = 77 * sy;
        const imgRatio = pImg.width / pImg.height;
        const boxRatio = boxW / boxH;
        let dw = boxW;
        let dh = boxH;
        if (imgRatio > boxRatio) {
          dw = boxH * imgRatio;
        } else {
          dh = boxW / imgRatio;
        }
        ctx.drawImage(pImg, bx(50) - dw / 2, by(0), dw, dh);
      } else {
        ctx.beginPath();
        ctx.arc(bx(50), by(24), 14.5 * sx, 0, Math.PI * 2);
        ctx.fillStyle = '#1E2F5C';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 1.2 * sx;
        ctx.stroke();

        const kitGrad = ctx.createLinearGradient(bx(12), by(39), bx(88), by(79));
        kitGrad.addColorStop(0, lightKit);
        kitGrad.addColorStop(0.52, kitHex);
        kitGrad.addColorStop(1, darkKit);
        ctx.beginPath();
        ctx.moveTo(bx(12), by(72));
        ctx.bezierCurveTo(bx(15), by(48), bx(28), by(41), bx(40), by(39));
        ctx.lineTo(bx(50), by(46));
        ctx.lineTo(bx(60), by(39));
        ctx.bezierCurveTo(bx(72), by(41), bx(85), by(48), bx(88), by(72));
        ctx.lineTo(bx(88), by(79));
        ctx.lineTo(bx(12), by(79));
        ctx.closePath();
        ctx.fillStyle = kitGrad;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(bx(39), by(39));
        ctx.quadraticCurveTo(bx(50), by(49), bx(61), by(39));
        ctx.strokeStyle = trimHex;
        ctx.lineWidth = 3.5 * sx;
        ctx.lineCap = 'round';
        ctx.stroke();

        if (lineup.showNumbers && player.number) {
          ctx.direction = 'ltr';
          ctx.fillStyle = numCol;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${Math.round(21 * sx)}px "Barlow Condensed", "Cairo", sans-serif`;
          ctx.fillText(toLatinDigits(player.number), bx(50), by(61));
        }
      }
      ctx.restore();

      // Bright White Curved Crescent Rim beneath shoulders
      ctx.save();
      ctx.shadowColor = 'rgba(0, 6, 24, 0.78)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2.5;
      ctx.beginPath();
      ctx.moveTo(bx(6), by(63.5));
      ctx.quadraticCurveTo(bx(50), by(83.5), bx(94), by(63.5));
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(2, 2.8 * sx);
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();

      if (player.isCaptain) {
        const capR = 8;
        const capX = ox + bustW - capR;
        const capY = oy + 2 + capR;
        ctx.save();
        ctx.beginPath();
        ctx.arc(capX, capY, capR, 0, Math.PI * 2);
        ctx.fillStyle = goldHex;
        ctx.fill();
        ctx.strokeStyle = '#070E23';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.direction = 'ltr';
        ctx.fillStyle = '#070E23';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 9.5px "Barlow Condensed", sans-serif';
        ctx.fillText('C', capX, capY + 0.5);
        ctx.restore();
      }

      if (usePhoto && lineup.showNumbers && player.number) {
        const numR = 8.5;
        const numX = ox + numR;
        const numY = oy + 2 + numR;
        ctx.save();
        ctx.beginPath();
        ctx.arc(numX, numY, numR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(6, 17, 53, 0.92)';
        ctx.fill();
        ctx.strokeStyle = goldHex;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.direction = 'ltr';
        ctx.fillStyle = goldHex;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 10px "Barlow Condensed", sans-serif';
        ctx.fillText(toLatinDigits(player.number), numX, numY + 0.5);
        ctx.restore();
      }

      // Player Rating Pill (Lower-Right of Bust)
      if (lineup.showRatings) {
        const rBadge = getPlayerRatingBadgeStyle(
          player.rating,
          getTopLineupRating(lineup.players)
        );
        if (rBadge) {
          drawLineupRatingPillCanvas(
            ctx,
            ox + bustW - 4,
            oy + bustH - 10,
            rBadge,
            Math.max(9.5, Math.round(bustW * 0.165))
          );
        }
      }

      const rawName =
        player.name.trim() || `${isFrLang ? 'Joueur' : 'لاعب'} ${idx + 1}`;
      const isNameLatin = !/[\u0600-\u06FF]/.test(rawName);
      const displayName = isNameLatin ? rawName.toUpperCase() : rawName;
      ctx.save();
      ctx.direction = isNameLatin ? 'ltr' : isFrLang ? 'ltr' : 'rtl';
      ctx.font = `800 ${nameSize}px ${
        isNameLatin ? '"Barlow Condensed", "Cairo", sans-serif' : fontDef.canvasFamily
      }`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.shadowColor = 'rgba(0, 4, 18, 0.95)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = config.accentColorOverride ? goldHex : '#F0CF74';
      ctx.fillText(displayName, proj.x, oy + bustH + 1, Math.round(bustW * 1.44));
      ctx.restore();
    }

    // 8. BOTTOM CENTERED WHITE-RINGED CIRCULAR CLUB EMBLEM
    const botCenterPt = p(0.5, 1);
    const bottomEmblemSize = Math.round((isStory ? 38 : isSquare ? 30 : 34) * logoScale);
    const bottomEmblemR = bottomEmblemSize / 2;
    const bottomEmblemCy = Math.min(
      logicalH - bottomEmblemR - 6,
      botCenterPt.y + (logicalH - botCenterPt.y) * 0.52
    );
    const teamFallbackFlag = inferLineupFlagId(lineup.teamName || lineup.teamNameEn);

    ctx.save();
    ctx.shadowColor = 'rgba(0, 4, 20, 0.75)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.arc(logicalW / 2, bottomEmblemCy, bottomEmblemR, 0, Math.PI * 2);
    ctx.fillStyle = '#0A1A4A';
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();

    if (teamLogoImg && teamLogoImg.width > 0) {
      if (lineup.teamLogo && isCircularFlagUrl(lineup.teamLogo)) {
        const ratio = teamLogoImg.width / teamLogoImg.height;
        let dw = bottomEmblemSize;
        let dh = bottomEmblemSize;
        if (ratio > 1) dw = bottomEmblemSize * ratio;
        else dh = bottomEmblemSize / ratio;
        ctx.drawImage(
          teamLogoImg,
          logicalW / 2 - dw / 2,
          bottomEmblemCy - dh / 2,
          dw,
          dh
        );
      } else {
        drawContainImageInBox(
          teamLogoImg,
          logicalW / 2 - bottomEmblemR,
          bottomEmblemCy - bottomEmblemR,
          bottomEmblemSize,
          bottomEmblemSize,
          4
        );
      }
    } else if (teamFallbackFlag) {
      drawFlagOnCanvas(ctx, teamFallbackFlag, logicalW / 2, bottomEmblemCy, bottomEmblemR - 3);
    } else {
      const cx = logicalW / 2;
      const cy = bottomEmblemCy;
      ctx.fillStyle = goldHex;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx + 7, cy - 5);
      ctx.lineTo(cx + 7, cy + 1);
      ctx.quadraticCurveTo(cx + 6.5, cy + 6.5, cx, cy + 9);
      ctx.quadraticCurveTo(cx - 6.5, cy + 6.5, cx - 7, cy + 1);
      ctx.lineTo(cx - 7, cy - 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.arc(logicalW / 2, bottomEmblemCy, bottomEmblemR, 0, Math.PI * 2);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.font = '700 11px "Barlow Condensed", sans-serif';
      ctx.fillStyle = 'rgba(240, 207, 116, 0.72)';
      ctx.fillText(`@${config.socialHandle.trim().replace(/^@/, '')}`, 12, logicalH - 6);
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for fulltime-result-frame (Full-bleed Match Photo + White Open Bracket + Neon Score + Scorers)
  if (config.template === 'fulltime-result-frame') {
    const res = resolveFulltimeResultConfig(config);
    const isFrLang = config.lang === 'fr';
    const limeHex = config.accentColorOverride || '#DCF41A';
    const bgPhotoUrl = res.backgroundImageUrl
      ? ensureProxiedUrl(res.backgroundImageUrl)
      : undefined;
    const bgScale = res.backgroundScale ?? 1;
    const bgOffX = res.backgroundOffsetX ?? 0;
    const bgOffY = res.backgroundOffsetY ?? 0;
    const scrimFactor = Math.max(0.4, Math.min(1.2, (res.scrimIntensity ?? 84) / 84));

    const compLogoProxied = res.competitionLogo
      ? ensureProxiedUrl(res.competitionLogo)
      : undefined;
    const homeLogoProxied = res.homeLogo ? ensureProxiedUrl(res.homeLogo) : undefined;
    const awayLogoProxied = res.awayLogo ? ensureProxiedUrl(res.awayLogo) : undefined;
    const [bgPhotoImg, compLogoImg, homeLogoImg, awayLogoImg] = await Promise.all([
      !isTransparent && bgPhotoUrl ? loadImage(bgPhotoUrl) : Promise.resolve(null),
      compLogoProxied ? loadImage(compLogoProxied) : Promise.resolve(null),
      homeLogoProxied ? loadImage(homeLogoProxied) : Promise.resolve(null),
      awayLogoProxied ? loadImage(awayLogoProxied) : Promise.resolve(null),
    ]);

    // 1. Base Background + Full-Bleed Action Photo
    if (!isTransparent) {
      const baseGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      baseGrad.addColorStop(0, bgStops[0] || '#0B0F17');
      baseGrad.addColorStop(0.55, bgStops[1] || '#07090D');
      baseGrad.addColorStop(1, bgStops[2] || '#030406');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      if (bgPhotoImg && bgPhotoImg.width > 0 && bgPhotoImg.height > 0) {
        const imgAspect = bgPhotoImg.width / bgPhotoImg.height;
        const boxAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = dw / imgAspect;
        let dx = 0;
        let dy = 0;
        if (boxAspect < imgAspect) {
          dh = logicalH;
          dw = dh * imgAspect;
          dx = (logicalW - dw) / 2;
          dy = 0;
        } else {
          dw = logicalW;
          dh = dw / imgAspect;
          dx = 0;
          dy = 0;
        }
        ctx.save();
        ctx.translate(
          logicalW / 2 + (bgOffX / 100) * logicalW,
          logicalH / 2 + (bgOffY / 100) * logicalH
        );
        ctx.scale(bgScale, bgScale);
        ctx.translate(-logicalW / 2, -logicalH / 2);
        ctx.drawImage(bgPhotoImg, dx, dy, dw, dh);
        ctx.restore();

        // 2. Cinematic Bottom Dark Scrim (only over photo)
        const scrimGrad = ctx.createLinearGradient(0, logicalH * 0.36, 0, logicalH);
        scrimGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
        scrimGrad.addColorStop(
          0.28,
          `rgba(4, 6, 10, ${(0.38 * scrimFactor).toFixed(2)})`
        );
        scrimGrad.addColorStop(
          0.625,
          `rgba(3, 5, 8, ${Math.min(0.92, 0.82 * scrimFactor).toFixed(2)})`
        );
        scrimGrad.addColorStop(
          1,
          `rgba(2, 3, 5, ${Math.min(0.98, 0.96 * scrimFactor).toFixed(2)})`
        );
        ctx.fillStyle = scrimGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }
    }

    // 3. Optional Brand Mark (only if user configured brandName)
    if (config.brandName.trim()) {
      const label = config.brandName.trim().slice(0, 6);
      ctx.save();
      ctx.font = '900 14px "Barlow Condensed", "Cairo", sans-serif';
      const wText = ctx.measureText(label).width;
      const badgeW = Math.max(46, Math.ceil(wText) + 20);
      const badgeH = 46;
      const bx = logicalW - 16 - badgeW;
      const by = 16;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      drawRoundedRect(ctx, bx, by, badgeW, badgeH, badgeH / 2);
      ctx.fillStyle = limeHex;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#08080A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + badgeW / 2, by + badgeH / 2 + 0.5);
      ctx.restore();
    }

    // 4. White Open-Bottom Rounded Bracket Frame
    const frameMarginX = Math.round(logicalW * 0.035);
    const frameW = logicalW - frameMarginX * 2;
    const frameTopY = Math.round(logicalH * (isStory ? 0.595 : isSquare ? 0.505 : 0.58));
    const frameRadius = 15;
    const compText = (res.competitionLabel || 'CAF').trim().toUpperCase();
    const hasCompLogo = Boolean(
      compLogoImg && compLogoImg.width > 0 && compLogoImg.height > 0
    );
    const compFontSize = isSquare ? 22 : 26;
    const compLogoH = isSquare ? 42 : 50;
    const compLogoMaxW = isSquare ? 78 : 94;
    const compGapW = hasCompLogo
      ? compLogoMaxW + 14
      : Math.min(
          frameW * 0.56,
          Math.max(76, compText.length * compFontSize * 0.68 + 26)
        );
    const cx = logicalW / 2;
    const fL = frameMarginX;
    const fR = logicalW - frameMarginX;
    const gapL = cx - compGapW / 2;
    const gapR = cx + compGapW / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Left Side + Top-Left Corner to Center Gap
    ctx.beginPath();
    ctx.moveTo(fL, logicalH + 4);
    ctx.lineTo(fL, frameTopY + frameRadius);
    ctx.quadraticCurveTo(fL, frameTopY, fL + frameRadius, frameTopY);
    ctx.lineTo(gapL, frameTopY);
    ctx.stroke();
    // Center Gap to Top-Right Corner + Right Side
    ctx.beginPath();
    ctx.moveTo(gapR, frameTopY);
    ctx.lineTo(fR - frameRadius, frameTopY);
    ctx.quadraticCurveTo(fR, frameTopY, fR, frameTopY + frameRadius);
    ctx.lineTo(fR, logicalH + 4);
    ctx.stroke();
    ctx.restore();

    // 5. Competition Logo (or Fallback Text) Centered in Top-Border Gap
    ctx.save();
    if (hasCompLogo && compLogoImg) {
      const ratio = compLogoImg.width / compLogoImg.height;
      let dw = compLogoH * ratio;
      let dh = compLogoH;
      if (dw > compLogoMaxW) {
        dw = compLogoMaxW;
        dh = dw / ratio;
      }
      ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.drawImage(compLogoImg, cx - dw / 2, frameTopY - dh / 2, dw, dh);
    } else {
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `italic 900 ${compFontSize}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = limeHex;
      ctx.fillText(compText, cx, frameTopY - 1);
    }
    ctx.restore();

    const ftAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.84,
      fL + 4
    );
    if (ftAlign.scale !== 1) {
      ctx.save();
      ctx.translate(ftAlign.tx, ftAlign.ty);
      ctx.scale(ftAlign.scale, ftAlign.scale);
    }

    // 6. Scoreboard Row: [Left Crest] [1 - 3] [Right Crest]
    const crestSize = Math.round((isStory ? 104 : isSquare ? 88 : 100) * logoScale);
    const scoreFontSize = isStory ? 84 : isSquare ? 68 : 80;
    const scoreRowTop =
      frameTopY + (hasCompLogo ? (isSquare ? 24 : 28) : isSquare ? 18 : 22);
    const crestCy = scoreRowTop + crestSize / 2;
    const leftCrestCx = fL + 16 + crestSize / 2;
    const rightCrestCx = fR - 16 - crestSize / 2;

    const homeFlagResolved =
      res.homeFlag && res.homeFlag !== 'neutral'
        ? res.homeFlag
        : inferLineupFlagId(res.homeTeamName);
    const awayFlagResolved =
      res.awayFlag && res.awayFlag !== 'neutral'
        ? res.awayFlag
        : inferLineupFlagId(res.awayTeamName);

    const drawResultCrestCanvas = (
      ccx: number,
      ccy: number,
      img: HTMLImageElement | null,
      rawUrl: string | undefined,
      flagId: ReturnType<typeof inferLineupFlagId>,
      teamLabel: string
    ) => {
      const r = crestSize / 2;
      const isFlagImg = Boolean(rawUrl && isCircularFlagUrl(rawUrl));

      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      ctx.arc(ccx, ccy, r, 0, Math.PI * 2);
      ctx.fillStyle = img
        ? isFlagImg
          ? '#07090D'
          : 'rgba(255, 255, 255, 0.96)'
        : '#10141C';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.clip();

      if (img && img.width > 0 && img.height > 0) {
        if (isFlagImg) {
          const ratio = img.width / img.height;
          let dw = crestSize;
          let dh = crestSize;
          if (ratio > 1) dw = crestSize * ratio;
          else dh = crestSize / ratio;
          ctx.drawImage(img, ccx - dw / 2, ccy - dh / 2, dw, dh);
        } else {
          const maxBox = crestSize * 0.8;
          const ratio = img.width / img.height;
          let dw = maxBox;
          let dh = maxBox;
          if (ratio > 1) dh = maxBox / ratio;
          else dw = maxBox * ratio;
          ctx.drawImage(img, ccx - dw / 2, ccy - dh / 2, dw, dh);
        }
      } else if (flagId) {
        drawFlagOnCanvas(ctx, flagId, ccx, ccy, r - 1);
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `900 ${Math.round(crestSize * 0.34)}px "Cairo", sans-serif`;
        ctx.fillText((teamLabel || '?').trim().slice(0, 2).toUpperCase(), ccx, ccy + 1);
      }
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(ccx, ccy, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    };

    drawResultCrestCanvas(
      leftCrestCx,
      crestCy,
      awayLogoImg,
      awayLogoProxied,
      awayFlagResolved,
      res.awayTeamName
    );
    drawResultCrestCanvas(
      rightCrestCx,
      crestCy,
      homeLogoImg,
      homeLogoProxied,
      homeFlagResolved,
      res.homeTeamName
    );

    // Giant Slanted Neon Score Center
    const scoreText = `${toLatinDigits(res.awayScore)} - ${toLatinDigits(res.homeScore)}`;
    ctx.save();
    ctx.translate(cx, crestCy + 2);
    ctx.transform(1, 0, -0.1763, 1, 0, 0); // skewX(-10deg)
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${scoreFontSize}px "Barlow Condensed", "Cairo", sans-serif`;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = limeHex;
    ctx.fillText(scoreText, 0, 0, Math.max(90, frameW - crestSize * 2 - 48));
    ctx.restore();

    // 7. Two-Column Goalscorers & Match Events List
    const maxScorersCol = Math.max(res.homeScorers.length, res.awayScorers.length);
    const scorerFontSize =
      maxScorersCol >= 6
        ? isSquare
          ? 10.5
          : 12
        : maxScorersCol >= 4
        ? isSquare
          ? 12
          : 14
        : isSquare
        ? 14
        : 16.5;
    const ballSize = Math.max(13, Math.round(scorerFontSize * 1.04));
    const rowStep = Math.round(scorerFontSize * 1.48) + 6;
    const scorersTopY = scoreRowTop + crestSize + (isSquare ? 14 : 20);
    const colGap = 12;
    const innerLeft = fL + 14;
    const innerRight = fR - 14;
    const colW = (innerRight - innerLeft - colGap) / 2;
    const leftColCenterX = innerLeft + colW / 2;
    const rightColRightX = innerRight - 4;

    const drawSoccerBallCanvas = (bx: number, by: number, size: number) => {
      const s = size / 24;
      const ox = bx - size / 2;
      const oy = by - size / 2;
      const drawPoly = (pts: Array<[number, number]>) => {
        ctx.beginPath();
        pts.forEach(([px, py], i) => {
          if (i === 0) ctx.moveTo(ox + px * s, oy + py * s);
          else ctx.lineTo(ox + px * s, oy + py * s);
        });
        ctx.closePath();
        ctx.fill();
      };
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      ctx.beginPath();
      ctx.arc(bx, by, 10.8 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = Math.max(1, 1.2 * s);
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      drawPoly([
        [12, 7.2],
        [15.8, 9.9],
        [14.3, 14.4],
        [9.7, 14.4],
        [8.2, 9.9],
      ]);
      drawPoly([
        [12, 1.6],
        [15, 3.8],
        [12, 5.3],
        [9, 3.8],
      ]);
      drawPoly([
        [21.2, 8.4],
        [19.6, 12],
        [17.5, 10.2],
        [18.6, 6.8],
      ]);
      drawPoly([
        [2.8, 8.4],
        [5.4, 6.8],
        [6.5, 10.2],
        [4.4, 12],
      ]);
      drawPoly([
        [18.3, 19.4],
        [15.2, 17.9],
        [16.5, 15.3],
        [19.9, 16.1],
      ]);
      drawPoly([
        [5.7, 19.4],
        [4.1, 16.1],
        [7.5, 15.3],
        [8.8, 17.9],
      ]);
      ctx.restore();
    };

    const drawMissedCrossCanvas = (mx: number, my: number, size: number) => {
      const half = size * 0.34;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1;
      ctx.strokeStyle = '#E11D48';
      ctx.lineWidth = Math.max(2.4, size * 0.18);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mx - half, my - half);
      ctx.lineTo(mx + half, my + half);
      ctx.moveTo(mx + half, my - half);
      ctx.lineTo(mx - half, my + half);
      ctx.stroke();
      ctx.restore();
    };

    const drawScorerColumn = (
      items: typeof res.homeScorers,
      align: 'left' | 'right'
    ) => {
      items.forEach((item, idx) => {
        const cyRow = scorersTopY + idx * rowStep + scorerFontSize * 0.6;
        if (cyRow > logicalH - 18) return;

        const cleanMin = toLatinDigits((item.minute || '').replace(/['"′″]/g, '').trim());
        const minLabel = cleanMin ? `${cleanMin}"` : '';
        const suffix =
          item.kind === 'penalty'
            ? isFrLang
              ? ' (P)'
              : ' (ج)'
            : item.kind === 'own_goal'
            ? isFrLang
              ? ' (CSC)'
              : ' (ع)'
            : '';
        const nameText = `${item.playerName || '—'}${suffix}`;

        const itemGap = 6;
        const crossSize = Math.round(ballSize * 0.92);
        const iconW =
          item.kind === 'red_card' ? Math.round(ballSize * 0.72) : ballSize;
        const hasCross = item.kind === 'missed_penalty';

        ctx.save();
        ctx.font = `800 ${scorerFontSize}px "Cairo", "Tajawal", sans-serif`;
        const minW = minLabel ? ctx.measureText(minLabel).width : 0;
        const fixedIconsW =
          iconW +
          (hasCross ? crossSize + itemGap : 0) +
          (minLabel ? minW + itemGap : 0) +
          itemGap;
        const maxNameW = Math.max(40, colW - fixedIconsW - 4);
        const rawNameW = ctx.measureText(nameText).width;
        const nameW = Math.min(rawNameW, maxNameW);
        const totalW =
          (hasCross ? crossSize + itemGap : 0) +
          iconW +
          itemGap +
          nameW +
          (minLabel ? itemGap + minW : 0);

        if (!isFrLang) {
          // RTL visual order (right -> left): [optional red X] [ball/card] [playerName] [minute"]
          let cursorRightX =
            align === 'right'
              ? rightColRightX
              : Math.min(innerLeft + colW - 2, leftColCenterX + totalW / 2);

          if (hasCross) {
            drawMissedCrossCanvas(cursorRightX - crossSize / 2, cyRow, crossSize);
            cursorRightX -= crossSize + itemGap;
          }

          if (item.kind === 'red_card') {
            const cw = Math.round(ballSize * 0.72);
            const ch = Math.round(ballSize * 0.95);
            drawRoundedRect(ctx, cursorRightX - cw, cyRow - ch / 2, cw, ch, 2);
            ctx.fillStyle = '#EF4444';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 1;
            ctx.stroke();
            cursorRightX -= cw + itemGap;
          } else {
            drawSoccerBallCanvas(cursorRightX - ballSize / 2, cyRow, ballSize);
            cursorRightX -= ballSize + itemGap;
          }

          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetY = 2;
          ctx.fillStyle = '#FFFFFF';
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(nameText, cursorRightX, cyRow + 0.5, maxNameW);
          cursorRightX -= nameW + itemGap;

          if (minLabel) {
            ctx.direction = 'ltr';
            ctx.textAlign = 'right';
            ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.fillText(minLabel, cursorRightX, cyRow + 0.5);
          }
        } else {
          // LTR visual order (left -> right): [optional red X] [ball/card] [playerName] [minute"]
          let cursorLeftX =
            align === 'right'
              ? Math.max(innerLeft + colW + colGap, rightColRightX - totalW)
              : innerLeft + 4;

          if (hasCross) {
            drawMissedCrossCanvas(cursorLeftX + crossSize / 2, cyRow, crossSize);
            cursorLeftX += crossSize + itemGap;
          }

          if (item.kind === 'red_card') {
            const cw = Math.round(ballSize * 0.72);
            const ch = Math.round(ballSize * 0.95);
            drawRoundedRect(ctx, cursorLeftX, cyRow - ch / 2, cw, ch, 2);
            ctx.fillStyle = '#EF4444';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            ctx.lineWidth = 1;
            ctx.stroke();
            cursorLeftX += cw + itemGap;
          } else {
            drawSoccerBallCanvas(cursorLeftX + ballSize / 2, cyRow, ballSize);
            cursorLeftX += ballSize + itemGap;
          }

          ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
          ctx.shadowBlur = 6;
          ctx.shadowOffsetY = 2;
          ctx.fillStyle = '#FFFFFF';
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(nameText, cursorLeftX, cyRow + 0.5, maxNameW);
          cursorLeftX += nameW + itemGap;

          if (minLabel) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.fillText(minLabel, cursorLeftX, cyRow + 0.5);
          }
        }
        ctx.restore();
      });
    };

    drawScorerColumn(res.awayScorers, 'left');
    drawScorerColumn(res.homeScorers, 'right');

    // Optional social handle
    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '700 11.5px "Barlow Condensed", sans-serif';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
      ctx.shadowBlur = 4;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
      ctx.fillText(`@${config.socialHandle.trim().replace(/^@/, '')}`, cx, logicalH - 8);
      ctx.restore();
    }

    if (ftAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for purple-gold-matchday
  if (config.template === 'purple-gold-matchday') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.52, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const topGlow = ctx.createRadialGradient(
        logicalW * 0.86,
        logicalH * 0.18,
        10,
        logicalW * 0.86,
        logicalH * 0.18,
        logicalW * 0.48
      );
      topGlow.addColorStop(0, 'rgba(56, 12, 86, 0.55)');
      topGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const botGlow = ctx.createRadialGradient(
        logicalW * 0.12,
        logicalH * 0.88,
        10,
        logicalW * 0.12,
        logicalH * 0.88,
        logicalW * 0.42
      );
      botGlow.addColorStop(0, 'rgba(16, 62, 45, 0.42)');
      botGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = botGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        let dw = logicalW;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    const visibleFixtures = config.matches.slice(0, 4);
    const n = Math.max(1, visibleFixtures.length);
    const topPad = isStory ? 22 : n >= 3 ? 10 : 14;
    const bottomPad = isStory ? 12 : 0;
    const headerBannerH = isSquare && n >= 3 ? 30 : n >= 3 ? 32 : 34;
    const headerGap = n >= 3 ? 4 : 6;
    const availH = logicalH - topPad - headerBannerH - headerGap - bottomPad;
    const maxRowH = isStory ? 440 : isSquare ? 360 : 390;
    const rowH = Math.max(116, Math.min(maxRowH, Math.floor(availH / n)));
    const flagSize = Math.round((isStory ? 92 : isSquare ? 72 : 90) * logoScale);
    const flagR = flagSize / 2;
    const vsSize = Math.round(flagSize * 0.43);
    const isCompactDate = n > 2;
    const datePillH = isCompactDate
      ? isSquare
        ? 19
        : 22
      : isSquare
        ? 26
        : 31;
    const datePillW = isCompactDate
      ? isSquare
        ? 140
        : 156
      : isSquare
        ? 182
        : 204;
    const dateFontSize = isCompactDate
      ? isSquare
        ? 12
        : 13.5
      : isSquare
        ? 15
        : 17;
    const datePillRadius = isCompactDate ? 5 : 7;
    const stageW = Math.round(logicalW * 0.61);
    const teamColW = isSquare ? 94 : 114;
    const centerSlotW = isSquare ? 72 : 74;
    const centerTextMaxW = isSquare ? 86 : 92;
    const spreadX = (teamColW + centerSlotW) / 2;
    const useCompactCenterTime = rowH < 225;
    const roundInsideCenter = useCompactCenterTime && rowH < 185;
    const teamNameGap = roundInsideCenter
      ? isSquare
        ? 6
        : 7
      : useCompactCenterTime
        ? 9
        : 11;
    const roundFontSize = roundInsideCenter
      ? 11
      : Math.round(Math.max(13, Math.min(18, rowH * 0.062)));
    const teamFontSize = useCompactCenterTime
      ? isSquare
        ? 10.5
        : 12
      : Math.round(Math.max(12, Math.min(15, rowH * 0.048)));
    const timeFontSize = useCompactCenterTime
      ? isSquare
        ? 21
        : 25
      : Math.round(Math.max(24, Math.min(31, rowH * 0.1)));
    const tzFontSize = useCompactCenterTime
      ? 9.5
      : Math.round(Math.max(10, Math.min(12.5, rowH * 0.04)));
    const dividerH = 3.5;

    const totalRowsH = visibleFixtures.length * rowH;
    const startY = topPad + headerBannerH + headerGap + Math.max(0, (availH - totalRowsH) / 2);

    for (let mi = 0; mi < visibleFixtures.length; mi++) {
      const m = visibleFixtures[mi];
      const isLast = mi === visibleFixtures.length - 1;
      const rowY = startY + mi * rowH;
      const barY = isLast ? rowY + rowH : rowY + rowH - dividerH;

      const pSrc =
        m.awayPlayerUrl ||
        m.homePlayerUrl ||
        (m.portraitSource === 'custom' && m.customPortraitUrl ? m.customPortraitUrl : '');

      const [pImg, homeLogoImg, awayLogoImg] = await Promise.all([
        pSrc ? loadImage(pSrc) : Promise.resolve(null),
        m.homeCustomLogo ? loadImage(m.homeCustomLogo) : Promise.resolve(null),
        m.awayCustomLogo ? loadImage(m.awayCustomLogo) : Promise.resolve(null),
      ]);

      const hasPortrait = Boolean(pImg && pImg.width && pImg.height);
      const playerW = Math.round(Math.min(logicalW * 0.54, Math.max(165, rowH * 0.98)));
      const playerH = Math.round(rowH * 1.13);
      const playerClipW = Math.round(logicalW * 0.62);
      const playerClipH = Math.round(rowH * 1.35);
      const pTransform = m.homePlayerTransform;
      const pScale = (config.purplePlayerScale ?? 1) * (pTransform?.scale ?? 1);
      const pTx = pTransform?.x ?? 0;
      const pTy = pTransform?.y ?? 0;
      const pFlipX = Boolean(pTransform?.flipX);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, logicalW, barY);
      ctx.clip();

      const purpleColLeft = resolveSplitContentLeft(config.contentAlign, logicalW, stageW, 0);
      if (hasPortrait && pImg) {
        const baseScale = Math.min(playerW / pImg.width, playerH / pImg.height);
        const dw = pImg.width * baseScale * pScale;
        const dh = pImg.height * baseScale * pScale;
        const anchorX =
          config.contentAlign === 'right' ? playerW / 2 : logicalW - playerW / 2;
        const anchorY = barY + (isLast ? 0 : 0.5);
        const clipTop = Math.max(0, barY - playerClipH);
        const clipX = config.contentAlign === 'right' ? 0 : logicalW - playerClipW;

        ctx.save();
        ctx.beginPath();
        ctx.rect(clipX, clipTop, playerClipW, barY - clipTop);
        ctx.clip();
        ctx.translate(anchorX + pTx, anchorY - pTy);
        ctx.scale(pFlipX ? -1 : 1, 1);
        ctx.drawImage(pImg, -dw / 2, -dh, dw, dh);
        ctx.restore();
      }

      const padL =
        config.contentAlign === 'center'
          ? 9
          : config.contentAlign === 'right'
          ? 6
          : 12;
      const padR =
        config.contentAlign === 'center'
          ? 9
          : config.contentAlign === 'right'
          ? 12
          : 6;
      const padT = roundInsideCenter ? 2 : Math.max(4, Math.round(rowH * 0.03));
      const padB =
        (isLast ? 0 : dividerH) +
        (roundInsideCenter ? 3 : Math.max(6, Math.round(rowH * 0.04)));
      const stageCenterX = purpleColLeft + padL + (stageW - padL - padR) / 2;
      const innerAvailH = rowH - padT - padB;

      const roundLabel = toLatinDigits((m.roundLabel || config.roundHeading || '').trim());
      const hasRound = Boolean(roundLabel);

      const hasScore = typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const tzText = config.timezoneNote.trim();
      const timeSubText =
        hasScore && m.statusLabelAr ? m.statusLabelAr : tzText;

      let yRound: number;
      let yFlags: number;
      let yNames: number;
      let yTime: number;
      let yTz: number;
      let yDatePill: number;

      if (useCompactCenterTime) {
        yDatePill = rowY + rowH - padB - datePillH;
        if (roundInsideCenter) {
          const flagsAreaH = yDatePill - (rowY + padT) - 2;
          yFlags =
            rowY + padT + Math.max(flagR, (flagsAreaH - (teamFontSize + teamNameGap)) / 2);
          yNames = yFlags + flagR + teamNameGap + teamFontSize / 2;
          yRound = yFlags - timeFontSize * 0.58 - roundFontSize * 0.6;
          yTime = hasRound
            ? timeSubText
              ? yFlags + 2
              : yFlags + 6
            : timeSubText
              ? yFlags - 4
              : yFlags;
          yTz = yTime + timeFontSize * 0.58 + tzFontSize * 0.65;
        } else {
          yRound = rowY + padT + roundFontSize * 0.65;
          const flagsTop = hasRound ? yRound + roundFontSize * 0.65 + 4 : rowY + padT;
          const flagsAreaH = yDatePill - flagsTop - 4;
          yFlags =
            flagsTop + Math.max(flagR, (flagsAreaH - (teamFontSize + teamNameGap)) / 2);
          yNames = yFlags + flagR + teamNameGap + teamFontSize / 2;
          yTime = timeSubText ? yFlags - 4 : yFlags;
          yTz = yTime + timeFontSize * 0.58 + tzFontSize * 0.65;
        }
      } else {
        yRound = rowY + padT + innerAvailH * 0.08;
        yFlags = rowY + padT + innerAvailH * (hasRound ? 0.34 : 0.28);
        yNames = yFlags + flagR + teamNameGap + teamFontSize / 2;
        yTime = rowY + padT + innerAvailH * (timeSubText ? 0.69 : 0.72);
        yTz = yTime + timeFontSize * 0.62 + tzFontSize * 0.5;
        yDatePill = rowY + padT + innerAvailH * 0.89 - datePillH / 2;
      }

      if (hasRound) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `800 ${roundFontSize}px "Cairo", sans-serif`;
        ctx.fillText(
          roundLabel,
          stageCenterX,
          yRound,
          roundInsideCenter ? centerTextMaxW : stageW - padL - padR - 12
        );
        ctx.restore();
      }

      const leftCx = stageCenterX - spreadX;
      const rightCx = stageCenterX + spreadX;

      if (config.showFlags) {
        if (!homeLogoImg || isCircularFlagUrl(m.homeCustomLogo)) {
          ctx.beginPath();
          ctx.arc(leftCx, yFlags, flagR + 2, 0, Math.PI * 2);
          ctx.fillStyle = palette.flagRing;
          ctx.fill();
        }
        drawFlagOnCanvas(ctx, m.homeFlag, leftCx, yFlags, flagR, homeLogoImg);

        if (!awayLogoImg || isCircularFlagUrl(m.awayCustomLogo)) {
          ctx.beginPath();
          ctx.arc(rightCx, yFlags, flagR + 2, 0, Math.PI * 2);
          ctx.fillStyle = palette.flagRing;
          ctx.fill();
        }
        drawFlagOnCanvas(ctx, m.awayFlag, rightCx, yFlags, flagR, awayLogoImg);
      }

      // Stylized VS Slash Badge in Center (standard 1-2 match mode only; compact mode puts kickoff time here)
      if (!useCompactCenterTime) {
        ctx.save();
        const vsR = vsSize * 0.39;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(2, vsSize * 0.055);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(stageCenterX, yFlags, vsR, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(stageCenterX, yFlags, vsR, Math.PI * 0.12, Math.PI * 0.88);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(stageCenterX - vsR * 0.85, yFlags + vsR * 0.82);
        ctx.lineTo(stageCenterX + vsR * 0.85, yFlags - vsR * 0.82);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `italic 900 ${Math.round(vsSize * 0.36)}px Georgia, serif`;
        ctx.fillText('V', stageCenterX - vsR * 0.34, yFlags - vsR * 0.18);
        ctx.fillText('S', stageCenterX + vsR * 0.34, yFlags + vsR * 0.24);
        ctx.restore();
      }

      // Team Names
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 ${teamFontSize}px "Cairo", sans-serif`;
      const maxTeamW = teamColW;
      ctx.fillText(formatPosterTeamName(m.homeTeam), leftCx, yNames, maxTeamW);
      ctx.fillText(formatPosterTeamName(m.awayTeam), rightCx, yNames, maxTeamW);
      ctx.restore();

      // Kickoff / Score + Optional Subtitle
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.accent;
      ctx.font = `900 ${timeFontSize}px "Barlow Condensed", sans-serif`;
      ctx.fillText(
        hasScore ? `${m.homeScore} - ${m.awayScore}` : toLatinDigits(m.kickoffTime),
        stageCenterX,
        yTime
      );
      if (timeSubText) {
        ctx.direction = 'rtl';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `700 ${tzFontSize}px "Cairo", sans-serif`;
        ctx.fillText(
          timeSubText,
          stageCenterX,
          yTz,
          useCompactCenterTime ? centerTextMaxW : stageW - padL - padR - 20
        );
      }
      ctx.restore();

      // Emerald-Green Date Pill (constant full size across 1..4 matches)
      const dateLabel = toLatinDigits(
        (
          m.matchDate ||
          config.dateHeading ||
          (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')
        ).trim()
      );
      const datePillX = stageCenterX - datePillW / 2;
      drawRoundedRect(ctx, datePillX, yDatePill, datePillW, datePillH, datePillRadius);
      ctx.fillStyle = palette.channelBg;
      ctx.fill();

      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.channelText;
      ctx.font = `800 ${dateFontSize}px "Cairo", sans-serif`;
      ctx.fillText(
        dateLabel,
        datePillX + datePillW / 2,
        yDatePill + datePillH / 2 + 0.5,
        datePillW - 12
      );
      ctx.restore();

      // Per-Player TV Channel Logo + Commentator Badge underneath each player (optional)
      const purpleBroadcaster = isChannelBadgeEnabled(config)
        ? (m.broadcaster || '').trim()
        : '';
      const purpleCommentator = isCommentatorBadgeEnabled(config)
        ? (m.commentatorName || '').trim()
        : '';
      if (purpleBroadcaster || purpleCommentator) {
        const badgeMaxW = Math.min(184, Math.max(132, playerW - 16));
        const rawCenterX =
          config.contentAlign === 'right'
            ? playerW / 2
            : logicalW - playerW / 2;
        const badgeCenterX = Math.max(
          badgeMaxW / 2 + 8,
          Math.min(logicalW - badgeMaxW / 2 - 8, rawCenterX)
        );
        drawPerPlayerBroadcastBadgeCanvas(
          ctx,
          purpleBroadcaster,
          purpleBroadcaster ? m.channelNumber : '',
          purpleCommentator,
          badgeCenterX,
          barY - (n >= 3 ? 5 : 8),
          badgeMaxW,
          n >= 3 || isSquare
        );
      }

      ctx.restore();

      if (!isLast) {
        ctx.fillStyle = palette.divider;
        ctx.fillRect(0, barY, logicalW, dividerH);
      }
    }

    // Top Yellow Tournament Pill (drawn above row 0 player head)
    const titleStr = (config.tournamentTitle || config.kickerTitle || 'جدول المباريات').trim();
    ctx.save();
    ctx.font = `900 ${isSquare && n >= 3 ? 17 : 21}px "Cairo", sans-serif`;
    const measuredTitleW = ctx.measureText(titleStr).width;
    const bannerW = Math.min(480, Math.max(260, measuredTitleW + 44));
    const bannerX = (logicalW - bannerW) / 2;
    const bannerY = topPad;
    drawRoundedRect(ctx, bannerX, bannerY, bannerW, headerBannerH, 7);
    ctx.fillStyle = palette.accent;
    ctx.fill();

    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accentTextOnFill;
    ctx.fillText(titleStr, logicalW / 2, bannerY + headerBannerH / 2 + 1, bannerW - 24);
    ctx.restore();

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for team-results-pro
  if (config.template === 'team-results-pro') {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.55, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.25;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    // 1. Optional Right-Side Player Cutout (drawn behind the results column so badges remain crisp)
    const rawPlayerUrl = config.teamResultsPlayerUrl
      ? ensureProxiedUrl(config.teamResultsPlayerUrl) || config.teamResultsPlayerUrl
      : '';
    if (rawPlayerUrl) {
      const playerImg = await loadImage(rawPlayerUrl);
      if (playerImg && playerImg.width > 0 && playerImg.height > 0) {
        const rawPt = config.teamResultsPlayerTransform;
        const pt = {
          scale: rawPt?.scale ?? 1,
          x: rawPt?.x ?? 0,
          y: rawPt?.y ?? 0,
          flipX: Boolean(rawPt?.flipX),
        };
        const playerBoxW = 244;
        const playerBoxH = Math.round(logicalH * 0.7);
        const playerBottom = Math.round(logicalH * 0.06);
        const boxLeft =
          config.contentAlign === 'right' ? -8 : logicalW - playerBoxW + 8;
        const boxBottomY = logicalH - playerBottom;
        const anchorX = boxLeft + playerBoxW / 2;
        const anchorY = boxBottomY;

        const fitScale = Math.min(
          playerBoxW / playerImg.width,
          playerBoxH / playerImg.height
        );
        const drawW = playerImg.width * fitScale;
        const drawH = playerImg.height * fitScale;

        ctx.save();
        ctx.translate(anchorX + pt.x, anchorY - pt.y);
        ctx.scale(pt.flipX ? -pt.scale : pt.scale, pt.scale);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 8;
        ctx.drawImage(playerImg, -drawW / 2, -drawH, drawW, drawH);
        ctx.restore();
      }
    }

    // 2. Results Column (Left by default, or Center / Right)
    const visibleResults = config.matches.slice(0, 15);
    const focusTeam = resolveFocusTeam(config);
    const isFr = config.lang === 'fr';
    const n = visibleResults.length;

    const compW = 36;
    const compGap = 6;
    const pillW = 228;
    const wingW = 68;
    const scoreW = 92;
    const circleGap = 7;
    const hasAnyUpcomingCol = visibleResults.some(
      (m) => resolveMatchOutcome(m, focusTeam).outcome === 'UPCOMING'
    );
    const resultsColW = compW + compGap + pillW + circleGap + (hasAnyUpcomingCol ? 72 : 38);
    const padLeft = resolveSplitContentLeft(config.contentAlign, logicalW, resultsColW, 12);

    const padTop = isStory ? 44 : isSquare ? 14 : 26;
    const titleH = isSquare ? 34 : isStory ? 46 : 42;
    const titleGap = isSquare ? 8 : isStory ? 14 : 12;
    const padBottom = isStory ? 34 : isSquare ? 12 : 18;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 5 : 7;
    const availH = logicalH - padTop - titleH - titleGap - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 54 : isSquare ? 44 : 46;
    const rowH = Math.max(26, Math.min(maxRowH, rawRowH));

    const crestSize = Math.max(16, Math.min(Math.round(rowH * 1.05), Math.round(Math.min(rowH - 2, 42) * logoScale)));
    const compBadgeSize = Math.min(rowH - 1, 34);
    const circleSize = Math.min(36, Math.max(24, Math.round(rowH * 0.9)));
    const scoreFontSize = Math.min(31, Math.max(20, Math.round(rowH * 0.76)));
    const dateBadgeW = 70;
    const dateBadgeFontSize = Math.min(15, Math.max(11, Math.round(rowH * 0.36)));

    const rawTitle = (config.tournamentTitle || '').trim();
    const hasResultsPrefix =
      rawTitle.startsWith('نتائج') ||
      rawTitle.startsWith('مباريات') ||
      rawTitle.startsWith('موعد') ||
      rawTitle.startsWith('مواعيد') ||
      rawTitle.startsWith('جدول') ||
      rawTitle.toLowerCase().startsWith('résultats') ||
      rawTitle.toLowerCase().startsWith('matchs') ||
      rawTitle.toLowerCase().startsWith('programme');
    const cleanFocusTeamName = formatPosterTeamName(focusTeam.name);
    const headerTitle = hasResultsPrefix
      ? formatPosterTeamName(rawTitle)
      : cleanFocusTeamName
      ? isFr
        ? `Résultats ${cleanFocusTeamName}`
        : `نتائج ${cleanFocusTeamName}`
      : rawTitle || (isFr ? 'Résultats' : 'نتائج الفريق');

    const pillLeftX = padLeft + compW + compGap;
    const titleCenterX = pillLeftX + pillW / 2 + 8;
    const titleMidY = padTop + titleH / 2;

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!palette.isLight) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
    }
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 ${isSquare ? 24 : isStory ? 32 : 29}px "Cairo", sans-serif`;
    ctx.fillText(headerTitle, titleCenterX, titleMidY, pillW + 48);
    ctx.restore();

    const getOutcomeColors = (outcome: TeamResultOutcome) => {
      if (outcome === 'W') {
        return { scoreTop: '#16A324', scoreBottom: '#0C7A14', badgeBg: '#00D820' };
      }
      if (outcome === 'L') {
        return { scoreTop: '#F51717', scoreBottom: '#C80B0B', badgeBg: '#F01818' };
      }
      if (outcome === 'D') {
        return { scoreTop: '#F59E0B', scoreBottom: '#C76904', badgeBg: '#F59E0B' };
      }
      return { scoreTop: '#334155', scoreBottom: '#1E293B', badgeBg: '#334155' };
    };

    const drawFallbackSoccerBall = (cx: number, cy: number, size: number) => {
      const r = size / 2;
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const pr = r * 0.45;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        pts.push([cx + Math.cos(angle) * pr, cy + Math.sin(angle) * pr]);
      }
      ctx.beginPath();
      pts.forEach(([px, py], i) => {
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = '#09090B';
      ctx.fill();

      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.moveTo(pts[i][0], pts[i][1]);
        ctx.lineTo(cx + Math.cos(angle) * (r * 0.94), cy + Math.sin(angle) * (r * 0.94));
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawCrestInWing = async (
      flag: MatchItem['homeFlag'],
      customLogoUrl: string | undefined,
      cx: number,
      cy: number,
      size: number
    ) => {
      const proxied = customLogoUrl
        ? ensureProxiedUrl(customLogoUrl) || customLogoUrl
        : undefined;
      const img = proxied ? await loadImage(proxied) : null;
      if (img && img.width > 0 && img.height > 0) {
        const isCirc = isCircularFlagUrl(customLogoUrl);
        ctx.save();
        if (isCirc) {
          ctx.beginPath();
          ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();
          const sc = Math.max(size / img.width, size / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          const sc = Math.min(size / img.width, size / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        }
        ctx.restore();
      } else {
        drawFlagOnCanvas(ctx, flag, cx, cy, size / 2, null);
      }
    };

    let curY = padTop + titleH + titleGap;
    for (let mi = 0; mi < visibleResults.length; mi++) {
      const m = visibleResults[mi];
      const res = resolveMatchOutcome(m, focusTeam);
      const colors = getOutcomeColors(res.outcome);
      const hasScore =
        typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const rowMidY = curY + rowH / 2;

      const isFocusHome = res.focusSide === 'home';
      const isFocusAway = res.focusSide === 'away';
      const leftFlag = isFocusHome ? m.awayFlag : m.homeFlag;
      const leftCustomLogo = isFocusHome ? m.awayCustomLogo : m.homeCustomLogo;
      const rightFlag = isFocusAway
        ? m.awayFlag
        : isFocusHome
        ? m.homeFlag
        : m.awayFlag;
      const rightCustomLogo = isFocusAway
        ? m.awayCustomLogo || focusTeam.logo
        : isFocusHome
        ? m.homeCustomLogo || focusTeam.logo
        : m.awayCustomLogo;

      const scoreText = hasScore
        ? isFocusHome || isFocusAway
          ? `${res.opponentScore}-${res.focusScore}`
          : `${m.homeScore}-${m.awayScore}`
        : toLatinDigits(m.kickoffTime) || '--:--';

      // Far Left: Pure Transparent PNG Competition Emblem (no white circle)
      const compCx = padLeft + compW / 2;
      const compImgUrl = m.leagueLogo
        ? ensureProxiedUrl(m.leagueLogo) || m.leagueLogo
        : '';
      const compImg = compImgUrl ? await loadImage(compImgUrl) : null;
      if (compImg && compImg.width > 0 && compImg.height > 0) {
        const sc = Math.min(compBadgeSize / compImg.width, compBadgeSize / compImg.height);
        const dw = compImg.width * sc;
        const dh = compImg.height * sc;
        ctx.drawImage(compImg, compCx - dw / 2, rowMidY - dh / 2, dw, dh);
      } else {
        drawFallbackSoccerBall(compCx, rowMidY, Math.min(30, compBadgeSize));
      }

      // Center White Horizontal Rounded Pill
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      drawRoundedRect(ctx, pillLeftX, curY, pillW, rowH, 8);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Clip interior of pill
      ctx.clip();

      // Center Colored Score Segment with Crisp Gradient
      const scoreLeftX = pillLeftX + wingW;
      const scoreGrad = ctx.createLinearGradient(0, curY, 0, curY + rowH);
      scoreGrad.addColorStop(0, colors.scoreTop);
      scoreGrad.addColorStop(1, colors.scoreBottom);
      drawRoundedRect(ctx, scoreLeftX, curY, scoreW, rowH, 6);
      ctx.fillStyle = scoreGrad;
      ctx.fill();
      ctx.strokeStyle = '#09090B';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Bold Pure-White Exterior-Outlined Score Text
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sFont = hasScore
        ? scoreFontSize
        : Math.round(scoreFontSize * 0.74);
      ctx.font = `800 ${sFont}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.94)';
      ctx.strokeText(scoreText, scoreLeftX + scoreW / 2, rowMidY + 1);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(scoreText, scoreLeftX + scoreW / 2, rowMidY + 1);
      ctx.restore();

      // Left Wing: Opponent Crest
      await drawCrestInWing(
        leftFlag,
        leftCustomLogo,
        pillLeftX + wingW / 2,
        rowMidY,
        crestSize
      );

      // Right Wing: Focus Team Crest
      await drawCrestInWing(
        rightFlag,
        rightCustomLogo,
        scoreLeftX + scoreW + wingW / 2,
        rowMidY,
        crestSize
      );

      ctx.restore();

      // Far Right: Outcome Circle (W/D/L) OR Compact Match Date Pill (DD/MM/YY) for Upcoming Fixtures
      if (res.outcome === 'UPCOMING') {
        const badgeLeftX = pillLeftX + pillW + circleGap;
        const badgeTopY = rowMidY - circleSize / 2;
        const shortDateText = formatShortMatchDate(m, config.dateHeading);
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        const dateGrad = ctx.createLinearGradient(0, badgeTopY, 0, badgeTopY + circleSize);
        dateGrad.addColorStop(0, colors.scoreTop);
        dateGrad.addColorStop(1, colors.scoreBottom);
        drawRoundedRect(ctx, badgeLeftX, badgeTopY, dateBadgeW, circleSize, 8);
        ctx.fillStyle = dateGrad;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.direction = 'ltr';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `800 ${dateBadgeFontSize}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
        ctx.strokeText(shortDateText, badgeLeftX + dateBadgeW / 2, rowMidY + 0.5, dateBadgeW - 6);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(shortDateText, badgeLeftX + dateBadgeW / 2, rowMidY + 0.5, dateBadgeW - 6);
        ctx.restore();
      } else {
        const badgeCx = pillLeftX + pillW + circleGap + circleSize / 2;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 6;
        ctx.shadowOffsetY = 2;
        ctx.beginPath();
        ctx.arc(badgeCx, rowMidY, circleSize / 2, 0, Math.PI * 2);
        ctx.fillStyle = colors.badgeBg;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        drawOutcomeGlyphOnCanvas(
          ctx,
          res.outcome,
          badgeCx,
          rowMidY,
          Math.round(circleSize * 1.12)
        );
        ctx.restore();
      }

      curY += rowH + rowGap;
    }

    // Optional quiet social handle at bottom right
    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = palette.isLight
        ? 'rgba(24, 24, 27, 0.65)'
        : 'rgba(255, 255, 255, 0.55)';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, logicalW - 14, logicalH - 10);
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for scores-gold-strip (Transparent Gold Score Boxes + Circular Flags/Crests)
  if (config.template === 'scores-gold-strip') {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.55, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop ? 'source-over' : 'multiply';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.15;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    const visibleResults = config.matches.slice(0, 15);
    const n = visibleResults.length;
    const basePadLeft = isStory ? 14 : 10;
    const rowW = isSquare ? 316 : isStory ? 344 : 326;
    const padLeft = resolveSplitContentLeft(config.contentAlign, logicalW, rowW, basePadLeft);
    const padTop = isStory ? 44 : 10;
    const padBottom = isStory ? 40 : 10;
    const rowGap = n >= 12 ? 4 : n >= 9 ? 6 : 8;
    const availH = logicalH - padTop - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isSquare ? 72 : isStory ? 96 : 82;
    const rowH = Math.max(28, Math.min(maxRowH, rawRowH));
    const stackH = n * rowH + Math.max(0, n - 1) * rowGap;
    const startY = Math.max(padTop, Math.round((logicalH - stackH) / 2));

    const badgeSize = Math.max(16, Math.min(Math.round(rowH * 1.12), Math.round(rowH * 0.78 * logoScale)));
    const scoreBoxW = Math.round(rowW * 0.305);
    const scoreBoxH = Math.round(rowH * 0.84);
    const rowRadius = Math.max(6, Math.round(rowH * 0.14));
    const scoreBoxRadius = Math.max(5, Math.round(rowH * 0.13));
    const leftSlotCenterX = padLeft + Math.round(rowW * 0.148);
    const rightSlotCenterX = padLeft + Math.round(rowW * 0.852);
    const goldFill = palette.accent || '#FFB800';
    const navyInk = '#081B5B';

    // Optional Player Cutout (mirrors left when content is right)
    const rawPlayerUrl = config.teamResultsPlayerUrl
      ? ensureProxiedUrl(config.teamResultsPlayerUrl) || config.teamResultsPlayerUrl
      : '';
    if (rawPlayerUrl) {
      const playerImg = await loadImage(rawPlayerUrl);
      if (playerImg && playerImg.width > 0 && playerImg.height > 0) {
        const rawPt = config.teamResultsPlayerTransform;
        const pt = {
          scale: rawPt?.scale ?? 1,
          x: rawPt?.x ?? 0,
          y: rawPt?.y ?? 0,
          flipX: Boolean(rawPt?.flipX),
        };
        const playerBoxW = Math.max(180, logicalW - basePadLeft - rowW + 10);
        const playerBoxH = Math.round(logicalH * 0.78);
        const playerBottom = Math.round(logicalH * 0.04);
        const anchorX =
          config.contentAlign === 'right'
            ? -6 + playerBoxW / 2
            : logicalW + 6 - playerBoxW / 2;
        const anchorY = logicalH - playerBottom;
        const fitScale = Math.min(
          playerBoxW / playerImg.width,
          playerBoxH / playerImg.height
        );
        const drawW = playerImg.width * fitScale;
        const drawH = playerImg.height * fitScale;

        ctx.save();
        ctx.translate(anchorX + pt.x, anchorY - pt.y);
        ctx.scale(pt.flipX ? -pt.scale : pt.scale, pt.scale);
        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 8;
        ctx.drawImage(playerImg, -drawW / 2, -drawH, drawW, drawH);
        ctx.restore();
      }
    }

    const drawCircularEmblem = async (
      flag: MatchItem['homeFlag'],
      customLogoUrl: string | undefined,
      cx: number,
      cy: number,
      size: number
    ) => {
      if (!config.showFlags) return;
      const r = size / 2;
      const proxied = customLogoUrl
        ? ensureProxiedUrl(customLogoUrl) || customLogoUrl
        : undefined;
      const img = proxied ? await loadImage(proxied) : null;

      ctx.save();
      if (img && img.width > 0 && img.height > 0) {
        const isCirc = isCircularFlagUrl(customLogoUrl);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = isCirc ? '#F8FAFC' : '#FFFFFF';
        ctx.fill();
        ctx.clip();

        if (isCirc) {
          const sc = Math.max(size / img.width, size / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          const pad = Math.max(2, Math.round(size * 0.08));
          const inner = Math.max(4, size - pad * 2);
          const sc = Math.min(inner / img.width, inner / img.height);
          const dw = img.width * sc;
          const dh = img.height * sc;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        }
      } else {
        drawFlagOnCanvas(ctx, flag, cx, cy, r, null);
      }
      ctx.restore();

      // Hairline circular contour so white flags remain crisp on light frosted bars
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    };

    let curY = startY;
    for (let mi = 0; mi < visibleResults.length; mi++) {
      const m = visibleResults[mi];
      const hasScore =
        typeof m.homeScore === 'number' && typeof m.awayScore === 'number';
      const scoreText = hasScore
        ? `${m.homeScore}-${m.awayScore}`
        : toLatinDigits(m.kickoffTime) || 'VS';
      const scoreFontSize =
        scoreText.length <= 3
          ? Math.max(16, Math.round(scoreBoxH * 0.74))
          : scoreText.length === 4
          ? Math.max(14, Math.round(scoreBoxH * 0.6))
          : Math.max(12, Math.round(scoreBoxH * 0.48));
      const rowMidY = curY + rowH / 2;

      // Soft frosted off-white horizontal card
      ctx.save();
      drawRoundedRect(ctx, padLeft, curY, rowW, rowH, rowRadius);
      ctx.fillStyle = 'rgba(251, 253, 252, 0.94)';
      ctx.fill();
      ctx.restore();

      // Left Circular Flag / Crest
      await drawCircularEmblem(
        m.homeFlag,
        m.homeCustomLogo,
        leftSlotCenterX,
        rowMidY,
        badgeSize
      );

      // Center Golden Score Pill
      const boxX = padLeft + Math.round((rowW - scoreBoxW) / 2);
      const boxY = curY + Math.round((rowH - scoreBoxH) / 2);
      ctx.save();
      drawRoundedRect(ctx, boxX, boxY, scoreBoxW, scoreBoxH, scoreBoxRadius);
      ctx.fillStyle = goldFill;
      ctx.fill();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = navyInk;
      ctx.font = `700 ${scoreFontSize}px Georgia, "Times New Roman", Cambria, serif`;
      ctx.fillText(scoreText, boxX + scoreBoxW / 2, boxY + scoreBoxH / 2 + 1);
      ctx.restore();

      // Right Circular Flag / Crest
      await drawCircularEmblem(
        m.awayFlag,
        m.awayCustomLogo,
        rightSlotCenterX,
        rowMidY,
        badgeSize
      );

      curY += rowH + rowGap;
    }

    // Optional quiet social handle
    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = palette.isLight
        ? 'rgba(8, 27, 91, 0.55)'
        : 'rgba(255, 255, 255, 0.6)';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, logicalW - 14, logicalH - 10);
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for league-standings
  if (config.template === 'league-standings') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.56, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const topGlow = ctx.createRadialGradient(
        logicalW * 0.5,
        logicalH * 0.1,
        8,
        logicalW * 0.5,
        logicalH * 0.1,
        logicalW * 0.5
      );
      topGlow.addColorStop(0, glowColor);
      topGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.15;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (
      config.showWatermark &&
      (config.brandName || config.leagueBadgeText).trim()
    ) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.035;
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.brandName || config.leagueBadgeText).trim(), 0, 0);
      ctx.restore();
    }

    const { rows, activeGroupName, zoneLegend } = getStandingsRenderData(config);
    const n = rows.length;
    const padX = 22;
    const padTop = isStory ? 28 : isSquare ? 16 : 20;
    const padBottom = isStory ? 22 : isSquare ? 12 : 16;
    const headerH = isSquare ? 58 : 66;
    const thH = isSquare ? 24 : 26;
    const footerH =
      zoneLegend.length > 0 ? (isSquare ? 24 : 30) : isSquare ? 14 : 18;
    const rowW = logicalW - padX * 2;

    const stAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (stAlign.scale !== 1) {
      ctx.save();
      ctx.translate(stAlign.tx, stAlign.ty);
      ctx.scale(stAlign.scale, stAlign.scale);
    }

    // Header
    const headerBottomY = padTop + headerH;
    const logoBoxSize = isSquare ? 44 : 52;
    const proxiedLeagueLogo = ensureProxiedUrl(config.leagueLogo);
    const leagueLogoImg = proxiedLeagueLogo
      ? await loadImage(proxiedLeagueLogo)
      : null;

    let textRightX = logicalW - padX;
    if (leagueLogoImg) {
      const lBoxX = logicalW - padX - logoBoxSize;
      const lBoxY = padTop + (headerH - 8 - logoBoxSize) / 2;
      const s = Math.min(
        logoBoxSize / leagueLogoImg.width,
        logoBoxSize / leagueLogoImg.height
      );
      const dw = leagueLogoImg.width * s;
      const dh = leagueLogoImg.height * s;
      ctx.drawImage(
        leagueLogoImg,
        lBoxX + (logoBoxSize - dw) / 2,
        lBoxY + (logoBoxSize - dh) / 2,
        dw,
        dh
      );
      textRightX = lBoxX - 12;
    }

    // Top-left optional brand / handle
    let textLeftLimit = padX;
    if (config.brandName.trim() || config.socialHandle.trim()) {
      ctx.save();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      if (config.brandName.trim()) {
        ctx.direction = 'rtl';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = '800 12px "Cairo", sans-serif';
        ctx.fillText(config.brandName.trim(), padX, padTop + 16, 120);
      }
      if (config.socialHandle.trim()) {
        ctx.direction = 'ltr';
        ctx.fillStyle = palette.accent;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `@${config.socialHandle.trim()}`,
          padX,
          config.brandName.trim() ? padTop + 34 : padTop + 24,
          120
        );
      }
      ctx.restore();
      textLeftLimit = padX + 110;
    }

    const isFr = config.lang === 'fr';
    const subtitleParts = [
      config.standingsTitle?.trim() || (isFr ? 'Classement' : 'جدول الترتيب'),
      activeGroupName,
      toLatinDigits(config.dateHeading),
    ].filter(Boolean);
    const maxTitleW = Math.max(120, textRightX - textLeftLimit - 8);

    ctx.save();
    ctx.fillStyle = palette.accent;
    drawRoundedRect(ctx, textRightX - 6, padTop + 6, 6, 15, 2);
    ctx.fill();

    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isSquare ? 11 : 12}px "Cairo", sans-serif`;
    ctx.fillText(
      subtitleParts.join(' · '),
      textRightX - 12,
      padTop + 13.5,
      maxTitleW - 12
    );

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 ${isSquare ? 20 : 23}px "Cairo", sans-serif`;
    ctx.fillText(
      config.tournamentTitle,
      textRightX,
      padTop + (isSquare ? 37 : 40),
      maxTitleW
    );
    ctx.restore();

    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, headerBottomY);
    ctx.lineTo(logicalW - padX, headerBottomY);
    ctx.stroke();

    // Standings Table Geometry (header strip anchored directly above first row)
    const tableTop = headerBottomY + 8;
    const footerTop = logicalH - padBottom - footerH;
    const rowGap = n > 14 ? 2 : n > 10 ? 3 : 5;
    const availH = footerTop - tableTop - thH - rowGap;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 52 : isSquare ? 40 : 46;
    const rowH = Math.max(16, Math.min(maxRowH, rawRowH));
    const totalRowsH = n * rowH + Math.max(0, n - 1) * rowGap;
    const tableAvailH = footerTop - tableTop;
    const totalTableH = n > 0 ? thH + rowGap + totalRowsH : thH;
    const thY =
      n > 0
        ? tableTop + Math.max(0, (tableAvailH - totalTableH) / 2)
        : tableTop;
    let curY = thY + thH + rowGap;

    // Column Header Strip
    drawRoundedRect(ctx, padX, thY, rowW, thH, 8);
    ctx.fillStyle = isTransparent
      ? 'rgba(10, 18, 36, 0.90)'
      : palette.isLight
      ? 'rgba(20, 18, 16, 0.08)'
      : 'rgba(255, 255, 255, 0.10)';
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Column Centers (px-2 = 8px each side, gap = 4px)
    const innerPad = 8;
    const colGap = 4;
    const wRank = 28;
    const wP = 26;
    const wW = 24;
    const wD = 24;
    const wL = 24;
    const wGd = 30;
    const wPts = 36;
    const fixedCols = wRank + wP + wW + wD + wL + wGd + wPts + colGap * 7;
    const wTeam = Math.max(80, rowW - innerPad * 2 - fixedCols);

    let colRankCx = 0;
    let colTeamRight = 0;
    let colTeamLeft = 0;
    let colPCx = 0;
    let colWCx = 0;
    let colDCx = 0;
    let colLCx = 0;
    let colGdCx = 0;
    let colPtsLeft = 0;
    let colPtsCx = 0;

    if (isFr) {
      const rowLeftInner = padX + innerPad;
      colRankCx = rowLeftInner + wRank / 2;
      colTeamLeft = rowLeftInner + wRank + colGap;
      colTeamRight = colTeamLeft + wTeam;
      const colPLeft = colTeamRight + colGap;
      colPCx = colPLeft + wP / 2;
      const colWLeft = colPLeft + wP + colGap;
      colWCx = colWLeft + wW / 2;
      const colDLeft = colWLeft + wW + colGap;
      colDCx = colDLeft + wD / 2;
      const colLLeft = colDLeft + wD + colGap;
      colLCx = colLLeft + wL / 2;
      const colGdLeft = colLLeft + wL + colGap;
      colGdCx = colGdLeft + wGd / 2;
      colPtsLeft = colGdLeft + wGd + colGap;
      colPtsCx = colPtsLeft + wPts / 2;
    } else {
      const rowRightInner = padX + rowW - innerPad;
      const colRankRight = rowRightInner;
      colRankCx = colRankRight - wRank / 2;
      colTeamRight = colRankRight - wRank - colGap;
      colTeamLeft = colTeamRight - wTeam;
      const colPRight = colTeamLeft - colGap;
      colPCx = colPRight - wP / 2;
      const colWRight = colPRight - wP - colGap;
      colWCx = colWRight - wW / 2;
      const colDRight = colWRight - wW - colGap;
      colDCx = colDRight - wD / 2;
      const colLRight = colDRight - wD - colGap;
      colLCx = colLRight - wL / 2;
      const colGdRight = colLRight - wL - colGap;
      colGdCx = colGdRight - wGd / 2;
      const colPtsRight = colGdRight - wGd - colGap;
      colPtsLeft = colPtsRight - wPts;
      colPtsCx = colPtsRight - wPts / 2;
    }

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `800 ${isSquare ? 10 : 11}px "Cairo", sans-serif`;
    const thMidY = thY + thH / 2 + 0.5;
    ctx.textAlign = 'center';
    ctx.fillText('#', colRankCx, thMidY);
    if (isFr) {
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.fillText('Équipe', colTeamLeft + 4, thMidY);
    } else {
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillText('الفريق', colTeamRight - 4, thMidY);
    }
    ctx.textAlign = 'center';
    ctx.fillText(isFr ? 'J' : 'ل', colPCx, thMidY);
    ctx.fillText(isFr ? 'G' : 'ف', colWCx, thMidY);
    ctx.fillText(isFr ? 'N' : 'ت', colDCx, thMidY);
    ctx.fillText(isFr ? 'P' : 'خ', colLCx, thMidY);
    ctx.direction = 'ltr';
    ctx.fillText('+/-', colGdCx, thMidY);
    ctx.fillStyle = palette.accent;
    ctx.fillText(isFr ? 'Pts' : 'ن', colPtsCx, thMidY);
    ctx.restore();

    const crestSize = Math.max(10, Math.min(Math.round(rowH * 0.96), Math.round(Math.max(13, Math.min(26, Math.round(rowH * 0.72))) * logoScale)));
    const teamFont = Math.max(9.5, Math.min(13.5, Math.round(rowH * 0.44)));
    const numFont = Math.max(9.5, Math.min(13, Math.round(rowH * 0.42)));

    // Preload team logos in parallel for fast 4x export
    const teamLogoImgs = await Promise.all(
      rows.map((r) => {
        const u = ensureProxiedUrl(r.teamLogo);
        return u ? loadImage(u) : Promise.resolve(null);
      })
    );

    if (n === 0) {
      ctx.save();
      ctx.direction = isFr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '700 14px "Cairo", sans-serif';
      ctx.fillText(
        isFr ? 'Aucun classement sélectionné' : 'لم يتم تحديد جدول ترتيب بعد',
        logicalW / 2,
        (curY + footerTop) / 2
      );
      ctx.restore();
    } else {
      for (let i = 0; i < n; i++) {
        const r = rows[i];
        const logoImg = teamLogoImgs[i];
        const isEven = i % 2 === 0;
        const rowBg = isTransparent
          ? isEven
            ? 'rgba(10, 18, 36, 0.86)'
            : 'rgba(10, 18, 36, 0.72)'
          : palette.isLight
          ? isEven
            ? 'rgba(255, 255, 255, 0.85)'
            : 'rgba(255, 255, 255, 0.62)'
          : isEven
          ? 'rgba(255, 255, 255, 0.075)'
          : 'rgba(255, 255, 255, 0.04)';

        ctx.save();
        drawRoundedRect(ctx, padX, curY, rowW, rowH, 8);
        ctx.fillStyle = rowBg;
        ctx.fill();
        ctx.strokeStyle = palette.cardBorder;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.clip();

        // Zone indicator bar
        const zoneColor = getStandingZoneHex(r.zoneType);
        if (zoneColor !== 'transparent') {
          ctx.fillStyle = zoneColor;
          ctx.fillRect(
            isFr ? padX : padX + rowW - 3.5,
            curY + rowH * 0.15,
            3.5,
            rowH * 0.7
          );
        }

        const midY = curY + rowH / 2;

        // Rank
        ctx.fillStyle = r.rank <= 3 ? palette.accent : palette.textSecondary;
        ctx.font = `800 ${numFont}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(r.rank), isFr ? colRankCx + 2 : colRankCx - 2, midY + 0.5);

        // Team crest + name
        if (isFr) {
          let teamNameLeft = colTeamLeft + 2;
          if (config.showFlags) {
            const crestR = crestSize / 2;
            const crestCx = teamNameLeft + crestR;
            const isCirc = isCircularFlagUrl(r.teamLogo);
            if (!logoImg || isCirc) {
              ctx.beginPath();
              ctx.arc(crestCx, midY, crestR, 0, Math.PI * 2);
              ctx.strokeStyle = palette.flagRing;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
            drawFlagOnCanvas(ctx, 'neutral', crestCx, midY, crestR, logoImg);
            teamNameLeft = crestCx + crestR + 6;
          }

          ctx.save();
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = palette.textPrimary;
          ctx.font = `700 ${teamFont}px "Cairo", sans-serif`;
          ctx.fillText(
            formatPosterTeamName(r.teamNameEn || r.teamName),
            teamNameLeft,
            midY + 0.5,
            Math.max(40, colTeamRight - teamNameLeft)
          );
          ctx.restore();
        } else {
          let teamNameRight = colTeamRight - 2;
          if (config.showFlags) {
            const crestR = crestSize / 2;
            const crestCx = teamNameRight - crestR;
            const isCirc = isCircularFlagUrl(r.teamLogo);
            if (!logoImg || isCirc) {
              ctx.beginPath();
              ctx.arc(crestCx, midY, crestR, 0, Math.PI * 2);
              ctx.strokeStyle = palette.flagRing;
              ctx.lineWidth = 1;
              ctx.stroke();
            }
            drawFlagOnCanvas(ctx, 'neutral', crestCx, midY, crestR, logoImg);
            teamNameRight = crestCx - crestR - 6;
          }

          ctx.save();
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = palette.textPrimary;
          ctx.font = `700 ${teamFont}px "Cairo", sans-serif`;
          ctx.fillText(
            formatPosterTeamName(r.teamName),
            teamNameRight,
            midY + 0.5,
            Math.max(40, teamNameRight - colTeamLeft)
          );
          ctx.restore();
        }

        // Stats columns
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 ${numFont}px "Barlow Condensed", sans-serif`;
        ctx.fillStyle = palette.textSecondary;
        ctx.fillText(String(r.played), colPCx, midY + 0.5);

        ctx.fillStyle = palette.isLight ? '#047857' : '#34D399';
        ctx.fillText(String(r.won), colWCx, midY + 0.5);

        ctx.fillStyle = palette.textMuted;
        ctx.fillText(String(r.drawn), colDCx, midY + 0.5);

        ctx.fillStyle = palette.isLight ? '#BE123C' : '#FB7185';
        ctx.fillText(String(r.lost), colLCx, midY + 0.5);

        ctx.fillStyle = palette.textSecondary;
        ctx.fillText(
          r.goalDiff > 0 ? `+${r.goalDiff}` : String(r.goalDiff),
          colGdCx,
          midY + 0.5
        );

        // Points Pill Box
        const ptsBoxH = rowH * 0.76;
        const ptsBoxY = curY + (rowH - ptsBoxH) / 2;
        drawRoundedRect(ctx, colPtsLeft, ptsBoxY, wPts, ptsBoxH, 4);
        ctx.fillStyle = `${palette.accent}22`;
        ctx.fill();

        ctx.fillStyle = palette.accent;
        ctx.font = `900 ${numFont + 1}px "Barlow Condensed", sans-serif`;
        ctx.fillText(String(r.points), colPtsCx, midY + 0.5);

        ctx.restore();
        curY += rowH + rowGap;
      }
    }

    // Footer: Zone Legend & Social Handle
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, footerTop);
    ctx.lineTo(logicalW - padX, footerTop);
    ctx.stroke();

    const footerMidY = footerTop + footerH / 2 + 1;
    if (zoneLegend.length > 0) {
      let lx = logicalW - padX;
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textBaseline = 'middle';
      ctx.font = '500 9.5px "IBM Plex Sans Arabic", "Cairo", sans-serif';
      for (const z of zoneLegend.slice(0, 4)) {
        ctx.beginPath();
        ctx.arc(lx - 4, footerMidY, 4, 0, Math.PI * 2);
        ctx.fillStyle = z.color;
        ctx.fill();

        ctx.textAlign = 'right';
        ctx.fillStyle = palette.textMuted;
        ctx.fillText(z.label, lx - 12, footerMidY);
        lx -= 12 + ctx.measureText(z.label).width + 12;
        if (lx < padX + 90) break;
      }
      ctx.restore();
    }

    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.accent;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, padX, footerMidY);
      ctx.restore();
    }

    if (stAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for standings-yellow-overlay (Broadcast Black & Yellow Standings Overlay)
  if (config.template === 'standings-yellow-overlay') {
    const { rows, groupRows, activeGroupName } = getStandingsRenderData(config);
    const n = rows.length;
    const isFr = config.lang === 'fr';
    const matchBar = resolveStandingsMatchBar(config);
    const yellowBg = palette.accent;
    const headerGray = '#6D6D6D';
    const borderGray = '#A0A0A0';
    const pointsLime = '#D4FF00';
    const borderW = n > 12 ? 2 : 3;
    const padX = 18;
    const padBottom = isStory ? 44 : isSquare ? 22 : 34;
    const headerH = n <= 6 ? (isSquare ? 34 : 38) : n <= 10 ? 32 : 26;
    const scoreBarH = matchBar
      ? n <= 6
        ? isSquare
          ? 44
          : 52
        : n <= 10
        ? 42
        : 34
      : 0;
    const scoreBarGap = matchBar ? (n <= 6 ? 16 : 10) : 0;
    const topReserve =
      n <= 6
        ? isStory
          ? 240
          : isSquare
          ? 120
          : 230
        : n <= 10
        ? isStory
          ? 120
          : isSquare
          ? 30
          : 70
        : isStory
        ? 44
        : 18;
    const maxAvailForRows =
      logicalH -
      topReserve -
      scoreBarH -
      scoreBarGap -
      headerH -
      borderW * (n + 2) -
      padBottom;
    const idealRowH = n <= 5 ? (isSquare ? 44 : 50) : n <= 8 ? 42 : 34;
    const rowH = Math.max(
      18,
      Math.min(idealRowH, Math.floor(maxAvailForRows / Math.max(1, n)))
    );
    const tableTotalH = headerH + n * rowH + borderW * (n + 2);
    const blockTotalH = scoreBarH + scoreBarGap + tableTotalH;
    const minTopY = isStory ? 30 : 14;
    const desiredTopY =
      n <= 6
        ? Math.max(minTopY, logicalH - blockTotalH - (isStory ? 110 : isSquare ? 54 : 86))
        : Math.max(minTopY, Math.floor((logicalH - blockTotalH) / 2));

    const crestSize = Math.max(12, Math.min(Math.round(rowH * 0.92), Math.round(Math.max(15, Math.min(30, Math.round(rowH * 0.62))) * logoScale)));
    const headerFont = Math.max(11, Math.min(18, Math.round(headerH * 0.46)));
    const rankFont = Math.max(11, Math.min(20, Math.round(rowH * 0.42)));
    const teamFont = Math.max(11, Math.min(19, Math.round(rowH * 0.4)));
    const numFont = Math.max(11, Math.min(19, Math.round(rowH * 0.4)));
    const ptsFont = Math.max(13, Math.min(26, Math.round(rowH * 0.56)));

    const drawContainBox = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number
    ) => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      const sc = Math.min(w / iw, h / ih);
      const dw = iw * sc;
      const dh = ih * sc;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    const drawCoverBox = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number
    ) => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      const sc = Math.max(w / iw, h / ih);
      const dw = iw * sc;
      const dh = ih * sc;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    const clipCanvasText = (text: string, maxW: number): string => {
      if (!text) return '';
      if (ctx.measureText(text).width <= maxW) return text;
      let s = text;
      while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
        s = s.slice(0, -1);
      }
      return `${s}…`;
    };

    // Background layer
    if (!isTransparent) {
      if (isDefaultColor) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, logicalW, logicalH);
      } else {
        const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
        bgGrad.addColorStop(0, bgStops[0]);
        bgGrad.addColorStop(0.55, bgStops[1]);
        bgGrad.addColorStop(1, bgStops[2]);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      if (shouldShowBackdrop && palette.backdropImage) {
        const bgImg = await loadImage(palette.backdropImage);
        if (bgImg) {
          ctx.save();
          ctx.globalAlpha = palette.backdropOpacity;
          drawCoverBox(bgImg, 0, 0, logicalW, logicalH);
          ctx.restore();
        }
      }
    }

    // Preload league logo, featured match crests, and row club crests
    const leagueLogoUrl = ensureProxiedUrl(config.leagueLogo);
    const barHomeUrl = matchBar ? ensureProxiedUrl(matchBar.homeLogo) : undefined;
    const barAwayUrl = matchBar ? ensureProxiedUrl(matchBar.awayLogo) : undefined;
    const rowLogoUrls = Array.from(
      new Set(
        rows
          .map((r) => ensureProxiedUrl(r.teamLogo))
          .filter((u): u is string => Boolean(u))
      )
    );

    const [leagueLogoImg, barHomeImg, barAwayImg, ...loadedRowLogos] =
      await Promise.all([
        leagueLogoUrl ? loadImage(leagueLogoUrl) : Promise.resolve(null),
        barHomeUrl ? loadImage(barHomeUrl) : Promise.resolve(null),
        barAwayUrl ? loadImage(barAwayUrl) : Promise.resolve(null),
        ...rowLogoUrls.map((u) => loadImage(u)),
      ]);

    const rowLogoMap = new Map<string, HTMLImageElement>();
    rowLogoUrls.forEach((u, i) => {
      const img = loadedRowLogos[i];
      if (img) rowLogoMap.set(u, img);
    });

    const syAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (syAlign.scale !== 1) {
      ctx.save();
      ctx.translate(syAlign.tx, syAlign.ty);
      ctx.scale(syAlign.scale, syAlign.scale);
    }

    // Featured Match Score Bar Above Table
    let tableStartY = desiredTopY;
    if (matchBar) {
      const barY = desiredTopY;
      const logoBox = Math.round(scoreBarH * 0.92);
      const scoreBoxW = Math.round(scoreBarH * 1.48);
      const scoreFont = Math.round(scoreBarH * 0.68);
      const gap = Math.round(scoreBarH * 0.2);

      const leftImg = isFr ? barHomeImg : barAwayImg;
      const rightImg = isFr ? barAwayImg : barHomeImg;
      const scoreText = isFr
        ? `${matchBar.homeScore} - ${matchBar.awayScore}`
        : `${matchBar.awayScore} - ${matchBar.homeScore}`;

      ctx.save();
      ctx.font = `900 ${scoreFont}px "Barlow Condensed", "Cairo", sans-serif`;
      const measuredW = Math.ceil(ctx.measureText(scoreText).width) + 20;
      const boxW = Math.max(scoreBoxW, measuredW);
      const boxX = Math.round((logicalW - boxW) / 2);

      // Yellow Score Rectangle
      ctx.fillStyle = yellowBg;
      ctx.fillRect(boxX, barY, boxW, scoreBarH);

      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#000000';
      ctx.fillText(scoreText, boxX + boxW / 2, barY + scoreBarH / 2 + 1);

      // Left & Right Club Crests
      ctx.shadowColor = 'rgba(0,0,0,0.22)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      if (leftImg) {
        drawContainBox(
          leftImg,
          boxX - gap - logoBox,
          barY + (scoreBarH - logoBox) / 2,
          logoBox,
          logoBox
        );
      }
      if (rightImg) {
        drawContainBox(
          rightImg,
          boxX + boxW + gap,
          barY + (scoreBarH - logoBox) / 2,
          logoBox,
          logoBox
        );
      }
      ctx.restore();

      tableStartY = barY + scoreBarH + scoreBarGap;
    }

    const tableW = logicalW - padX * 2;
    const innerW = tableW - borderW * 6;
    const colRatios = isFr
      ? [0.1, 0.415, 0.155, 0.165, 0.165]
      : [0.165, 0.165, 0.155, 0.415, 0.1];
    const colWidths = colRatios.map((r) => Math.floor(innerW * r));
    // Distribute any rounding remainder to the club column (index 1 in FR, index 3 in AR)
    const usedW = colWidths.reduce((a, b) => a + b, 0);
    colWidths[isFr ? 1 : 3] += innerW - usedW;

    const colXs: number[] = [];
    let accX = padX + borderW;
    for (let c = 0; c < 5; c++) {
      colXs.push(accX);
      accX += colWidths[c] + borderW;
    }

    const rawCustomTitle = (config.standingsTitle || '').trim();
    const isDefaultStandingsTitle =
      !rawCustomTitle ||
      rawCustomTitle === 'جدول الترتيب' ||
      rawCustomTitle === 'Classement';
    const tourneyName = (config.tournamentTitle || '').trim();
    const tableHeadline = !isDefaultStandingsTitle
      ? rawCustomTitle
      : isFr
      ? tourneyName
        ? `Classement ${tourneyName}`
        : 'Classement'
      : tourneyName
      ? tourneyName.startsWith('ترتيب')
        ? tourneyName
        : `ترتيب ${tourneyName}`
      : 'ترتيب الدوري';
    const fullHeadline = activeGroupName
      ? `${tableHeadline} · ${activeGroupName}`
      : tableHeadline;

    // Header Row
    const hY = tableStartY + borderW;
    const hMidY = hY + headerH / 2;

    // Draw sharp gray gridlines only (no solid backing behind cells so translucent rank colors preserve true alpha)
    ctx.save();
    ctx.fillStyle = borderGray;
    ctx.fillRect(padX, tableStartY, borderW, tableTotalH);
    for (let c = 0; c < 5; c++) {
      ctx.fillRect(colXs[c] + colWidths[c], tableStartY, borderW, tableTotalH);
    }
    ctx.fillRect(padX, tableStartY, tableW, borderW);
    ctx.fillRect(padX, hY + headerH, tableW, borderW);
    for (let i = 0; i < n; i++) {
      const rowBottomY = hY + headerH + borderW + i * (rowH + borderW) + rowH;
      ctx.fillRect(padX, rowBottomY, tableW, borderW);
    }
    ctx.restore();

    const idxRank = isFr ? 0 : 4;
    const idxClub = isFr ? 1 : 3;
    const idxPlayed = 2;
    const idxGd = isFr ? 3 : 1;
    const idxPts = isFr ? 4 : 0;

    // Fill header cell backgrounds
    ctx.fillStyle = yellowBg;
    ctx.fillRect(colXs[idxRank], hY, colWidths[idxRank], headerH);
    ctx.fillRect(colXs[idxClub], hY, colWidths[idxClub], headerH);
    ctx.fillStyle = headerGray;
    ctx.fillRect(colXs[idxPlayed], hY, colWidths[idxPlayed], headerH);
    ctx.fillRect(colXs[idxGd], hY, colWidths[idxGd], headerH);
    ctx.fillRect(colXs[idxPts], hY, colWidths[idxPts], headerH);

    // Header League Logo
    if (leagueLogoImg) {
      const lSize = Math.round(headerH * 0.78);
      drawContainBox(
        leagueLogoImg,
        colXs[idxRank] + (colWidths[idxRank] - lSize) / 2,
        hY + (headerH - lSize) / 2,
        lSize,
        lSize
      );
    } else {
      ctx.save();
      ctx.fillStyle = '#000000';
      ctx.font = `900 ${Math.round(headerFont * 0.85)}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('#', colXs[idxRank] + colWidths[idxRank] / 2, hMidY);
      ctx.restore();
    }

    // Header Title in Yellow Cell
    ctx.save();
    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#000000';
    ctx.font = `900 ${headerFont}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(
      clipCanvasText(fullHeadline, colWidths[idxClub] - 12),
      colXs[idxClub] + colWidths[idxClub] / 2,
      hMidY + 1
    );
    ctx.restore();

    // Header Stat Labels in Gray Cells
    ctx.save();
    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${headerFont - 1}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(
      isFr ? 'J' : 'لعب',
      colXs[idxPlayed] + colWidths[idxPlayed] / 2,
      hMidY + 0.5
    );
    ctx.fillText(
      isFr ? 'Diff' : 'فارق',
      colXs[idxGd] + colWidths[idxGd] / 2,
      hMidY + 0.5
    );
    ctx.fillText(
      isFr ? 'Pts' : 'النقاط',
      colXs[idxPts] + colWidths[idxPts] / 2,
      hMidY + 0.5
    );
    ctx.restore();

    // Data Rows
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const y = hY + headerH + borderW + i * (rowH + borderW);
      const midY = y + rowH / 2;
      const rankStyle = getStandingsOverlayRankStyle(r, {
        groupRows,
        activeGroupName,
        tournamentTitle: config.tournamentTitle,
      });

      // Fill cell backgrounds
      ctx.fillStyle = rankStyle.bg;
      ctx.fillRect(colXs[idxRank], y, colWidths[idxRank], rowH);
      ctx.fillStyle = '#000000';
      ctx.fillRect(colXs[idxClub], y, colWidths[idxClub], rowH);
      ctx.fillRect(colXs[idxPlayed], y, colWidths[idxPlayed], rowH);
      ctx.fillRect(colXs[idxGd], y, colWidths[idxGd], rowH);
      ctx.fillRect(colXs[idxPts], y, colWidths[idxPts], rowH);

      // Rank Number
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rankStyle.text;
      if (rankStyle.text === '#FFFFFF') {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
        ctx.shadowBlur = 3;
        ctx.shadowOffsetY = 1;
      }
      ctx.font = `900 ${rankFont}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillText(String(r.rank), colXs[idxRank] + colWidths[idxRank] / 2, midY + 0.5);
      ctx.restore();

      // Club Crest + Team Name
      const proxiedLogo = ensureProxiedUrl(r.teamLogo);
      const logoImg = proxiedLogo ? rowLogoMap.get(proxiedLogo) : undefined;
      const isCircFlag = isCircularFlagUrl(r.teamLogo);
      const clubDisplayName = formatPosterTeamName(
        isFr ? r.teamNameEn || r.teamName : r.teamName
      );

      if (isFr) {
        let nameX = colXs[idxClub] + 10;
        if (config.showFlags && logoImg) {
          const lx = nameX;
          const ly = midY - crestSize / 2;
          if (isCircFlag) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(lx + crestSize / 2, midY, crestSize / 2, 0, Math.PI * 2);
            ctx.clip();
            drawCoverBox(logoImg, lx, ly, crestSize, crestSize);
            ctx.restore();
          } else {
            drawContainBox(logoImg, lx, ly, crestSize, crestSize);
          }
          nameX += crestSize + 10;
        }
        ctx.save();
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${teamFont}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
        ctx.fillText(
          clipCanvasText(clubDisplayName, colXs[idxClub] + colWidths[idxClub] - nameX - 8),
          nameX,
          midY + 0.5
        );
        ctx.restore();
      } else {
        let nameRightX = colXs[idxClub] + colWidths[idxClub] - 10;
        if (config.showFlags && logoImg) {
          const lx = nameRightX - crestSize;
          const ly = midY - crestSize / 2;
          if (isCircFlag) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(lx + crestSize / 2, midY, crestSize / 2, 0, Math.PI * 2);
            ctx.clip();
            drawCoverBox(logoImg, lx, ly, crestSize, crestSize);
            ctx.restore();
          } else {
            drawContainBox(logoImg, lx, ly, crestSize, crestSize);
          }
          nameRightX = lx - 10;
        }
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${teamFont}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
        ctx.fillText(
          clipCanvasText(clubDisplayName, Math.max(40, nameRightX - colXs[idxClub] - 8)),
          nameRightX,
          midY + 0.5
        );
        ctx.restore();
      }

      // Played
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${numFont}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillText(
        String(r.played),
        colXs[idxPlayed] + colWidths[idxPlayed] / 2,
        midY + 0.5
      );

      // Goal Diff
      const gdText = isFr
        ? r.goalDiff > 0
          ? `+${r.goalDiff}`
          : String(r.goalDiff)
        : r.goalDiff > 0
        ? `${r.goalDiff}+`
        : r.goalDiff < 0
        ? `${Math.abs(r.goalDiff)}-`
        : '0';
      ctx.fillText(gdText, colXs[idxGd] + colWidths[idxGd] / 2, midY + 0.5);

      // Points (Italic Electric Lime-Yellow)
      ctx.fillStyle = pointsLime;
      ctx.font = `italic 900 ${ptsFont}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillText(
        String(r.points),
        colXs[idxPts] + colWidths[idxPts] / 2,
        midY + 1
      );
      ctx.restore();
    }

    // Optional Brand / Social Footer
    if (config.brandName.trim() || config.socialHandle.trim()) {
      const fY = tableStartY + tableTotalH + 14;
      if (config.brandName.trim()) {
        ctx.save();
        ctx.direction = isFr ? 'ltr' : 'rtl';
        ctx.textAlign = isFr ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.isLight ? '#374151' : '#D1D5DB';
        ctx.font = '700 11px "Cairo", sans-serif';
        ctx.fillText(
          config.brandName.trim(),
          isFr ? padX + 4 : logicalW - padX - 4,
          fY
        );
        ctx.restore();
      }
      if (config.socialHandle.trim()) {
        ctx.save();
        ctx.direction = 'ltr';
        ctx.textAlign = isFr ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.isLight ? '#111827' : yellowBg;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `@${config.socialHandle.trim()}`,
          isFr ? logicalW - padX - 4 : padX + 4,
          fY
        );
        ctx.restore();
      }
    }

    if (syAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for standings-orange-pills (Fiery Orange Grid + Crisp White Rounded Pills)
  if (config.template === 'standings-orange-pills') {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.52, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop ? 'source-over' : 'multiply';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.15;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    const { rows, activeGroupName } = getStandingsRenderData(config);
    const n = rows.length;
    const isFr = config.lang === 'fr';
    const padX = 6;
    const padTop = isStory ? 24 : isSquare ? 5 : 6;
    const padBottom = isStory ? 22 : isSquare ? 6 : 8;
    const rowGap =
      n >= 16 ? (isSquare ? 1.8 : isStory ? 3 : 2) : n >= 11 ? 3.5 : 4.5;
    const headerGap = rowGap + 1.5;
    const titleGap = isStory ? 8 : isSquare ? 4 : 5;
    const colGap = 3;
    const tableW = logicalW - padX * 2;
    const innerW = tableW - colGap * 3;
    const ptsW = Math.round(innerW * 0.175);
    const gdW = Math.round(innerW * 0.195);
    const playedW = Math.round(innerW * 0.165);
    const teamW = innerW - ptsW - gdW - playedW;

    const availH = logicalH - padTop - padBottom;
    const titleH = isStory
      ? n >= 16
        ? 48
        : 54
      : isSquare
      ? n >= 16
        ? 30
        : 36
      : n >= 16
      ? 36
      : 44;
    const headerH = Math.max(
      20,
      Math.min(
        isStory ? 34 : isSquare ? 22 : 26,
        Math.round(((availH - titleH - titleGap) / (Math.max(1, n) + 1.15)) * 0.98)
      )
    );
    const rawRowH = Math.floor(
      (availH -
        titleH -
        titleGap -
        headerH -
        headerGap -
        Math.max(0, n - 1) * rowGap) /
        Math.max(1, n)
    );
    const maxRowH = isStory ? 46 : isSquare ? 36 : 42;
    const rowH = Math.max(17, Math.min(maxRowH, rawRowH));
    const totalGridH =
      titleH +
      titleGap +
      headerH +
      (n > 0 ? headerGap + n * rowH + Math.max(0, n - 1) * rowGap : 0);
    const startY =
      n <= 12
        ? Math.max(padTop, Math.round((logicalH - totalGridH) / 2))
        : padTop + Math.max(0, Math.round((availH - totalGridH) / 2));

    const pillR = Math.max(4, Math.min(10, Math.round(rowH * 0.22)));
    const headerPillR = Math.max(4, Math.min(10, Math.round(headerH * 0.24)));
    const titlePillR = Math.max(6, Math.min(12, Math.round(titleH * 0.26)));
    const rankSlotW = Math.max(24, Math.min(40, Math.round(rowH * 1.18)));
    const crestSize = Math.max(10, Math.min(Math.round(rowH * 0.98), Math.round(Math.max(13, Math.min(30, Math.round(rowH * 0.8))) * logoScale)));
    const numFont = Math.max(10, Math.min(19, Math.round(rowH * 0.52)));
    const teamFont = Math.max(9.5, Math.min(17, Math.round(rowH * 0.46)));
    const headerFont = Math.max(10, Math.min(15, Math.round(headerH * 0.46)));
    const titleFont = Math.max(14, Math.min(25, Math.round(titleH * 0.52)));
    const titleLogoSize = Math.max(18, Math.min(34, Math.round(titleH * 0.68)));
    const inkColor = '#0A0A0C';

    const rawCustomTitle = (config.standingsTitle || '').trim();
    const isDefaultStandingsTitle =
      !rawCustomTitle ||
      rawCustomTitle === 'جدول الترتيب' ||
      rawCustomTitle === 'Classement';
    const tourneyName = (config.tournamentTitle || '').trim();
    const tableHeadline = !isDefaultStandingsTitle
      ? rawCustomTitle
      : isFr
      ? tourneyName
        ? `Classement ${tourneyName}`
        : 'Classement La Liga'
      : tourneyName
      ? tourneyName.startsWith('ترتيب')
        ? tourneyName
        : `ترتيب ${tourneyName}`
      : 'ترتيب الدوري الإسباني';
    const fullHeadline = activeGroupName
      ? `${tableHeadline} · ${activeGroupName}`
      : tableHeadline;
    const leagueLogoUrl = ensureProxiedUrl(config.leagueLogo);

    const getEdgeZoneColor = (
      zoneType?: string,
      zoneLabel?: string
    ): string | null => {
      if (zoneType === 'relegation') return '#EF4444';
      if (zoneType === 'champions' || zoneType === 'promotion') return '#16A34A';
      if (zoneType === 'europa' || zoneType === 'conference' || zoneType === 'playoff') {
        return '#0EA5E9';
      }
      if (!zoneLabel) return null;
      const z = zoneLabel.toLowerCase();
      if (z.includes('relegat') || z.includes('هبوط')) return '#EF4444';
      if (z.includes('champions') || z.includes('أبطال') || z.includes('promot')) {
        return '#16A34A';
      }
      if (z.includes('europa') || z.includes('أوروبي') || z.includes('conf')) {
        return '#0EA5E9';
      }
      return null;
    };

    // Column X coordinates
    const xTeam = isFr ? padX : padX + ptsW + colGap + gdW + colGap + playedW + colGap;
    const xPlayed = isFr ? padX + teamW + colGap : padX + ptsW + colGap + gdW + colGap;
    const xGd = isFr ? xPlayed + playedW + colGap : padX + ptsW + colGap;
    const xPts = isFr ? xGd + gdW + colGap : padX;

    // Preload league logo + all team logos in parallel for snappy export
    const [leagueLogoImg, ...loadedLogos] = await Promise.all([
      leagueLogoUrl ? loadImage(leagueLogoUrl) : Promise.resolve(null),
      ...rows.map((r) => {
        const url = r.teamLogo ? ensureProxiedUrl(r.teamLogo) || r.teamLogo : '';
        return url ? loadImage(url) : Promise.resolve(null);
      }),
    ]);

    const soAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (soAlign.scale !== 1) {
      ctx.save();
      ctx.translate(soAlign.tx, soAlign.ty);
      ctx.scale(soAlign.scale, soAlign.scale);
    }

    // Draw Top League Title Banner (e.g., ترتيب الدوري الإسباني)
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.16)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle =
      isTransparent || palette.isLight ? '#111114' : 'rgba(0, 0, 0, 0.2)';
    drawRoundedRect(ctx, padX, startY, tableW, titleH, titlePillR);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.strokeStyle =
      isTransparent || palette.isLight
        ? 'rgba(255, 255, 255, 0.92)'
        : 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(
      ctx,
      padX + 0.75,
      startY + 0.75,
      tableW - 1.5,
      titleH - 1.5,
      Math.max(4, titlePillR - 0.75)
    );
    ctx.stroke();

    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.font = `900 ${titleFont}px "Cairo", sans-serif`;
    const hasTitleLogo = Boolean(
      leagueLogoImg && leagueLogoImg.width > 0 && leagueLogoImg.height > 0
    );
    const titleInnerMaxW = tableW - 24 - (hasTitleLogo ? titleLogoSize + 10 : 0);
    const measuredTitleW = Math.min(
      titleInnerMaxW,
      ctx.measureText(fullHeadline).width
    );
    const groupW = measuredTitleW + (hasTitleLogo ? titleLogoSize + 10 : 0);
    const groupStartX = padX + (tableW - groupW) / 2;
    const titleMidY = startY + titleH / 2;

    if (hasTitleLogo && leagueLogoImg) {
      const badgeX = isFr ? groupStartX : groupStartX + measuredTitleW + 10;
      const badgeY = titleMidY - titleLogoSize / 2;
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, badgeX, badgeY, titleLogoSize, titleLogoSize, 6);
      ctx.fill();
      const innerSz = titleLogoSize - 4;
      const sc = Math.min(
        innerSz / leagueLogoImg.width,
        innerSz / leagueLogoImg.height
      );
      const dw = leagueLogoImg.width * sc;
      const dh = leagueLogoImg.height * sc;
      ctx.drawImage(
        leagueLogoImg,
        badgeX + (titleLogoSize - dw) / 2,
        badgeY + (titleLogoSize - dh) / 2,
        dw,
        dh
      );
      ctx.restore();
    }

    const titleTextCx = hasTitleLogo
      ? isFr
        ? groupStartX + titleLogoSize + 10 + measuredTitleW / 2
        : groupStartX + measuredTitleW / 2
      : padX + tableW / 2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(fullHeadline, titleTextCx, titleMidY + 0.5, titleInnerMaxW);
    ctx.restore();

    // Draw 4 Framed Column Header Pills (Points, Goal Diff, Played, Team)
    const headerY = startY + titleH + titleGap;
    const headerCells: Array<{ x: number; w: number; label: string }> = [
      { x: xPts, w: ptsW, label: isFr ? 'PTS' : 'النقاط' },
      { x: xGd, w: gdW, label: isFr ? 'DIFF' : 'الفارق' },
      { x: xPlayed, w: playedW, label: isFr ? 'MJ' : 'لعب' },
      { x: xTeam, w: teamW, label: isFr ? 'ÉQUIPE' : 'الفريق' },
    ];
    for (const hc of headerCells) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.18)';
      ctx.shadowBlur = 6;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = '#111114';
      drawRoundedRect(ctx, hc.x, headerY, hc.w, headerH, headerPillR);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.lineWidth = 1.5;
      drawRoundedRect(
        ctx,
        hc.x + 0.75,
        headerY + 0.75,
        hc.w - 1.5,
        headerH - 1.5,
        Math.max(2, headerPillR - 0.75)
      );
      ctx.stroke();

      ctx.direction = isFr ? 'ltr' : 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${headerFont}px "Cairo", sans-serif`;
      ctx.fillText(hc.label, hc.x + hc.w / 2, headerY + headerH / 2 + 0.5, hc.w - 8);
      ctx.restore();
    }

    let curY = headerY + headerH + headerGap;
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      const logoImg = loadedLogos[i];
      const midY = curY + rowH / 2;
      const displayName = formatPosterTeamName(
        isFr ? r.teamNameEn || r.teamName : r.teamName
      );
      const gdText = r.goalDiff > 0 ? `+${r.goalDiff}` : String(r.goalDiff);
      const edgeColor = getEdgeZoneColor(r.zoneType, r.zoneLabelAr);

      // Draw 4 crisp white rounded pills
      ctx.save();
      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, xPts, curY, ptsW, rowH, pillR);
      ctx.fill();
      drawRoundedRect(ctx, xGd, curY, gdW, rowH, pillR);
      ctx.fill();
      drawRoundedRect(ctx, xPlayed, curY, playedW, rowH, pillR);
      ctx.fill();
      drawRoundedRect(ctx, xTeam, curY, teamW, rowH, pillR);
      ctx.fill();
      ctx.restore();

      // Numeric Stat Pills (Points, GD, Played)
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inkColor;
      ctx.font = `800 ${numFont}px "Cairo", "Barlow Condensed", sans-serif`;
      ctx.fillText(String(r.points), xPts + ptsW / 2, midY + 0.5);
      ctx.fillText(gdText, xGd + gdW / 2, midY + 0.5);
      ctx.fillText(String(r.played), xPlayed + playedW / 2, midY + 0.5);
      ctx.restore();

      // Team + Crest + Rank Pill
      const rankCx = isFr
        ? xTeam + 2 + rankSlotW / 2
        : xTeam + teamW - 2 - rankSlotW / 2;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inkColor;
      ctx.font = `800 ${numFont}px "Cairo", "Barlow Condensed", sans-serif`;
      ctx.fillText(String(r.rank), rankCx, midY + 0.5);
      ctx.restore();

      const crestCx = isFr
        ? xTeam + 2 + rankSlotW + 5 + crestSize / 2
        : xTeam + teamW - 2 - rankSlotW - 5 - crestSize / 2;

      if (config.showFlags) {
        if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
          const isCirc = isCircularFlagUrl(r.teamLogo);
          ctx.save();
          if (isCirc) {
            ctx.beginPath();
            ctx.arc(crestCx, midY, crestSize / 2, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            const sc = Math.max(crestSize / logoImg.width, crestSize / logoImg.height);
            const dw = logoImg.width * sc;
            const dh = logoImg.height * sc;
            ctx.drawImage(logoImg, crestCx - dw / 2, midY - dh / 2, dw, dh);
          } else {
            const sc = Math.min(crestSize / logoImg.width, crestSize / logoImg.height);
            const dw = logoImg.width * sc;
            const dh = logoImg.height * sc;
            ctx.drawImage(logoImg, crestCx - dw / 2, midY - dh / 2, dw, dh);
          }
          ctx.restore();
        } else {
          ctx.save();
          ctx.beginPath();
          ctx.arc(crestCx, midY, crestSize / 2, 0, Math.PI * 2);
          ctx.fillStyle = '#E4E4E7';
          ctx.fill();
          ctx.fillStyle = '#3F3F46';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${Math.max(8, Math.round(crestSize * 0.42))}px "Cairo", sans-serif`;
          ctx.fillText(displayName.slice(0, 2), crestCx, midY + 0.5);
          ctx.restore();
        }
      }

      // Team Name (auto-fitted cleanly so long club names never collide with logo)
      const nameMaxW = Math.max(
        40,
        teamW - rankSlotW - (config.showFlags ? crestSize + 18 : 14) - 8
      );
      const nameEdgeX = isFr
        ? xTeam + 2 + rankSlotW + (config.showFlags ? crestSize + 12 : 6)
        : xTeam + teamW - 2 - rankSlotW - (config.showFlags ? crestSize + 12 : 6);
      const nameLen = displayName.length;
      const fittedTeamFont =
        nameLen > 18
          ? Math.max(9.5, teamFont * 0.82)
          : nameLen > 14
          ? Math.max(10, teamFont * 0.9)
          : teamFont;

      ctx.save();
      ctx.direction = isFr ? 'ltr' : 'rtl';
      ctx.textAlign = isFr ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inkColor;
      ctx.font = `800 ${fittedTeamFont}px "Cairo", sans-serif`;
      ctx.fillText(displayName, nameEdgeX, midY + 0.5, nameMaxW);
      ctx.restore();

      // Subtle outer-edge zone tick
      if (edgeColor) {
        ctx.save();
        drawRoundedRect(
          ctx,
          logicalW - 4.5,
          curY + Math.round(rowH * 0.16),
          3,
          Math.round(rowH * 0.68),
          1.5
        );
        ctx.fillStyle = edgeColor;
        ctx.fill();
        ctx.restore();
      }

      curY += rowH + rowGap;
    }

    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, logicalW - 10, logicalH - 2);
      ctx.restore();
    }

    if (soAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for league-top-scorers (Player Portraits + Mini Club Crests + Golden Leader Spotlight)
  if (config.template === 'league-top-scorers') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.56, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      const topGlow = ctx.createRadialGradient(
        logicalW * 0.5,
        logicalH * 0.1,
        8,
        logicalW * 0.5,
        logicalH * 0.1,
        logicalW * 0.5
      );
      topGlow.addColorStop(0, glowColor);
      topGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = topGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.15;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (
      config.showWatermark &&
      (config.brandName || config.leagueBadgeText).trim()
    ) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.03 : 0.035;
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.brandName || config.leagueBadgeText).trim(), 0, 0);
      ctx.restore();
    }

    const isFr = config.lang === 'fr';
    const maxCount = Math.max(3, Math.min(15, config.topScorersLimit ?? 10));
    const showAssists = config.topScorersShowAssists !== false;
    const rows = (config.topScorers || []).slice(0, maxCount);
    const n = rows.length;

    const padX = 22;
    const padTop = isStory ? 28 : isSquare ? 16 : 20;
    const padBottom = isStory ? 22 : isSquare ? 12 : 16;
    const headerH = isSquare ? 58 : 66;
    const thH = isSquare ? 24 : 26;
    const footerH = isSquare ? 20 : 24;
    const rowW = logicalW - padX * 2;
    const rowGap = n > 11 ? 3 : n > 8 ? 5 : 7;
    const leaderBonus = n > 11 ? 6 : 12;
    const availH =
      logicalH - padTop - headerH - 8 - thH - rowGap - footerH - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap - (n > 0 ? leaderBonus : 0)) /
        Math.max(1, n)
    );
    const maxRowH = isStory ? 66 : isSquare ? 48 : 56;
    const baseRowH = Math.max(26, Math.min(maxRowH, rawRowH));

    // Preload competition logo, all player photos, and all club logos in parallel
    const proxiedLeagueLogo = ensureProxiedUrl(config.leagueLogo);
    const uniquePhotos = Array.from(
      new Set(
        rows
          .map((r) => ensureProxiedUrl(r.playerPhoto))
          .filter((u): u is string => Boolean(u))
      )
    );
    const uniqueLogos = Array.from(
      new Set(
        rows
          .map((r) => ensureProxiedUrl(r.teamLogo))
          .filter((u): u is string => Boolean(u))
      )
    );

    const [leagueLogoImg, ...loadedAssets] = await Promise.all([
      proxiedLeagueLogo ? loadImage(proxiedLeagueLogo) : Promise.resolve(null),
      ...uniquePhotos.map((u) => loadImage(u)),
      ...uniqueLogos.map((u) => loadImage(u)),
    ]);

    const photoMap = new Map<string, HTMLImageElement>();
    uniquePhotos.forEach((u, idx) => {
      const img = loadedAssets[idx];
      if (img) photoMap.set(u, img);
    });
    const logoMap = new Map<string, HTMLImageElement>();
    uniqueLogos.forEach((u, idx) => {
      const img = loadedAssets[uniquePhotos.length + idx];
      if (img) logoMap.set(u, img);
    });

    const tsAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (tsAlign.scale !== 1) {
      ctx.save();
      ctx.translate(tsAlign.tx, tsAlign.ty);
      ctx.scale(tsAlign.scale, tsAlign.scale);
    }

    const drawCircularPortrait = (
      img: HTMLImageElement,
      cx: number,
      cy: number,
      radius: number,
      mode: 'cover-top' | 'cover' | 'contain',
      bgFill?: string
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.closePath();
      if (bgFill) {
        ctx.fillStyle = bgFill;
        ctx.fill();
      }
      ctx.clip();
      const size = radius * 2;
      const innerPad = mode === 'contain' ? radius * 0.2 : 0;
      const target = size - innerPad * 2;
      const s =
        mode === 'contain'
          ? Math.min(target / img.width, target / img.height)
          : Math.max(target / img.width, target / img.height);
      const dw = img.width * s;
      const dh = img.height * s;
      const dy = mode === 'cover-top' ? cy - radius : cy - dh / 2;
      ctx.drawImage(img, cx - dw / 2, dy, dw, dh);
      ctx.restore();
    };

    const truncateText = (text: string, maxW: number): string => {
      if (ctx.measureText(text).width <= maxW) return text;
      let out = text;
      while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
        out = out.slice(0, -1);
      }
      return `${out}…`;
    };

    // Header Block
    const headerBottomY = padTop + headerH;
    const logoBoxSize = isSquare ? 44 : 52;
    let titleAnchorX = isFr ? padX : logicalW - padX;

    if (leagueLogoImg) {
      const lBoxX = isFr ? padX : logicalW - padX - logoBoxSize;
      const lBoxY = padTop + (headerH - 8 - logoBoxSize) / 2;
      const s = Math.min(
        logoBoxSize / leagueLogoImg.width,
        logoBoxSize / leagueLogoImg.height
      );
      const dw = leagueLogoImg.width * s;
      const dh = leagueLogoImg.height * s;
      ctx.drawImage(
        leagueLogoImg,
        lBoxX + (logoBoxSize - dw) / 2,
        lBoxY + (logoBoxSize - dh) / 2,
        dw,
        dh
      );
      titleAnchorX = isFr ? lBoxX + logoBoxSize + 12 : lBoxX - 12;
    }

    // Opposite-side Brand / Handle
    let oppositeReserve = 0;
    if (config.brandName.trim() || config.socialHandle.trim()) {
      oppositeReserve = 128;
      ctx.save();
      ctx.textAlign = isFr ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      const bx = isFr ? logicalW - padX : padX;
      if (config.brandName.trim()) {
        ctx.direction = isFr ? 'ltr' : 'rtl';
        ctx.fillStyle = palette.textPrimary;
        ctx.font = '800 12px "Cairo", sans-serif';
        ctx.fillText(config.brandName.trim(), bx, padTop + 16, 120);
      }
      if (config.socialHandle.trim()) {
        ctx.direction = 'ltr';
        ctx.fillStyle = palette.accent;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `@${config.socialHandle.trim()}`,
          bx,
          config.brandName.trim() ? padTop + 34 : padTop + 24,
          120
        );
      }
      ctx.restore();
    }

    // Title + Accent Bar + Subtitle
    const subtitleParts = [
      config.topScorersTitle?.trim() ||
        (isFr ? 'Classement des buteurs' : 'ترتيب الهدافين'),
      toLatinDigits(config.dateHeading),
    ].filter(Boolean);
    const maxTitleW = Math.max(
      140,
      rowW - (leagueLogoImg ? logoBoxSize + 14 : 0) - oppositeReserve
    );

    ctx.save();
    ctx.fillStyle = palette.accent;
    drawRoundedRect(
      ctx,
      isFr ? titleAnchorX : titleAnchorX - 5,
      padTop + 9,
      5,
      14,
      2
    );
    ctx.fill();

    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = isFr ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.accent;
    ctx.font = `700 ${isSquare ? 11 : 12}px "Cairo", sans-serif`;
    ctx.fillText(
      truncateText(subtitleParts.join(' · '), maxTitleW - 14),
      isFr ? titleAnchorX + 11 : titleAnchorX - 11,
      padTop + 16
    );

    ctx.fillStyle = palette.textPrimary;
    ctx.font = `900 ${isSquare ? 20 : 23}px "Cairo", sans-serif`;
    ctx.fillText(
      truncateText(config.tournamentTitle || '', maxTitleW),
      titleAnchorX,
      padTop + 42
    );
    ctx.restore();

    // Header divider
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, headerBottomY);
    ctx.lineTo(logicalW - padX, headerBottomY);
    ctx.stroke();

    // Table Header Bar
    const thY = headerBottomY + 8;
    ctx.save();
    drawRoundedRect(ctx, padX, thY, rowW, thH, 8);
    ctx.fillStyle = palette.isLight
      ? 'rgba(15, 23, 42, 0.08)'
      : 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = palette.cardBorder;
    ctx.lineWidth = 1;
    ctx.stroke();

    const colRankX = isFr ? padX + 25 : logicalW - padX - 25;
    const colGoalsX = isFr ? logicalW - padX - 37 : padX + 37;
    const colAssistsX = isFr ? logicalW - padX - 88 : padX + 88;
    const colPlayerStartX = isFr ? padX + 46 : logicalW - padX - 46;
    const thMidY = thY + thH / 2;

    ctx.font = '700 10.5px "Cairo", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.textMuted;
    ctx.fillText('#', colRankX, thMidY);

    if (showAssists) {
      ctx.fillText(isFr ? 'Passes' : 'صناعة', colAssistsX, thMidY);
    }

    ctx.font = '800 10.5px "Cairo", sans-serif';
    ctx.fillStyle = palette.accent;
    ctx.fillText(isFr ? 'Buts' : 'الأهداف', colGoalsX, thMidY);

    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = isFr ? 'left' : 'right';
    ctx.fillStyle = palette.textMuted;
    ctx.fillText(
      isFr ? 'Joueur & Club' : 'اللاعب والفريق',
      colPlayerStartX,
      thMidY
    );
    ctx.restore();

    // Rows
    let curY = thY + thH + rowGap;
    for (let idx = 0; idx < rows.length; idx++) {
      const sc = rows[idx];
      const isLeader = idx === 0;
      const isPodium = idx < 3;
      const rowH = isLeader ? baseRowH + leaderBonus : baseRowH;
      const midY = curY + rowH / 2;

      const photoSize = Math.max(
        22,
        Math.min(isLeader ? 48 : 38, Math.round(rowH * 0.8))
      );
      const photoR = photoSize / 2;
      const miniR = Math.max(5, Math.min(13, Math.round(Math.max(6, Math.min(9, Math.round(photoSize * 0.21))) * logoScale)));
      const nameFont = Math.max(
        10.5,
        Math.min(isLeader ? 15.5 : 13.5, Math.round(rowH * 0.32))
      );
      const clubFont = Math.max(
        8.5,
        Math.min(isLeader ? 11 : 10, Math.round(rowH * 0.22))
      );
      const goalsFont = Math.max(
        13,
        Math.min(isLeader ? 21 : 17, Math.round(rowH * 0.44))
      );
      const assistsFont = Math.max(
        11,
        Math.min(isLeader ? 15.5 : 13.5, Math.round(rowH * 0.34))
      );

      // Row Background
      ctx.save();
      drawRoundedRect(ctx, padX, curY, rowW, rowH, 10);
      if (isLeader) {
        const lGrad = ctx.createLinearGradient(padX, curY, padX + rowW, curY);
        if (isFr) {
          lGrad.addColorStop(0, `${palette.accent}33`);
          lGrad.addColorStop(0.6, `${palette.accent}14`);
          lGrad.addColorStop(1, `${palette.accent}24`);
        } else {
          lGrad.addColorStop(0, `${palette.accent}24`);
          lGrad.addColorStop(0.4, `${palette.accent}14`);
          lGrad.addColorStop(1, `${palette.accent}33`);
        }
        ctx.fillStyle = lGrad;
        ctx.fill();
        ctx.strokeStyle = `${palette.accent}88`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle =
          idx % 2 === 1
            ? palette.cardBg
            : palette.isLight
            ? 'rgba(15, 23, 42, 0.03)'
            : 'rgba(15, 23, 42, 0.42)';
        ctx.fill();
        ctx.strokeStyle = isPodium ? `${palette.textMuted}38` : palette.cardBorder;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      // Rank Circle
      ctx.save();
      const rankR = isLeader ? 12 : 10.5;
      ctx.beginPath();
      ctx.arc(colRankX, midY, rankR, 0, Math.PI * 2);
      ctx.fillStyle =
        idx === 0
          ? palette.accent
          : idx === 1
          ? palette.isLight
            ? 'rgba(100,116,139,0.22)'
            : 'rgba(226,232,240,0.2)'
          : idx === 2
          ? 'rgba(217,119,6,0.26)'
          : palette.isLight
          ? 'rgba(15,23,42,0.08)'
          : 'rgba(148,163,184,0.14)';
      ctx.fill();
      ctx.font = `800 ${isLeader ? 13 : 11.5}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle =
        idx === 0
          ? palette.accentTextOnFill
          : idx === 1
          ? palette.textPrimary
          : idx === 2
          ? '#FBBF24'
          : palette.textMuted;
      ctx.fillText(String(sc.rank), colRankX, midY + 0.5);
      ctx.restore();

      // Player Portrait + Mini Club Crest
      const avatarCx = isFr
        ? colPlayerStartX + photoR
        : colPlayerStartX - photoR;
      const pKey = ensureProxiedUrl(sc.playerPhoto);
      const tKey = ensureProxiedUrl(sc.teamLogo);
      const pImg = pKey ? photoMap.get(pKey) : undefined;
      const tImg = tKey ? logoMap.get(tKey) : undefined;
      const isFlagLogo = isCircularFlagUrl(sc.teamLogo);

      if (pImg) {
        drawCircularPortrait(
          pImg,
          avatarCx,
          midY,
          photoR,
          'cover-top',
          palette.isLight ? '#E2E8F0' : '#0F172A'
        );
        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCx, midY, photoR, 0, Math.PI * 2);
        ctx.strokeStyle = isLeader ? palette.accent : palette.flagRing;
        ctx.lineWidth = isLeader ? 1.8 : 1.2;
        ctx.stroke();
        ctx.restore();

        if (config.showFlags && tImg) {
          const miniCx = isFr ? avatarCx + photoR - 3 : avatarCx - photoR + 3;
          const miniCy = midY + photoR - 3;
          drawCircularPortrait(
            tImg,
            miniCx,
            miniCy,
            miniR,
            isFlagLogo ? 'cover' : 'contain',
            isFlagLogo ? '#0F172A' : '#FFFFFF'
          );
          ctx.save();
          ctx.beginPath();
          ctx.arc(miniCx, miniCy, miniR, 0, Math.PI * 2);
          ctx.strokeStyle = palette.bgBase;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
      } else if (tImg) {
        drawCircularPortrait(
          tImg,
          avatarCx,
          midY,
          photoR,
          isFlagLogo ? 'cover' : 'contain',
          isFlagLogo ? '#0F172A' : '#FFFFFF'
        );
        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCx, midY, photoR, 0, Math.PI * 2);
        ctx.strokeStyle = isLeader ? palette.accent : palette.flagRing;
        ctx.lineWidth = isLeader ? 1.8 : 1.2;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(avatarCx, midY, photoR, 0, Math.PI * 2);
        ctx.fillStyle = palette.isLight ? '#CBD5E1' : '#1E293B';
        ctx.fill();
        ctx.strokeStyle = palette.flagRing;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = palette.textPrimary;
        ctx.font = `900 ${Math.max(10, Math.round(photoSize * 0.36))}px "Cairo", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sc.playerName.trim().slice(0, 2), avatarCx, midY + 0.5);
        ctx.restore();
      }

      // Player Name + Team / Penalties
      const textStartX = isFr
        ? avatarCx + photoR + 10
        : avatarCx - photoR - 10;
      const rightStop = showAssists ? colAssistsX : colGoalsX;
      const textMaxW = Math.max(
        80,
        isFr ? rightStop - 26 - textStartX : textStartX - (rightStop + 26)
      );

      ctx.save();
      ctx.direction = isFr ? 'ltr' : 'rtl';
      ctx.textAlign = isFr ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `800 ${nameFont}px "Cairo", sans-serif`;
      ctx.fillText(
        truncateText(sc.playerName, textMaxW),
        textStartX,
        midY - Math.max(5.5, rowH * 0.16)
      );

      const penNote =
        sc.penalties && sc.penalties > 0
          ? isFr
            ? ` · Pén: ${sc.penalties}`
            : ` · جزاء: ${sc.penalties}`
          : '';
      ctx.fillStyle = isLeader ? palette.accent : palette.textMuted;
      ctx.font = `600 ${clubFont}px "Cairo", sans-serif`;
      ctx.fillText(
        truncateText(`${sc.teamName || ''}${penNote}`, textMaxW),
        textStartX,
        midY + Math.max(6.5, rowH * 0.19)
      );
      ctx.restore();

      // Assists
      if (showAssists) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle =
          sc.assists > 0 ? palette.textSecondary : palette.textMuted;
        ctx.font = `700 ${assistsFont}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText(String(sc.assists ?? 0), colAssistsX, midY + 0.5);
        ctx.restore();
      }

      // Goals Pill
      ctx.save();
      const pillW = isLeader ? 40 : 35;
      const pillH = Math.max(
        20,
        Math.min(isLeader ? 30 : 25, Math.round(rowH * 0.62))
      );
      drawRoundedRect(
        ctx,
        colGoalsX - pillW / 2,
        midY - pillH / 2,
        pillW,
        pillH,
        7
      );
      if (isLeader) {
        ctx.fillStyle = palette.accent;
        ctx.fill();
      } else {
        ctx.fillStyle = `${palette.accent}24`;
        ctx.fill();
        ctx.strokeStyle = `${palette.accent}55`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isLeader ? palette.accentTextOnFill : palette.accent;
      ctx.font = `900 ${goalsFont}px "Barlow Condensed", "Cairo", sans-serif`;
      ctx.fillText(String(sc.goals), colGoalsX, midY + 0.5);
      ctx.restore();

      curY += rowH + rowGap;
    }

    // Footer
    const footerTop = logicalH - padBottom - footerH;
    ctx.strokeStyle = palette.divider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, footerTop);
    ctx.lineTo(logicalW - padX, footerTop);
    ctx.stroke();

    const footerMidY = footerTop + footerH / 2 + 1;
    ctx.save();
    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = isFr ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textMuted;
    ctx.font = '500 9.5px "IBM Plex Sans Arabic", "Cairo", sans-serif';
    ctx.fillText(
      isFr
        ? 'Départage : Buts · Passes décisives · Moins de pénaltys'
        : 'كسر التعادل: الأهداف · صناعة الأهداف · الأقل من ركلات الجزاء',
      isFr ? padX : logicalW - padX,
      footerMidY
    );
    ctx.restore();

    if (config.socialHandle.trim()) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = isFr ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.accent;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `@${config.socialHandle.trim()}`,
        isFr ? logicalW - padX : padX,
        footerMidY
      );
      ctx.restore();
    }

    if (tsAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for top-scorers-gold-cards (Luxury Black & Gold Scorer Cards)
  if (config.template === 'top-scorers-gold-cards') {
    const isFr = config.lang === 'fr';
    const maxCount = Math.max(3, Math.min(10, config.topScorersLimit ?? 5));
    const rows = (config.topScorers || []).slice(0, maxCount);
    const n = rows.length;
    const padX = 32;
    const padTop = isStory ? 34 : isSquare ? 16 : 22;
    const padBottom = isStory ? 28 : isSquare ? 14 : 18;
    const headerH = isStory ? 124 : isSquare ? 84 : 104;
    const hasFooterText = Boolean(
      config.brandName.trim() || config.socialHandle.trim()
    );
    const footerH = hasFooterText ? (isSquare ? 24 : 28) : 10;
    const topCardGap = isSquare ? 14 : isStory ? 24 : 18;
    const rowGap = n <= 5 ? (isSquare ? 12 : 16) : n <= 7 ? 11 : 8;
    const availH =
      logicalH - padTop - headerH - topCardGap - footerH - padBottom;
    const rawRowH = Math.floor(
      (availH - Math.max(0, n - 1) * rowGap) / Math.max(1, n)
    );
    const maxRowH = isStory ? 112 : isSquare ? 72 : 88;
    const rowH = Math.max(40, Math.min(maxRowH, rawRowH));

    const goldAccent = palette.accent;
    const goldBorder = palette.isLight ? '#B88920' : '#D4B46A';
    const headlineText =
      config.topScorersTitle?.trim() ||
      (isFr ? 'MEILLEURS BUTEURS' : 'ترتيب هدافي');
    const competitionSubtitle =
      config.tournamentTitle?.trim() ||
      toLatinDigits(config.dateHeading) ||
      (isFr ? 'Saison 2026' : 'موسم 2026');
    const cardR = Math.min(26, Math.round(rowH * 0.32));
    const goalInset = Math.max(5, Math.round(rowH * 0.085));
    const goalBoxW = Math.round(Math.max(54, Math.min(92, rowH * 1.06)));
    const goalBoxH = Math.max(28, rowH - goalInset * 2);
    const goalInnerR = Math.max(10, cardR - goalInset);
    const goalFont = Math.round(Math.max(24, Math.min(54, rowH * 0.64)));
    const bustW = Math.round(Math.max(66, Math.min(118, rowH * 1.24)));
    const bustH = Math.round(Math.max(54, Math.min(112, rowH * 1.18)));
    const nameFont = Math.round(Math.max(13, Math.min(24, rowH * 0.285)));
    const teamFont = Math.round(Math.max(10, Math.min(15.5, rowH * 0.19)));
    const flagW = Math.round(Math.max(18, Math.min(27, rowH * 0.33)) * logoScale);
    const flagH = Math.round(Math.max(13, Math.min(19, rowH * 0.23)) * logoScale);
    const contourTopY = padTop + headerH - 8;

    const drawCustomCornerRectPath = (
      x: number,
      y: number,
      w: number,
      h: number,
      rTL: number,
      rTR: number,
      rBR: number,
      rBL: number
    ) => {
      const tl = Math.min(rTL, w / 2, h / 2);
      const tr = Math.min(rTR, w / 2, h / 2);
      const br = Math.min(rBR, w / 2, h / 2);
      const bl = Math.min(rBL, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + tl, y);
      ctx.lineTo(x + w - tr, y);
      if (tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
      ctx.lineTo(x + w, y + h - br);
      if (br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
      ctx.lineTo(x + bl, y + h);
      if (bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
      ctx.lineTo(x, y + tl);
      if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
      ctx.closePath();
    };

    const drawCover = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number
    ) => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      const scale = Math.max(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    const drawContain = (
      img: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number
    ) => {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
      const scale = Math.min(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    const clipText = (text: string, maxW: number): string => {
      if (!text) return '';
      if (ctx.measureText(text).width <= maxW) return text;
      let s = text;
      while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
        s = s.slice(0, -1);
      }
      return `${s}…`;
    };

    // Background layer
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.55, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      // Warm golden top-left radial spotlight
      if (isDefaultColor) {
        const spot = ctx.createRadialGradient(
          logicalW * 0.04,
          logicalH * 0.02,
          0,
          logicalW * 0.04,
          logicalH * 0.02,
          logicalW * 0.62
        );
        spot.addColorStop(0, 'rgba(224, 179, 68, 0.38)');
        spot.addColorStop(0.42, 'rgba(180, 134, 34, 0.14)');
        spot.addColorStop(1, 'rgba(4, 4, 4, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, logicalW, logicalH);
      } else {
        const glow = ctx.createRadialGradient(
          logicalW * 0.5,
          logicalH * 0.18,
          0,
          logicalW * 0.5,
          logicalH * 0.18,
          logicalW * 0.65
        );
        glow.addColorStop(0, glowColor);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, logicalW, logicalH);
      }

      if (shouldShowBackdrop && palette.backdropImage) {
        const backdrop = await loadImage(palette.backdropImage);
        if (backdrop) {
          ctx.save();
          ctx.globalAlpha = palette.backdropOpacity;
          ctx.globalCompositeOperation = isCustomBackdrop
            ? 'source-over'
            : palette.isLight
            ? 'multiply'
            : 'screen';
          drawCover(backdrop, 0, 0, logicalW, logicalH);
          ctx.restore();
        }
      }

      // Geometric Golden Contour Lines
      ctx.save();
      ctx.strokeStyle = goldBorder;
      ctx.globalAlpha = 0.34;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(padX + 2, logicalH - padBottom - 8);
      ctx.lineTo(padX + 2, contourTopY + 54);
      ctx.quadraticCurveTo(padX + 2, contourTopY, padX + 64, contourTopY);
      ctx.lineTo(logicalW * 0.31, contourTopY);
      ctx.stroke();

      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(logicalW - padX - 4, contourTopY + 50);
      ctx.lineTo(logicalW - padX - 4, logicalH - padBottom - 8);
      ctx.stroke();

      ctx.globalAlpha = 0.36;
      ctx.beginPath();
      ctx.moveTo(logicalW - 58, 0);
      ctx.quadraticCurveTo(logicalW - 58, 54, logicalW, 54);
      ctx.stroke();
      ctx.restore();
    }

    if (
      !isTransparent &&
      config.showWatermark &&
      (config.brandName || config.leagueBadgeText).trim()
    ) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.fillStyle = goldAccent;
      ctx.globalAlpha = 0.03;
      ctx.font = '800 120px "Barlow Condensed", "Cairo", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        (config.brandName || config.leagueBadgeText).trim(),
        0,
        0
      );
      ctx.restore();
    }

    const tgAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.85,
      10
    );
    if (tgAlign.scale !== 1) {
      ctx.save();
      ctx.translate(tgAlign.tx, tgAlign.ty);
      ctx.scale(tgAlign.scale, tgAlign.scale);
    }

    // Preload competition logo, all player portraits, and all club logos/flags in parallel
    const proxiedLeagueLogo = ensureProxiedUrl(config.leagueLogo);
    const uniquePhotos = Array.from(
      new Set(
        rows
          .map((r) => ensureProxiedUrl(r.playerPhoto))
          .filter((u): u is string => Boolean(u))
      )
    );
    const uniqueLogos = Array.from(
      new Set(
        rows
          .map((r) => ensureProxiedUrl(r.teamLogo))
          .filter((u): u is string => Boolean(u))
      )
    );

    const [leagueLogoImg, ...loadedAssets] = await Promise.all([
      proxiedLeagueLogo ? loadImage(proxiedLeagueLogo) : Promise.resolve(null),
      ...uniquePhotos.map((u) => loadImage(u)),
      ...uniqueLogos.map((u) => loadImage(u)),
    ]);

    const photoMap = new Map<string, HTMLImageElement>();
    uniquePhotos.forEach((u, idx) => {
      const img = loadedAssets[idx];
      if (img) photoMap.set(u, img);
    });
    const logoMap = new Map<string, HTMLImageElement>();
    uniqueLogos.forEach((u, idx) => {
      const img = loadedAssets[uniquePhotos.length + idx];
      if (img) logoMap.set(u, img);
    });

    // Header: Top-Right Competition Crest
    if (leagueLogoImg) {
      const logoSize = isSquare ? 38 : 46;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 2;
      drawContain(
        leagueLogoImg,
        logicalW - padX - logoSize,
        padTop,
        logoSize,
        logoSize
      );
      ctx.restore();
    }

    // Header: Giant Metallic Gold Headline
    const headlineSize = isSquare ? 34 : isStory ? 46 : 42;
    const subSize = isSquare ? 17 : isStory ? 23 : 20;
    const headerMidY = padTop + headerH * 0.4;
    ctx.save();
    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = goldAccent;
    if (!palette.isLight) {
      ctx.shadowColor = 'rgba(244, 190, 44, 0.24)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 4;
    }
    ctx.font = `900 ${headlineSize}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(
      clipText(headlineText, logicalW - padX * 2 - 70),
      logicalW / 2,
      headerMidY
    );
    ctx.restore();

    // Header: Crisp White Competition Subtitle
    ctx.save();
    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `800 ${subSize}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
    ctx.fillText(
      clipText(competitionSubtitle, logicalW - padX * 2 - 40),
      logicalW / 2,
      padTop + headerH * 0.8
    );
    ctx.restore();

    // Stacked Luxury Cards
    const cardW = logicalW - padX * 2;
    const totalCardsH = n > 0 ? n * rowH + Math.max(0, n - 1) * rowGap : 0;
    const stackStartY =
      padTop +
      headerH +
      topCardGap +
      Math.max(0, Math.floor((availH - totalCardsH) / 2));

    for (let idx = 0; idx < n; idx++) {
      const sc = rows[idx];
      const y = stackStartY + idx * (rowH + rowGap);

      // Card container (asymmetric rounded-tl & rounded-br)
      ctx.save();
      ctx.shadowColor = palette.isLight
        ? 'rgba(0, 0, 0, 0.08)'
        : 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = palette.isLight ? 12 : 22;
      ctx.shadowOffsetY = palette.isLight ? 4 : 8;
      drawCustomCornerRectPath(padX, y, cardW, rowH, cardR, 0, cardR, 0);
      if (palette.isLight) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      } else {
        const cardGrad = ctx.createLinearGradient(padX, y, padX + cardW, y);
        cardGrad.addColorStop(0, 'rgba(10, 10, 10, 0.96)');
        cardGrad.addColorStop(0.52, 'rgba(23, 22, 20, 0.94)');
        cardGrad.addColorStop(1, 'rgba(12, 11, 10, 0.96)');
        ctx.fillStyle = cardGrad;
      }
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawCustomCornerRectPath(padX, y, cardW, rowH, cardR, 0, cardR, 0);
      ctx.strokeStyle = goldBorder;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // Left Solid Gold Goals Block (rounded top-left only)
      const gX = padX + goalInset;
      const gY = y + goalInset;
      ctx.save();
      drawCustomCornerRectPath(
        gX,
        gY,
        goalBoxW,
        goalBoxH,
        goalInnerR,
        0,
        0,
        0
      );
      const goalGrad = ctx.createLinearGradient(gX, gY, gX, gY + goalBoxH);
      goalGrad.addColorStop(0, '#F6DA75');
      goalGrad.addColorStop(1, goldAccent);
      ctx.fillStyle = goalGrad;
      ctx.fill();
      ctx.restore();

      // Giant Bold Black Goal Number
      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.accentTextOnFill;
      ctx.font = `900 ${goalFont}px "Barlow Condensed", "JetBrains Mono", sans-serif`;
      ctx.fillText(String(sc.goals), gX + goalBoxW / 2, gY + goalBoxH / 2 + 1.5);
      ctx.restore();

      // Center-Right Text Area (between gold box on left and bust portrait on right)
      const textRightX = padX + cardW - bustW - 22;
      const textLeftX = gX + goalBoxW + 14;
      const maxTextW = Math.max(80, textRightX - textLeftX);

      // Player Name (bold crisp white, right-aligned RTL)
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `900 ${nameFont}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
      ctx.fillText(
        clipText(sc.playerName, maxTextW),
        textRightX,
        y + rowH * 0.37
      );
      ctx.restore();

      // Second line: Flag/Crest (rightmost) + Team Name (gold) + thin gold horizontal accent rule
      const line2Y = y + rowH * 0.7;
      const proxiedLogo = ensureProxiedUrl(sc.teamLogo);
      const logoImg = proxiedLogo ? logoMap.get(proxiedLogo) : undefined;
      const isFlagLogo = isCircularFlagUrl(sc.teamLogo);
      let cursorRight = textRightX;

      if (config.showFlags && logoImg) {
        const lw = isFlagLogo ? flagW : flagH + 3;
        const lh = isFlagLogo ? flagH : flagH + 3;
        const lx = cursorRight - lw;
        const ly = line2Y - lh / 2;

        ctx.save();
        if (isFlagLogo) {
          drawRoundedRect(ctx, lx, ly, lw, lh, 3);
          ctx.clip();
          drawCover(logoImg, lx, ly, lw, lh);
        } else {
          ctx.beginPath();
          ctx.arc(lx + lw / 2, ly + lh / 2, lw / 2, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.clip();
          drawContain(logoImg, lx + 1.5, ly + 1.5, lw - 3, lh - 3);
        }
        ctx.restore();

        ctx.save();
        if (isFlagLogo) {
          drawRoundedRect(ctx, lx, ly, lw, lh, 3);
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 0.7;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(lx + lw / 2, ly + lh / 2, lw / 2, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(212,180,106,0.55)';
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
        ctx.restore();

        cursorRight = lx - 7;
      }

      // Team Name in Gold
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = goldAccent;
      ctx.font = `700 ${teamFont}px "Cairo", "IBM Plex Sans Arabic", sans-serif`;
      const teamAvailW = Math.max(40, cursorRight - textLeftX - 18);
      const teamLabel = clipText(sc.teamName, teamAvailW);
      const teamW = ctx.measureText(teamLabel).width;
      ctx.fillText(teamLabel, cursorRight, line2Y);
      ctx.restore();

      // Thin gold horizontal rule extending left of team name
      const ruleRight = cursorRight - teamW - 8;
      const ruleLeft = Math.max(textLeftX, ruleRight - 42);
      if (ruleRight - ruleLeft >= 12) {
        ctx.save();
        const ruleGrad = ctx.createLinearGradient(
          ruleRight,
          line2Y,
          ruleLeft,
          line2Y
        );
        ruleGrad.addColorStop(0, goldBorder);
        ruleGrad.addColorStop(1, 'rgba(212, 180, 106, 0)');
        ctx.strokeStyle = ruleGrad;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ruleRight, line2Y);
        ctx.lineTo(ruleLeft, line2Y);
        ctx.stroke();
        ctx.restore();
      }

      // Right Side Player Bust Portrait (rising above top border, flush to bottom border)
      const proxiedPhoto = ensureProxiedUrl(sc.playerPhoto);
      const photoImg = proxiedPhoto ? photoMap.get(proxiedPhoto) : undefined;
      const bustX = padX + cardW - bustW - 12;

      if (photoImg) {
        ctx.save();
        // Clip cleanly at the card's bottom border (with bottom-right curve), while allowing head to extend above top border
        const clipH = bustH + 6;
        drawCustomCornerRectPath(
          bustX - 4,
          y + rowH - clipH - 0.5,
          bustW + 16,
          clipH,
          0,
          0,
          Math.max(0, cardR - 2),
          0
        );
        ctx.clip();

        // Compute bottom-anchored contain dimensions
        const imgAspect =
          (photoImg.naturalWidth || photoImg.width) /
          Math.max(1, photoImg.naturalHeight || photoImg.height);
        const boxAspect = bustW / bustH;
        let drawW = bustW;
        let drawH = bustH;
        if (imgAspect > boxAspect) {
          drawW = bustW;
          drawH = bustW / imgAspect;
        } else {
          drawH = bustH;
          drawW = bustH * imgAspect;
        }
        const dx = bustX + (bustW - drawW) / 2;
        const dy = y + rowH - drawH - 0.5;

        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(photoImg, dx, dy, drawW, drawH);
        ctx.restore();
      } else {
        const fbSize = Math.round(rowH * 0.72);
        const fbCx = bustX + bustW / 2;
        const fbCy = y + rowH / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(fbCx, fbCy, fbSize / 2, 0, Math.PI * 2);
        ctx.fillStyle = logoImg
          ? isFlagLogo
            ? '#111111'
            : '#FFFFFF'
          : '#1E1C18';
        ctx.fill();
        if (logoImg) {
          ctx.clip();
          if (isFlagLogo) {
            drawCover(
              logoImg,
              fbCx - fbSize / 2,
              fbCy - fbSize / 2,
              fbSize,
              fbSize
            );
          } else {
            drawContain(
              logoImg,
              fbCx - fbSize / 2 + 4,
              fbCy - fbSize / 2 + 4,
              fbSize - 8,
              fbSize - 8
            );
          }
        } else {
          ctx.fillStyle = goldAccent;
          ctx.font = `900 ${Math.round(rowH * 0.28)}px "Cairo", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(sc.playerName.trim().slice(0, 2), fbCx, fbCy);
        }
        ctx.restore();

        ctx.save();
        ctx.beginPath();
        ctx.arc(fbCx, fbCy, fbSize / 2, 0, Math.PI * 2);
        ctx.strokeStyle = goldBorder;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Minimal Clean Footer (only when brandName or socialHandle is set)
    if (hasFooterText) {
      const footerTopY = logicalH - padBottom - footerH;
      const footerMidY = footerTopY + footerH / 2 + 2;
      ctx.save();
      ctx.strokeStyle = palette.divider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, footerTopY);
      ctx.lineTo(logicalW - padX, footerTopY);
      ctx.stroke();
      ctx.restore();

      if (config.brandName.trim()) {
        ctx.save();
        ctx.direction = isFr ? 'ltr' : 'rtl';
        ctx.textAlign = isFr ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.textSecondary;
        ctx.font = '700 11px "Cairo", "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(
          config.brandName.trim(),
          isFr ? padX : logicalW - padX,
          footerMidY
        );
        ctx.restore();
      }

      if (config.socialHandle.trim()) {
        ctx.save();
        ctx.direction = 'ltr';
        ctx.textAlign = isFr ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = goldAccent;
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `@${config.socialHandle.trim()}`,
          isFr ? logicalW - padX : padX,
          footerMidY
        );
        ctx.restore();
      }
    }

    if (tgAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Dedicated exporter path for serie-a-fixtures
  if (config.template === 'serie-a-fixtures') {
    if (!isTransparent) {
      const bgGrad = ctx.createLinearGradient(0, 0, 0, logicalH);
      bgGrad.addColorStop(0, bgStops[0]);
      bgGrad.addColorStop(0.58, bgStops[1]);
      bgGrad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, logicalW, logicalH);

      // Vertical stripes
      ctx.fillStyle = palette.isLight
        ? 'rgba(0,0,0,0.018)'
        : 'rgba(255,255,255,0.024)';
      for (let sx = 0; sx < logicalW; sx += 36) {
        ctx.fillRect(sx, 0, 18, logicalH);
      }

      // Radial glow
      const radGlow = ctx.createRadialGradient(
        logicalW * 0.5,
        logicalH * 0.18,
        10,
        logicalW * 0.5,
        logicalH * 0.18,
        logicalW * 0.55
      );
      radGlow.addColorStop(0, glowColor);
      radGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = radGlow;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }

    if (shouldShowBackdrop && palette.backdropImage) {
      const bgImg = await loadImage(palette.backdropImage);
      if (bgImg) {
        ctx.save();
        ctx.globalAlpha = palette.backdropOpacity;
        ctx.globalCompositeOperation = isCustomBackdrop
          ? 'source-over'
          : palette.isLight
          ? 'multiply'
          : 'screen';
        const imgAspect = bgImg.width / bgImg.height;
        const boxAspect = logicalW / logicalH;
        const zoom = isCustomBackdrop ? 1 : 1.25;
        let dw = logicalW * zoom;
        let dh = dw / imgAspect;
        if (boxAspect < imgAspect) {
          dh = logicalH * zoom;
          dw = dh * imgAspect;
        }
        ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
        ctx.restore();
      }
    }

    if (config.showWatermark && (config.leagueBadgeText || config.brandName).trim()) {
      ctx.save();
      ctx.translate(logicalW / 2, logicalH / 2);
      ctx.rotate((-12 * Math.PI) / 180);
      ctx.globalAlpha = palette.isLight ? 0.035 : 0.04;
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 120px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.leagueBadgeText || config.brandName).trim(), 0, 0);
      ctx.restore();
    }

    const sAlign = getInnerAlignTransform(
      config.contentAlign,
      logicalW,
      logicalH,
      0.84,
      12
    );
    if (sAlign.scale !== 1) {
      ctx.save();
      ctx.translate(sAlign.tx, sAlign.ty);
      ctx.scale(sAlign.scale, sAlign.scale);
    }

    const padX = 26;
    const padTop = isStory ? 30 : 22;
    const padBottom = isStory ? 26 : 18;

    // Top-left League Ribbon (larger & sharper when league logo or badge text exists)
    const leagueLogoImg = config.leagueLogo ? await loadImage(config.leagueLogo) : null;
    if (leagueLogoImg || config.leagueBadgeText.trim()) {
      const ribW = 84;
      const ribH = config.leagueBadgeText.trim() ? 80 : 66;
      const ribGrad = ctx.createLinearGradient(padX, 0, padX, ribH);
      ribGrad.addColorStop(0, palette.accent);
      ribGrad.addColorStop(1, '#0284C7');
      drawRoundedRect(ctx, padX, 0, ribW, ribH, 14);
      ctx.fillStyle = ribGrad;
      ctx.fill();

      if (leagueLogoImg) {
        const boxSize = 48;
        const boxY = 10;
        const scaleLogo = Math.min(boxSize / leagueLogoImg.width, boxSize / leagueLogoImg.height);
        const ldw = leagueLogoImg.width * scaleLogo;
        const ldh = leagueLogoImg.height * scaleLogo;
        ctx.drawImage(
          leagueLogoImg,
          padX + (ribW - ldw) / 2,
          boxY + (boxSize - ldh) / 2,
          ldw,
          ldh
        );
      }

      if (config.leagueBadgeText.trim()) {
        ctx.fillStyle = '#04264C';
        ctx.font = '800 10px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(config.leagueBadgeText.trim(), padX + ribW / 2, leagueLogoImg ? 69 : 33, ribW - 10);
      }
    }

    // Top-right Brand & Social Handle (only when entered)
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    if (config.brandName.trim()) {
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '800 14px "Cairo", sans-serif';
      ctx.fillText(config.brandName.trim(), logicalW - padX, padTop + 10);
    }
    if (config.socialHandle.trim()) {
      ctx.direction = 'ltr';
      ctx.fillStyle = palette.accent;
      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillText(`@${config.socialHandle.trim()}`, logicalW - padX, padTop + 26);
    }
    ctx.restore();

    // Center Tournament Title & Round
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '900 28px "Cairo", sans-serif';
    ctx.fillText(config.tournamentTitle, logicalW / 2, padTop + 22);

    ctx.fillStyle = palette.accent;
    ctx.font = '700 16px "Cairo", sans-serif';
    ctx.fillText(config.roundHeading, logicalW / 2, padTop + 50);
    ctx.restore();

    // Fixtures Grouping by Date
    const visibleFixtures = config.matches.slice(0, 10);
    const getMatchDateLabel = (m: MatchItem) =>
      toLatinDigits(
        (m.matchDate || config.dateHeading || (config.lang === 'fr' ? "Aujourd'hui" : 'اليوم')).trim()
      );

    const dateGroups: Array<{ dateLabel: string; items: MatchItem[] }> = [];
    for (const m of visibleFixtures) {
      const label = getMatchDateLabel(m);
      const existing = dateGroups.find((g) => g.dateLabel === label);
      if (existing) existing.items.push(m);
      else dateGroups.push({ dateLabel: label, items: [m] });
    }

    const hasMultipleDates = dateGroups.length > 1;
    const singleDateLabel = dateGroups[0]?.dateLabel || toLatinDigits(config.dateHeading);

    const drawDateBar = (label: string, y: number, barH: number, fontSize: number) => {
      ctx.save();
      ctx.font = `700 ${fontSize}px "Cairo", sans-serif`;
      const textW = ctx.measureText(label).width;
      const barW = Math.min(logicalW - padX * 2, Math.max(176, textW + 40));
      const barX = (logicalW - barW) / 2;
      drawRoundedRect(ctx, barX, y, barW, barH, 6);
      ctx.fillStyle = palette.isLight
        ? 'rgba(2, 132, 199, 0.14)'
        : 'rgba(2, 132, 199, 0.35)';
      ctx.fill();
      ctx.fillStyle = palette.accent;
      ctx.fillRect(barX, y + barH - 2, barW, 2);

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = palette.textPrimary;
      ctx.fillText(label, logicalW / 2, y + barH / 2, barW - 16);
      ctx.restore();
    };

    // Footer
    const footerY = logicalH - padBottom;
    if (config.timezoneNote.trim() || config.socialHandle.trim()) {
      ctx.strokeStyle = palette.divider;
      ctx.beginPath();
      ctx.moveTo(padX, footerY - 22);
      ctx.lineTo(logicalW - padX, footerY - 22);
      ctx.stroke();

      ctx.save();
      if (config.timezoneNote.trim()) {
        ctx.fillStyle = palette.accent;
        ctx.fillRect(logicalW - padX - 2, footerY - 14, 2, 14);
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = palette.textSecondary;
        ctx.font = '400 11px "IBM Plex Sans Arabic", "Cairo", sans-serif';
        ctx.fillText(config.timezoneNote.trim(), logicalW - padX - 8, footerY - 7);
      }

      if (config.socialHandle.trim()) {
        ctx.direction = 'ltr';
        ctx.textAlign = 'left';
        ctx.fillStyle = palette.accent;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        ctx.fillText(`@${config.socialHandle.trim()}`, padX, footerY - 7);
      }
      ctx.restore();
    }

    const n = visibleFixtures.length;
    const g = dateGroups.length;
    const areaBottom = footerY - 28;
    const rowW = logicalW - padX * 2;

    let rowH: number;
    let rowGap: number;
    let groupGap = 8;
    let dateHeaderH = 26;
    let headerBottomGap = 4;
    let areaTop: number;

    if (hasMultipleDates) {
      areaTop = padTop + 80;
      const availH = areaBottom - areaTop;
      dateHeaderH = isSquare && n + g > 10 ? 18 : n + g > 12 ? 20 : 24;
      headerBottomGap = isSquare && n + g > 10 ? 2 : 4;
      rowGap = isSquare ? (n + g > 10 ? 3 : 4) : n > 6 ? 5 : isStory ? 10 : 7;
      groupGap = isSquare ? (n + g > 10 ? 4 : 6) : n > 6 ? 7 : isStory ? 12 : 9;
      const totalFixed =
        g * (dateHeaderH + headerBottomGap) +
        Math.max(0, g - 1) * groupGap +
        Math.max(0, n - g) * rowGap;
      const maxRowH = Math.floor((availH - totalFixed) / Math.max(1, n));
      const desiredRowH = isSquare
        ? n > 6
          ? 30
          : 42
        : n > 6
        ? isStory
          ? 52
          : 36
        : isStory
        ? 70
        : 52;
      rowH = Math.max(20, Math.min(desiredRowH, maxRowH));
    } else {
      const dateBarY = padTop + 80;
      drawDateBar(singleDateLabel, dateBarY, 26, 12);
      areaTop = dateBarY + 26 + 10;
      const compact = visibleFixtures.length > 6 || isSquare;
      rowH = isSquare
        ? visibleFixtures.length > 6
          ? 29
          : 40
        : compact
        ? isStory
          ? 54
          : 36
        : isStory
        ? 74
        : 54;
      rowGap = isSquare
        ? 4
        : compact
        ? isStory
          ? 8
          : 5
        : isStory
        ? 12
        : 8;
    }

    const totalH = hasMultipleDates
      ? n * rowH +
        g * (dateHeaderH + headerBottomGap) +
        Math.max(0, g - 1) * groupGap +
        Math.max(0, n - g) * rowGap
      : visibleFixtures.length * rowH + Math.max(0, visibleFixtures.length - 1) * rowGap;

    let curY = areaTop + Math.max(0, (areaBottom - areaTop - totalH) / 2);
    const flagR = Math.max(6, Math.min(Math.round(rowH * 0.48), Math.round(Math.min(15, Math.max(8, Math.round(rowH * 0.36))) * logoScale)));
    const teamFontSize = Math.min(16, Math.max(11, Math.round(rowH * 0.4)));
    const timeFontSize = Math.min(19, Math.max(13, Math.round(rowH * 0.52)));

    const renderGroups = hasMultipleDates
      ? dateGroups
      : [{ dateLabel: singleDateLabel, items: visibleFixtures }];

    let globalIdx = 0;
    for (let gi = 0; gi < renderGroups.length; gi++) {
      const grp = renderGroups[gi];
      if (hasMultipleDates) {
        drawDateBar(grp.dateLabel, curY, dateHeaderH, dateHeaderH <= 18 ? 10 : 11.5);
        curY += dateHeaderH + headerBottomGap;
      }

      for (let mi = 0; mi < grp.items.length; mi++) {
        const m = grp.items[mi];
        const i = globalIdx++;
        ctx.save();
        drawRoundedRect(ctx, padX, curY, rowW, rowH, 8);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.96)' : 'rgba(241,245,249,0.92)';
        ctx.fill();
        ctx.clip();

        // Center Time Block
        const timeW = 74;
        const timeX = padX + (rowW - timeW) / 2;
        const tGrad = ctx.createLinearGradient(timeX, curY, timeX, curY + rowH);
        tGrad.addColorStop(0, '#0284C7');
        tGrad.addColorStop(1, '#0369A1');
        ctx.fillStyle = tGrad;
        ctx.fillRect(timeX, curY, timeW, rowH);

        ctx.direction = 'ltr';
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${timeFontSize}px "Barlow Condensed", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const centerText =
          typeof m.homeScore === 'number' && typeof m.awayScore === 'number'
            ? `${m.awayScore} - ${m.homeScore}`
            : m.kickoffTime;
        ctx.fillText(centerText, timeX + timeW / 2, curY + rowH / 2 + 1);

        const homeLogoImg = m.homeCustomLogo ? await loadImage(m.homeCustomLogo) : null;
        const awayLogoImg = m.awayCustomLogo ? await loadImage(m.awayCustomLogo) : null;

        // Home Team (Right half)
        if (config.showFlags) {
          const hCx = timeX + timeW + 14 + flagR;
          const hCy = curY + rowH / 2;
          if (!homeLogoImg || isCircularFlagUrl(m.homeCustomLogo)) {
            ctx.beginPath();
            ctx.arc(hCx, hCy, flagR + 1, 0, Math.PI * 2);
            ctx.strokeStyle = palette.flagRing;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          drawFlagOnCanvas(ctx, m.homeFlag, hCx, hCy, flagR, homeLogoImg);
        }
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#062446';
        ctx.font = `800 ${teamFontSize}px "Cairo", sans-serif`;
        const homeTextX = timeX + timeW + (config.showFlags ? 14 + flagR * 2 + 10 : 14);
        ctx.fillText(
          formatPosterTeamName(m.homeTeam),
          homeTextX,
          curY + rowH / 2,
          padX + rowW - homeTextX - 10
        );
        ctx.restore();

        // Away Team (Left half)
        if (config.showFlags) {
          const aCx = timeX - 14 - flagR;
          const aCy = curY + rowH / 2;
          if (!awayLogoImg || isCircularFlagUrl(m.awayCustomLogo)) {
            ctx.beginPath();
            ctx.arc(aCx, aCy, flagR + 1, 0, Math.PI * 2);
            ctx.strokeStyle = palette.flagRing;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          drawFlagOnCanvas(ctx, m.awayFlag, aCx, aCy, flagR, awayLogoImg);
        }
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#062446';
        ctx.font = `800 ${teamFontSize}px "Cairo", sans-serif`;
        const awayTextX = timeX - (config.showFlags ? 14 + flagR * 2 + 10 : 14);
        ctx.fillText(formatPosterTeamName(m.awayTeam), awayTextX, curY + rowH / 2, awayTextX - padX - 10);
        ctx.restore();

        ctx.restore();
        curY += rowH + (mi < grp.items.length - 1 ? rowGap : 0);
      }

      if (gi < renderGroups.length - 1) {
        curY += groupGap;
      }
    }

    if (sAlign.scale !== 1) {
      ctx.restore();
    }

    applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
    return canvas;
  }

  // Design #1 (afcon-emerald): Black & Gold Dual-Player Broadcast Matchup Poster Export
  const heroMatch = config.matches[0];
  const isFr = config.lang === 'fr';
  const textMain = palette.isLight ? '#090A0D' : '#FFFFFF';
  const dividerColor = palette.isLight ? '#0F172A' : '#FFFFFF';
  const goldTitleColor = config.accentColorOverride || '#F5C400';
  const datePillBg = '#E2F400';

  if (!isTransparent) {
    if (isDefaultColor) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, logicalW, logicalH);
    } else {
      const d1Grad = ctx.createLinearGradient(0, 0, 0, logicalH);
      d1Grad.addColorStop(0, bgStops[0]);
      d1Grad.addColorStop(0.5, bgStops[1]);
      d1Grad.addColorStop(1, bgStops[2]);
      ctx.fillStyle = d1Grad;
      ctx.fillRect(0, 0, logicalW, logicalH);
    }
  }

  if (shouldShowBackdrop && palette.backdropImage) {
    const bgImg = await loadImage(palette.backdropImage);
    if (bgImg) {
      ctx.save();
      ctx.globalAlpha = palette.backdropOpacity;
      ctx.globalCompositeOperation = isCustomBackdrop
        ? 'source-over'
        : palette.isLight
        ? 'multiply'
        : 'screen';
      const imgAspect = bgImg.width / bgImg.height;
      const boxAspect = logicalW / logicalH;
      const zoom = isCustomBackdrop ? 1 : 1.1;
      let dw = logicalW * zoom;
      let dh = dw / imgAspect;
      if (boxAspect < imgAspect) {
        dh = logicalH * zoom;
        dw = dh * imgAspect;
      }
      ctx.drawImage(bgImg, (logicalW - dw) / 2, (logicalH - dh) / 2, dw, dh);
      ctx.restore();
    }
  }

  if (config.showWatermark && config.brandName.trim()) {
    ctx.save();
    ctx.translate(logicalW / 2, logicalH / 2);
    ctx.rotate((-12 * Math.PI) / 180);
    ctx.globalAlpha = palette.isLight ? 0.03 : 0.03;
    ctx.fillStyle = textMain;
    ctx.font = '800 120px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(config.brandName.trim(), 0, 0);
    ctx.restore();
  }

  const headerH = isStory ? 74 : isSquare ? 58 : 64;
  const footerH = isStory ? 92 : isSquare ? 76 : 82;
  const stageTop = headerH;
  const stageBottom = logicalH - footerH;
  const stageH = stageBottom - stageTop;

  const headerLogoSize = Math.min(
    headerH - 8,
    Math.max(34, Math.round(46 * logoScale))
  );
  const centerLogoSize = Math.min(
    118,
    Math.max(54, Math.round((isSquare ? 88 : isStory ? 106 : 96) * logoScale))
  );
  const flagSize = Math.min(
    126,
    Math.max(66, Math.round((isSquare ? 96 : isStory ? 112 : 104) * logoScale))
  );

  const leagueLogoUrl = config.leagueLogo || heroMatch?.leagueLogo || '';
  const leftPlayerUrl =
    heroMatch?.homePlayerUrl ||
    (heroMatch?.portraitSource === 'custom' && heroMatch.customPortraitUrl
      ? heroMatch.customPortraitUrl
      : '');
  const rightPlayerUrl = heroMatch?.awayPlayerUrl || '';

  const [leagueLogoImg, homeLogoImg, awayLogoImg, leftPlayerImg, rightPlayerImg] =
    await Promise.all([
      leagueLogoUrl ? loadImage(leagueLogoUrl) : Promise.resolve(null),
      heroMatch?.homeCustomLogo
        ? loadImage(heroMatch.homeCustomLogo)
        : Promise.resolve(null),
      heroMatch?.awayCustomLogo
        ? loadImage(heroMatch.awayCustomLogo)
        : Promise.resolve(null),
      leftPlayerUrl ? loadImage(leftPlayerUrl) : Promise.resolve(null),
      rightPlayerUrl ? loadImage(rightPlayerUrl) : Promise.resolve(null),
    ]);

  // Top Header: Gold Tournament Title + Top-Right League Logo
  const tournamentHeading = (
    config.tournamentTitle ||
    heroMatch?.leagueName ||
    (isFr ? 'COUPE DU MONDE' : 'كأس العالم دور المجموعات')
  ).trim();
  const logoSlotW = Math.max(46, headerLogoSize);
  const titleAreaW = logicalW - 32 - logoSlotW - 10;

  ctx.save();
  ctx.direction = isFr ? 'ltr' : 'rtl';
  ctx.font = `900 ${isStory ? 30 : isSquare ? 28 : 29}px "Cairo", sans-serif`;
  ctx.fillStyle = goldTitleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    tournamentHeading,
    16 + titleAreaW / 2,
    headerH / 2 + 1,
    titleAreaW - 8
  );
  ctx.restore();

  const topLogoCx = logicalW - 16 - logoSlotW / 2;
  const topLogoCy = headerH / 2;
  if (leagueLogoImg) {
    const s = Math.min(
      headerLogoSize / leagueLogoImg.width,
      headerLogoSize / leagueLogoImg.height
    );
    const dw = leagueLogoImg.width * s;
    const dh = leagueLogoImg.height * s;
    ctx.drawImage(leagueLogoImg, topLogoCx - dw / 2, topLogoCy - dh / 2, dw, dh);
  } else if (config.leagueBadgeText.trim()) {
    ctx.save();
    ctx.fillStyle = textMain;
    ctx.font = '900 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(config.leagueBadgeText.trim(), topLogoCx, topLogoCy, logoSlotW);
    ctx.restore();
  }

  // Left & Right Player Cutouts clipped strictly inside the stage (above bottom white line)
  const drawStagePlayer = (
    img: HTMLImageElement | null,
    side: 'left' | 'right',
    transform?: { scale?: number; x?: number; y?: number; flipX?: boolean }
  ) => {
    if (!img) return;
    const boxW = isStory ? 215 : isSquare ? 182 : 196;
    const boxH = isStory ? 540 : isSquare ? 368 : 445;
    const boxX = side === 'left' ? 0 : logicalW - boxW;

    const ptScale = transform?.scale ?? 1;
    const ptX = transform?.x ?? 0;
    const ptY = transform?.y ?? 0;
    const flipX = Boolean(transform?.flipX);

    const fit = Math.min(boxW / img.width, boxH / img.height);
    const dw = img.width * fit;
    const dh = img.height * fit;
    const anchorX = boxX + boxW / 2;
    const anchorY = stageBottom;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, stageTop, logicalW, stageH);
    ctx.clip();
    ctx.translate(anchorX + ptX, anchorY + ptY);
    ctx.scale(flipX ? -ptScale : ptScale, ptScale);
    ctx.drawImage(img, -dw / 2, -dh, dw, dh);
    ctx.restore();
  };

  drawStagePlayer(leftPlayerImg, 'left', heroMatch?.homePlayerTransform);
  drawStagePlayer(rightPlayerImg, 'right', heroMatch?.awayPlayerTransform);

  const d1Shift = resolveCenteredBlockShiftX(config.contentAlign, 62);
  if (d1Shift) {
    ctx.save();
    ctx.translate(d1Shift, 0);
  }

  // Round Heading (Top Center of Stage)
  const roundTitle = (
    heroMatch?.roundLabel ||
    config.roundHeading ||
    (isFr ? 'Journée 1' : 'الجولة الأولى')
  ).trim();
  const roundY = stageTop + (isStory ? 46 : isSquare ? 28 : 36);
  ctx.save();
  ctx.direction = isFr ? 'ltr' : 'rtl';
  ctx.font = `900 ${isStory ? 29 : isSquare ? 23 : 26}px "Cairo", sans-serif`;
  ctx.fillStyle = textMain;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(roundTitle, logicalW / 2, roundY, logicalW * 0.82);
  ctx.restore();

  // Center Matchup: Flags / Crests + Names + Center League Logo
  if (heroMatch) {
    const flagGap = isStory ? 46 : isSquare ? 34 : 40;
    const flagOffset = flagSize / 2 + flagGap / 2;
    const leftCx = logicalW / 2 - flagOffset;
    const rightCx = logicalW / 2 + flagOffset;
    const flagsCy = stageTop + stageH * (isStory ? 0.34 : isSquare ? 0.34 : 0.35);

    const drawDesign1Badge = (
      img: HTMLImageElement | null,
      customUrl: string | undefined,
      flag: MatchItem['homeFlag'],
      cx: number,
      cy: number
    ) => {
      if (img && customUrl && !isCircularFlagUrl(customUrl)) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        const s = Math.min(flagSize / img.width, flagSize / img.height);
        const dw = img.width * s;
        const dh = img.height * s;
        ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        ctx.restore();
      } else {
        const r = flagSize / 2;
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.save();
        ctx.clip();
        if (img) {
          const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
          const dw = img.width * s;
          const dh = img.height * s;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          drawFlagOnCanvas(ctx, flag, cx, cy, r);
        }
        ctx.restore();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = dividerColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    };

    drawDesign1Badge(
      homeLogoImg,
      heroMatch.homeCustomLogo,
      heroMatch.homeFlag,
      leftCx,
      flagsCy
    );
    drawDesign1Badge(
      awayLogoImg,
      heroMatch.awayCustomLogo,
      heroMatch.awayFlag,
      rightCx,
      flagsCy
    );

    // Team Names + subtle horizontal glow bar under each name
    const nameY = flagsCy + flagSize / 2 + (isStory ? 24 : 20);
    const nameFont = isStory ? 28 : isSquare ? 24 : 26;
    ctx.save();
    ctx.direction = 'rtl';
    ctx.font = `500 ${nameFont}px "Cairo", sans-serif`;
    ctx.fillStyle = textMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatPosterTeamName(heroMatch.homeTeam), leftCx, nameY, 145);
    ctx.fillText(formatPosterTeamName(heroMatch.awayTeam), rightCx, nameY, 145);
    ctx.restore();

    const drawUnderlineGlow = (cx: number, rgbaCenter: string) => {
      const gw = 105;
      const g = ctx.createRadialGradient(
        cx,
        nameY + 15,
        2,
        cx,
        nameY + 15,
        gw / 2
      );
      g.addColorStop(0, rgbaCenter);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.fillStyle = g;
      ctx.fillRect(cx - gw / 2, nameY + 13, gw, 4);
      ctx.restore();
    };
    drawUnderlineGlow(leftCx, 'rgba(220,38,38,0.55)');
    drawUnderlineGlow(rightCx, 'rgba(148,197,255,0.52)');

    // Optional live/final score tag
    const hasScore =
      typeof heroMatch.homeScore === 'number' &&
      typeof heroMatch.awayScore === 'number';
    let centerLogoCy = nameY + (isStory ? 76 : isSquare ? 62 : 70);
    if (hasScore) {
      const scoreY = nameY + 28;
      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `900 ${isStory ? 24 : 20}px "Cairo", sans-serif`;
      const scoreText = `${heroMatch.homeScore} - ${heroMatch.awayScore}`;
      const sw = ctx.measureText(scoreText).width + 24;
      drawRoundedRect(ctx, logicalW / 2 - sw / 2, scoreY - 14, sw, 28, 6);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.fillStyle = goldTitleColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(scoreText, logicalW / 2, scoreY + 1);
      ctx.restore();
      centerLogoCy = scoreY + 54;
    }

    // Center Competition Logo
    if (leagueLogoImg) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      const s = Math.min(
        centerLogoSize / leagueLogoImg.width,
        centerLogoSize / leagueLogoImg.height
      );
      const dw = leagueLogoImg.width * s;
      const dh = leagueLogoImg.height * s;
      ctx.drawImage(
        leagueLogoImg,
        logicalW / 2 - dw / 2,
        centerLogoCy - dh / 2,
        dw,
        dh
      );
      ctx.restore();
    } else if (config.leagueBadgeText.trim()) {
      ctx.save();
      ctx.fillStyle = textMain;
      ctx.font = `900 ${isStory ? 28 : 24}px "Barlow Condensed", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(config.leagueBadgeText.trim(), logicalW / 2, centerLogoCy);
      ctx.restore();
    }
  }

  // Vivid Chartreuse-Yellow Date Banner near bottom of stage
  const dateLabel = toLatinDigits(
    (heroMatch?.matchDate || config.dateHeading || (isFr ? "Aujourd'hui" : 'اليوم')).trim()
  );
  const dateFont = isStory ? 24 : isSquare ? 20.5 : 22;
  const datePillH = isStory ? 44 : 36;
  const datePillY = stageBottom - (isStory ? 24 : isSquare ? 14 : 18) - datePillH;

  ctx.save();
  ctx.direction = isFr ? 'ltr' : 'rtl';
  ctx.font = `900 ${dateFont}px "Cairo", sans-serif`;
  const dateTextW = ctx.measureText(dateLabel).width;
  const datePillW = Math.min(logicalW - 48, dateTextW + (isStory ? 52 : 44));
  const datePillX = (logicalW - datePillW) / 2;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  drawRoundedRect(ctx, datePillX, datePillY, datePillW, datePillH, 9);
  ctx.fillStyle = datePillBg;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    dateLabel,
    logicalW / 2,
    datePillY + datePillH / 2 + 1,
    datePillW - 20
  );
  ctx.restore();

  if (d1Shift) {
    ctx.restore();
  }

  // Crisp Full-Width 3px White Horizontal Divider Lines (Header & Footer)
  ctx.fillStyle = dividerColor;
  ctx.fillRect(0, headerH - 1.5, logicalW, 3);
  ctx.fillRect(0, stageBottom - 1.5, logicalW, 3);

  // Bottom Footer Bar: Optional Brand Handle + Primary Time + Makkah Time + beIN Badge & Commentator
  const footerMidY = stageBottom + footerH / 2;
  const dualTimes = heroMatch
    ? computeSelectedAndMakkahTimes(
        heroMatch,
        config.timezoneId,
        'morocco',
        isFr,
        false
      )
    : {
        primaryTime: '20:00',
        primaryLabel: isFr ? 'Heure Maroc' : 'توقيت المغرب',
        makkahTime: '22:00',
        makkahLabel: isFr ? 'La Mecque' : 'مكة المكرمة',
      };

  const brandText = config.socialHandle.trim() || config.brandName.trim();
  if (brandText) {
    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = `italic 900 ${isStory ? 15 : 13}px "Barlow Condensed", sans-serif`;
    ctx.fillStyle = palette.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(brandText, 16, footerMidY, 108);
    ctx.restore();
  }

  const timeFont = isStory ? 34 : 29;
  const tzLabelFont = isStory ? 14 : 12.5;
  const beinCx = logicalW - 72;
  const makkahCx = beinCx - (isStory ? 124 : 118);
  const moroccoCx = makkahCx - (isStory ? 122 : 114);

  const drawFooterTime = (cx: number, timeStr: string, labelStr: string) => {
    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = `900 ${timeFont}px "Cairo", "Barlow Condensed", sans-serif`;
    ctx.fillStyle = textMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(timeStr, cx, footerMidY - (isStory ? 10 : 8));

    ctx.direction = isFr ? 'ltr' : 'rtl';
    ctx.font = `700 ${tzLabelFont}px "Cairo", sans-serif`;
    ctx.fillText(labelStr, cx, footerMidY + (isStory ? 18 : 16));
    ctx.restore();
  };

  drawFooterTime(
    moroccoCx,
    dualTimes.primaryTime,
    dualTimes.primaryLabel
  );
  drawFooterTime(
    makkahCx,
    dualTimes.makkahTime,
    dualTimes.makkahLabel
  );

  // Far Right: Optional Broadcast Channel Logo Badge + Commentator Name
  const broadcasterRaw = isChannelBadgeEnabled(config)
    ? (heroMatch?.broadcaster || '').trim()
    : '';
  const channelNum = (heroMatch?.channelNumber || '').trim();
  const commentatorText = isCommentatorBadgeEnabled(config)
    ? (heroMatch?.commentatorName || '').trim()
    : '';

  if (broadcasterRaw || commentatorText) {
    const brand = broadcasterRaw
      ? resolveBroadcastChannelBrand(broadcasterRaw, channelNum)
      : null;
    const logoH = isStory ? 24 : 22;

    ctx.save();
    if (brand) {
      const pFont = Math.round(logoH * (brand.isRtlPrimary ? 0.56 : 0.58));
      const sFont = Math.round(logoH * (brand.isRtlSecondary ? 0.54 : 0.5));
      const padX1 = Math.max(5, Math.round(logoH * 0.3));
      const padX2 = Math.max(6, Math.round(logoH * 0.32));
      ctx.font = `900 ${pFont}px ${brand.isRtlPrimary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
      const w1 = Math.max(Math.round(logoH * 1.1), Math.ceil(ctx.measureText(brand.primaryMark).width) + padX1 * 2);
      ctx.font = `800 ${sFont}px ${brand.isRtlSecondary ? '"Cairo", sans-serif' : '"Inter", "Cairo", sans-serif'}`;
      const rawW2 = brand.secondaryMark ? Math.ceil(ctx.measureText(brand.secondaryMark).width) + padX2 * 2 : 0;
      const w2 = rawW2 > 0 ? Math.min(116, Math.max(26, rawW2)) : 0;
      const totalLogoW = w1 + w2;
      const logoTopY = commentatorText ? footerMidY - logoH + 1 : footerMidY - logoH / 2;

      drawBroadcastChannelLogoCanvas(ctx, brand, beinCx - totalLogoW / 2, logoTopY, logoH);
    }

    if (commentatorText) {
      const commY = brand ? footerMidY + (isStory ? 17 : 15) : footerMidY;
      const micSz = 11;
      ctx.font = `900 ${isStory ? 14.5 : 13.5}px "Cairo", sans-serif`;
      const tw = Math.min(114, ctx.measureText(commentatorText).width);
      const totalRowW = tw + micSz + 4;
      const micCx = beinCx + totalRowW / 2 - micSz / 2;
      drawMicIconCanvas(ctx, micCx, commY, micSz, brand?.accent || '#FBBF24');

      ctx.direction = 'rtl';
      ctx.fillStyle = textMain;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(commentatorText, micCx - micSz / 2 - 4, commY + 0.5, 114);
    }
    ctx.restore();
  }

  applyToneAdjustmentToCanvas(canvas, ctx, tone.brightness, tone.contrast);
  return canvas;
}

export async function renderPosterToCanvas(
  config: PosterConfig,
  portraits: ExtractedPortraits,
  options?: RenderPosterCanvasOptions
): Promise<HTMLCanvasElement | null> {
  const canvas = await renderPosterToCanvasCore(config, portraits, options);
  if (!canvas) return null;

  const cornerBadge = resolveCornerBrandBadge(config);
  if (cornerBadge !== 'none' && options?.layerMode !== 'background-only') {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const SCALE = options?.scale ?? 4;
      const badge = getOptional433BadgeMetrics(config);
      const cx = badge.left + badge.size / 2;
      const cy = badge.top + badge.size / 2;
      const r = badge.size / 2;

      if (cornerBadge === '433') {
        const numSize = Math.round(badge.size * 0.36);
        const subSize = Math.max(5, Math.round(badge.size * 0.16));

        ctx.save();
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.55)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#E2FA1C';
        ctx.fill();
        ctx.restore();

        ctx.direction = 'ltr';
        ctx.fillStyle = '#07090C';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `italic 900 ${numSize}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText('433', cx, cy - subSize * 0.42, badge.size - 4);
        ctx.font = `900 ${subSize}px "Barlow Condensed", "Cairo", sans-serif`;
        ctx.fillText('SCORES', cx, cy + numSize * 0.46, badge.size - 4);
        ctx.restore();
      } else {
        const badgeImg = await loadImage(LKOOORA_ONE_BADGE_URL);
        ctx.save();
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

        // Outer drop shadow + dark circle backing
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.62)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = '#040507';
        ctx.fill();
        ctx.restore();

        if (badgeImg && badgeImg.width && badgeImg.height) {
          const sx = (LKOOORA_ONE_BADGE_CROP.sx / LKOOORA_ONE_BADGE_CROP.origW) * badgeImg.width;
          const sy = (LKOOORA_ONE_BADGE_CROP.sy / LKOOORA_ONE_BADGE_CROP.origH) * badgeImg.height;
          const sw = (LKOOORA_ONE_BADGE_CROP.sw / LKOOORA_ONE_BADGE_CROP.origW) * badgeImg.width;
          const sh = (LKOOORA_ONE_BADGE_CROP.sh / LKOOORA_ONE_BADGE_CROP.origH) * badgeImg.height;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r - 0.75, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(
            badgeImg,
            sx,
            sy,
            sw,
            sh,
            badge.left,
            badge.top,
            badge.size,
            badge.size
          );
          ctx.restore();
        }

        // Crisp subtle silver-white outer ring
        ctx.beginPath();
        ctx.arc(cx, cy, r - 0.75, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  if (options?.layerMode !== 'background-only') {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const SCALE = options?.scale ?? 4;
      drawBroadcastOverlayBadgeOnCanvas(ctx, config, 540, SCALE);
    }
  }

  return canvas;
}

export async function exportPosterAsPng(
  config: PosterConfig,
  portraits: ExtractedPortraits
): Promise<GeneratedExportMeta | null> {
  const canvas = await renderPosterToCanvas(config, portraits, {
    scale: 4,
    layerMode: 'full',
  });
  if (!canvas) return null;
  const meta = generateAutoExportMeta(config);
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.download = meta.pngFilename;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return meta;
}
