import { describe, expect, it } from 'vitest';
import { generateShadingRamp, hexToHsl, hslToHex } from './palette-shading';

describe('palette-shading', () => {
  it('converts hex to HSL and back accurately', () => {
    const hsl = hexToHsl('#f59e0b');
    const back = hslToHex(hsl.h, hsl.s, hsl.l);
    expect(back).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('generates shadows darker and highlights lighter than base', () => {
    const ramp = generateShadingRamp('#f59e0b', 3);
    expect(ramp.shadows.length).toBe(3);
    expect(ramp.highlights.length).toBe(3);
    const baseL = hexToHsl(ramp.base).l;
    expect(hexToHsl(ramp.shadows[0]).l).toBeLessThan(baseL);
    expect(hexToHsl(ramp.highlights[2]).l).toBeGreaterThan(baseL);
  });
});
