import { describe, expect, it } from 'vitest';
import {
  flipCellH,
  flipCellV,
  getFlipH,
  getFlipV,
  getRotation,
  getTileId,
  mapCellPixelToTilePixel,
  mapTilePixelToCellPixel,
  packCell,
  rotateCellCW,
  unpackCell,
} from './bit-packing';
import type { RotationQuarter } from '../../shared/models';

describe('bit-packing', () => {
  it('packs and unpacks tileId, flipH, flipV, and rotation cleanly', () => {
    expect(packCell(0, true, true, 3)).toBe(0);
    expect(unpackCell(0)).toEqual({ tileId: 0, flipH: false, flipV: false, rotation: 0 });

    const cell = packCell(123456, true, false, 3);
    expect(getTileId(cell)).toBe(123456);
    expect(getFlipH(cell)).toBe(true);
    expect(getFlipV(cell)).toBe(false);
    expect(getRotation(cell)).toBe(3);

    const rotated = rotateCellCW(cell);
    expect(getRotation(rotated)).toBe(0);
    expect(getFlipH(rotated)).toBe(true);

    const fh = flipCellH(cell);
    expect(getFlipH(fh)).toBe(false);
    const fv = flipCellV(cell);
    expect(getFlipV(fv)).toBe(true);
  });

  it('inverts mapTilePixelToCellPixel across all D4 transforms', () => {
    const size = 16;
    const rotations: RotationQuarter[] = [0, 1, 2, 3];
    for (const fh of [false, true]) {
      for (const fv of [false, true]) {
        for (const rot of rotations) {
          for (const [tx, ty] of [
            [0, 0],
            [3, 1],
            [15, 0],
            [7, 12],
            [15, 15],
          ]) {
            const cellPt = mapTilePixelToCellPixel(tx, ty, size, size, fh, fv, rot);
            const back = mapCellPixelToTilePixel(cellPt.x, cellPt.y, size, size, fh, fv, rot);
            expect(back).toEqual({ x: tx, y: ty });
          }
        }
      }
    }
  });
});
