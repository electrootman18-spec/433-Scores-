import sharp from 'sharp';

export type LogoNormalizationMode = 'crest' | 'circle-flag' | 'none';

const PHOTO_OR_BACKDROP_HOSTS = [
  'images.unsplash.com',
  'unsplash.com',
  'images.pexels.com',
  'pexels.com',
  'pixabay.com',
  'flagcdn.com',
];

const PHOTO_PATH_PATTERNS = [
  /\/player(?:s)?\//i,
  /\/athlete(?:s)?\//i,
  /\/portrait(?:s)?\//i,
  /\/headshot(?:s)?\//i,
  /\/cutout(?:s)?\//i,
  /\/render(?:s)?\//i,
  /\/coach(?:es)?\//i,
  /\/manager(?:s)?\//i,
  /\/referee(?:s)?\//i,
  /\/stadium(?:s)?\//i,
  /\/venue(?:s)?\//i,
  /\/fanart\//i,
  /\/banner\//i,
  /\/jersey\//i,
  /\/equipment\//i,
];

const KNOWN_LOGO_HOSTS = [
  'assets.football-logos.cc',
  'football-logos.cc',
  'crests.football-data.org',
  'logos-world.net',
  'logodownload.org',
  'seeklogo.com',
];

export function detectLogoNormalizationMode(
  parsedUrl: URL,
  explicitNorm?: string
): LogoNormalizationMode {
  const normFlag = String(explicitNorm || '').trim().toLowerCase();
  if (normFlag === '0' || normFlag === 'off' || normFlag === 'none' || normFlag === 'false') {
    return 'none';
  }

  const host = parsedUrl.hostname.toLowerCase();
  const fullPath = `${parsedUrl.pathname}${parsedUrl.search}`.toLowerCase();

  if (
    fullPath.includes('circle-flags') ||
    fullPath.includes('circle_flags')
  ) {
    return 'circle-flag';
  }

  // Never alter rectangular country flags, stadium backgrounds, or player portraits
  if (PHOTO_OR_BACKDROP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return 'none';
  }
  if (PHOTO_PATH_PATTERNS.some((re) => re.test(fullPath))) {
    return 'none';
  }

  if (normFlag === 'logo' || normFlag === 'crest' || normFlag === '1' || normFlag === 'true') {
    return 'crest';
  }

  if (KNOWN_LOGO_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return 'crest';
  }

  if (
    host.endsWith('api-sports.io') &&
    (/\/teams\//i.test(fullPath) || /\/leagues\//i.test(fullPath) || /\/flags\//i.test(fullPath))
  ) {
    return 'crest';
  }

  if (
    host.endsWith('thesportsdb.com') &&
    (/\/team\/badge\//i.test(fullPath) ||
      /\/league\/badge\//i.test(fullPath) ||
      /\/badge\//i.test(fullPath) ||
      /\/logo\//i.test(fullPath))
  ) {
    return 'crest';
  }

  if (
    host.endsWith('365scores.com') &&
    (/\/competitors\//i.test(fullPath) ||
      /\/competitions\//i.test(fullPath) ||
      /\/countries\//i.test(fullPath))
  ) {
    return 'crest';
  }

  if (
    host.endsWith('tmssl.akamaized.net') &&
    (/\/wappen\//i.test(fullPath) || /\/logo\//i.test(fullPath))
  ) {
    return 'crest';
  }

  if (
    host.endsWith('goal-api.com') ||
    host.endsWith('sofascore.com') ||
    host.endsWith('sofascore.app') ||
    host.endsWith('fotmob.com') ||
    host.endsWith('espncdn.com') ||
    host.endsWith('wikimedia.org')
  ) {
    return 'crest';
  }

  return 'none';
}

const CANVAS_SIZE = 512;
const MAX_CREST_DIM = 498; // Leaves clean 7px margin on each side so crests fill boldly without clipping
const MIN_CREST_DIM = 446; // Keeps heavy solid squares/circles bold and visually even
const TARGET_OPTICAL_AREA = 166000; // Calibrated visual mass inside 512x512

export async function normalizeLogoBuffer(
  buf: Buffer,
  options: {
    isSvg: boolean;
    mode: Exclude<LogoNormalizationMode, 'none'>;
  }
): Promise<Buffer | null> {
  try {
    // 1. Decode to crisp RGBA working buffer (capped at 768px for ultra-fast pixel scan)
    let pipeline = options.isSvg
      ? sharp(buf, { density: 384 }).resize(768, 768, {
          fit: 'inside',
          withoutEnlargement: false,
        })
      : sharp(buf).resize(768, 768, {
          fit: 'inside',
          withoutEnlargement: true,
        });

    const { data, info } = await pipeline
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height, channels } = info;
    if (width < 4 || height < 4 || channels < 4) return null;

    // 2. Scan alpha channel for tight visible bounding box + transparency check
    const totalPixels = width * height;
    let transparentPixels = 0;
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let opaqueCount = 0;

    for (let y = 0; y < height; y++) {
      const rowOffset = y * width * channels;
      for (let x = 0; x < width; x++) {
        const a = data[rowOffset + x * channels + 3];
        if (a <= 24) {
          transparentPixels++;
        } else {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (a > 40) opaqueCount++;
        }
      }
    }

    // Empty / fully transparent image
    if (maxX < minX || maxY < minY || opaqueCount === 0) {
      return null;
    }

    // Safety guard: handle opaque badges (no alpha transparency) including white-padded club crests
    const transparentRatio = transparentPixels / totalPixels;
    if (!options.isSvg && options.mode === 'crest' && transparentRatio < 0.015) {
      // Detect near-white uniform margin by checking the 4 corners
      const cornerCoords: Array<[number, number]> = [
        [0, 0],
        [width - 1, 0],
        [0, height - 1],
        [width - 1, height - 1],
      ];
      let whiteCorners = 0;
      for (const [cx, cy] of cornerCoords) {
        const idx = (cy * width + cx) * channels;
        if (data[idx] >= 236 && data[idx + 1] >= 236 && data[idx + 2] >= 236) {
          whiteCorners++;
        }
      }

      if (whiteCorners >= 3) {
        let wMinX = width;
        let wMinY = height;
        let wMaxX = -1;
        let wMaxY = -1;
        let contentCount = 0;
        for (let y = 0; y < height; y++) {
          const rowOffset = y * width * channels;
          for (let x = 0; x < width; x++) {
            const idx = rowOffset + x * channels;
            if (data[idx] < 236 || data[idx + 1] < 236 || data[idx + 2] < 236) {
              if (x < wMinX) wMinX = x;
              if (x > wMaxX) wMaxX = x;
              if (y < wMinY) wMinY = y;
              if (y > wMaxY) wMaxY = y;
              contentCount++;
            }
          }
        }
        if (wMaxX >= wMinX && wMaxY >= wMinY && contentCount > 16) {
          const wTrimW = wMaxX - wMinX + 1;
          const wTrimH = wMaxY - wMinY + 1;
          const trimAspect = wTrimW / wTrimH;
          if (trimAspect <= 1.8 && trimAspect >= 0.55) {
            const maxTrimSide = Math.max(wTrimW, wTrimH);
            const targetW = Math.max(
              1,
              Math.min(MAX_CREST_DIM, Math.round((wTrimW / maxTrimSide) * MIN_CREST_DIM))
            );
            const targetH = Math.max(
              1,
              Math.min(MAX_CREST_DIM, Math.round((wTrimH / maxTrimSide) * MIN_CREST_DIM))
            );
            const croppedOpaque = await sharp(data, {
              raw: { width, height, channels },
            })
              .extract({ left: wMinX, top: wMinY, width: wTrimW, height: wTrimH })
              .resize(targetW, targetH, {
                fit: 'fill',
                kernel: sharp.kernel.lanczos3,
              })
              .png()
              .toBuffer();

            const padL = Math.floor((CANVAS_SIZE - targetW) / 2);
            const padT = Math.floor((CANVAS_SIZE - targetH) / 2);
            return await sharp({
              create: {
                width: CANVAS_SIZE,
                height: CANVAS_SIZE,
                channels: 4,
                background: { r: 0, g: 0, b: 0, alpha: 0 },
              },
            })
              .composite([{ input: croppedOpaque, left: padL, top: padT }])
              .png({ compressionLevel: 6 })
              .toBuffer();
          }
        }
      }

      // Check if it's a rectangular photo (wide/tall opaque image) -> skip normalization
      const aspect = width / height;
      if (aspect > 1.35 || aspect < 0.72) {
        return null;
      }
      // Square opaque badge (e.g. solid square crest JPEG): place cleanly at MIN_CREST_DIM
      // inside 512x512 so it matches circular/shield crests instead of looking oversized.
      const resizedOpaque = await sharp(data, {
        raw: { width, height, channels },
      })
        .resize(MIN_CREST_DIM, MIN_CREST_DIM, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          kernel: sharp.kernel.lanczos3,
        })
        .png()
        .toBuffer();

      const pad = Math.floor((CANVAS_SIZE - MIN_CREST_DIM) / 2);
      return await sharp({
        create: {
          width: CANVAS_SIZE,
          height: CANVAS_SIZE,
          channels: 4,
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        },
      })
        .composite([{ input: resizedOpaque, left: pad, top: pad }])
        .png({ compressionLevel: 6 })
        .toBuffer();
    }

    const trimW = maxX - minX + 1;
    const trimH = maxY - minY + 1;

    // 3. Circular flags: trim transparent margin only and fill the full 512x512 disc
    if (options.mode === 'circle-flag') {
      return await sharp(data, {
        raw: { width, height, channels },
      })
        .extract({ left: minX, top: minY, width: trimW, height: trimH })
        .resize(CANVAS_SIZE, CANVAS_SIZE, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          kernel: sharp.kernel.lanczos3,
        })
        .png({ compressionLevel: 6 })
        .toBuffer();
    }

    // 4. Club / League Crests: Optical area balancing inside a uniform 512x512 PNG
    const fillRatio = opaqueCount / (trimW * trimH);
    const maxSide = Math.max(trimW, trimH);
    const normW = trimW / maxSide;
    const normH = trimH / maxSide;
    const normArea = Math.max(0.22, normW * normH * fillRatio);

    // Blend 65% optical area equivalence + 35% bounding-box uniformity so tall/slender
    // crests (Real Madrid, Liverpool, Juventus) and circular crests (Man City, Chelsea,
    // Inter, PSG) look identically sized side-by-side.
    const areaBasedDim = Math.sqrt(TARGET_OPTICAL_AREA / normArea);
    const blendedDim = areaBasedDim * 0.65 + 474 * 0.35;
    const desiredMaxSide = Math.max(
      MIN_CREST_DIM,
      Math.min(MAX_CREST_DIM, Math.round(blendedDim))
    );

    const targetW = Math.max(
      1,
      Math.min(MAX_CREST_DIM, Math.round(normW * desiredMaxSide))
    );
    const targetH = Math.max(
      1,
      Math.min(MAX_CREST_DIM, Math.round(normH * desiredMaxSide))
    );

    const resizedCrest = await sharp(data, {
      raw: { width, height, channels },
    })
      .extract({ left: minX, top: minY, width: trimW, height: trimH })
      .resize(targetW, targetH, {
        fit: 'fill',
        kernel: sharp.kernel.lanczos3,
      })
      .png()
      .toBuffer();

    const padLeft = Math.floor((CANVAS_SIZE - targetW) / 2);
    const padTop = Math.floor((CANVAS_SIZE - targetH) / 2);

    return await sharp({
      create: {
        width: CANVAS_SIZE,
        height: CANVAS_SIZE,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: resizedCrest, left: padLeft, top: padTop }])
      .png({ compressionLevel: 6 })
      .toBuffer();
  } catch {
    return null;
  }
}
