// Client-side optical logo normalizer for locally uploaded data: URLs.
// Mirrors /server/logoNormalizer.ts so uploaded club/league logos match
// remote proxied logos in perceived visual size across all poster designs.

const CANVAS_SIZE = 512;
const MAX_CREST_DIM = 492;
const MIN_CREST_DIM = 424;
const TARGET_OPTICAL_AREA = 148000;

export async function normalizeUploadedLogoDataUrl(
  dataUrl: string
): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (srcW < 4 || srcH < 4) {
          resolve(dataUrl);
          return;
        }

        // Work at max 768px for fast alpha bounding-box scan
        const scaleWork = Math.min(1, 768 / Math.max(srcW, srcH));
        const workW = Math.max(4, Math.round(srcW * scaleWork));
        const workH = Math.max(4, Math.round(srcH * scaleWork));

        const workCanvas = document.createElement('canvas');
        workCanvas.width = workW;
        workCanvas.height = workH;
        const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
        if (!wCtx) {
          resolve(dataUrl);
          return;
        }
        wCtx.drawImage(img, 0, 0, workW, workH);
        const { data } = wCtx.getImageData(0, 0, workW, workH);

        let transparentPixels = 0;
        let minX = workW;
        let minY = workH;
        let maxX = -1;
        let maxY = -1;
        let opaqueCount = 0;

        for (let y = 0; y < workH; y++) {
          const rowOff = y * workW * 4;
          for (let x = 0; x < workW; x++) {
            const a = data[rowOff + x * 4 + 3];
            if (a <= 16) {
              transparentPixels++;
            } else {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              if (a > 32) opaqueCount++;
            }
          }
        }

        if (maxX < minX || maxY < minY || opaqueCount === 0) {
          resolve(dataUrl);
          return;
        }

        const trimW = maxX - minX + 1;
        const trimH = maxY - minY + 1;
        const transparentRatio = transparentPixels / (workW * workH);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = CANVAS_SIZE;
        outCanvas.height = CANVAS_SIZE;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) {
          resolve(dataUrl);
          return;
        }
        outCtx.imageSmoothingEnabled = true;
        outCtx.imageSmoothingQuality = 'high';

        let targetW: number;
        let targetH: number;

        if (transparentRatio < 0.015) {
          const sc = Math.min(MIN_CREST_DIM / trimW, MIN_CREST_DIM / trimH);
          targetW = Math.max(1, Math.round(trimW * sc));
          targetH = Math.max(1, Math.round(trimH * sc));
        } else {
          const fillRatio = opaqueCount / (trimW * trimH);
          const maxSide = Math.max(trimW, trimH);
          const normW = trimW / maxSide;
          const normH = trimH / maxSide;
          const normArea = Math.max(0.22, normW * normH * fillRatio);
          const areaBasedDim = Math.sqrt(TARGET_OPTICAL_AREA / normArea);
          const blendedDim = areaBasedDim * 0.65 + 462 * 0.35;
          const desiredMaxSide = Math.max(
            MIN_CREST_DIM,
            Math.min(MAX_CREST_DIM, Math.round(blendedDim))
          );
          targetW = Math.max(
            1,
            Math.min(MAX_CREST_DIM, Math.round(normW * desiredMaxSide))
          );
          targetH = Math.max(
            1,
            Math.min(MAX_CREST_DIM, Math.round(normH * desiredMaxSide))
          );
        }

        const dx = Math.floor((CANVAS_SIZE - targetW) / 2);
        const dy = Math.floor((CANVAS_SIZE - targetH) / 2);

        // Map crop coordinates back to full original image resolution
        const sx = (minX / workW) * srcW;
        const sy = (minY / workH) * srcH;
        const sw = (trimW / workW) * srcW;
        const sh = (trimH / workH) * srcH;

        outCtx.drawImage(img, sx, sy, sw, sh, dx, dy, targetW, targetH);
        resolve(outCanvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
