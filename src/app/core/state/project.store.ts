import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  CellDelta,
  EntityLayer,
  ExportFormat,
  ImportRequest,
  ImportStats,
  LastExportConfig,
  MapEntity,
  MapLayer,
  ProjectManifest,
  SerializedLayer,
  StampBrush,
  TerrainRuleSet,
  TileLayer,
  TileMetadata,
} from '../../shared/models';
import { HistoryStore } from '../commands/history.store';
import { applyAutoTilePaint } from '../engine/autotiler';
import { getTileId, packCell } from '../engine/bit-packing';
import {
  buffersEqual,
  clearFreehandRect,
  createFreehandBuffer,
  decodePngBase64ToBuffer,
  encodeBufferToPngBase64,
  extractFreehandRect,
  floodFillFreehand,
  hasAnyNonEmptyPixel,
  hasNonEmptyRect,
} from '../engine/freehand-ops';
import {
  compositeTileOntoTile,
  floodFillAcrossMap,
  floodFillSingleTile,
  hexToRgba,
  offsetTileWrap,
  type RGBA,
} from '../engine/pixel-ops';
import { buildDemoTileset, TilesetAtlas } from '../engine/tileset-atlas';
import { TauriIpcService } from '../services/tauri-ipc.service';
import { ToolStore } from './tool.store';
import { UiLayoutStore } from './ui-layout.store';

const RECENTS_KEY = 'lozet.recentProjects';

function loadRecentProjects(): Array<{ name: string; path: string }> {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(RECENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecentProjects(list: Array<{ name: string; path: string }>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(list));
    }
  } catch {
    // ignore quota errors
  }
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

@Injectable({ providedIn: 'root' })
export class ProjectStore {
  private readonly history = inject(HistoryStore);
  private readonly tools = inject(ToolStore);
  private readonly layout = inject(UiLayoutStore);
  private readonly ipc = inject(TauriIpcService);

  readonly hasActiveProject = signal(false);
  readonly recentProjects = signal<Array<{ name: string; path: string }>>(loadRecentProjects());

  readonly name = signal('Sin título');
  readonly filePath = signal<string | null>(null);
  readonly dirty = signal(false);
  readonly tileWidth = signal(16);
  readonly tileHeight = signal(16);
  readonly mapWidth = signal(24);
  readonly mapHeight = signal(16);

  readonly layers = signal<MapLayer[]>([]);
  readonly activeLayerId = signal<string | null>(null);
  readonly selectedEntityId = signal<string | null>(null);

  readonly tileMeta = signal<Record<string, TileMetadata>>({});
  readonly terrains = signal<TerrainRuleSet[]>([]);
  readonly lastExport = signal<LastExportConfig | null>(null);

  /** Incremented whenever canvas pixels/cells/layers change so renderers & panels redraw. */
  readonly renderTick = signal(0);

  atlas: TilesetAtlas = new TilesetAtlas(16, 16, 8, 0);

  readonly activeLayer = computed<MapLayer | null>(() => {
    const id = this.activeLayerId();
    return this.layers().find((l) => l.id === id) ?? null;
  });

  readonly activeTileLayer = computed<TileLayer | null>(() => {
    const l = this.activeLayer();
    return l && l.type === 'tile' ? l : null;
  });

  readonly activeEntityLayer = computed<EntityLayer | null>(() => {
    const l = this.activeLayer();
    return l && l.type === 'entity' ? l : null;
  });

  readonly selectedEntity = computed<MapEntity | null>(() => {
    const entId = this.selectedEntityId();
    if (!entId) return null;
    for (const l of this.layers()) {
      if (l.type === 'entity') {
        const found = l.entities.find((e) => e.id === entId);
        if (found) return found;
      }
    }
    return null;
  });

  readonly activeTileMetadata = computed<TileMetadata>(() => {
    this.renderTick();
    const tid = this.tools.activeTileId();
    return (
      this.tileMeta()[String(tid)] ?? {
        name: `tile_${String(tid).padStart(3, '0')}`,
        tags: [],
        solid: false,
        properties: {},
      }
    );
  });

  constructor() {
    // Starts on WelcomeScreen without auto-loading any sample project.
  }

  closeProject(): void {
    this.hasActiveProject.set(false);
    this.filePath.set(null);
    this.dirty.set(false);
    this.layers.set([]);
    this.activeLayerId.set(null);
    this.selectedEntityId.set(null);
    this.tileMeta.set({});
    this.terrains.set([]);
    this.history.clear();
    this.bump();
  }

  private pushRecent(name: string, path: string): void {
    this.recentProjects.update((list) => {
      const next = [{ name, path }, ...list.filter((i) => i.path !== path)].slice(0, 8);
      saveRecentProjects(next);
      return next;
    });
  }

  removeRecent(path: string): void {
    this.recentProjects.update((list) => {
      const next = list.filter((i) => i.path !== path);
      saveRecentProjects(next);
      return next;
    });
  }

  bump(): void {
    this.renderTick.update((n) => n + 1);
  }

  private markDirty(): void {
    this.dirty.set(true);
    this.bump();
  }

  loadDemoProject(): void {
    const w = 24;
    const h = 16;
    const tw = 16;
    const th = 16;
    this.atlas = buildDemoTileset(tw, th);
    this.name.set('Bosque Antiguo (Demo)');
    this.filePath.set(null);
    this.tileWidth.set(tw);
    this.tileHeight.set(th);
    this.mapWidth.set(w);
    this.mapHeight.set(h);

    const ground = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        // Fill meadow grass base
        ground[y * w + x] = packCell(1);
        // Water pond
        if (x >= 15 && x <= 20 && y >= 9 && y <= 13) {
          ground[y * w + x] = packCell(4);
        }
        // Dirt path
        if (y === 7 && x >= 1 && x <= 22) ground[y * w + x] = packCell(3);
        if (x === 10 && y >= 2 && y <= 13) ground[y * w + x] = packCell(3);
        // Ruin floor
        if (x >= 3 && x <= 7 && y >= 2 && y <= 5) ground[y * w + x] = packCell(5);
        // Ruin stone walls
        if (
          ((y === 2 || y === 5) && x >= 3 && x <= 7 && !(x === 5 && y === 5)) ||
          ((x === 3 || x === 7) && y >= 2 && y <= 5)
        ) {
          ground[y * w + x] = packCell(2);
        }
      }
    }

    const props = new Uint32Array(w * h);
    const treeCoords = [
      [1, 1],
      [12, 2],
      [13, 3],
      [19, 2],
      [21, 3],
      [2, 11],
      [4, 12],
      [12, 12],
      [22, 13],
    ];
    for (const [tx, ty] of treeCoords) {
      props[ty * w + tx] = packCell(7);
    }
    props[4 * w + 5] = packCell(6);
    props[4 * w + 6] = packCell(6);
    props[5 * w + 4] = packCell(8);
    props[5 * w + 6] = packCell(8);

    const groundLayer: TileLayer = {
      id: 'layer_ground',
      type: 'tile',
      name: 'Terreno',
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      parallaxX: 1,
      parallaxY: 1,
      solid: false,
      cells: ground,
    };
    const propsLayer: TileLayer = {
      id: 'layer_props',
      type: 'tile',
      name: 'Objetos',
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      parallaxX: 1,
      parallaxY: 1,
      solid: false,
      cells: props,
    };
    const entityLayer: EntityLayer = {
      id: 'layer_entities',
      type: 'entity',
      name: 'Entidades',
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      entities: [
        {
          id: 'ent_spawn',
          name: 'player_spawn',
          kind: 'spawn',
          x: 10 * tw,
          y: 7 * th,
          width: tw,
          height: th,
          color: '#2dd4bf',
          properties: { facing: 'right' },
        },
        {
          id: 'ent_door',
          name: 'ruin_door',
          kind: 'trigger',
          x: 5 * tw,
          y: 5 * th,
          width: tw,
          height: th,
          color: '#f59e0b',
          properties: { target: 'dungeon_01' },
        },
      ],
    };

    this.layers.set([groundLayer, propsLayer, entityLayer]);
    this.activeLayerId.set(groundLayer.id);
    this.selectedEntityId.set(null);

    this.tileMeta.set({
      '1': { name: 'grass', tags: ['ground', 'walkable'], solid: false, properties: { friction: 0.9 } },
      '2': { name: 'stone_wall', tags: ['wall', 'ruin'], solid: true, properties: {} },
      '3': { name: 'dirt_path', tags: ['ground', 'road'], solid: false, properties: { speed: 1.1 } },
      '4': { name: 'water', tags: ['liquid'], solid: true, properties: { terrain: 'water' } },
      '5': { name: 'ruin_floor', tags: ['floor'], solid: false, properties: {} },
      '6': { name: 'amber_crate', tags: ['prop', 'breakable'], solid: true, properties: { hp: 20 } },
      '7': { name: 'pine_tree', tags: ['foliage'], solid: true, properties: {} },
      '8': { name: 'torch', tags: ['light'], solid: false, properties: { radius: 4 } },
    });

    const defaultTerrain: TerrainRuleSet = {
      id: 'terrain_path',
      name: 'Camino de Tierra',
      rules: Object.fromEntries(Array.from({ length: 16 }, (_, m) => [String(m), [3]])),
    };
    this.terrains.set([defaultTerrain]);
    this.tools.activeTerrainId.set(defaultTerrain.id);
    this.tools.selectSingleTile(1);
    this.tools.setTool('tile-placer');
    this.tools.resetTransform();
    this.history.clear();
    this.dirty.set(false);
    this.hasActiveProject.set(true);
    this.bump();
  }

  createNewProject(opts: {
    name: string;
    mapWidth: number;
    mapHeight: number;
    tileWidth: number;
    tileHeight: number;
    seedDemoTiles?: boolean;
  }): void {
    const withDemo = Boolean(opts.seedDemoTiles);
    this.name.set(opts.name.trim() || 'Nuevo Nivel');
    this.filePath.set(null);
    this.mapWidth.set(Math.max(4, Math.min(256, opts.mapWidth)));
    this.mapHeight.set(Math.max(4, Math.min(256, opts.mapHeight)));
    this.tileWidth.set(opts.tileWidth);
    this.tileHeight.set(opts.tileHeight);
    if (withDemo) {
      this.atlas = buildDemoTileset(opts.tileWidth, opts.tileHeight);
    } else {
      this.atlas = new TilesetAtlas(opts.tileWidth, opts.tileHeight, 8, 0);
    }

    const ground: TileLayer = {
      id: makeId('layer'),
      type: 'tile',
      name: 'Terreno',
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      parallaxX: 1,
      parallaxY: 1,
      solid: false,
      cells: new Uint32Array(this.mapWidth() * this.mapHeight()),
    };
    const ents: EntityLayer = {
      id: makeId('layer'),
      type: 'entity',
      name: 'Entidades',
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      entities: [],
    };
    this.layers.set([ground, ents]);
    this.activeLayerId.set(ground.id);
    this.selectedEntityId.set(null);
    this.tileMeta.set({});
    this.terrains.set([]);
    this.tools.activeTerrainId.set(null);
    this.tools.selectSingleTile(withDemo ? 1 : 0);
    this.tools.setTool(withDemo ? 'tile-placer' : 'pencil');
    this.history.clear();
    this.dirty.set(false);
    this.hasActiveProject.set(true);
    this.bump();
  }

  // ---- Cell delta commands ----
  commitCellDeltas(layerId: string, deltas: CellDelta[], label: string): void {
    const clean = deltas.filter((d) => d.before !== d.after);
    if (clean.length === 0) return;

    const apply = (vals: CellDelta[], dir: 'after' | 'before') => {
      const layer = this.layers().find((l) => l.id === layerId);
      if (!layer || layer.type !== 'tile') return;
      for (const d of vals) {
        layer.cells[d.index] = d[dir];
      }
      this.markDirty();
    };

    this.history.pushAlreadyExecuted({
      label,
      execute: () => apply(clean, 'after'),
      undo: () => apply(clean, 'before'),
    });
    this.markDirty();
  }

  paintStampAt(tx: number, ty: number, stamp: StampBrush): CellDelta[] {
    const layer = this.activeTileLayer();
    if (!layer || layer.locked) return [];
    const w = this.mapWidth();
    const h = this.mapHeight();
    const deltas: CellDelta[] = [];
    for (let sy = 0; sy < stamp.height; sy++) {
      for (let sx = 0; sx < stamp.width; sx++) {
        const mx = tx + sx;
        const my = ty + sy;
        if (mx < 0 || my < 0 || mx >= w || my >= h) continue;
        const idx = my * w + mx;
        const nextVal = stamp.cells[sy * stamp.width + sx] >>> 0;
        const prevVal = layer.cells[idx];
        if (prevVal !== nextVal) {
          layer.cells[idx] = nextVal;
          deltas.push({ index: idx, before: prevVal, after: nextVal });
        }
      }
    }
    if (deltas.length > 0) this.bump();
    return deltas;
  }

  paintAutoTileAt(tx: number, ty: number, erase: boolean): CellDelta[] {
    const layer = this.activeTileLayer();
    if (!layer || layer.locked) return [];
    const tid = this.tools.activeTerrainId();
    const terrain = this.terrains().find((t) => t.id === tid);
    if (!terrain) return [];
    const deltas = applyAutoTilePaint(
      layer.cells,
      this.mapWidth(),
      this.mapHeight(),
      tx,
      ty,
      terrain,
      erase,
    );
    for (const d of deltas) {
      layer.cells[d.index] = d.after;
    }
    if (deltas.length > 0) this.bump();
    return deltas;
  }

  // ---- Pixel editing (live synchronized instances) ----
  commitTilePixelChange(
    tileId: number,
    before: Uint8ClampedArray,
    after: Uint8ClampedArray,
    label: string,
  ): void {
    this.history.pushAlreadyExecuted({
      label,
      execute: () => {
        this.atlas.writeTilePixels(tileId, after);
        this.markDirty();
      },
      undo: () => {
        this.atlas.writeTilePixels(tileId, before);
        this.markDirty();
      },
    });
    this.markDirty();
  }

  floodFillAt(
    tx: number,
    ty: number,
    lx: number,
    ly: number,
    worldX: number,
    worldY: number,
    colorHex: string,
    acrossMap: boolean,
  ): void {
    const layer = this.activeTileLayer();
    if (!layer || layer.locked) return;
    const rgba: RGBA = hexToRgba(colorHex, 255);

    if (!acrossMap) {
      const cell = layer.cells[ty * this.mapWidth() + tx];
      const tid = getTileId(cell);
      if (tid <= 0) return;
      const before = this.atlas.readTilePixels(tid);
      if (!before) return;
      const filled = floodFillSingleTile(before, this.tileWidth(), this.tileHeight(), lx, ly, rgba);
      if (!filled.changed) return;
      this.atlas.writeTilePixels(tid, filled.pixels);
      this.commitTilePixelChange(tid, before, filled.pixels, 'Bote de pintura');
      return;
    }

    const touched = floodFillAcrossMap(
      layer.cells,
      this.mapWidth(),
      this.mapHeight(),
      this.tileWidth(),
      this.tileHeight(),
      worldX,
      worldY,
      rgba,
      (tid) => this.atlas.readTilePixels(tid),
    );
    if (touched.size === 0) return;

    const entries: Array<{ tileId: number; before: Uint8ClampedArray; after: Uint8ClampedArray }> =
      [];
    for (const [tid, after] of touched.entries()) {
      const before = this.atlas.readTilePixels(tid);
      if (!before) continue;
      entries.push({ tileId: tid, before, after });
      this.atlas.writeTilePixels(tid, after);
    }

    this.history.pushAlreadyExecuted({
      label: 'Bote expandido',
      execute: () => {
        for (const e of entries) this.atlas.writeTilePixels(e.tileId, e.after);
        this.markDirty();
      },
      undo: () => {
        for (const e of entries) this.atlas.writeTilePixels(e.tileId, e.before);
        this.markDirty();
      },
    });
    this.markDirty();
  }

  offsetTile(tileId: number, dx: number, dy: number): void {
    const before = this.atlas.readTilePixels(tileId);
    if (!before || (dx === 0 && dy === 0)) return;
    const after = offsetTileWrap(before, this.tileWidth(), this.tileHeight(), dx, dy);
    this.atlas.writeTilePixels(tileId, after);
    this.commitTilePixelChange(tileId, before, after, 'Offset Wrap');
  }

  // ---- Freehand direct canvas editing & tile extraction ----
  ensureFreehandBuffer(layer: TileLayer): Uint8ClampedArray {
    const worldW = this.mapWidth() * this.tileWidth();
    const worldH = this.mapHeight() * this.tileHeight();
    const expectedLen = worldW * worldH * 4;
    if (!layer.freehandPixels || layer.freehandPixels.length !== expectedLen) {
      layer.freehandPixels = createFreehandBuffer(worldW, worldH);
      layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
    }
    return layer.freehandPixels;
  }

  touchFreehand(layer: TileLayer): void {
    layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
    this.bump();
  }

  commitFreehandChange(
    layerId: string,
    before: Uint8ClampedArray,
    after: Uint8ClampedArray,
    label: string,
  ): void {
    const apply = (buf: Uint8ClampedArray) => {
      const layer = this.layers().find((l) => l.id === layerId);
      if (!layer || layer.type !== 'tile') return;
      layer.freehandPixels = new Uint8ClampedArray(buf);
      layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
      this.markDirty();
    };
    this.history.pushAlreadyExecuted({
      label,
      execute: () => apply(after),
      undo: () => apply(before),
    });
    this.markDirty();
  }

  floodFillFreehandAt(
    _tx: number,
    _ty: number,
    worldX: number,
    worldY: number,
    colorHex: string,
    acrossUnmapped: boolean,
  ): void {
    const layer = this.activeTileLayer();
    if (!layer || layer.locked) return;
    const buf = this.ensureFreehandBuffer(layer);
    const before = new Uint8ClampedArray(buf);
    const changed = floodFillFreehand(
      buf,
      this.mapWidth() * this.tileWidth(),
      this.mapHeight() * this.tileHeight(),
      layer.cells,
      this.mapWidth(),
      this.tileWidth(),
      this.tileHeight(),
      worldX,
      worldY,
      hexToRgba(colorHex, 255),
      acrossUnmapped,
    );
    if (!changed) return;
    this.touchFreehand(layer);
    this.commitFreehandChange(
      layer.id,
      before,
      new Uint8ClampedArray(buf),
      acrossUnmapped ? 'Bote libre expandido' : 'Bote libre en celda',
    );
  }

  /**
   * Extracts non-empty unmapped freehand cells inside [minTx..maxTx, minTy..maxTy]
   * into the Tileset collection (exact deduplication against existing tiles)
   * and maps those cells to their tile IDs.
   */
  extractCellsToTileset(minTx: number, minTy: number, maxTx: number, maxTy: number): number {
    const layer = this.activeTileLayer();
    if (!layer || layer.locked) return 0;

    const mapW = this.mapWidth();
    const mapH = this.mapHeight();
    const tw = this.tileWidth();
    const th = this.tileHeight();
    const worldW = mapW * tw;

    const x0 = Math.max(0, Math.min(minTx, maxTx));
    const y0 = Math.max(0, Math.min(minTy, maxTy));
    const x1 = Math.min(mapW - 1, Math.max(minTx, maxTx));
    const y1 = Math.min(mapH - 1, Math.max(minTy, maxTy));

    const buf = layer.freehandPixels;
    if (!buf) {
      if (x0 === x1 && y0 === y1) {
        const existing = getTileId(layer.cells[y0 * mapW + x0]);
        if (existing > 0) {
          this.tools.selectSingleTile(existing);
          this.layout.toast(`Esta celda ya pertenece al Tile #${existing}`, 'info');
        } else {
          this.layout.toast('No hay píxeles dibujados en esta celda para extraer', 'info');
        }
      } else {
        this.layout.toast('No hay píxeles libres dibujados en la selección', 'info');
      }
      return 0;
    }

    const prevAtlas = this.atlas.cloneState();
    const prevCells = new Uint32Array(layer.cells);
    const prevFreehand = new Uint8ClampedArray(buf);

    let extractedCells = 0;
    let newTilesAdded = 0;
    let lastTileId = 0;

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const idx = ty * mapW + tx;
        if (layer.cells[idx] !== 0) continue;
        const ox = tx * tw;
        const oy = ty * th;
        if (!hasNonEmptyRect(buf, worldW, ox, oy, tw, th)) continue;

        const block = extractFreehandRect(buf, worldW, ox, oy, tw, th);
        let matchedId = 0;
        for (let tid = 1; tid <= this.atlas.tileCount; tid++) {
          const existing = this.atlas.readTilePixels(tid);
          if (existing && buffersEqual(existing, block)) {
            matchedId = tid;
            break;
          }
        }
        if (matchedId === 0) {
          matchedId = this.atlas.addTile(block);
          newTilesAdded++;
        }
        layer.cells[idx] = packCell(matchedId);
        clearFreehandRect(buf, worldW, ox, oy, tw, th);
        lastTileId = matchedId;
        extractedCells++;
      }
    }

    if (extractedCells === 0) {
      if (x0 === x1 && y0 === y1) {
        const existing = getTileId(layer.cells[y0 * mapW + x0]);
        if (existing > 0) {
          this.tools.selectSingleTile(existing);
          this.layout.toast(`Esta celda ya pertenece al Tile #${existing}`, 'info');
          return 0;
        }
      }
      this.layout.toast('No hay píxeles libres dibujados en la selección', 'info');
      return 0;
    }

    const nextAtlas = this.atlas.cloneState();
    const nextCells = new Uint32Array(layer.cells);
    const nextFreehand = new Uint8ClampedArray(buf);

    layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
    this.tools.selectSingleTile(lastTileId);

    this.history.pushAlreadyExecuted({
      label: extractedCells === 1 ? 'Extraer tile' : 'Extraer tiles',
      execute: () => {
        this.atlas.restoreState(nextAtlas);
        layer.cells = new Uint32Array(nextCells);
        layer.freehandPixels = new Uint8ClampedArray(nextFreehand);
        layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
        this.markDirty();
      },
      undo: () => {
        this.atlas.restoreState(prevAtlas);
        layer.cells = new Uint32Array(prevCells);
        layer.freehandPixels = new Uint8ClampedArray(prevFreehand);
        layer.freehandVersion = (layer.freehandVersion ?? 0) + 1;
        this.markDirty();
      },
    });

    if (extractedCells === 1) {
      const msg =
        newTilesAdded === 1
          ? `Tile #${lastTileId} extraído a la colección`
          : `Celda vinculada al Tile #${lastTileId} existente`;
      this.layout.toast(msg, 'success');
    } else {
      this.layout.toast(
        `Extraídas ${extractedCells} celdas (${newTilesAdded} tiles nuevos)`,
        'success',
      );
    }
    this.markDirty();
    return extractedCells;
  }

  extractAllFreehandTiles(): number {
    return this.extractCellsToTileset(0, 0, this.mapWidth() - 1, this.mapHeight() - 1);
  }

  // ---- Tileset management ----
  addEmptyTile(): number {
    const prev = this.atlas.cloneState();
    const newId = this.atlas.addTile();
    const next = this.atlas.cloneState();
    this.tools.selectSingleTile(newId);
    this.history.pushAlreadyExecuted({
      label: 'Nuevo tile',
      execute: () => {
        this.atlas.restoreState(next);
        this.markDirty();
      },
      undo: () => {
        this.atlas.restoreState(prev);
        this.markDirty();
      },
    });
    this.markDirty();
    return newId;
  }

  unmapCloneTile(sourceTileId: number, mapCellIndex?: number): number {
    if (sourceTileId <= 0 || sourceTileId > this.atlas.tileCount) return 0;
    const prevAtlas = this.atlas.cloneState();
    const newId = this.atlas.cloneTile(sourceTileId);
    const nextAtlas = this.atlas.cloneState();

    const layer = this.activeTileLayer();
    let prevCell = 0;
    let nextCell = 0;
    if (layer && mapCellIndex !== undefined && !layer.locked) {
      prevCell = layer.cells[mapCellIndex];
      const u = getTileId(prevCell);
      if (u === sourceTileId) {
        // Keep placement flags, swap tileId
        nextCell = ((prevCell & ~0x0fff_ffff) | newId) >>> 0;
        layer.cells[mapCellIndex] = nextCell;
      }
    }

    this.tools.selectSingleTile(newId);
    this.history.pushAlreadyExecuted({
      label: 'Clonar / desvincular tile',
      execute: () => {
        this.atlas.restoreState(nextAtlas);
        if (layer && mapCellIndex !== undefined && nextCell) layer.cells[mapCellIndex] = nextCell;
        this.markDirty();
      },
      undo: () => {
        this.atlas.restoreState(prevAtlas);
        if (layer && mapCellIndex !== undefined && nextCell) layer.cells[mapCellIndex] = prevCell;
        this.markDirty();
      },
    });
    this.layout.toast(`Tile #${sourceTileId} clonado → #${newId}`, 'info');
    this.markDirty();
    return newId;
  }

  removeUnusedTiles(): void {
    const used = new Set<number>();
    for (const l of this.layers()) {
      if (l.type !== 'tile') continue;
      for (let i = 0; i < l.cells.length; i++) {
        const tid = getTileId(l.cells[i]);
        if (tid > 0) used.add(tid);
      }
    }
    if (used.size === 0 || used.size === this.atlas.tileCount) {
      this.layout.toast('No hay tiles sin usar para limpiar', 'info');
      return;
    }

    const oldToNew = new Map<number, number>();
    const newAtlas = new TilesetAtlas(this.tileWidth(), this.tileHeight(), this.atlas.columns, 0);
    for (let tid = 1; tid <= this.atlas.tileCount; tid++) {
      if (!used.has(tid)) continue;
      const px = this.atlas.readTilePixels(tid);
      if (!px) continue;
      oldToNew.set(tid, newAtlas.addTile(px));
    }

    const removed = this.atlas.tileCount - newAtlas.tileCount;
    const prevAtlas = this.atlas.cloneState();
    const prevLayerCells = this.layers()
      .filter((l): l is TileLayer => l.type === 'tile')
      .map((l) => ({ id: l.id, cells: new Uint32Array(l.cells) }));

    this.atlas = newAtlas;
    const nextMeta: Record<string, TileMetadata> = {};
    for (const [oldId, newId] of oldToNew.entries()) {
      if (this.tileMeta()[String(oldId)]) nextMeta[String(newId)] = this.tileMeta()[String(oldId)];
    }
    this.tileMeta.set(nextMeta);
    for (const l of this.layers()) {
      if (l.type !== 'tile') continue;
      for (let i = 0; i < l.cells.length; i++) {
        const c = l.cells[i];
        const tid = getTileId(c);
        if (tid > 0) {
          const nid = oldToNew.get(tid) ?? 0;
          l.cells[i] = nid > 0 ? ((c & ~0x0fff_ffff) | nid) >>> 0 : 0;
        }
      }
    }
    const nextLayerCells = this.layers()
      .filter((l): l is TileLayer => l.type === 'tile')
      .map((l) => ({ id: l.id, cells: new Uint32Array(l.cells) }));
    const nextAtlasSnap = this.atlas.cloneState();

    if (this.tools.activeTileId() > this.atlas.tileCount) {
      this.tools.selectSingleTile(Math.max(1, this.atlas.tileCount));
    }

    this.history.pushAlreadyExecuted({
      label: 'Limpiar tiles sin uso',
      execute: () => {
        this.atlas.restoreState(nextAtlasSnap);
        for (const item of nextLayerCells) {
          const l = this.layers().find((x) => x.id === item.id);
          if (l && l.type === 'tile') l.cells = new Uint32Array(item.cells);
        }
        this.markDirty();
      },
      undo: () => {
        this.atlas.restoreState(prevAtlas);
        for (const item of prevLayerCells) {
          const l = this.layers().find((x) => x.id === item.id);
          if (l && l.type === 'tile') l.cells = new Uint32Array(item.cells);
        }
        this.markDirty();
      },
    });
    this.layout.toast(`Eliminados ${removed} tiles sin usar`, 'success');
    this.markDirty();
  }

  updateTileMetadata(tileId: number, patch: Partial<TileMetadata>): void {
    this.tileMeta.update((map) => {
      const key = String(tileId);
      const current: TileMetadata = map[key] ?? {
        name: `tile_${String(tileId).padStart(3, '0')}`,
        tags: [],
        solid: false,
        properties: {},
      };
      return { ...map, [key]: { ...current, ...patch } };
    });
    this.markDirty();
  }

  // ---- Layer management ----
  addTileLayer(name?: string): void {
    const idx = this.layers().filter((l) => l.type === 'tile').length + 1;
    const layer: TileLayer = {
      id: makeId('layer'),
      type: 'tile',
      name: name ?? `Capa ${idx}`,
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      parallaxX: 1,
      parallaxY: 1,
      solid: false,
      cells: new Uint32Array(this.mapWidth() * this.mapHeight()),
    };
    this.layers.update((list) => [...list, layer]);
    this.activeLayerId.set(layer.id);
    this.markDirty();
  }

  addEntityLayer(name?: string): void {
    const idx = this.layers().filter((l) => l.type === 'entity').length + 1;
    const layer: EntityLayer = {
      id: makeId('entlayer'),
      type: 'entity',
      name: name ?? `Entidades ${idx}`,
      visible: true,
      locked: false,
      opacity: 1,
      solo: false,
      entities: [],
    };
    this.layers.update((list) => [...list, layer]);
    this.activeLayerId.set(layer.id);
    this.markDirty();
  }

  deleteLayer(layerId: string): void {
    if (this.layers().length <= 1) return;
    this.layers.update((list) => list.filter((l) => l.id !== layerId));
    if (this.activeLayerId() === layerId) {
      this.activeLayerId.set(this.layers()[0]?.id ?? null);
    }
    this.markDirty();
  }

  moveLayer(layerId: string, direction: -1 | 1): void {
    this.layers.update((list) => {
      const idx = list.findIndex((l) => l.id === layerId);
      const target = idx + direction;
      if (idx < 0 || target < 0 || target >= list.length) return list;
      const copy = [...list];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    this.markDirty();
  }

  updateLayer(
    layerId: string,
    patch: Partial<Omit<TileLayer, 'type'> & Omit<EntityLayer, 'type'>>,
  ): void {
    this.layers.update((list) =>
      list.map((l) => (l.id === layerId ? ({ ...l, ...patch } as MapLayer) : l)),
    );
    this.markDirty();
  }

  /** Projects non-empty cells of active tile layer onto the tile layer directly beneath it. */
  applyToNextLayerDown(): void {
    const list = this.layers();
    const activeIdx = list.findIndex((l) => l.id === this.activeLayerId());
    if (activeIdx <= 0) {
      this.layout.toast('No hay una capa inferior de tiles para proyectar', 'info');
      return;
    }
    const src = list[activeIdx];
    if (src.type !== 'tile') return;
    let dstIdx = -1;
    for (let i = activeIdx - 1; i >= 0; i--) {
      if (list[i].type === 'tile') {
        dstIdx = i;
        break;
      }
    }
    if (dstIdx < 0) {
      this.layout.toast('No hay una capa inferior de tiles para proyectar', 'info');
      return;
    }
    const dst = list[dstIdx] as TileLayer;
    if (dst.locked) {
      this.layout.toast('La capa inferior está bloqueada', 'error');
      return;
    }

    const prevAtlas = this.atlas.cloneState();
    const prevDstCells = new Uint32Array(dst.cells);
    const prevSrcCells = new Uint32Array(src.cells);
    const pairCache = new Map<string, number>();

    for (let i = 0; i < src.cells.length; i++) {
      const sc = src.cells[i];
      if (sc === 0) continue;
      const dc = dst.cells[i];
      if (dc === 0) {
        dst.cells[i] = sc;
        src.cells[i] = 0;
        continue;
      }
      const key = `${dc}:${sc}`;
      let mergedId = pairCache.get(key);
      if (mergedId === undefined) {
        const dstPx = this.atlas.readTilePixels(getTileId(dc));
        const srcPx = this.atlas.readTilePixels(getTileId(sc));
        if (!dstPx || !srcPx) continue;
        const merged = compositeTileOntoTile(
          dstPx,
          dc,
          srcPx,
          sc,
          this.tileWidth(),
          this.tileHeight(),
          src.opacity,
        );
        mergedId = this.atlas.addTile(merged);
        pairCache.set(key, mergedId);
      }
      dst.cells[i] = packCell(mergedId);
      src.cells[i] = 0;
    }

    const nextAtlas = this.atlas.cloneState();
    const nextDstCells = new Uint32Array(dst.cells);
    const nextSrcCells = new Uint32Array(src.cells);

    this.history.pushAlreadyExecuted({
      label: 'Proyectar a capa inferior',
      execute: () => {
        this.atlas.restoreState(nextAtlas);
        dst.cells = new Uint32Array(nextDstCells);
        src.cells = new Uint32Array(nextSrcCells);
        this.markDirty();
      },
      undo: () => {
        this.atlas.restoreState(prevAtlas);
        dst.cells = new Uint32Array(prevDstCells);
        src.cells = new Uint32Array(prevSrcCells);
        this.markDirty();
      },
    });
    this.layout.toast(`Proyectado "${src.name}" sobre "${dst.name}"`, 'success');
    this.markDirty();
  }

  // ---- Entities ----
  addEntity(layerId: string, ent: MapEntity): void {
    this.layers.update((list) =>
      list.map((l) =>
        l.id === layerId && l.type === 'entity' ? { ...l, entities: [...l.entities, ent] } : l,
      ),
    );
    this.selectedEntityId.set(ent.id);
    this.markDirty();
  }

  updateEntity(entityId: string, patch: Partial<MapEntity>): void {
    this.layers.update((list) =>
      list.map((l) =>
        l.type !== 'entity'
          ? l
          : {
              ...l,
              entities: l.entities.map((e) => (e.id === entityId ? { ...e, ...patch } : e)),
            },
      ),
    );
    this.markDirty();
  }

  deleteEntity(entityId: string): void {
    this.layers.update((list) =>
      list.map((l) =>
        l.type !== 'entity' ? l : { ...l, entities: l.entities.filter((e) => e.id !== entityId) },
      ),
    );
    if (this.selectedEntityId() === entityId) this.selectedEntityId.set(null);
    this.markDirty();
  }

  // ---- Auto-tiling rules ----
  addTerrain(name: string): string {
    const id = makeId('terrain');
    const tid = this.tools.activeTileId();
    const t: TerrainRuleSet = {
      id,
      name: name.trim() || 'Nuevo Terreno',
      rules: { '15': tid > 0 ? [tid] : [] },
    };
    this.terrains.update((list) => [...list, t]);
    this.tools.activeTerrainId.set(id);
    this.markDirty();
    return id;
  }

  deleteTerrain(terrainId: string): void {
    this.terrains.update((list) => list.filter((t) => t.id !== terrainId));
    if (this.tools.activeTerrainId() === terrainId) {
      this.tools.activeTerrainId.set(this.terrains()[0]?.id ?? null);
    }
    this.markDirty();
  }

  setTerrainRuleMask(terrainId: string, mask: number, tileIds: number[]): void {
    this.terrains.update((list) =>
      list.map((t) =>
        t.id === terrainId
          ? {
              ...t,
              rules: {
                ...t.rules,
                [String(mask)]: tileIds.filter((id) => id > 0),
              },
            }
          : t,
      ),
    );
    this.markDirty();
  }

  fillAllTerrainMasks(terrainId: string, tileId: number): void {
    if (tileId <= 0) return;
    const rules: Record<string, number[]> = {};
    for (let m = 0; m < 16; m++) rules[String(m)] = [tileId];
    this.terrains.update((list) =>
      list.map((t) => (t.id === terrainId ? { ...t, rules } : t)),
    );
    this.markDirty();
  }

  // ---- Persistence & IO ----
  buildManifest(): ProjectManifest {
    const serializedLayers: SerializedLayer[] = this.layers().map((l) =>
      l.type === 'tile'
        ? {
            type: 'tile',
            id: l.id,
            name: l.name,
            visible: l.visible,
            locked: l.locked,
            opacity: l.opacity,
            solo: l.solo,
            parallaxX: l.parallaxX,
            parallaxY: l.parallaxY,
            solid: l.solid,
            cells: Array.from(l.cells),
            freehandPngBase64: hasAnyNonEmptyPixel(l.freehandPixels)
              ? encodeBufferToPngBase64(
                  l.freehandPixels!,
                  this.mapWidth() * this.tileWidth(),
                  this.mapHeight() * this.tileHeight(),
                )
              : null,
          }
        : {
            type: 'entity',
            id: l.id,
            name: l.name,
            visible: l.visible,
            locked: l.locked,
            opacity: l.opacity,
            solo: l.solo,
            entities: l.entities,
          },
    );

    return {
      schemaVersion: 1,
      name: this.name(),
      tileWidth: this.tileWidth(),
      tileHeight: this.tileHeight(),
      mapWidth: this.mapWidth(),
      mapHeight: this.mapHeight(),
      tilesetColumns: this.atlas.columns,
      tileCount: this.atlas.tileCount,
      layers: serializedLayers,
      tileMeta: this.tileMeta(),
      terrains: this.terrains(),
      palette: this.tools.palette(),
      lastExport: this.lastExport(),
    };
  }

  async saveProject(saveAs = false): Promise<boolean> {
    if (!this.ipc.isTauri) {
      // Browser fallback: download JSON manifest
      const manifest = this.buildManifest();
      this.ipc.downloadBrowserFile(
        `${this.slugify(this.name())}.lozet.json`,
        JSON.stringify(manifest, null, 2),
        'application/json',
      );
      this.dirty.set(false);
      this.layout.toast('Descargado manifiesto JSON (usa Tauri para .tmap ZIP)', 'info');
      return true;
    }

    let path = saveAs ? null : this.filePath();
    if (!path) {
      path = await this.ipc.pickSaveTmapPath(`${this.slugify(this.name())}.tmap`);
      if (!path) return false;
    }
    try {
      await this.ipc.saveTmapProject(path, this.buildManifest(), this.atlas.toPngBase64());
      this.filePath.set(path);
      this.dirty.set(false);
      this.pushRecent(this.name(), path);
      this.layout.toast('Proyecto guardado', 'success');
      return true;
    } catch (e) {
      this.layout.toast(String(e), 'error');
      return false;
    }
  }

  async openProject(): Promise<void> {
    if (!this.ipc.isTauri) {
      this.layout.toast('Abrir .tmap requiere ejecutar la app de escritorio Tauri', 'info');
      return;
    }
    const path = await this.ipc.pickOpenTmapPath();
    if (!path) return;
    await this.openProjectByPath(path);
  }

  async openProjectByPath(path: string): Promise<void> {
    if (!this.ipc.isTauri) {
      this.layout.toast('Abrir .tmap requiere ejecutar la app de escritorio Tauri', 'info');
      return;
    }
    try {
      const loaded = await this.ipc.loadTmapProject(path);
      const m = loaded.manifest;
      this.atlas = await TilesetAtlas.fromPngBase64(
        loaded.tilesetPngBase64,
        m.tileWidth,
        m.tileHeight,
        m.tilesetColumns,
        m.tileCount,
      );
      this.name.set(m.name);
      this.filePath.set(path);
      this.tileWidth.set(m.tileWidth);
      this.tileHeight.set(m.tileHeight);
      this.mapWidth.set(m.mapWidth);
      this.mapHeight.set(m.mapHeight);
      const restoredLayers: MapLayer[] = await Promise.all(
        m.layers.map(async (l) => {
          if (l.type !== 'tile') {
            return { ...l, entities: [...l.entities] };
          }
          let freehandPixels: Uint8ClampedArray | null = null;
          if (l.freehandPngBase64) {
            freehandPixels = await decodePngBase64ToBuffer(
              l.freehandPngBase64,
              m.mapWidth * m.tileWidth,
              m.mapHeight * m.tileHeight,
            );
          }
          return {
            ...l,
            cells: new Uint32Array(l.cells),
            freehandPixels,
            freehandVersion: freehandPixels ? 1 : 0,
          };
        }),
      );
      this.layers.set(restoredLayers);
      this.activeLayerId.set(this.layers()[0]?.id ?? null);
      this.tileMeta.set(m.tileMeta ?? {});
      this.terrains.set(m.terrains ?? []);
      if (m.palette?.length) this.tools.palette.set(m.palette);
      this.lastExport.set(m.lastExport ?? null);
      this.tools.selectSingleTile(m.tileCount > 0 ? 1 : 0);
      this.tools.setTool(m.tileCount > 0 ? 'tile-placer' : 'pencil');
      this.history.clear();
      this.dirty.set(false);
      this.hasActiveProject.set(true);
      this.pushRecent(m.name, path);
      this.bump();
      this.layout.toast(`Abierto: ${m.name}`, 'success');
    } catch (e) {
      this.layout.toast(String(e), 'error');
    }
  }

  async importAndDeduplicateFromRust(request: ImportRequest): Promise<ImportStats | null> {
    try {
      const res = await this.ipc.importAndDeduplicate(request);
      this.atlas = await TilesetAtlas.fromPngBase64(
        res.tilesetPngBase64,
        request.tileWidth,
        request.tileHeight,
        res.columns,
        res.tileCount,
      );
      this.tileWidth.set(request.tileWidth);
      this.tileHeight.set(request.tileHeight);
      this.mapWidth.set(res.mapWidth);
      this.mapHeight.set(res.mapHeight);

      const importedLayer: TileLayer = {
        id: makeId('layer'),
        type: 'tile',
        name: 'Importado',
        visible: true,
        locked: false,
        opacity: 1,
        solo: false,
        parallaxX: 1,
        parallaxY: 1,
        solid: false,
        cells: new Uint32Array(res.cells),
      };
      this.layers.set([importedLayer]);
      this.activeLayerId.set(importedLayer.id);
      this.tileMeta.set({});
      this.tools.selectSingleTile(1);
      this.history.clear();
      this.hasActiveProject.set(true);
      this.markDirty();
      this.layout.toast(
        `Importados ${res.stats.uniqueTiles} tiles únicos (−${res.stats.exactDuplicatesRemoved} exactos, −${res.stats.transformMatches} D4)`,
        'success',
      );
      return res.stats;
    } catch (e) {
      this.layout.toast(String(e), 'error');
      return null;
    }
  }

  async exportTo(directory: string, baseName: string, format: ExportFormat): Promise<boolean> {
    const cleanBase = this.slugify(baseName || this.name());
    if (!this.ipc.isTauri) {
      const manifest = this.buildManifest();
      this.ipc.downloadBrowserFile(
        `${cleanBase}.${format === 'tiledTmj' ? 'tmj' : 'json'}`,
        JSON.stringify(manifest, null, 2),
        'application/json',
      );
      this.lastExport.set({ directory, baseName: cleanBase, format });
      this.layout.toast(`Exportado ${cleanBase} (modo navegador)`, 'success');
      return true;
    }
    try {
      const res = await this.ipc.exportProject({
        directory,
        baseName: cleanBase,
        format,
        manifest: this.buildManifest(),
        tilesetPngBase64: this.atlas.toPngBase64(),
      });
      this.lastExport.set({ directory, baseName: cleanBase, format });
      this.layout.toast(`Exportados ${res.writtenFiles.length} archivos en ${cleanBase}`, 'success');
      return true;
    } catch (e) {
      this.layout.toast(String(e), 'error');
      return false;
    }
  }

  async repeatLastExport(): Promise<void> {
    const cfg = this.lastExport();
    if (!cfg) {
      this.layout.openModal('export');
      this.layout.toast('Configura primero una exportación', 'info');
      return;
    }
    await this.exportTo(cfg.directory, cfg.baseName, cfg.format);
  }

  private slugify(s: string): string {
    return (
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'nivel'
    );
  }
}
