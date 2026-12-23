import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  getTileId,
  mapCellPixelToTilePixel,
  packCell,
  unpackCell,
} from '../../core/engine/bit-packing';
import {
  createCamera,
  fitCameraToMap,
  screenToTile,
  screenToWorld,
  stepZoom,
  zoomAtScreenPoint,
  type CameraState,
} from '../../core/engine/camera';
import { CanvasRenderer } from '../../core/engine/canvas-renderer';
import {
  drawLinePixels,
  drawRectPixels,
  hexToRgba,
  offsetTileWrap,
  type RGBA,
} from '../../core/engine/pixel-ops';
import {
  getFreehandPixelHex,
  offsetFreehandCell,
  setFreehandPixel,
} from '../../core/engine/freehand-ops';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { UiLayoutStore } from '../../core/state/ui-layout.store';
import { IconComponent } from '../../shared/icon.component';
import type { CellDelta, MapEntity } from '../../shared/models';

@Component({
  selector: 'app-viewport',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="viewport-shell">
      <div class="canvas-area">
        <canvas
          #viewportCanvas
          class="viewport-canvas"
          [class.panning]="spaceHeld() || isPanning()"
          (pointerdown)="onPointerDown($event)"
          (pointermove)="onPointerMove($event)"
          (pointerup)="onPointerUp($event)"
          (pointerleave)="onPointerLeave()"
          (wheel)="onWheel($event)"
          (contextmenu)="$event.preventDefault()"
        ></canvas>

        <!-- Toasts overlay -->
        @if (layout.toasts().length > 0) {
          <div class="toast-stack" aria-live="polite">
            @for (t of layout.toasts(); track t.id) {
              <div class="toast" [class.success]="t.kind === 'success'" [class.error]="t.kind === 'error'">
                {{ t.text }}
              </div>
            }
          </div>
        }
      </div>

      <footer class="statusbar">
        <div class="status-left">
          <span class="chip mono">
            @if (hoverInfo(); as h) {
              T({{ h.tx }}, {{ h.ty }}) P({{ h.px }}, {{ h.py }})
            } @else {
              T(—, —)
            }
          </span>
          <span class="chip">
            @if (tools.activeStamp(); as st) {
              Stamp {{ st.width }}×{{ st.height }}
            } @else {
              Tile #{{ tools.activeTileId() }}
            }
            @if (transformLabel(); as tr) {
              <span class="badge">{{ tr }}</span>
            }
          </span>
          <span class="chip layer-chip">{{ project.activeLayer()?.name ?? '—' }}</span>
        </div>

        <div class="status-right">
          <span class="hint">{{ activeHint() }}</span>
          <div class="zoom-group">
            <button type="button" class="z-btn" title="Alejar" (click)="nudgeZoom(-1)">−</button>
            <span class="z-val mono">{{ Math.round(zoomDisplay() * 100) }}%</span>
            <button type="button" class="z-btn" title="Acercar" (click)="nudgeZoom(1)">+</button>
            <button type="button" class="z-btn" title="Ajustar al lienzo" (click)="fitMap()">
              <app-icon name="fit" [size]="12" />
            </button>
          </div>
        </div>
      </footer>
    </section>
  `,
  styles: `
    :host {
      flex: 1;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
    }

    .viewport-shell {
      flex: 1;
      width: 100%;
      min-width: 0;
      min-height: 0;
      display: flex;
      flex-direction: column;
      background: #090c12;
    }

    .canvas-area {
      flex: 1;
      min-width: 0;
      min-height: 0;
      position: relative;
      overflow: hidden;
    }

    .viewport-canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: block;
      cursor: crosshair;
      touch-action: none;
    }

    .viewport-canvas.panning {
      cursor: grab;
    }

    .toast-stack {
      position: absolute;
      bottom: 12px;
      right: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      pointer-events: none;
      z-index: 10;
    }

    .toast {
      background: var(--bg-surface);
      border: 1px solid var(--border-strong);
      border-left: 3px solid var(--teal);
      border-radius: var(--radius-md);
      padding: 7px 12px;
      font-size: 12px;
      color: var(--text-primary);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }

    .toast.success {
      border-left-color: var(--emerald);
    }

    .toast.error {
      border-left-color: var(--danger);
    }

    .statusbar {
      height: 24px;
      flex-shrink: 0;
      background: var(--bg-panel);
      border-top: 1px solid var(--border-subtle);
      padding: 0 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: var(--text-secondary);
      gap: 8px;
    }

    .status-left,
    .status-right {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }

    .layer-chip {
      color: var(--teal);
    }

    .badge {
      font-family: var(--font-mono);
      font-size: 10px;
      padding: 0 4px;
      border-radius: 3px;
      background: var(--accent-dim);
      color: var(--accent-hover);
    }

    .hint {
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .zoom-group {
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .z-btn {
      width: 18px;
      height: 18px;
      padding: 0;
      border: 1px solid var(--border-subtle);
      border-radius: 3px;
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .z-btn:hover {
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .z-val {
      min-width: 38px;
      text-align: center;
      font-size: 10.5px;
      color: var(--text-primary);
    }
  `,
})
export class ViewportComponent implements AfterViewInit, OnDestroy {
  readonly project = inject(ProjectStore);
  readonly tools = inject(ToolStore);
  readonly layout = inject(UiLayoutStore);
  readonly Math = Math;

  private readonly canvasRef = viewChild.required<ElementRef<HTMLCanvasElement>>('viewportCanvas');
  private readonly renderer = new CanvasRenderer();
  private resizeObserver: ResizeObserver | null = null;

  private camera: CameraState = createCamera(40, 40, 3);
  readonly zoomDisplay = signal(3);
  readonly hoverInfo = signal<{ tx: number; ty: number; px: number; py: number } | null>(null);
  readonly spaceHeld = signal(false);
  readonly isPanning = signal(false);

  // Active gesture state
  private panStart: { sx: number; sy: number; cx: number; cy: number } | null = null;
  private activeStrokeMode: string | null = null;
  private pendingCellDeltas = new Map<number, CellDelta>();
  private pixelStrokeTileId = 0;
  private pixelStrokeBefore: Uint8ClampedArray | null = null;
  private pixelStrokeChanged = false;
  private freehandStrokeBefore: Uint8ClampedArray | null = null;
  private freehandLastWx = 0;
  private freehandLastWy = 0;
  private freehandShapeStart: { wx: number; wy: number } | null = null;
  private freehandOffsetDrag: {
    tx: number;
    ty: number;
    startPxX: number;
    startPxY: number;
    before: Uint8ClampedArray;
    lastDx: number;
    lastDy: number;
  } | null = null;
  private extractDrag: {
    startTx: number;
    startTy: number;
    currTx: number;
    currTy: number;
  } | null = null;
  private shapeStart: {
    tileId: number;
    tx: number;
    ty: number;
    lx: number;
    ly: number;
    cell: number;
  } | null = null;
  private shapePreview: Array<{ wx: number; wy: number }> | null = null;
  private offsetDrag: {
    tileId: number;
    startPxX: number;
    startPxY: number;
    before: Uint8ClampedArray;
    lastDx: number;
    lastDy: number;
  } | null = null;
  private entityDrag: {
    entityId: string;
    startWx: number;
    startWy: number;
    origX: number;
    origY: number;
  } | null = null;

  private readonly onKeyDown = (ev: KeyboardEvent) => {
    if (ev.code === 'Space' && !this.isTyping(ev.target)) {
      this.spaceHeld.set(true);
    }
  };
  private readonly onKeyUp = (ev: KeyboardEvent) => {
    if (ev.code === 'Space') {
      this.spaceHeld.set(false);
    }
  };

  constructor() {
    effect(() => {
      this.project.renderTick();
      this.project.layers();
      this.project.activeLayerId();
      this.project.selectedEntityId();
      this.tools.activeTool();
      this.tools.activeTileId();
      this.tools.activeStamp();
      this.tools.brushFlipH();
      this.tools.brushFlipV();
      this.tools.brushRotation();
      this.tools.showGrid();
      this.tools.showPixelGrid();
      this.tools.showCollisions();
      this.tools.highlightInstances();
      this.tools.activeColor();
      this.renderer.markDirty();
    });
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef().nativeElement;
    this.renderer.attach(canvas, () => ({
      camera: this.camera,
      mapWidth: this.project.mapWidth(),
      mapHeight: this.project.mapHeight(),
      atlas: this.project.atlas,
      layers: this.project.layers(),
      activeLayerId: this.project.activeLayerId(),
      tileMeta: this.project.tileMeta(),
      showGrid: this.tools.showGrid(),
      showPixelGrid: this.tools.showPixelGrid(),
      showCollisions: this.tools.showCollisions(),
      highlightInstances: this.tools.highlightInstances(),
      activeTileId: this.tools.activeTileId(),
      activeTool: this.tools.activeTool(),
      activeStamp: this.tools.activeStamp(),
      brushFlipH: this.tools.brushFlipH(),
      brushFlipV: this.tools.brushFlipV(),
      brushRotation: this.tools.brushRotation(),
      hoverTile: this.hoverInfo(),
      selectedEntityId: this.project.selectedEntityId(),
      shapePreview: this.shapePreview,
      extractRect: this.extractDrag
        ? {
            minTx: Math.min(this.extractDrag.startTx, this.extractDrag.currTx),
            minTy: Math.min(this.extractDrag.startTy, this.extractDrag.currTy),
            maxTx: Math.max(this.extractDrag.startTx, this.extractDrag.currTx),
            maxTy: Math.max(this.extractDrag.startTy, this.extractDrag.currTy),
          }
        : null,
      previewColor: this.tools.activeColor(),
    }));

    this.resizeObserver = new ResizeObserver(() => this.renderer.markDirty());
    this.resizeObserver.observe(canvas);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    setTimeout(() => this.fitMap(), 0);
  }

  ngOnDestroy(): void {
    this.renderer.detach();
    this.resizeObserver?.disconnect();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }

  private isTyping(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null;
    return Boolean(el && el.closest('input, textarea, select, [contenteditable]'));
  }

  transformLabel(): string {
    const parts: string[] = [];
    const rot = this.tools.brushRotation();
    if (rot) parts.push(`${rot * 90}°`);
    if (this.tools.brushFlipH()) parts.push('H');
    if (this.tools.brushFlipV()) parts.push('V');
    return parts.join(' ');
  }

  activeHint(): string {
    switch (this.tools.activeTool()) {
      case 'tile-placer':
        return 'Clic izq: pintar · Der: cuentagotas · Shift: borrar · Ctrl: nuevo tile';
      case 'stamp':
        return 'Clic izq: estampar bloque multitile';
      case 'autotile':
        return 'Clic izq: pintar terreno · Shift: borrar y actualizar vecinos';
      case 'entity':
        return 'Clic: seleccionar / crear entidad · Arrastrar: mover';
      case 'pencil':
      case 'eraser':
        return 'Dibuja libre en el lienzo o edita tiles instanciados en vivo (X: extraer al Tileset)';
      case 'bucket':
        return 'Bote dentro de la celda/tile · Shift: expandir a vecinos';
      case 'offset':
        return 'Arrastra para desplazar cíclicamente (seamless)';
      case 'extract-tile':
        return 'Clic o arrastra celdas dibujadas para extraerlas a la colección del Tileset';
      default:
        return 'Space + arrastre: pan · Rueda: zoom';
    }
  }

  fitMap(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const worldW = this.project.mapWidth() * this.project.tileWidth();
    const worldH = this.project.mapHeight() * this.project.tileHeight();
    this.camera = fitCameraToMap(canvas.clientWidth || 800, canvas.clientHeight || 600, worldW, worldH);
    this.zoomDisplay.set(this.camera.zoom);
    this.renderer.markDirty();
  }

  nudgeZoom(dir: 1 | -1): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    const next = stepZoom(this.camera.zoom, dir);
    this.camera = zoomAtScreenPoint(this.camera, next, canvas.clientWidth / 2, canvas.clientHeight / 2);
    this.zoomDisplay.set(this.camera.zoom);
    this.renderer.markDirty();
  }

  private getLocalPoint(ev: PointerEvent | WheelEvent): { sx: number; sy: number } {
    const rect = this.canvasRef().nativeElement.getBoundingClientRect();
    return { sx: ev.clientX - rect.left, sy: ev.clientY - rect.top };
  }

  private inMap(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.project.mapWidth() && ty < this.project.mapHeight();
  }

  onWheel(ev: WheelEvent): void {
    ev.preventDefault();
    const { sx, sy } = this.getLocalPoint(ev);
    const dir: 1 | -1 = ev.deltaY < 0 ? 1 : -1;
    const next = stepZoom(this.camera.zoom, dir);
    this.camera = zoomAtScreenPoint(this.camera, next, sx, sy);
    this.zoomDisplay.set(this.camera.zoom);
    this.renderer.markDirty();
  }

  onPointerLeave(): void {
    this.hoverInfo.set(null);
    this.renderer.markDirty();
  }

  onPointerDown(ev: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    canvas.setPointerCapture(ev.pointerId);
    const { sx, sy } = this.getLocalPoint(ev);

    // Middle click or Space+Left => Pan
    if (ev.button === 1 || (ev.button === 0 && this.spaceHeld())) {
      this.isPanning.set(true);
      this.panStart = { sx, sy, cx: this.camera.x, cy: this.camera.y };
      return;
    }

    const hit = screenToTile(
      this.camera,
      sx,
      sy,
      this.project.tileWidth(),
      this.project.tileHeight(),
    );
    this.hoverInfo.set(hit);
    const tool = this.tools.activeTool();

    // Entity layer tool
    if (tool === 'entity') {
      this.handleEntityDown(sx, sy);
      return;
    }

    if (!this.inMap(hit.tx, hit.ty)) return;

    const tileLayer = this.project.activeTileLayer();
    if (!tileLayer) {
      this.layout.toast('Selecciona una capa de tiles para pintar', 'info');
      return;
    }
    if (tileLayer.locked && ev.button !== 2) {
      this.layout.toast('La capa activa está bloqueada', 'error');
      return;
    }

    const idx = hit.ty * this.project.mapWidth() + hit.tx;

    // Right click: tile eyedropper (Tile Placer) or color eyedropper (pixel tools)
    if (ev.button === 2) {
      const cell = tileLayer.cells[idx];
      const u = unpackCell(cell);
      if (u.tileId > 0) {
        if (tool === 'tile-placer' || tool === 'stamp' || tool === 'autotile') {
          this.tools.selectSingleTile(u.tileId);
          this.tools.brushFlipH.set(u.flipH);
          this.tools.brushFlipV.set(u.flipV);
          this.tools.brushRotation.set(u.rotation);
          this.tools.setTool('tile-placer');
        } else {
          const local = mapCellPixelToTilePixel(
            hit.px,
            hit.py,
            this.project.tileWidth(),
            this.project.tileHeight(),
            u.flipH,
            u.flipV,
            u.rotation,
          );
          const hex = this.project.atlas.getPixelHex(u.tileId, local.x, local.y);
          if (hex) this.tools.setColor(hex);
        }
      } else if (tool !== 'tile-placer' && tool !== 'stamp' && tool !== 'autotile') {
        const hex = getFreehandPixelHex(
          tileLayer.freehandPixels,
          this.project.mapWidth() * this.project.tileWidth(),
          this.project.mapHeight() * this.project.tileHeight(),
          hit.tx * this.project.tileWidth() + hit.px,
          hit.ty * this.project.tileHeight() + hit.py,
        );
        if (hex) this.tools.setColor(hex);
      }
      return;
    }

    // Extract tile(s) tool
    if (tool === 'extract-tile') {
      this.activeStrokeMode = 'extract-tile';
      this.extractDrag = {
        startTx: hit.tx,
        startTy: hit.ty,
        currTx: hit.tx,
        currTy: hit.ty,
      };
      this.renderer.markDirty();
      return;
    }

    // Tile Placer
    if (tool === 'tile-placer') {
      if (ev.ctrlKey || ev.metaKey) {
        const existing = getTileId(tileLayer.cells[idx]);
        if (existing > 0) {
          this.project.unmapCloneTile(existing, idx);
        } else {
          const extracted = this.project.extractCellsToTileset(hit.tx, hit.ty, hit.tx, hit.ty);
          if (extracted === 0) {
            const newId = this.project.addEmptyTile();
            this.project.commitCellDeltas(
              tileLayer.id,
              [{ index: idx, before: tileLayer.cells[idx], after: packCell(newId) }],
              'Asignar nuevo tile',
            );
            tileLayer.cells[idx] = packCell(newId);
          }
        }
        this.renderer.markDirty();
        return;
      }
      if (!ev.shiftKey && this.tools.activeTileId() <= 0) {
        this.layout.toast('El tileset está vacío: añade un tile (+) o importa un PNG', 'info');
        return;
      }
      this.activeStrokeMode = ev.shiftKey ? 'erase' : 'tile-placer';
      this.pendingCellDeltas.clear();
      this.applyTilePlacerCell(tileLayer.id, idx, ev.shiftKey);
      return;
    }

    // Stamp Multitile
    if (tool === 'stamp') {
      const stamp = this.tools.activeStamp();
      if (!stamp) return;
      const deltas = this.project.paintStampAt(hit.tx, hit.ty, stamp);
      this.project.commitCellDeltas(tileLayer.id, deltas, 'Estampar multitile');
      this.renderer.markDirty();
      return;
    }

    // Auto-Tile
    if (tool === 'autotile') {
      this.activeStrokeMode = ev.shiftKey ? 'autotile-erase' : 'autotile';
      this.pendingCellDeltas.clear();
      for (const d of this.project.paintAutoTileAt(hit.tx, hit.ty, ev.shiftKey)) {
        this.recordDelta(d);
      }
      this.renderer.markDirty();
      return;
    }

    // Pixel art tools: edit mapped tile live OR draw freely directly on empty canvas cells
    const cell = tileLayer.cells[idx];
    const u = unpackCell(cell);
    const wx = hit.tx * this.project.tileWidth() + hit.px;
    const wy = hit.ty * this.project.tileHeight() + hit.py;

    // Ctrl+Click extracts an unmapped cell straight into the Tileset collection
    if ((ev.ctrlKey || ev.metaKey) && u.tileId <= 0) {
      this.project.extractCellsToTileset(hit.tx, hit.ty, hit.tx, hit.ty);
      this.renderer.markDirty();
      return;
    }

    if (u.tileId <= 0) {
      const worldW = this.project.mapWidth() * this.project.tileWidth();
      const worldH = this.project.mapHeight() * this.project.tileHeight();
      if (tool === 'eyedropper') {
        const hex = getFreehandPixelHex(tileLayer.freehandPixels, worldW, worldH, wx, wy);
        if (hex) this.tools.setColor(hex);
        return;
      }
      if (tool === 'bucket') {
        this.project.floodFillFreehandAt(
          hit.tx,
          hit.ty,
          wx,
          wy,
          this.tools.activeColor(),
          ev.shiftKey,
        );
        this.renderer.markDirty();
        return;
      }
      if (tool === 'pencil' || tool === 'eraser') {
        const buf = this.project.ensureFreehandBuffer(tileLayer);
        this.activeStrokeMode = tool === 'eraser' ? 'freehand-eraser' : 'freehand-pencil';
        this.freehandStrokeBefore = new Uint8ClampedArray(buf);
        this.freehandLastWx = wx;
        this.freehandLastWy = wy;
        this.pixelStrokeChanged = false;
        this.applyFreehandPoint(tileLayer.id, wx, wy, tool === 'eraser');
        return;
      }
      if (tool === 'line' || tool === 'rect') {
        this.project.ensureFreehandBuffer(tileLayer);
        this.activeStrokeMode = tool === 'line' ? 'freehand-line' : 'freehand-rect';
        this.freehandShapeStart = { wx, wy };
        this.shapePreview = [{ wx, wy }];
        this.renderer.markDirty();
        return;
      }
      if (tool === 'offset') {
        if (!tileLayer.freehandPixels) return;
        this.activeStrokeMode = 'freehand-offset';
        this.freehandOffsetDrag = {
          tx: hit.tx,
          ty: hit.ty,
          startPxX: hit.px,
          startPxY: hit.py,
          before: new Uint8ClampedArray(tileLayer.freehandPixels),
          lastDx: 0,
          lastDy: 0,
        };
        return;
      }
      return;
    }

    const local = mapCellPixelToTilePixel(
      hit.px,
      hit.py,
      this.project.tileWidth(),
      this.project.tileHeight(),
      u.flipH,
      u.flipV,
      u.rotation,
    );

    if (tool === 'eyedropper') {
      const hex = this.project.atlas.getPixelHex(u.tileId, local.x, local.y);
      if (hex) this.tools.setColor(hex);
      return;
    }

    if (tool === 'bucket') {
      this.project.floodFillAt(
        hit.tx,
        hit.ty,
        local.x,
        local.y,
        hit.tx * this.project.tileWidth() + hit.px,
        hit.ty * this.project.tileHeight() + hit.py,
        this.tools.activeColor(),
        ev.shiftKey,
      );
      this.renderer.markDirty();
      return;
    }

    if (tool === 'pencil' || tool === 'eraser') {
      this.activeStrokeMode = tool;
      this.pixelStrokeTileId = u.tileId;
      this.pixelStrokeBefore = this.project.atlas.readTilePixels(u.tileId);
      this.pixelStrokeChanged = false;
      this.tools.activeTileId.set(u.tileId);
      this.applyPixelPoint(u.tileId, local.x, local.y, tool === 'eraser');
      return;
    }

    if (tool === 'line' || tool === 'rect') {
      this.activeStrokeMode = tool;
      this.shapeStart = {
        tileId: u.tileId,
        tx: hit.tx,
        ty: hit.ty,
        lx: local.x,
        ly: local.y,
        cell,
      };
      this.tools.activeTileId.set(u.tileId);
      this.shapePreview = [
        {
          wx: hit.tx * this.project.tileWidth() + hit.px,
          wy: hit.ty * this.project.tileHeight() + hit.py,
        },
      ];
      this.renderer.markDirty();
      return;
    }

    if (tool === 'offset') {
      const before = this.project.atlas.readTilePixels(u.tileId);
      if (!before) return;
      this.activeStrokeMode = 'offset';
      this.offsetDrag = {
        tileId: u.tileId,
        startPxX: hit.px,
        startPxY: hit.py,
        before,
        lastDx: 0,
        lastDy: 0,
      };
      this.tools.activeTileId.set(u.tileId);
    }
  }

  onPointerMove(ev: PointerEvent): void {
    const { sx, sy } = this.getLocalPoint(ev);

    if (this.panStart) {
      this.camera = {
        ...this.camera,
        x: Math.round(this.panStart.cx + (sx - this.panStart.sx)),
        y: Math.round(this.panStart.cy + (sy - this.panStart.sy)),
      };
      this.renderer.markDirty();
      return;
    }

    if (this.entityDrag) {
      const w = screenToWorld(this.camera, sx, sy);
      let nx = this.entityDrag.origX + (w.x - this.entityDrag.startWx);
      let ny = this.entityDrag.origY + (w.y - this.entityDrag.startWy);
      if (this.tools.snapEntitiesToGrid()) {
        nx = Math.round(nx / this.project.tileWidth()) * this.project.tileWidth();
        ny = Math.round(ny / this.project.tileHeight()) * this.project.tileHeight();
      } else {
        nx = Math.round(nx);
        ny = Math.round(ny);
      }
      this.project.updateEntity(this.entityDrag.entityId, { x: nx, y: ny });
      this.renderer.markDirty();
      return;
    }

    const hit = screenToTile(
      this.camera,
      sx,
      sy,
      this.project.tileWidth(),
      this.project.tileHeight(),
    );
    this.hoverInfo.set(hit);

    if (!this.activeStrokeMode) {
      this.renderer.markDirty();
      return;
    }

    const tileLayer = this.project.activeTileLayer();
    if (!tileLayer || !this.inMap(hit.tx, hit.ty)) {
      this.renderer.markDirty();
      return;
    }

    if (this.activeStrokeMode === 'tile-placer' || this.activeStrokeMode === 'erase') {
      const idx = hit.ty * this.project.mapWidth() + hit.tx;
      this.applyTilePlacerCell(tileLayer.id, idx, this.activeStrokeMode === 'erase');
      return;
    }

    if (this.activeStrokeMode === 'autotile' || this.activeStrokeMode === 'autotile-erase') {
      for (const d of this.project.paintAutoTileAt(
        hit.tx,
        hit.ty,
        this.activeStrokeMode === 'autotile-erase',
      )) {
        this.recordDelta(d);
      }
      this.renderer.markDirty();
      return;
    }

    if (this.activeStrokeMode === 'extract-tile' && this.extractDrag) {
      this.extractDrag.currTx = hit.tx;
      this.extractDrag.currTy = hit.ty;
      this.renderer.markDirty();
      return;
    }

    if (
      (this.activeStrokeMode === 'freehand-pencil' ||
        this.activeStrokeMode === 'freehand-eraser') &&
      this.freehandStrokeBefore
    ) {
      const wx = hit.tx * this.project.tileWidth() + hit.px;
      const wy = hit.ty * this.project.tileHeight() + hit.py;
      const pts = drawLinePixels(this.freehandLastWx, this.freehandLastWy, wx, wy);
      for (const p of pts) {
        this.applyFreehandPoint(
          tileLayer.id,
          p.x,
          p.y,
          this.activeStrokeMode === 'freehand-eraser',
        );
      }
      this.freehandLastWx = wx;
      this.freehandLastWy = wy;
      return;
    }

    if (
      (this.activeStrokeMode === 'freehand-line' || this.activeStrokeMode === 'freehand-rect') &&
      this.freehandShapeStart
    ) {
      const wx = hit.tx * this.project.tileWidth() + hit.px;
      const wy = hit.ty * this.project.tileHeight() + hit.py;
      const pts =
        this.activeStrokeMode === 'freehand-line'
          ? drawLinePixels(this.freehandShapeStart.wx, this.freehandShapeStart.wy, wx, wy)
          : drawRectPixels(
              this.freehandShapeStart.wx,
              this.freehandShapeStart.wy,
              wx,
              wy,
              this.tools.fillRectShape(),
            );
      this.shapePreview = pts.map((p) => ({ wx: p.x, wy: p.y }));
      this.renderer.markDirty();
      return;
    }

    if (this.activeStrokeMode === 'freehand-offset' && this.freehandOffsetDrag) {
      const dx = hit.px - this.freehandOffsetDrag.startPxX;
      const dy = hit.py - this.freehandOffsetDrag.startPxY;
      if (dx !== this.freehandOffsetDrag.lastDx || dy !== this.freehandOffsetDrag.lastDy) {
        this.freehandOffsetDrag.lastDx = dx;
        this.freehandOffsetDrag.lastDy = dy;
        const next = new Uint8ClampedArray(this.freehandOffsetDrag.before);
        offsetFreehandCell(
          next,
          this.project.mapWidth() * this.project.tileWidth(),
          this.freehandOffsetDrag.tx,
          this.freehandOffsetDrag.ty,
          this.project.tileWidth(),
          this.project.tileHeight(),
          dx,
          dy,
        );
        tileLayer.freehandPixels = next;
        this.project.touchFreehand(tileLayer);
        this.renderer.markDirty();
      }
      return;
    }

    if (
      (this.activeStrokeMode === 'pencil' || this.activeStrokeMode === 'eraser') &&
      this.pixelStrokeTileId > 0
    ) {
      const cell = tileLayer.cells[hit.ty * this.project.mapWidth() + hit.tx];
      const u = unpackCell(cell);
      if (u.tileId === this.pixelStrokeTileId) {
        const local = mapCellPixelToTilePixel(
          hit.px,
          hit.py,
          this.project.tileWidth(),
          this.project.tileHeight(),
          u.flipH,
          u.flipV,
          u.rotation,
        );
        this.applyPixelPoint(u.tileId, local.x, local.y, this.activeStrokeMode === 'eraser');
      }
      return;
    }

    if (
      (this.activeStrokeMode === 'line' || this.activeStrokeMode === 'rect') &&
      this.shapeStart
    ) {
      const u = unpackCell(this.shapeStart.cell);
      const endPx = Math.max(0, Math.min(this.project.tileWidth() - 1, hit.px));
      const endPy = Math.max(0, Math.min(this.project.tileHeight() - 1, hit.py));
      const startCellX =
        this.shapeStart.tx * this.project.tileWidth();
      const startCellY =
        this.shapeStart.ty * this.project.tileHeight();
      const localEnd = mapCellPixelToTilePixel(
        endPx,
        endPy,
        this.project.tileWidth(),
        this.project.tileHeight(),
        u.flipH,
        u.flipV,
        u.rotation,
      );
      const pts =
        this.activeStrokeMode === 'line'
          ? drawLinePixels(this.shapeStart.lx, this.shapeStart.ly, localEnd.x, localEnd.y)
          : drawRectPixels(
              this.shapeStart.lx,
              this.shapeStart.ly,
              localEnd.x,
              localEnd.y,
              this.tools.fillRectShape(),
            );
      // Map back to world cell space for crisp preview
      const preview: Array<{ wx: number; wy: number }> = [];
      for (const p of pts) {
        const cp = mapCellPixelToTilePixel(
          p.x,
          p.y,
          this.project.tileWidth(),
          this.project.tileHeight(),
          false,
          false,
          0,
        );
        preview.push({
          wx: startCellX + (u.flipH ? this.project.tileWidth() - 1 - cp.x : cp.x),
          wy: startCellY + (u.flipV ? this.project.tileHeight() - 1 - cp.y : cp.y),
        });
      }
      this.shapePreview = preview;
      this.renderer.markDirty();
      return;
    }

    if (this.activeStrokeMode === 'offset' && this.offsetDrag) {
      const dx = hit.px - this.offsetDrag.startPxX;
      const dy = hit.py - this.offsetDrag.startPxY;
      if (dx !== this.offsetDrag.lastDx || dy !== this.offsetDrag.lastDy) {
        this.offsetDrag.lastDx = dx;
        this.offsetDrag.lastDy = dy;
        const shifted = offsetTileWrap(
          this.offsetDrag.before,
          this.project.tileWidth(),
          this.project.tileHeight(),
          dx,
          dy,
        );
        this.project.atlas.writeTilePixels(this.offsetDrag.tileId, shifted);
        this.project.bump();
        this.renderer.markDirty();
      }
    }
  }

  onPointerUp(ev: PointerEvent): void {
    const canvas = this.canvasRef().nativeElement;
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }

    if (this.panStart) {
      this.panStart = null;
      this.isPanning.set(false);
      return;
    }

    if (this.entityDrag) {
      this.entityDrag = null;
      return;
    }

    const tileLayer = this.project.activeTileLayer();

    if (this.activeStrokeMode === 'extract-tile' && this.extractDrag) {
      const d = this.extractDrag;
      this.extractDrag = null;
      this.activeStrokeMode = null;
      this.project.extractCellsToTileset(d.startTx, d.startTy, d.currTx, d.currTy);
      this.renderer.markDirty();
      return;
    }

    if (
      (this.activeStrokeMode === 'freehand-pencil' ||
        this.activeStrokeMode === 'freehand-eraser') &&
      tileLayer &&
      this.freehandStrokeBefore &&
      this.pixelStrokeChanged &&
      tileLayer.freehandPixels
    ) {
      this.project.commitFreehandChange(
        tileLayer.id,
        this.freehandStrokeBefore,
        new Uint8ClampedArray(tileLayer.freehandPixels),
        this.activeStrokeMode === 'freehand-eraser' ? 'Goma libre' : 'Lápiz libre',
      );
      this.freehandStrokeBefore = null;
    } else if (
      (this.activeStrokeMode === 'freehand-line' || this.activeStrokeMode === 'freehand-rect') &&
      tileLayer &&
      this.freehandShapeStart
    ) {
      const { sx, sy } = this.getLocalPoint(ev);
      const hit = screenToTile(
        this.camera,
        sx,
        sy,
        this.project.tileWidth(),
        this.project.tileHeight(),
      );
      const wx = Math.max(
        0,
        Math.min(
          this.project.mapWidth() * this.project.tileWidth() - 1,
          hit.tx * this.project.tileWidth() + hit.px,
        ),
      );
      const wy = Math.max(
        0,
        Math.min(
          this.project.mapHeight() * this.project.tileHeight() - 1,
          hit.ty * this.project.tileHeight() + hit.py,
        ),
      );
      const buf = this.project.ensureFreehandBuffer(tileLayer);
      const before = new Uint8ClampedArray(buf);
      const pts =
        this.activeStrokeMode === 'freehand-line'
          ? drawLinePixels(this.freehandShapeStart.wx, this.freehandShapeStart.wy, wx, wy)
          : drawRectPixels(
              this.freehandShapeStart.wx,
              this.freehandShapeStart.wy,
              wx,
              wy,
              this.tools.fillRectShape(),
            );
      let changed = false;
      const rgba: RGBA = hexToRgba(this.tools.activeColor(), 255);
      const worldW = this.project.mapWidth() * this.project.tileWidth();
      const worldH = this.project.mapHeight() * this.project.tileHeight();
      const tw = this.project.tileWidth();
      const th = this.project.tileHeight();
      const mapW = this.project.mapWidth();
      for (const p of pts) {
        const cIdx = Math.floor(p.y / th) * mapW + Math.floor(p.x / tw);
        if (tileLayer.cells[cIdx] !== 0) continue;
        if (setFreehandPixel(buf, worldW, worldH, p.x, p.y, rgba)) changed = true;
      }
      if (changed) {
        this.project.touchFreehand(tileLayer);
        this.project.commitFreehandChange(
          tileLayer.id,
          before,
          new Uint8ClampedArray(buf),
          this.activeStrokeMode === 'freehand-line' ? 'Línea libre' : 'Rectángulo libre',
        );
      }
      this.freehandShapeStart = null;
      this.shapePreview = null;
    } else if (
      this.activeStrokeMode === 'freehand-offset' &&
      tileLayer &&
      this.freehandOffsetDrag
    ) {
      if (
        (this.freehandOffsetDrag.lastDx !== 0 || this.freehandOffsetDrag.lastDy !== 0) &&
        tileLayer.freehandPixels
      ) {
        this.project.commitFreehandChange(
          tileLayer.id,
          this.freehandOffsetDrag.before,
          new Uint8ClampedArray(tileLayer.freehandPixels),
          'Offset Wrap libre',
        );
      }
      this.freehandOffsetDrag = null;
    } else if (
      (this.activeStrokeMode === 'tile-placer' ||
        this.activeStrokeMode === 'erase' ||
        this.activeStrokeMode === 'autotile' ||
        this.activeStrokeMode === 'autotile-erase') &&
      tileLayer
    ) {
      const deltas = Array.from(this.pendingCellDeltas.values());
      const label =
        this.activeStrokeMode === 'erase'
          ? 'Borrar tiles'
          : this.activeStrokeMode.startsWith('autotile')
            ? 'Auto-Tile'
            : 'Pintar tiles';
      this.project.commitCellDeltas(tileLayer.id, deltas, label);
      this.pendingCellDeltas.clear();
    } else if (
      (this.activeStrokeMode === 'pencil' || this.activeStrokeMode === 'eraser') &&
      this.pixelStrokeTileId > 0 &&
      this.pixelStrokeBefore &&
      this.pixelStrokeChanged
    ) {
      const after = this.project.atlas.readTilePixels(this.pixelStrokeTileId);
      if (after) {
        this.project.commitTilePixelChange(
          this.pixelStrokeTileId,
          this.pixelStrokeBefore,
          after,
          this.activeStrokeMode === 'eraser' ? 'Goma (en vivo)' : 'Lápiz (en vivo)',
        );
      }
    } else if (
      (this.activeStrokeMode === 'line' || this.activeStrokeMode === 'rect') &&
      this.shapeStart
    ) {
      const { sx, sy } = this.getLocalPoint(ev);
      const hit = screenToTile(
        this.camera,
        sx,
        sy,
        this.project.tileWidth(),
        this.project.tileHeight(),
      );
      const u = unpackCell(this.shapeStart.cell);
      const endPx = Math.max(0, Math.min(this.project.tileWidth() - 1, hit.px));
      const endPy = Math.max(0, Math.min(this.project.tileHeight() - 1, hit.py));
      const localEnd = mapCellPixelToTilePixel(
        endPx,
        endPy,
        this.project.tileWidth(),
        this.project.tileHeight(),
        u.flipH,
        u.flipV,
        u.rotation,
      );
      const before = this.project.atlas.readTilePixels(this.shapeStart.tileId);
      if (before) {
        const pts =
          this.activeStrokeMode === 'line'
            ? drawLinePixels(this.shapeStart.lx, this.shapeStart.ly, localEnd.x, localEnd.y)
            : drawRectPixels(
                this.shapeStart.lx,
                this.shapeStart.ly,
                localEnd.x,
                localEnd.y,
                this.tools.fillRectShape(),
              );
        const rgba: RGBA = hexToRgba(this.tools.activeColor(), 255);
        for (const p of pts) {
          this.project.atlas.setPixel(this.shapeStart.tileId, p.x, p.y, rgba);
        }
        const after = this.project.atlas.readTilePixels(this.shapeStart.tileId);
        if (after) {
          this.project.commitTilePixelChange(
            this.shapeStart.tileId,
            before,
            after,
            this.activeStrokeMode === 'line' ? 'Línea' : 'Rectángulo',
          );
        }
      }
      this.shapeStart = null;
      this.shapePreview = null;
    } else if (this.activeStrokeMode === 'offset' && this.offsetDrag) {
      if (this.offsetDrag.lastDx !== 0 || this.offsetDrag.lastDy !== 0) {
        const after = this.project.atlas.readTilePixels(this.offsetDrag.tileId);
        if (after) {
          this.project.commitTilePixelChange(
            this.offsetDrag.tileId,
            this.offsetDrag.before,
            after,
            'Offset Wrap',
          );
        }
      }
      this.offsetDrag = null;
    }

    this.activeStrokeMode = null;
    this.pixelStrokeTileId = 0;
    this.pixelStrokeBefore = null;
    this.freehandStrokeBefore = null;
    this.freehandShapeStart = null;
    this.freehandOffsetDrag = null;
    this.extractDrag = null;
    this.pixelStrokeChanged = false;
    this.renderer.markDirty();
  }

  private applyFreehandPoint(_layerId: string, wx: number, wy: number, erase: boolean): void {
    const layer = this.project.activeTileLayer();
    if (!layer || !layer.freehandPixels) return;
    const tw = this.project.tileWidth();
    const th = this.project.tileHeight();
    const mapW = this.project.mapWidth();
    const mapH = this.project.mapHeight();
    const tx = Math.floor(wx / tw);
    const ty = Math.floor(wy / th);
    if (tx < 0 || ty < 0 || tx >= mapW || ty >= mapH) return;
    // Skip cells already bound to a mapped tile so instanced tiles aren't overwritten
    if (layer.cells[ty * mapW + tx] !== 0) return;
    const rgba: RGBA = erase ? [0, 0, 0, 0] : hexToRgba(this.tools.activeColor(), 255);
    if (setFreehandPixel(layer.freehandPixels, mapW * tw, mapH * th, wx, wy, rgba)) {
      this.pixelStrokeChanged = true;
      this.project.touchFreehand(layer);
      this.renderer.markDirty();
    }
  }

  private applyTilePlacerCell(_layerId: string, idx: number, erase: boolean): void {
    const layer = this.project.activeTileLayer();
    if (!layer) return;
    const next = erase
      ? 0
      : packCell(
          this.tools.activeTileId(),
          this.tools.brushFlipH(),
          this.tools.brushFlipV(),
          this.tools.brushRotation(),
        );
    const prev = layer.cells[idx];
    if (prev === next) return;
    layer.cells[idx] = next;
    this.recordDelta({ index: idx, before: prev, after: next });
    this.renderer.markDirty();
  }

  private recordDelta(d: CellDelta): void {
    const existing = this.pendingCellDeltas.get(d.index);
    if (existing) {
      existing.after = d.after;
    } else {
      this.pendingCellDeltas.set(d.index, { ...d });
    }
  }

  private applyPixelPoint(tileId: number, lx: number, ly: number, erase: boolean): void {
    const rgba: RGBA = erase ? [0, 0, 0, 0] : hexToRgba(this.tools.activeColor(), 255);
    if (this.project.atlas.setPixel(tileId, lx, ly, rgba)) {
      this.pixelStrokeChanged = true;
      this.project.bump();
      this.renderer.markDirty();
    }
  }

  private handleEntityDown(sx: number, sy: number): void {
    let entLayer = this.project.activeEntityLayer();
    if (!entLayer) {
      const existing = this.project.layers().find((l) => l.type === 'entity');
      if (existing && existing.type === 'entity') {
        this.project.activeLayerId.set(existing.id);
        entLayer = existing;
      } else {
        this.project.addEntityLayer();
        entLayer = this.project.activeEntityLayer();
      }
    }
    if (!entLayer || entLayer.locked) return;

    const w = screenToWorld(this.camera, sx, sy);
    const hitEnt = [...entLayer.entities]
      .reverse()
      .find((e) => w.x >= e.x && w.x <= e.x + e.width && w.y >= e.y && w.y <= e.y + e.height);

    if (hitEnt) {
      this.project.selectedEntityId.set(hitEnt.id);
      this.entityDrag = {
        entityId: hitEnt.id,
        startWx: w.x,
        startWy: w.y,
        origX: hitEnt.x,
        origY: hitEnt.y,
      };
      this.renderer.markDirty();
      return;
    }

    const tw = this.project.tileWidth();
    const th = this.project.tileHeight();
    const nx = this.tools.snapEntitiesToGrid() ? Math.floor(w.x / tw) * tw : Math.round(w.x);
    const ny = this.tools.snapEntitiesToGrid() ? Math.floor(w.y / th) * th : Math.round(w.y);
    const ent: MapEntity = {
      id: `ent_${Math.random().toString(36).slice(2, 8)}`,
      name: `entity_${entLayer.entities.length + 1}`,
      kind: 'spawn',
      x: nx,
      y: ny,
      width: tw,
      height: th,
      color: this.tools.activeColor(),
      properties: {},
    };
    this.project.addEntity(entLayer.id, ent);
    this.renderer.markDirty();
  }
}
