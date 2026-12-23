import type { RotationQuarter } from '../../shared/models';

export const TILE_ID_MASK = 0x0fff_ffff;
export const FLIP_H_BIT = 1 << 28;
export const FLIP_V_BIT = 1 << 29;
export const ROT_SHIFT = 30;

export interface UnpackedCell {
  tileId: number;
  flipH: boolean;
  flipV: boolean;
  rotation: RotationQuarter;
}

export function packCell(
  tileId: number,
  flipH = false,
  flipV = false,
  rotation: RotationQuarter = 0,
): number {
  if (tileId <= 0) return 0;
  const id = tileId & TILE_ID_MASK;
  const fh = flipH ? FLIP_H_BIT : 0;
  const fv = flipV ? FLIP_V_BIT : 0;
  const rot = (rotation & 0b11) << ROT_SHIFT;
  return (id | fh | fv | rot) >>> 0;
}

export function unpackCell(cell: number): UnpackedCell {
  const u = cell >>> 0;
  const tileId = u & TILE_ID_MASK;
  if (tileId === 0) {
    return { tileId: 0, flipH: false, flipV: false, rotation: 0 };
  }
  return {
    tileId,
    flipH: (u & FLIP_H_BIT) !== 0,
    flipV: (u & FLIP_V_BIT) !== 0,
    rotation: ((u >>> ROT_SHIFT) & 0b11) as RotationQuarter,
  };
}

export function getTileId(cell: number): number {
  return (cell >>> 0) & TILE_ID_MASK;
}

export function getFlipH(cell: number): boolean {
  return ((cell >>> 0) & FLIP_H_BIT) !== 0;
}

export function getFlipV(cell: number): boolean {
  return ((cell >>> 0) & FLIP_V_BIT) !== 0;
}

export function getRotation(cell: number): RotationQuarter {
  return (((cell >>> 0) >>> ROT_SHIFT) & 0b11) as RotationQuarter;
}

export function rotateCellCW(cell: number): number {
  const u = unpackCell(cell);
  if (u.tileId === 0) return 0;
  return packCell(u.tileId, u.flipH, u.flipV, ((u.rotation + 1) & 0b11) as RotationQuarter);
}

export function flipCellH(cell: number): number {
  const u = unpackCell(cell);
  if (u.tileId === 0) return 0;
  return packCell(u.tileId, !u.flipH, u.flipV, u.rotation);
}

export function flipCellV(cell: number): number {
  const u = unpackCell(cell);
  if (u.tileId === 0) return 0;
  return packCell(u.tileId, u.flipH, !u.flipV, u.rotation);
}

/**
 * Forward transform: maps local pixel (tx, ty) in tile space to pixel (cx, cy) in placed cell space.
 * Order matches CanvasRenderer and Rust deduplicator:
 * 1) apply flipH / flipV, 2) apply clockwise rotation (0=0°, 1=90°, 2=180°, 3=270°).
 */
export function mapTilePixelToCellPixel(
  tx: number,
  ty: number,
  tw: number,
  th: number,
  flipH: boolean,
  flipV: boolean,
  rotation: RotationQuarter,
): { x: number; y: number } {
  const x1 = flipH ? tw - 1 - tx : tx;
  const y1 = flipV ? th - 1 - ty : ty;
  switch (rotation) {
    case 0:
      return { x: x1, y: y1 };
    case 1:
      return { x: th - 1 - y1, y: x1 };
    case 2:
      return { x: tw - 1 - x1, y: th - 1 - y1 };
    case 3:
      return { x: y1, y: tw - 1 - x1 };
  }
}

/**
 * Inverse transform: maps a clicked pixel (cx, cy) on a rendered cell back to
 * the canonical pixel (tx, ty) inside the source tile in the tileset.
 */
export function mapCellPixelToTilePixel(
  cx: number,
  cy: number,
  tw: number,
  th: number,
  flipH: boolean,
  flipV: boolean,
  rotation: RotationQuarter,
): { x: number; y: number } {
  let x1: number;
  let y1: number;
  switch (rotation) {
    case 0:
      x1 = cx;
      y1 = cy;
      break;
    case 1:
      x1 = cy;
      y1 = tw - 1 - cx;
      break;
    case 2:
      x1 = tw - 1 - cx;
      y1 = th - 1 - cy;
      break;
    case 3:
      x1 = th - 1 - cy;
      y1 = cx;
      break;
  }
  return {
    x: flipH ? tw - 1 - x1 : x1,
    y: flipV ? th - 1 - y1 : y1,
  };
}
