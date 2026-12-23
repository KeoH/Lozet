import type { CellDelta, TerrainRuleSet } from '../../shared/models';
import { getTileId, packCell } from './bit-packing';

// 4-bit cardinal mask: North=1, East=2, South=4, West=8
export const MASK_N = 1;
export const MASK_E = 2;
export const MASK_S = 4;
export const MASK_W = 8;

export function collectTerrainTileIds(ruleSet: TerrainRuleSet): Set<number> {
  const set = new Set<number>();
  for (const list of Object.values(ruleSet.rules)) {
    for (const tid of list) {
      if (tid > 0) set.add(tid);
    }
  }
  return set;
}

export function computeCardinalMask4(
  cells: Uint32Array,
  mapW: number,
  mapH: number,
  tx: number,
  ty: number,
  memberSet: Set<number>,
): number {
  const has = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= mapW || y >= mapH) return false;
    return memberSet.has(getTileId(cells[y * mapW + x]));
  };
  let mask = 0;
  if (has(tx, ty - 1)) mask |= MASK_N;
  if (has(tx + 1, ty)) mask |= MASK_E;
  if (has(tx, ty + 1)) mask |= MASK_S;
  if (has(tx - 1, ty)) mask |= MASK_W;
  return mask;
}

export function resolveAutoTileId(
  ruleSet: TerrainRuleSet,
  mask: number,
  seed = 0,
): number {
  const exact = ruleSet.rules[String(mask)];
  if (exact && exact.length > 0) {
    return exact[Math.abs(seed) % exact.length];
  }
  // Fallback: prefer full center (15), then any defined rule
  const full = ruleSet.rules['15'];
  if (full && full.length > 0) return full[0];
  for (const key of Object.keys(ruleSet.rules)) {
    const list = ruleSet.rules[key];
    if (list && list.length > 0) return list[0];
  }
  return 0;
}

/**
 * Computes cell deltas for painting or erasing an auto-tile terrain at (tx, ty),
 * automatically updating (tx, ty) and its 4 cardinal neighbors.
 */
export function applyAutoTilePaint(
  cells: Uint32Array,
  mapW: number,
  mapH: number,
  tx: number,
  ty: number,
  ruleSet: TerrainRuleSet,
  erase: boolean,
): CellDelta[] {
  if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return [];
  const memberSet = collectTerrainTileIds(ruleSet);
  if (memberSet.size === 0) return [];

  // Work on a tiny scratch copy for affected indices
  const scratch = new Uint32Array(cells);
  const centerIdx = ty * mapW + tx;
  const placeholder = Array.from(memberSet)[0];
  scratch[centerIdx] = erase ? 0 : packCell(placeholder);

  const targets: Array<[number, number]> = [
    [tx, ty],
    [tx, ty - 1],
    [tx + 1, ty],
    [tx, ty + 1],
    [tx - 1, ty],
  ];

  const deltas: CellDelta[] = [];
  for (const [nx, ny] of targets) {
    if (nx < 0 || ny < 0 || nx >= mapW || ny >= mapH) continue;
    const idx = ny * mapW + nx;
    const isCenter = nx === tx && ny === ty;
    const inTerrain = isCenter ? !erase : memberSet.has(getTileId(cells[idx]));
    if (isCenter && erase) {
      if (cells[idx] !== 0) {
        deltas.push({ index: idx, before: cells[idx], after: 0 });
      }
      continue;
    }
    if (!inTerrain) continue;

    const mask = computeCardinalMask4(scratch, mapW, mapH, nx, ny, memberSet);
    const seed = nx * 73856093 ^ ny * 19349663;
    const nextTid = resolveAutoTileId(ruleSet, mask, seed);
    if (nextTid <= 0) continue;
    const after = packCell(nextTid);
    if (cells[idx] !== after) {
      deltas.push({ index: idx, before: cells[idx], after });
    }
  }
  return deltas;
}
