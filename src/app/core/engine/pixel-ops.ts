import { mapCellPixelToTilePixel, mapTilePixelToCellPixel, unpackCell } from './bit-packing';

export type RGBA = [number, number, number, number];

export function hexToRgba(hex: string, alpha = 255): RGBA {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [0, 0, 0, alpha];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255, alpha];
}

export function rgbaToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function colorsEqual(a: RGBA, b: RGBA): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

export function drawLinePixels(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  let cx = Math.round(x0);
  let cy = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - cx);
  const dy = -Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx + dy;
  while (true) {
    pts.push({ x: cx, y: cy });
    if (cx === tx && cy === ty) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      cx += sx;
    }
    if (e2 <= dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

export function drawRectPixels(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled = false,
): Array<{ x: number; y: number }> {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const pts: Array<{ x: number; y: number }> = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (filled || x === minX || x === maxX || y === minY || y === maxY) {
        pts.push({ x, y });
      }
    }
  }
  return pts;
}

/** Flood fill inside a single tile RGBA buffer (returns mutated copy + changed flag). */
export function floodFillSingleTile(
  src: Uint8ClampedArray,
  tw: number,
  th: number,
  startX: number,
  startY: number,
  replacement: RGBA,
): { pixels: Uint8ClampedArray; changed: boolean } {
  const out = new Uint8ClampedArray(src);
  if (startX < 0 || startY < 0 || startX >= tw || startY >= th) {
    return { pixels: out, changed: false };
  }
  const si = (startY * tw + startX) * 4;
  const target: RGBA = [out[si], out[si + 1], out[si + 2], out[si + 3]];
  if (colorsEqual(target, replacement)) {
    return { pixels: out, changed: false };
  }

  const stack: Array<[number, number]> = [[startX, startY]];
  const visited = new Uint8Array(tw * th);
  let changed = false;

  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    if (x < 0 || y < 0 || x >= tw || y >= th) continue;
    const pIdx = y * tw + x;
    if (visited[pIdx]) continue;
    visited[pIdx] = 1;
    const i = pIdx * 4;
    if (
      out[i] !== target[0] ||
      out[i + 1] !== target[1] ||
      out[i + 2] !== target[2] ||
      out[i + 3] !== target[3]
    ) {
      continue;
    }
    out[i] = replacement[0];
    out[i + 1] = replacement[1];
    out[i + 2] = replacement[2];
    out[i + 3] = replacement[3];
    changed = true;
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  return { pixels: out, changed };
}

/**
 * Flood fill across neighboring mapped tiles in world pixel space (Shift+Bucket mode).
 * Returns a map of `tileId -> updated tile RGBA buffer` for all touched tiles.
 */
export function floodFillAcrossMap(
  cells: Uint32Array,
  mapW: number,
  mapH: number,
  tw: number,
  th: number,
  startWorldX: number,
  startWorldY: number,
  replacement: RGBA,
  readTile: (tileId: number) => Uint8ClampedArray | null,
): Map<number, Uint8ClampedArray> {
  const worldW = mapW * tw;
  const worldH = mapH * th;
  const result = new Map<number, Uint8ClampedArray>();
  if (startWorldX < 0 || startWorldY < 0 || startWorldX >= worldW || startWorldY >= worldH) {
    return result;
  }

  const getBuf = (tileId: number): Uint8ClampedArray | null => {
    if (tileId <= 0) return null;
    if (!result.has(tileId)) {
      const original = readTile(tileId);
      if (!original) return null;
      result.set(tileId, new Uint8ClampedArray(original));
    }
    return result.get(tileId)!;
  };

  const resolve = (wx: number, wy: number) => {
    const tx = Math.floor(wx / tw);
    const ty = Math.floor(wy / th);
    if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return null;
    const cell = cells[ty * mapW + tx];
    const u = unpackCell(cell);
    if (u.tileId === 0) return null;
    const local = mapCellPixelToTilePixel(
      wx - tx * tw,
      wy - ty * th,
      tw,
      th,
      u.flipH,
      u.flipV,
      u.rotation,
    );
    return { tileId: u.tileId, lx: local.x, ly: local.y };
  };

  const startRef = resolve(startWorldX, startWorldY);
  if (!startRef) return new Map();
  const startBuf = getBuf(startRef.tileId);
  if (!startBuf) return new Map();
  const sIdx = (startRef.ly * tw + startRef.lx) * 4;
  const target: RGBA = [startBuf[sIdx], startBuf[sIdx + 1], startBuf[sIdx + 2], startBuf[sIdx + 3]];
  if (colorsEqual(target, replacement)) return new Map();

  const visited = new Uint8Array(worldW * worldH);
  const touchedIds = new Set<number>();
  const stack: Array<[number, number]> = [[startWorldX, startWorldY]];

  // Safety cap to prevent locking on giant uniform canvases
  let iterations = 0;
  const maxIterations = Math.min(worldW * worldH, 131_072);

  while (stack.length > 0 && iterations++ < maxIterations) {
    const [wx, wy] = stack.pop()!;
    if (wx < 0 || wy < 0 || wx >= worldW || wy >= worldH) continue;
    const vIdx = wy * worldW + wx;
    if (visited[vIdx]) continue;
    visited[vIdx] = 1;

    const ref = resolve(wx, wy);
    if (!ref) continue;
    const buf = getBuf(ref.tileId);
    if (!buf) continue;
    const i = (ref.ly * tw + ref.lx) * 4;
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
    touchedIds.add(ref.tileId);
    stack.push([wx + 1, wy], [wx - 1, wy], [wx, wy + 1], [wx, wy - 1]);
  }

  for (const key of Array.from(result.keys())) {
    if (!touchedIds.has(key)) result.delete(key);
  }
  return result;
}

/** Shifts all pixels in a tile cyclically with wrap-around (seamless texture tool). */
export function offsetTileWrap(
  src: Uint8ClampedArray,
  tw: number,
  th: number,
  dx: number,
  dy: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const mod = (n: number, m: number) => ((n % m) + m) % m;
  for (let y = 0; y < th; y++) {
    const sy = mod(y - dy, th);
    for (let x = 0; x < tw; x++) {
      const sx = mod(x - dx, tw);
      const si = (sy * tw + sx) * 4;
      const di = (y * tw + x) * 4;
      out[di] = src[si];
      out[di + 1] = src[si + 1];
      out[di + 2] = src[si + 2];
      out[di + 3] = src[si + 3];
    }
  }
  return out;
}

/**
 * Composites `srcTile` (with its placement transform) over `dstTile` (with its transform)
 * in cell space, then returns the updated canonical pixels for `dstTile` (used by Apply to next layer down).
 */
export function compositeTileOntoTile(
  dstPixels: Uint8ClampedArray,
  dstCell: number,
  srcPixels: Uint8ClampedArray,
  srcCell: number,
  tw: number,
  th: number,
  srcOpacity: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(dstPixels);
  const dstU = unpackCell(dstCell);
  const srcU = unpackCell(srcCell);
  const op = Math.max(0, Math.min(1, srcOpacity));

  for (let sy = 0; sy < th; sy++) {
    for (let sx = 0; sx < tw; sx++) {
      const si = (sy * tw + sx) * 4;
      const srcA = (srcPixels[si + 3] / 255) * op;
      if (srcA <= 0) continue;

      const cellPt = mapTilePixelToCellPixel(sx, sy, tw, th, srcU.flipH, srcU.flipV, srcU.rotation);
      const dstPt = mapCellPixelToTilePixel(
        cellPt.x,
        cellPt.y,
        tw,
        th,
        dstU.flipH,
        dstU.flipV,
        dstU.rotation,
      );
      if (dstPt.x < 0 || dstPt.y < 0 || dstPt.x >= tw || dstPt.y >= th) continue;

      const di = (dstPt.y * tw + dstPt.x) * 4;
      const dstA = out[di + 3] / 255;
      const outA = srcA + dstA * (1 - srcA);
      if (outA <= 0) continue;

      out[di] = Math.round((srcPixels[si] * srcA + out[di] * dstA * (1 - srcA)) / outA);
      out[di + 1] = Math.round((srcPixels[si + 1] * srcA + out[di + 1] * dstA * (1 - srcA)) / outA);
      out[di + 2] = Math.round((srcPixels[si + 2] * srcA + out[di + 2] * dstA * (1 - srcA)) / outA);
      out[di + 3] = Math.round(outA * 255);
    }
  }
  return out;
}
