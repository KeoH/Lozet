import { colorsEqual, offsetTileWrap, rgbaToHex, type RGBA } from './pixel-ops';

export function createFreehandBuffer(worldW: number, worldH: number): Uint8ClampedArray {
  return new Uint8ClampedArray(worldW * worldH * 4);
}

export function hasNonEmptyRect(
  buf: Uint8ClampedArray | null | undefined,
  worldW: number,
  ox: number,
  oy: number,
  w: number,
  h: number,
): boolean {
  if (!buf) return false;
  for (let y = 0; y < h; y++) {
    const rowStart = ((oy + y) * worldW + ox) * 4;
    for (let x = 0; x < w; x++) {
      if (buf[rowStart + x * 4 + 3] > 0) return true;
    }
  }
  return false;
}

export function hasAnyNonEmptyPixel(buf: Uint8ClampedArray | null | undefined): boolean {
  if (!buf) return false;
  for (let i = 3; i < buf.length; i += 4) {
    if (buf[i] > 0) return true;
  }
  return false;
}

export function extractFreehandRect(
  buf: Uint8ClampedArray,
  worldW: number,
  ox: number,
  oy: number,
  w: number,
  h: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcStart = ((oy + y) * worldW + ox) * 4;
    const dstStart = y * w * 4;
    out.set(buf.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return out;
}

export function writeFreehandRect(
  buf: Uint8ClampedArray,
  worldW: number,
  ox: number,
  oy: number,
  w: number,
  h: number,
  src: Uint8ClampedArray,
): void {
  for (let y = 0; y < h; y++) {
    const srcStart = y * w * 4;
    const dstStart = ((oy + y) * worldW + ox) * 4;
    buf.set(src.subarray(srcStart, srcStart + w * 4), dstStart);
  }
}

export function clearFreehandRect(
  buf: Uint8ClampedArray,
  worldW: number,
  ox: number,
  oy: number,
  w: number,
  h: number,
): void {
  for (let y = 0; y < h; y++) {
    const start = ((oy + y) * worldW + ox) * 4;
    buf.fill(0, start, start + w * 4);
  }
}

export function setFreehandPixel(
  buf: Uint8ClampedArray,
  worldW: number,
  worldH: number,
  wx: number,
  wy: number,
  rgba: RGBA,
): boolean {
  if (wx < 0 || wy < 0 || wx >= worldW || wy >= worldH) return false;
  const i = (wy * worldW + wx) * 4;
  if (
    buf[i] === rgba[0] &&
    buf[i + 1] === rgba[1] &&
    buf[i + 2] === rgba[2] &&
    buf[i + 3] === rgba[3]
  ) {
    return false;
  }
  buf[i] = rgba[0];
  buf[i + 1] = rgba[1];
  buf[i + 2] = rgba[2];
  buf[i + 3] = rgba[3];
  return true;
}

export function getFreehandPixelHex(
  buf: Uint8ClampedArray | null | undefined,
  worldW: number,
  worldH: number,
  wx: number,
  wy: number,
): string | null {
  if (!buf || wx < 0 || wy < 0 || wx >= worldW || wy >= worldH) return null;
  const i = (wy * worldW + wx) * 4;
  if (buf[i + 3] === 0) return null;
  return rgbaToHex(buf[i], buf[i + 1], buf[i + 2]);
}

export function floodFillFreehand(
  buf: Uint8ClampedArray,
  worldW: number,
  worldH: number,
  cells: Uint32Array,
  mapW: number,
  tw: number,
  th: number,
  startWx: number,
  startWy: number,
  replacement: RGBA,
  acrossUnmapped: boolean,
): boolean {
  if (startWx < 0 || startWy < 0 || startWx >= worldW || startWy >= worldH) return false;
  const startTx = Math.floor(startWx / tw);
  const startTy = Math.floor(startWy / th);
  if (cells[startTy * mapW + startTx] !== 0) return false;

  const sIdx = (startWy * worldW + startWx) * 4;
  const target: RGBA = [buf[sIdx], buf[sIdx + 1], buf[sIdx + 2], buf[sIdx + 3]];
  if (colorsEqual(target, replacement)) return false;

  const minX = acrossUnmapped ? 0 : startTx * tw;
  const minY = acrossUnmapped ? 0 : startTy * th;
  const maxX = acrossUnmapped ? worldW - 1 : startTx * tw + tw - 1;
  const maxY = acrossUnmapped ? worldH - 1 : startTy * th + th - 1;

  const visited = new Uint8Array(worldW * worldH);
  const stack: Array<[number, number]> = [[startWx, startWy]];
  let changed = false;
  let iterations = 0;
  const maxIterations = Math.min(worldW * worldH, 131_072);

  while (stack.length > 0 && iterations++ < maxIterations) {
    const [wx, wy] = stack.pop()!;
    if (wx < minX || wy < minY || wx > maxX || wy > maxY) continue;
    const vIdx = wy * worldW + wx;
    if (visited[vIdx]) continue;
    visited[vIdx] = 1;

    const tx = Math.floor(wx / tw);
    const ty = Math.floor(wy / th);
    if (cells[ty * mapW + tx] !== 0) continue;

    const i = vIdx * 4;
    if (
      buf[i] !== target[0] ||
      buf[i + 1] !== target[1] ||
      buf[i + 2] !== target[2] ||
      buf[i + 3] !== target[3]
    ) {
      continue;
    }

    buf[i] = replacement[0];
    buf[i + 1] = replacement[1];
    buf[i + 2] = replacement[2];
    buf[i + 3] = replacement[3];
    changed = true;
    stack.push([wx + 1, wy], [wx - 1, wy], [wx, wy + 1], [wx, wy - 1]);
  }
  return changed;
}

export function offsetFreehandCell(
  buf: Uint8ClampedArray,
  worldW: number,
  tx: number,
  ty: number,
  tw: number,
  th: number,
  dx: number,
  dy: number,
): void {
  const ox = tx * tw;
  const oy = ty * th;
  const block = extractFreehandRect(buf, worldW, ox, oy, tw, th);
  const shifted = offsetTileWrap(block, tw, th, dx, dy);
  writeFreehandRect(buf, worldW, ox, oy, tw, th, shifted);
}

export function buffersEqual(a: Uint8ClampedArray, b: Uint8ClampedArray): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function encodeBufferToPngBase64(
  buf: Uint8ClampedArray,
  w: number,
  h: number,
): string | null {
  if (typeof document === 'undefined' || typeof ImageData === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(buf), w, h), 0, 0);
  return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

export async function decodePngBase64ToBuffer(
  base64: string,
  w: number,
  h: number,
): Promise<Uint8ClampedArray | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || !base64) return null;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('No se pudo decodificar la capa libre PNG'));
    el.src = `data:image/png;base64,${base64}`;
  });
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
}
