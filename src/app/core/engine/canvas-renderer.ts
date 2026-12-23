import type { MapEntity, MapLayer, StampBrush, TileMetadata, ToolId } from '../../shared/models';
import { getTileId, unpackCell } from './bit-packing';
import { worldToScreen, type CameraState } from './camera';
import type { TilesetAtlas } from './tileset-atlas';

export interface RenderOptions {
  camera: CameraState;
  mapWidth: number;
  mapHeight: number;
  atlas: TilesetAtlas;
  layers: MapLayer[];
  activeLayerId: string | null;
  tileMeta: Record<string, TileMetadata>;
  showGrid: boolean;
  showPixelGrid: boolean;
  showCollisions: boolean;
  highlightInstances: boolean;
  activeTileId: number;
  activeTool: ToolId;
  activeStamp: StampBrush | null;
  brushFlipH: boolean;
  brushFlipV: boolean;
  brushRotation: 0 | 1 | 2 | 3;
  hoverTile: { tx: number; ty: number; px: number; py: number } | null;
  selectedEntityId: string | null;
  shapePreview: Array<{ wx: number; wy: number }> | null;
  extractRect?: { minTx: number; minTy: number; maxTx: number; maxTy: number } | null;
  previewColor: string;
}

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private rafId: number | null = null;
  private dirty = true;
  private getOptions: (() => RenderOptions) | null = null;
  private freehandCache = new Map<
    string,
    { version: number; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }
  >();

  attach(canvas: HTMLCanvasElement, getOptions: () => RenderOptions): void {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getOptions = getOptions;
    this.dirty = true;
    this.startLoop();
  }

  detach(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas = null;
    this.ctx = null;
    this.getOptions = null;
  }

  markDirty(): void {
    this.dirty = true;
  }

  private startLoop(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    const tick = () => {
      if (this.dirty && this.canvas && this.ctx && this.getOptions) {
        this.dirty = false;
        this.render(this.getOptions());
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  renderNow(): void {
    if (this.canvas && this.ctx && this.getOptions) {
      this.dirty = false;
      this.render(this.getOptions());
    }
  }

  private render(opts: RenderOptions): void {
    const canvas = this.canvas!;
    const ctx = this.ctx!;
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewW = canvas.clientWidth;
    const viewH = canvas.clientHeight;
    if (viewW === 0 || viewH === 0) return;

    const targetW = Math.round(viewW * dpr);
    const targetH = Math.round(viewH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // Background obsidian void
    ctx.fillStyle = '#090c12';
    ctx.fillRect(0, 0, viewW, viewH);

    const { camera: cam, atlas, mapWidth, mapHeight } = opts;
    const tw = atlas.tileWidth;
    const th = atlas.tileHeight;
    const worldW = mapWidth * tw;
    const worldH = mapHeight * th;

    // Map bounds & transparency checkerboard
    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.zoom, cam.zoom);

    ctx.fillStyle = '#151924';
    ctx.fillRect(0, 0, worldW, worldH);
    ctx.fillStyle = '#1b202e';
    const checkerSize = Math.max(4, tw / 2);
    for (let y = 0; y < worldH; y += checkerSize) {
      for (let x = 0; x < worldW; x += checkerSize) {
        if ((Math.floor(x / checkerSize) + Math.floor(y / checkerSize)) % 2 === 0) {
          ctx.fillRect(x, y, Math.min(checkerSize, worldW - x), Math.min(checkerSize, worldH - y));
        }
      }
    }

    // Visible tile bounds culling
    const minTx = Math.max(0, Math.floor(-cam.x / cam.zoom / tw));
    const minTy = Math.max(0, Math.floor(-cam.y / cam.zoom / th));
    const maxTx = Math.min(mapWidth - 1, Math.ceil((viewW - cam.x) / cam.zoom / tw));
    const maxTy = Math.min(mapHeight - 1, Math.ceil((viewH - cam.y) / cam.zoom / th));

    const hasSolo = opts.layers.some((l) => l.solo);

    // Draw layers bottom -> top
    for (const layer of opts.layers) {
      const shown = hasSolo ? layer.solo : layer.visible;
      if (!shown || layer.opacity <= 0) continue;

      ctx.save();
      ctx.globalAlpha = layer.opacity;
      if (layer.type === 'tile') {
        if (atlas.canvas) {
          this.drawTileLayer(ctx, layer.cells, mapWidth, atlas, minTx, minTy, maxTx, maxTy);
        }
        if (layer.freehandPixels) {
          this.drawFreehandLayer(
            ctx,
            layer.id,
            layer.freehandPixels,
            layer.freehandVersion ?? 0,
            worldW,
            worldH,
          );
        }
      } else if (layer.type === 'entity') {
        this.drawEntityLayer(ctx, layer.entities, opts.selectedEntityId, cam.zoom);
      }
      ctx.restore();
    }

    // Collision overlay
    if (opts.showCollisions) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.32)';
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
      ctx.lineWidth = Math.max(0.5 / cam.zoom, 0.5);
      for (const layer of opts.layers) {
        const shown = hasSolo ? layer.solo : layer.visible;
        if (!shown || layer.type !== 'tile') continue;
        for (let ty = minTy; ty <= maxTy; ty++) {
          for (let tx = minTx; tx <= maxTx; tx++) {
            const tid = getTileId(layer.cells[ty * mapWidth + tx]);
            if (tid <= 0) continue;
            const meta = opts.tileMeta[String(tid)];
            if (layer.solid || meta?.solid) {
              ctx.fillRect(tx * tw, ty * th, tw, th);
              ctx.strokeRect(tx * tw, ty * th, tw, th);
            }
          }
        }
      }
    }

    // Highlight all instances of active tile (Pyxel Edit feedback)
    if (opts.highlightInstances && opts.activeTileId > 0) {
      const activeLayer = opts.layers.find((l) => l.id === opts.activeLayerId);
      if (activeLayer && activeLayer.type === 'tile') {
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.85)';
        ctx.lineWidth = 1.5 / cam.zoom;
        for (let ty = minTy; ty <= maxTy; ty++) {
          for (let tx = minTx; tx <= maxTx; tx++) {
            if (getTileId(activeLayer.cells[ty * mapWidth + tx]) === opts.activeTileId) {
              ctx.strokeRect(tx * tw + 0.5 / cam.zoom, ty * th + 0.5 / cam.zoom, tw - 1 / cam.zoom, th - 1 / cam.zoom);
            }
          }
        }
      }
    }

    // Pixel-art shape preview (line / rect)
    if (opts.shapePreview && opts.shapePreview.length > 0) {
      ctx.fillStyle = opts.previewColor;
      ctx.globalAlpha = 0.72;
      for (const pt of opts.shapePreview) {
        ctx.fillRect(pt.wx, pt.wy, 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // Extract-tile selection rectangle preview
    if (opts.extractRect) {
      const r = opts.extractRect;
      const rx = r.minTx * tw;
      const ry = r.minTy * th;
      const rw = (r.maxTx - r.minTx + 1) * tw;
      const rh = (r.maxTy - r.minTy + 1) * th;
      ctx.save();
      ctx.fillStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = '#2dd4bf';
      ctx.lineWidth = 1.75 / cam.zoom;
      ctx.setLineDash([4 / cam.zoom, 2 / cam.zoom]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // Hover preview / ghost
    if (opts.hoverTile) {
      const { tx, ty, px, py } = opts.hoverTile;
      if (tx >= 0 && ty >= 0 && tx < mapWidth && ty < mapHeight) {
        if (opts.activeTool === 'tile-placer' && opts.activeTileId > 0 && atlas.canvas) {
          ctx.save();
          ctx.globalAlpha = 0.65;
          this.drawTransformedTile(
            ctx,
            atlas,
            opts.activeTileId,
            tx * tw,
            ty * th,
            opts.brushFlipH,
            opts.brushFlipV,
            opts.brushRotation,
          );
          ctx.restore();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.strokeRect(tx * tw, ty * th, tw, th);
        } else if (opts.activeTool === 'stamp' && opts.activeStamp && atlas.canvas) {
          const st = opts.activeStamp;
          ctx.save();
          ctx.globalAlpha = 0.65;
          for (let sy = 0; sy < st.height; sy++) {
            for (let sx = 0; sx < st.width; sx++) {
              const u = unpackCell(st.cells[sy * st.width + sx]);
              if (u.tileId <= 0) continue;
              if (tx + sx >= mapWidth || ty + sy >= mapHeight) continue;
              this.drawTransformedTile(
                ctx,
                atlas,
                u.tileId,
                (tx + sx) * tw,
                (ty + sy) * th,
                u.flipH,
                u.flipV,
                u.rotation,
              );
            }
          }
          ctx.restore();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.strokeRect(tx * tw, ty * th, st.width * tw, st.height * th);
        } else if (
          opts.activeTool === 'pencil' ||
          opts.activeTool === 'eraser' ||
          opts.activeTool === 'line' ||
          opts.activeTool === 'rect' ||
          opts.activeTool === 'bucket' ||
          opts.activeTool === 'eyedropper'
        ) {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 1 / cam.zoom;
          ctx.strokeRect(tx * tw + px, ty * th + py, 1, 1);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.strokeRect(tx * tw, ty * th, tw, th);
        } else if (opts.activeTool === 'extract-tile') {
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.9)';
          ctx.fillStyle = 'rgba(45, 212, 191, 0.12)';
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.fillRect(tx * tw, ty * th, tw, th);
          ctx.strokeRect(tx * tw, ty * th, tw, th);
        } else {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 1.5 / cam.zoom;
          ctx.strokeRect(tx * tw, ty * th, tw, th);
        }
      }
    }

    ctx.restore();

    // Crisp screen-space tile grid
    if (opts.showGrid) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let tx = minTx; tx <= maxTx + 1; tx++) {
        const sx = Math.round(worldToScreen(cam, tx * tw, 0).x) + 0.5;
        const y0 = Math.max(0, worldToScreen(cam, 0, 0).y);
        const y1 = Math.min(viewH, worldToScreen(cam, 0, worldH).y);
        ctx.moveTo(sx, y0);
        ctx.lineTo(sx, y1);
      }
      for (let ty = minTy; ty <= maxTy + 1; ty++) {
        const sy = Math.round(worldToScreen(cam, 0, ty * th).y) + 0.5;
        const x0 = Math.max(0, worldToScreen(cam, 0, 0).x);
        const x1 = Math.min(viewW, worldToScreen(cam, worldW, 0).x);
        ctx.moveTo(x0, sy);
        ctx.lineTo(x1, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Crisp pixel grid at high zoom
    if (opts.showPixelGrid && cam.zoom >= 6) {
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      const startWx = Math.max(0, minTx * tw);
      const endWx = Math.min(worldW, (maxTx + 1) * tw);
      const startWy = Math.max(0, minTy * th);
      const endWy = Math.min(worldH, (maxTy + 1) * th);
      const y0 = Math.max(0, worldToScreen(cam, 0, startWy).y);
      const y1 = Math.min(viewH, worldToScreen(cam, 0, endWy).y);
      const x0 = Math.max(0, worldToScreen(cam, startWx, 0).x);
      const x1 = Math.min(viewW, worldToScreen(cam, endWx, 0).x);
      for (let x = startWx; x <= endWx; x++) {
        const sx = Math.round(worldToScreen(cam, x, 0).x) + 0.5;
        ctx.moveTo(sx, y0);
        ctx.lineTo(sx, y1);
      }
      for (let y = startWy; y <= endWy; y++) {
        const sy = Math.round(worldToScreen(cam, 0, y).y) + 0.5;
        ctx.moveTo(x0, sy);
        ctx.lineTo(x1, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Outer map border
    const tl = worldToScreen(cam, 0, 0);
    ctx.strokeStyle = '#333d54';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      Math.round(tl.x) + 0.5,
      Math.round(tl.y) + 0.5,
      Math.round(worldW * cam.zoom),
      Math.round(worldH * cam.zoom),
    );

    ctx.restore();
  }

  private drawFreehandLayer(
    ctx: CanvasRenderingContext2D,
    layerId: string,
    pixels: Uint8ClampedArray,
    version: number,
    worldW: number,
    worldH: number,
  ): void {
    if (typeof document === 'undefined' || typeof ImageData === 'undefined') return;
    let entry = this.freehandCache.get(layerId);
    if (!entry || entry.canvas.width !== worldW || entry.canvas.height !== worldH) {
      const c = document.createElement('canvas');
      c.width = worldW;
      c.height = worldH;
      const cctx = c.getContext('2d');
      if (!cctx) return;
      entry = { version: -1, canvas: c, ctx: cctx };
      this.freehandCache.set(layerId, entry);
    }
    if (entry.version !== version) {
      entry.ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels), worldW, worldH), 0, 0);
      entry.version = version;
    }
    ctx.drawImage(entry.canvas, 0, 0);
  }

  private drawTileLayer(
    ctx: CanvasRenderingContext2D,
    cells: Uint32Array,
    mapWidth: number,
    atlas: TilesetAtlas,
    minTx: number,
    minTy: number,
    maxTx: number,
    maxTy: number,
  ): void {
    const tw = atlas.tileWidth;
    const th = atlas.tileHeight;
    for (let ty = minTy; ty <= maxTy; ty++) {
      const rowOffset = ty * mapWidth;
      for (let tx = minTx; tx <= maxTx; tx++) {
        const cell = cells[rowOffset + tx];
        if (cell === 0) continue;
        const u = unpackCell(cell);
        if (u.tileId <= 0 || u.tileId > atlas.tileCount) continue;
        this.drawTransformedTile(ctx, atlas, u.tileId, tx * tw, ty * th, u.flipH, u.flipV, u.rotation);
      }
    }
  }

  private drawTransformedTile(
    ctx: CanvasRenderingContext2D,
    atlas: TilesetAtlas,
    tileId: number,
    dx: number,
    dy: number,
    flipH: boolean,
    flipV: boolean,
    rotation: 0 | 1 | 2 | 3,
  ): void {
    if (!atlas.canvas) return;
    const tw = atlas.tileWidth;
    const th = atlas.tileHeight;
    const { x: sx, y: sy } = atlas.getTileOrigin(tileId);
    if (!flipH && !flipV && rotation === 0) {
      ctx.drawImage(atlas.canvas, sx, sy, tw, th, dx, dy, tw, th);
      return;
    }
    ctx.save();
    ctx.translate(dx + tw / 2, dy + th / 2);
    if (rotation !== 0) ctx.rotate((rotation * Math.PI) / 2);
    if (flipH || flipV) ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(atlas.canvas, sx, sy, tw, th, -tw / 2, -th / 2, tw, th);
    ctx.restore();
  }

  private drawEntityLayer(
    ctx: CanvasRenderingContext2D,
    entities: MapEntity[],
    selectedId: string | null,
    zoom: number,
  ): void {
    for (const ent of entities) {
      const isSel = ent.id === selectedId;
      ctx.save();
      ctx.fillStyle = ent.color || '#f59e0b';
      ctx.globalAlpha = 0.28;
      ctx.fillRect(ent.x, ent.y, ent.width, ent.height);
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = isSel ? '#fef3c7' : ent.color || '#f59e0b';
      ctx.lineWidth = (isSel ? 2 : 1.2) / zoom;
      ctx.strokeRect(ent.x, ent.y, ent.width, ent.height);

      // Center diamond
      const cx = ent.x + ent.width / 2;
      const cy = ent.y + ent.height / 2;
      const r = Math.min(3, Math.min(ent.width, ent.height) * 0.22);
      ctx.fillStyle = ent.color || '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      ctx.fill();

      // Label if zoom allows legibility
      if (zoom >= 1.5) {
        const fontSize = Math.max(4, Math.min(7, 11 / zoom));
        ctx.font = `600 ${fontSize}px sans-serif`;
        ctx.fillStyle = '#e6edf3';
        ctx.fillText(ent.name, ent.x + 1, ent.y - 2 / zoom);
      }
      ctx.restore();
    }
  }
}
