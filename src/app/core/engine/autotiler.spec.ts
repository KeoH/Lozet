import { describe, expect, it } from 'vitest';
import type { TerrainRuleSet } from '../../shared/models';
import {
  MASK_E,
  MASK_N,
  MASK_S,
  MASK_W,
  applyAutoTilePaint,
  collectTerrainTileIds,
  computeCardinalMask4,
} from './autotiler';
import { packCell } from './bit-packing';

describe('autotiler', () => {
  const terrain: TerrainRuleSet = {
    id: 'grass',
    name: 'Grass',
    rules: Object.fromEntries(Array.from({ length: 16 }, (_, m) => [String(m), [100 + m]])),
  };

  it('computes 4-bit NESW cardinal masks accurately', () => {
    const cells = new Uint32Array(9);
    cells[1] = packCell(100); // N of (1,1)
    cells[5] = packCell(102); // E of (1,1)
    cells[7] = packCell(104); // S of (1,1)
    cells[3] = packCell(108); // W of (1,1)
    const set = collectTerrainTileIds(terrain);
    expect(computeCardinalMask4(cells, 3, 3, 1, 1, set)).toBe(MASK_N | MASK_E | MASK_S | MASK_W);
    expect(computeCardinalMask4(cells, 3, 3, 1, 0, set)).toBe(0);
  });

  it('updates center and neighbor masks on paint and erase', () => {
    const cells = new Uint32Array(9);
    cells[1] = packCell(100); // (1, 0)
    const paintDeltas = applyAutoTilePaint(cells, 3, 3, 1, 1, terrain, false);
    const center = paintDeltas.find((d) => d.index === 4);
    const north = paintDeltas.find((d) => d.index === 1);
    expect(center?.after).toBe(packCell(100 + MASK_N));
    expect(north?.after).toBe(packCell(100 + MASK_S));

    for (const d of paintDeltas) cells[d.index] = d.after;
    const eraseDeltas = applyAutoTilePaint(cells, 3, 3, 1, 1, terrain, true);
    expect(eraseDeltas.find((d) => d.index === 4)?.after).toBe(0);
    expect(eraseDeltas.find((d) => d.index === 1)?.after).toBe(packCell(100));
  });
});
