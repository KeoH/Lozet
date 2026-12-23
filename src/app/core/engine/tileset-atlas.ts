import { hexToRgba, rgbaToHex, type RGBA } from './pixel-ops';

/**
 * Manages the master RGBA pixel buffer for the tileset and keeps an offscreen
 * HTMLCanvasElement synchronized per tile region for 60 FPS pixel-perfect rendering.
 *
 * Safe in headless/jsdom environments where CanvasRenderingContext2D is unavailable.
 */
export class TilesetAtlas {
  tileWidth: number;
  tileHeight: number;
  columns: number;
  tileCount: number;
  pixels: Uint8ClampedArray;
  readonly canvas: HTMLCanvasElement | null;
  private readonly ctx: CanvasRenderingContext2D | null;
  version = 0;

  constructor(tileWidth: number, tileHeight: number, columns = 8, tileCount = 0) {
    this.tileWidth = tileWidth;
    this.tileHeight = tileHeight;
    this.columns = Math.max(1, columns);
    this.tileCount = Math.max(0, tileCount);
    const rows = Math.max(1, Math.ceil(Math.max(1, this.tileCount) / this.columns));
    this.pixels = new Uint8ClampedArray(this.columns * this.tileWidth * rows * this.tileHeight * 4);

    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.columns * this.tileWidth;
      this.canvas.height = rows * this.tileHeight;
      try {
        this.ctx = this.canvas.getContext('2d', { willReadFrequently: false });
      } catch {
        this.ctx = null;
      }
    } else {
      this.canvas = null;
      this.ctx = null;
    }
  }

  get atlasWidth(): number {
    return this.columns * this.tileWidth;
  }

  get rows(): number {
    return Math.max(1, Math.ceil(Math.max(1, this.tileCount) / this.columns));
  }

  get atlasHeight(): number {
    return this.rows * this.tileHeight;
  }

  getTileOrigin(tileId: number): { x: number; y: number } {
    const idx = tileId - 1;
    const col = idx % this.columns;
    const row = Math.floor(idx / this.columns);
    return { x: col * this.tileWidth, y: row * this.tileHeight };
  }

  private ensureCapacityFor(nextTileCount: number): void {
    const neededRows = Math.max(1, Math.ceil(Math.max(1, nextTileCount) / this.columns));
    const neededH = neededRows * this.tileHeight;
    const neededW = this.atlasWidth;
    if (neededW * neededH * 4 <= this.pixels.length && this.canvas?.height === neededH) {
      return;
    }
    const nextBuf = new Uint8ClampedArray(neededW * neededH * 4);
    nextBuf.set(this.pixels.subarray(0, Math.min(this.pixels.length, nextBuf.length)));
    this.pixels = nextBuf;
    if (this.canvas) {
      this.canvas.width = neededW;
      this.canvas.height = neededH;
    }
    this.syncAllToCanvas();
  }

  syncAllToCanvas(): void {
    if (!this.ctx || !this.canvas) return;
    if (typeof ImageData === 'undefined') return;
    const imgData = new ImageData(
      new Uint8ClampedArray(this.pixels),
      this.atlasWidth,
      this.atlasHeight,
    );
    this.ctx.putImageData(imgData, 0, 0);
    this.version++;
  }

  updateTileRegion(tileId: number): void {
    if (tileId < 1 || tileId > this.tileCount) return;
    this.version++;
    if (!this.ctx || typeof ImageData === 'undefined') return;
    const { x, y } = this.getTileOrigin(tileId);
    const tileBuf = this.readTilePixels(tileId);
    if (!tileBuf) return;
    this.ctx.putImageData(
      new ImageData(new Uint8ClampedArray(tileBuf), this.tileWidth, this.tileHeight),
      x,
      y,
    );
  }

  readTilePixels(tileId: number): Uint8ClampedArray | null {
    if (tileId < 1 || tileId > this.tileCount) return null;
    const out = new Uint8ClampedArray(this.tileWidth * this.tileHeight * 4);
    const { x: ox, y: oy } = this.getTileOrigin(tileId);
    const aw = this.atlasWidth;
    for (let y = 0; y < this.tileHeight; y++) {
      const srcStart = ((oy + y) * aw + ox) * 4;
      const dstStart = y * this.tileWidth * 4;
      out.set(this.pixels.subarray(srcStart, srcStart + this.tileWidth * 4), dstStart);
    }
    return out;
  }

  writeTilePixels(tileId: number, tilePixels: Uint8ClampedArray): void {
    if (tileId < 1 || tileId > this.tileCount) return;
    const { x: ox, y: oy } = this.getTileOrigin(tileId);
    const aw = this.atlasWidth;
    for (let y = 0; y < this.tileHeight; y++) {
      const srcStart = y * this.tileWidth * 4;
      const dstStart = ((oy + y) * aw + ox) * 4;
      this.pixels.set(tilePixels.subarray(srcStart, srcStart + this.tileWidth * 4), dstStart);
    }
    this.updateTileRegion(tileId);
  }

  getPixel(tileId: number, lx: number, ly: number): RGBA | null {
    if (tileId < 1 || tileId > this.tileCount) return null;
    if (lx < 0 || ly < 0 || lx >= this.tileWidth || ly >= this.tileHeight) return null;
    const { x: ox, y: oy } = this.getTileOrigin(tileId);
    const i = ((oy + ly) * this.atlasWidth + (ox + lx)) * 4;
    return [this.pixels[i], this.pixels[i + 1], this.pixels[i + 2], this.pixels[i + 3]];
  }

  getPixelHex(tileId: number, lx: number, ly: number): string | null {
    const px = this.getPixel(tileId, lx, ly);
    if (!px || px[3] === 0) return null;
    return rgbaToHex(px[0], px[1], px[2]);
  }

  setPixel(tileId: number, lx: number, ly: number, rgba: RGBA): boolean {
    if (tileId < 1 || tileId > this.tileCount) return false;
    if (lx < 0 || ly < 0 || lx >= this.tileWidth || ly >= this.tileHeight) return false;
    const { x: ox, y: oy } = this.getTileOrigin(tileId);
    const i = ((oy + ly) * this.atlasWidth + (ox + lx)) * 4;
    if (
      this.pixels[i] === rgba[0] &&
      this.pixels[i + 1] === rgba[1] &&
      this.pixels[i + 2] === rgba[2] &&
      this.pixels[i + 3] === rgba[3]
    ) {
      return false;
    }
    this.pixels[i] = rgba[0];
    this.pixels[i + 1] = rgba[1];
    this.pixels[i + 2] = rgba[2];
    this.pixels[i + 3] = rgba[3];
    this.updateTileRegion(tileId);
    return true;
  }

  addTile(initialPixels?: Uint8ClampedArray): number {
    const nextId = this.tileCount + 1;
    this.ensureCapacityFor(nextId);
    this.tileCount = nextId;
    if (initialPixels) {
      this.writeTilePixels(nextId, initialPixels);
    } else {
      const blank = new Uint8ClampedArray(this.tileWidth * this.tileHeight * 4);
      this.writeTilePixels(nextId, blank);
    }
    return nextId;
  }

  cloneTile(sourceTileId: number): number {
    const src = this.readTilePixels(sourceTileId);
    return this.addTile(src ? new Uint8ClampedArray(src) : undefined);
  }

  cloneState(): {
    tileWidth: number;
    tileHeight: number;
    columns: number;
    tileCount: number;
    pixels: Uint8ClampedArray;
  } {
    return {
      tileWidth: this.tileWidth,
      tileHeight: this.tileHeight,
      columns: this.columns,
      tileCount: this.tileCount,
      pixels: new Uint8ClampedArray(this.pixels),
    };
  }

  restoreState(snapshot: {
    tileWidth: number;
    tileHeight: number;
    columns: number;
    tileCount: number;
    pixels: Uint8ClampedArray;
  }): void {
    this.tileWidth = snapshot.tileWidth;
    this.tileHeight = snapshot.tileHeight;
    this.columns = snapshot.columns;
    this.tileCount = snapshot.tileCount;
    this.pixels = new Uint8ClampedArray(snapshot.pixels);
    if (this.canvas) {
      this.canvas.width = this.atlasWidth;
      this.canvas.height = this.atlasHeight;
    }
    this.syncAllToCanvas();
  }

  toPngBase64(): string {
    if (!this.canvas) return '';
    const dataUrl = this.canvas.toDataURL('image/png');
    return dataUrl.replace(/^data:image\/png;base64,/, '');
  }

  static async fromPngBase64(
    base64: string,
    tileWidth: number,
    tileHeight: number,
    columns: number,
    tileCount: number,
  ): Promise<TilesetAtlas> {
    const atlas = new TilesetAtlas(tileWidth, tileHeight, columns, tileCount);
    if (typeof Image === 'undefined' || !base64) return atlas;

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen del tileset'));
      el.src = `data:image/png;base64,${base64}`;
    });

    if (atlas.canvas && atlas.ctx) {
      atlas.canvas.width = atlas.atlasWidth;
      atlas.canvas.height = atlas.atlasHeight;
      atlas.ctx.clearRect(0, 0, atlas.atlasWidth, atlas.atlasHeight);
      atlas.ctx.imageSmoothingEnabled = false;
      atlas.ctx.drawImage(img, 0, 0);
      const data = atlas.ctx.getImageData(0, 0, atlas.atlasWidth, atlas.atlasHeight);
      atlas.pixels = new Uint8ClampedArray(data.data);
      atlas.version++;
    }
    return atlas;
  }
}

/** Creates a crisp built-in 16×16 pixel-art demo tileset (8 tiles) for instant editing. */
export function buildDemoTileset(tileWidth = 16, tileHeight = 16): TilesetAtlas {
  const atlas = new TilesetAtlas(tileWidth, tileHeight, 8, 0);
  const make = (painter: (x: number, y: number, w: number, h: number) => string | null) => {
    const buf = new Uint8ClampedArray(tileWidth * tileHeight * 4);
    for (let y = 0; y < tileHeight; y++) {
      for (let x = 0; x < tileWidth; x++) {
        const hex = painter(x, y, tileWidth, tileHeight);
        if (!hex) continue;
        const rgba = hexToRgba(hex);
        const i = (y * tileWidth + x) * 4;
        buf[i] = rgba[0];
        buf[i + 1] = rgba[1];
        buf[i + 2] = rgba[2];
        buf[i + 3] = rgba[3];
      }
    }
    atlas.addTile(buf);
  };

  // 1: Meadow Grass
  make((x, y) => {
    if ((x * 7 + y * 13) % 19 === 0) return '#4ade80';
    if ((x * 11 + y * 5) % 23 === 0) return '#15803d';
    return (x + y) % 2 === 0 ? '#22c55e' : '#1ea853';
  });

  // 2: Stone Wall / Brick
  make((x, y, w, h) => {
    const mortar = y === 0 || y === Math.floor(h / 2) || (y < h / 2 ? x === 0 : x === Math.floor(w / 2));
    if (mortar) return '#1e2433';
    if (y === 1 || y === Math.floor(h / 2) + 1) return '#64748b';
    if ((x * 5 + y * 3) % 17 === 0) return '#334155';
    return '#475569';
  });

  // 3: Dirt Path
  make((x, y) => {
    if ((x * 9 + y * 7) % 13 === 0) return '#b45309';
    if ((x * 3 + y * 11) % 17 === 0) return '#f59e0b';
    return '#92400e';
  });

  // 4: Deep Water
  make((x, y) => {
    if ((y === 4 || y === 12) && x >= 3 && x <= 7) return '#7dd3fc';
    if (y === 8 && x >= 9 && x <= 13) return '#38bdf8';
    return '#0284c7';
  });

  // 5: Dark Obsidian Floor
  make((x, y, w, h) => {
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return '#161b28';
    if ((x === 2 && y === 2) || (x === w - 3 && y === h - 3)) return '#2d3748';
    return '#1f2636';
  });

  // 6: Amber Crate (solid prop)
  make((x, y, w, h) => {
    const border = x === 0 || y === 0 || x === w - 1 || y === h - 1 || x === 1 || y === 1 || x === w - 2 || y === h - 2;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) return '#451a03';
    if (border) return '#d97706';
    if (Math.abs(x - y) <= 1 || Math.abs(x + y - (w - 1)) <= 1) return '#b45309';
    return '#f59e0b';
  });

  // 7: Pine Tree Canopy (for overlay layer)
  make((x, y, w, h) => {
    const cx = (w - 1) / 2;
    const dist = Math.hypot(x - cx, (y - h * 0.45) * 1.1);
    if (y >= h - 4 && Math.abs(x - cx) <= 2) return '#78350f';
    if (dist > w * 0.44) return null;
    if (dist < w * 0.18 && y < h * 0.42) return '#2dd4bf';
    if ((x + y) % 5 === 0) return '#0f766e';
    return '#14b8a6';
  });

  // 8: Torch / Gem Marker (for overlay layer)
  make((x, y, w, h) => {
    const cx = (w - 1) / 2;
    const cy = (h - 1) / 2;
    const man = Math.abs(x - cx) + Math.abs(y - cy);
    if (man > 4.6) return null;
    if (man < 2) return '#fef3c7';
    if (man < 3.4) return '#fbbf24';
    return '#ea580c';
  });

  return atlas;
}
