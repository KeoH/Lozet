export interface ShadingRamp {
  shadows: string[];
  base: string;
  highlights: string[];
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = (Number.parseInt(full.slice(0, 2), 16) || 0) / 255;
  const g = (Number.parseInt(full.slice(2, 4), 16) || 0) / 255;
  const b = (Number.parseInt(full.slice(4, 6), 16) || 0) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }
  return { h, s: s * 100, l: l * 100 };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round((v + m) * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function shiftHueToward(h: number, target: number, amount: number): number {
  let diff = ((target - h + 540) % 360) - 180;
  if (Math.abs(diff) <= amount) return target;
  return h + Math.sign(diff) * amount;
}

/**
 * Generates pixel-art hue-shifted shading ramp:
 * shadows shift slightly cooler (toward 235° indigo/blue),
 * highlights shift slightly warmer (toward 52° warm yellow).
 */
export function generateShadingRamp(baseHex: string, stepsEachSide = 3): ShadingRamp {
  const { h, s, l } = hexToHsl(baseHex);
  const shadows: string[] = [];
  const highlights: string[] = [];

  for (let i = stepsEachSide; i >= 1; i--) {
    const sh = shiftHueToward(h, 235, i * 10);
    const ss = Math.min(95, s + i * 5);
    const sl = Math.max(8, l - i * 11);
    shadows.push(hslToHex(sh, ss, sl));
  }

  for (let i = 1; i <= stepsEachSide; i++) {
    const hh = shiftHueToward(h, 52, i * 8);
    const hs = Math.max(10, s - i * 4);
    const hl = Math.min(95, l + i * 11);
    highlights.push(hslToHex(hh, hs, hl));
  }

  return { shadows, base: hslToHex(h, s, l), highlights };
}
