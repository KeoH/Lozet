import { describe, expect, it } from 'vitest';
import {
  drawLinePixels,
  drawRectPixels,
  floodFillSingleTile,
  hexToRgba,
  offsetTileWrap,
} from './pixel-ops';

describe('pixel-ops', () => {
  it('flood fills only contiguous matching pixels inside a tile', () => {
    const tw = 4;
    const th = 4;
    const buf = new Uint8ClampedArray(tw * th * 4);
    const red = hexToRgba('#ff0000');
    const blue = hexToRgba('#0000ff');
    const green = hexToRgba('#00ff00');

    // Draw a vertical blue wall at x=2 separating left and right halves
    for (let y = 0; y < th; y++) {
      const i = (y * tw + 2) * 4;
      buf.set(blue, i);
    }
    const filled = floodFillSingleTile(buf, tw, th, 0, 0, green);
    expect(filled.changed).toBe(true);
    // Left side changed to green
    expect(Array.from(filled.pixels.subarray(0, 4))).toEqual(green);
    // Wall stays blue
    expect(Array.from(filled.pixels.subarray(2 * 4, 2 * 4 + 4))).toEqual(blue);
    // Right side stays transparent
    expect(filled.pixels[3 * 4 + 3]).toBe(0);

    // Filling same color reports changed = false
    const noop = floodFillSingleTile(filled.pixels, tw, th, 0, 0, green);
    expect(noop.changed).toBe(false);
    // Unused import check guard
    expect(red[0]).toBe(255);
  });

  it('offsets pixels cyclically with wrap-around', () => {
    const tw = 4;
    const th = 4;
    const buf = new Uint8ClampedArray(tw * th * 4);
    const amber = hexToRgba('#f59e0b');
    buf.set(amber, 0); // (0, 0)

    const shifted = offsetTileWrap(buf, tw, th, -1, -1);
    const wrapIdx = (3 * tw + 3) * 4;
    expect(Array.from(shifted.subarray(wrapIdx, wrapIdx + 4))).toEqual(amber);
  });

  it('generates line and rect pixel coordinates', () => {
    const line = drawLinePixels(0, 0, 3, 0);
    expect(line).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);

    const outline = drawRectPixels(0, 0, 2, 2, false);
    expect(outline.length).toBe(8);
    const filled = drawRectPixels(0, 0, 2, 2, true);
    expect(filled.length).toBe(9);
  });
});
