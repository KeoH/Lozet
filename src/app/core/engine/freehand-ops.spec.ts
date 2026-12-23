import { describe, expect, it } from 'vitest';
import {
  clearFreehandRect,
  createFreehandBuffer,
  extractFreehandRect,
  floodFillFreehand,
  getFreehandPixelHex,
  hasNonEmptyRect,
  offsetFreehandCell,
  setFreehandPixel,
} from './freehand-ops';
import { hexToRgba } from './pixel-ops';

describe('freehand-ops', () => {
  it('writes, inspects, extracts, and clears rectangular cell regions', () => {
    const worldW = 8;
    const worldH = 4;
    const buf = createFreehandBuffer(worldW, worldH);
    const amber = hexToRgba('#f59e0b');

    expect(hasNonEmptyRect(buf, worldW, 0, 0, 4, 4)).toBe(false);
    expect(setFreehandPixel(buf, worldW, worldH, 1, 2, amber)).toBe(true);
    expect(getFreehandPixelHex(buf, worldW, worldH, 1, 2)).toBe('#f59e0b');
    expect(hasNonEmptyRect(buf, worldW, 0, 0, 4, 4)).toBe(true);
    expect(hasNonEmptyRect(buf, worldW, 4, 0, 4, 4)).toBe(false);

    const block = extractFreehandRect(buf, worldW, 0, 0, 4, 4);
    expect(Array.from(block.subarray((2 * 4 + 1) * 4, (2 * 4 + 1) * 4 + 4))).toEqual(amber);

    clearFreehandRect(buf, worldW, 0, 0, 4, 4);
    expect(hasNonEmptyRect(buf, worldW, 0, 0, 4, 4)).toBe(false);
  });

  it('flood fills single cell or across unmapped neighbors stopping at mapped tiles', () => {
    const tw = 4;
    const th = 4;
    const mapW = 2;
    const worldW = mapW * tw;
    const worldH = th;
    const buf = createFreehandBuffer(worldW, worldH);
    const cells = new Uint32Array(2); // both unmapped initially
    const teal = hexToRgba('#2dd4bf');

    // Single cell fill stays inside cell (0,0)
    expect(floodFillFreehand(buf, worldW, worldH, cells, mapW, tw, th, 0, 0, teal, false)).toBe(
      true,
    );
    expect(getFreehandPixelHex(buf, worldW, worldH, 3, 3)).toBe('#2dd4bf');
    expect(getFreehandPixelHex(buf, worldW, worldH, 4, 0)).toBeNull();

    // Mark cell (1,0) as mapped and try expanded fill from transparent pixel in (0,0)
    const buf2 = createFreehandBuffer(worldW, worldH);
    cells[1] = 1;
    expect(floodFillFreehand(buf2, worldW, worldH, cells, mapW, tw, th, 0, 0, teal, true)).toBe(
      true,
    );
    expect(getFreehandPixelHex(buf2, worldW, worldH, 3, 0)).toBe('#2dd4bf');
    expect(getFreehandPixelHex(buf2, worldW, worldH, 4, 0)).toBeNull();
  });

  it('offsets freehand cell pixels with wrap-around', () => {
    const buf = createFreehandBuffer(8, 4);
    const amber = hexToRgba('#f59e0b');
    setFreehandPixel(buf, 8, 4, 4, 0, amber); // top-left of cell (1,0)
    offsetFreehandCell(buf, 8, 1, 0, 4, 4, -1, -1);
    expect(getFreehandPixelHex(buf, 8, 4, 7, 3)).toBe('#f59e0b');
    expect(getFreehandPixelHex(buf, 8, 4, 4, 0)).toBeNull();
  });
});
