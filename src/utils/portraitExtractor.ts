import { ORIGINAL_IMAGE_URL } from '../data/defaults';

export interface ExtractedPortraits {
  'default-1': string;
  'default-2': string;
}

let cachedPortraits: ExtractedPortraits | null = null;
let extractionPromise: Promise<ExtractedPortraits> | null = null;

function isDarkStudioBackground(r: number, g: number, b: number): boolean {
  // Original poster background is very dark maroon/black (#050101 to #360808)
  // plus subtle warm orange wave lines on the bottom half (r up to ~85, g up to ~38, b < 25).
  const maxChannel = Math.max(r, g, b);
  const minChannel = Math.min(r, g, b);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // Pure black / near-black
  if (maxChannel < 36) return true;
  // Dark maroon / burgundy studio background
  if (luminance < 40 && r >= g * 1.4 && r >= b * 1.4 && g < 35 && b < 32) {
    return true;
  }
  // Subtle dark orange-brown wave lines in background
  if (luminance < 50 && r > g * 1.6 && g > b * 1.2 && b < 24 && maxChannel - minChannel > 18) {
    return true;
  }
  return false;
}

function extractSinglePortrait(
  sourceImg: HTMLImageElement,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  leftClipTopRatio: number,
  leftClipWidthRatio: number
): string {
  const sx = Math.round(sourceImg.naturalWidth * rx);
  const sy = Math.round(sourceImg.naturalHeight * ry);
  const sw = Math.round(sourceImg.naturalWidth * rw);
  const sh = Math.round(sourceImg.naturalHeight * rh);

  // Process at high crisp resolution (max height ~820px)
  const scale = Math.min(1, 820 / sh);
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';

  ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Pre-clear left-upper margin where channel badge ([1]/[2]) could appear
  const clipH = Math.round(h * leftClipTopRatio);
  const clipW = Math.round(w * leftClipWidthRatio);
  for (let y = 0; y < clipH; y++) {
    for (let x = 0; x < clipW; x++) {
      const idx = (y * w + x) * 4;
      data[idx + 3] = 0;
    }
  }

  // BFS Flood fill from perimeter pixels that match dark studio background
  const total = w * h;
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    if (data[idx + 3] === 0 || isDarkStudioBackground(data[idx], data[idx + 1], data[idx + 2])) {
      visited[p] = 1;
      isBg[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
  }
  for (let y = 0; y < Math.round(h * 0.85); y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const px = p % w;
    const py = (p / w) | 0;

    const neighbors = [
      px > 0 ? p - 1 : -1,
      px < w - 1 ? p + 1 : -1,
      py > 0 ? p - w : -1,
      py < h - 1 ? p + w : -1,
    ];

    for (let i = 0; i < 4; i++) {
      const np = neighbors[i];
      if (np < 0 || visited[np]) continue;
      visited[np] = 1;
      const nIdx = np * 4;
      if (
        data[nIdx + 3] === 0 ||
        isDarkStudioBackground(data[nIdx], data[nIdx + 1], data[nIdx + 2])
      ) {
        isBg[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  // Keep only the largest connected foreground component (the commentator)
  const compVisited = new Uint8Array(total);
  let bestComponent: number[] = [];
  const compQueue = new Int32Array(total);

  for (let p = 0; p < total; p++) {
    if (isBg[p] || compVisited[p]) continue;
    let cHead = 0;
    let cTail = 0;
    compVisited[p] = 1;
    compQueue[cTail++] = p;
    const current: number[] = [p];

    while (cHead < cTail) {
      const cur = compQueue[cHead++];
      const cx = cur % w;
      const cy = (cur / w) | 0;
      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx < w - 1 ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy < h - 1 ? cur + w : -1,
      ];
      for (let i = 0; i < 4; i++) {
        const np = neighbors[i];
        if (np < 0 || isBg[np] || compVisited[np]) continue;
        compVisited[np] = 1;
        compQueue[cTail++] = np;
        current.push(np);
      }
    }

    if (current.length > bestComponent.length) {
      bestComponent = current;
    }
  }

  const keepMask = new Uint8Array(total);
  for (let i = 0; i < bestComponent.length; i++) {
    keepMask[bestComponent[i]] = 1;
  }

  // Apply alpha with 1-pixel edge feathering
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      const idx = p * 4;
      if (!keepMask[p]) {
        data[idx + 3] = 0;
        continue;
      }
      // Count background neighbors for soft anti-aliased edge
      let bgNeighbors = 0;
      if (x > 0 && !keepMask[p - 1]) bgNeighbors++;
      if (x < w - 1 && !keepMask[p + 1]) bgNeighbors++;
      if (y > 0 && !keepMask[p - w]) bgNeighbors++;
      if (y < h - 1 && !keepMask[p + w]) bgNeighbors++;

      if (bgNeighbors >= 2) {
        data[idx + 3] = 135;
      } else if (bgNeighbors === 1) {
        data[idx + 3] = 210;
      } else {
        data[idx + 3] = 255;
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Trim horizontal/top transparent padding
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const alpha = data[(y * w + x) * 4 + 3];
      if (alpha > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return canvas.toDataURL('image/png');
  }

  const outW = maxX - minX + 1;
  const outH = maxY - minY + 1;
  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return canvas.toDataURL('image/png');

  outCtx.drawImage(canvas, minX, minY, outW, outH, 0, 0, outW, outH);
  return outCanvas.toDataURL('image/png');
}

export async function getExtractedPortraits(): Promise<ExtractedPortraits> {
  if (cachedPortraits) return cachedPortraits;
  if (extractionPromise) return extractionPromise;

  extractionPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // Top commentator: Hafid Derradji (x: 67%..100%, y: 10%..51.5%)
        const p1 = extractSinglePortrait(img, 0.67, 0.1, 0.33, 0.415, 0.62, 0.24);
        // Bottom commentator: Jawad Badda (x: 66.5%..100%, y: 56.5%..100%)
        const p2 = extractSinglePortrait(img, 0.665, 0.565, 0.335, 0.435, 0.54, 0.26);
        cachedPortraits = {
          'default-1': p1,
          'default-2': p2,
        };
        resolve(cachedPortraits);
      } catch {
        resolve({ 'default-1': '', 'default-2': '' });
      }
    };
    img.onerror = () => {
      resolve({ 'default-1': '', 'default-2': '' });
    };
    img.src = ORIGINAL_IMAGE_URL;
  });

  return extractionPromise;
}
