import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { packCell } from '../../core/engine/bit-packing';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { UiLayoutStore } from '../../core/state/ui-layout.store';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-tileset-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel">
      <section class="section">
        <header class="sec-head">
          <span>Tileset ({{ project.atlas.tileCount }})</span>
          <div class="head-actions">
            <button type="button" class="btn-xs" title="Zoom tileset" (click)="cycleZoom()">
              {{ zoom() }}×
            </button>
            <button type="button" class="btn-xs" title="Nuevo tile vacío" (click)="project.addEmptyTile()">
              <app-icon name="plus" [size]="12" />
            </button>
            <button
              type="button"
              class="btn-xs"
              title="Clonar tile activo (Unmap)"
              [disabled]="tools.activeTileId() <= 0 || project.atlas.tileCount === 0"
              (click)="project.unmapCloneTile(tools.activeTileId())"
            >
              <app-icon name="clone" [size]="12" />
            </button>
            <button
              type="button"
              class="btn-xs"
              title="Limpiar tiles sin usar"
              [disabled]="project.atlas.tileCount === 0"
              (click)="project.removeUnusedTiles()"
            >
              <app-icon name="trash" [size]="12" />
            </button>
          </div>
        </header>

        <div class="atlas-wrap pixel-checker studio-scroll">
          @if (project.atlas.tileCount === 0) {
            <div class="empty-atlas">
              <span>Tileset vacío</span>
              <span class="empty-sub">Dibuja directamente en el lienzo y extrae con <strong>X</strong>, pulsa <strong>+</strong> o importa un PNG.</span>
            </div>
          } @else {
            <canvas
              #atlasCanvas
              class="atlas-canvas pixelated"
              (pointerdown)="onPointerDown($event)"
              (pointermove)="onPointerMove($event)"
              (pointerup)="onPointerUp($event)"
            ></canvas>
          }
        </div>

        <div class="foot-row">
          <button
            type="button"
            class="btn-xs"
            title="Extraer todos los tiles dibujados en la capa activa"
            (click)="project.extractAllFreehandTiles()"
          >
            <app-icon name="extract" [size]="12" /> Extraer
          </button>
          <button type="button" class="btn-xs accent" (click)="layout.openModal('import')">
            <app-icon name="import" [size]="12" /> Importar PNG
          </button>
        </div>
      </section>

      @if (tools.activeTileId() > 0 && project.atlas.tileCount > 0) {
      <section class="section">
        <header class="sec-head">
          <span>Inspector Tile #{{ tools.activeTileId() }}</span>
        </header>

        <label class="field">
          <span>Nombre / alias (Divyr)</span>
          <input
            type="text"
            class="txt"
            [value]="project.activeTileMetadata().name"
            (change)="updateName($event)"
          />
        </label>

        <label class="check-row">
          <input
            type="checkbox"
            [checked]="project.activeTileMetadata().solid"
            (change)="updateSolid($event)"
          />
          <span>Sólido (colisión)</span>
        </label>

        <label class="field">
          <span>Tags (separados por coma)</span>
          <input
            type="text"
            class="txt"
            placeholder="ground, walkable"
            [value]="project.activeTileMetadata().tags.join(', ')"
            (change)="updateTags($event)"
          />
        </label>

        <label class="field">
          <span>Propiedades JSON</span>
          <textarea
            class="txt area mono"
            rows="3"
            [value]="propsJson()"
            (change)="updateProps($event)"
          ></textarea>
        </label>
        @if (propsError()) {
          <span class="err">{{ propsError() }}</span>
        }
      </section>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px;
    }

    .section {
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-md);
      padding: 9px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sec-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-secondary);
      gap: 4px;
    }

    .head-actions {
      display: inline-flex;
      gap: 3px;
    }

    .btn-xs {
      height: 22px;
      min-width: 22px;
      padding: 0 5px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      color: var(--text-primary);
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
    }

    .btn-xs:hover {
      background: var(--bg-surface-hover);
      border-color: var(--accent-border);
    }

    .btn-xs.accent {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .atlas-wrap {
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      max-height: 280px;
      min-height: 76px;
      overflow: auto;
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 6px;
    }

    .empty-atlas {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 3px;
      padding: 12px 10px;
      font-size: 12px;
      color: var(--text-secondary);
      background: rgba(13, 16, 23, 0.72);
      border-radius: var(--radius-sm);
    }

    .empty-sub {
      font-size: 11px;
      color: var(--text-muted);
    }

    .atlas-canvas {
      display: block;
      cursor: crosshair;
      touch-action: none;
    }

    .foot-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .hint {
      font-size: 11px;
      color: var(--text-muted);
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 11px;
      color: var(--text-secondary);
    }

    .check-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      cursor: pointer;
    }

    .txt {
      width: 100%;
      height: 26px;
      padding: 0 7px;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      font-size: 12px;
    }

    .txt.area {
      height: auto;
      padding: 6px 7px;
      resize: vertical;
      font-size: 11px;
    }

    .err {
      font-size: 11px;
      color: var(--danger);
    }
  `,
})
export class TilesetPanelComponent implements AfterViewInit {
  readonly project = inject(ProjectStore);
  readonly tools = inject(ToolStore);
  readonly layout = inject(UiLayoutStore);

  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('atlasCanvas');

  readonly zoom = signal(2);
  readonly propsError = signal('');

  private dragging = false;
  private dragStart: { col: number; row: number } | null = null;
  private dragCurrent: { col: number; row: number } | null = null;

  constructor() {
    effect(() => {
      this.project.renderTick();
      this.tools.activeTileId();
      this.tools.activeStamp();
      this.zoom();
      this.drawAtlas();
    });
  }

  ngAfterViewInit(): void {
    this.drawAtlas();
  }

  propsJson(): string {
    return JSON.stringify(this.project.activeTileMetadata().properties ?? {}, null, 2);
  }

  cycleZoom(): void {
    this.zoom.update((z) => (z >= 4 ? 1 : z + 1));
  }

  private drawAtlas(): void {
    const el = this.canvasRef()?.nativeElement;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;

    const atlas = this.project.atlas;
    const z = this.zoom();
    const tw = atlas.tileWidth;
    const th = atlas.tileHeight;
    const w = atlas.atlasWidth * z;
    const h = atlas.atlasHeight * z;
    if (el.width !== w || el.height !== h) {
      el.width = w;
      el.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    if (atlas.canvas) {
      ctx.drawImage(atlas.canvas, 0, 0, w, h);
    }

    // Tile grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= atlas.columns; x++) {
      const px = Math.round(x * tw * z) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
    }
    for (let y = 0; y <= atlas.rows; y++) {
      const py = Math.round(y * th * z) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
    }

    // Selection highlight
    if (this.dragStart && this.dragCurrent) {
      const minC = Math.min(this.dragStart.col, this.dragCurrent.col);
      const maxC = Math.max(this.dragStart.col, this.dragCurrent.col);
      const minR = Math.min(this.dragStart.row, this.dragCurrent.row);
      const maxR = Math.max(this.dragStart.row, this.dragCurrent.row);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        minC * tw * z + 1,
        minR * th * z + 1,
        (maxC - minC + 1) * tw * z - 2,
        (maxR - minR + 1) * th * z - 2,
      );
    } else {
      const tid = this.tools.activeTileId();
      if (tid >= 1 && tid <= atlas.tileCount) {
        const idx = tid - 1;
        const c = idx % atlas.columns;
        const r = Math.floor(idx / atlas.columns);
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.strokeRect(c * tw * z + 1, r * th * z + 1, tw * z - 2, th * z - 2);
      }
    }
  }

  private pointerToTile(ev: PointerEvent): { col: number; row: number; tileId: number } | null {
    const el = this.canvasRef()?.nativeElement;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const z = this.zoom();
    const col = Math.floor((ev.clientX - rect.left) / (this.project.atlas.tileWidth * z));
    const row = Math.floor((ev.clientY - rect.top) / (this.project.atlas.tileHeight * z));
    if (col < 0 || row < 0 || col >= this.project.atlas.columns || row >= this.project.atlas.rows) {
      return null;
    }
    const tileId = row * this.project.atlas.columns + col + 1;
    if (tileId < 1 || tileId > this.project.atlas.tileCount) return null;
    return { col, row, tileId };
  }

  onPointerDown(ev: PointerEvent): void {
    const hit = this.pointerToTile(ev);
    if (!hit) return;
    this.dragging = true;
    this.dragStart = { col: hit.col, row: hit.row };
    this.dragCurrent = { col: hit.col, row: hit.row };
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    this.drawAtlas();
  }

  onPointerMove(ev: PointerEvent): void {
    if (!this.dragging) return;
    const hit = this.pointerToTile(ev);
    if (!hit) return;
    this.dragCurrent = { col: hit.col, row: hit.row };
    this.drawAtlas();
  }

  onPointerUp(_ev: PointerEvent): void {
    if (!this.dragging || !this.dragStart || !this.dragCurrent) return;
    this.dragging = false;
    const minC = Math.min(this.dragStart.col, this.dragCurrent.col);
    const maxC = Math.max(this.dragStart.col, this.dragCurrent.col);
    const minR = Math.min(this.dragStart.row, this.dragCurrent.row);
    const maxR = Math.max(this.dragStart.row, this.dragCurrent.row);
    const cols = this.project.atlas.columns;
    const w = maxC - minC + 1;
    const h = maxR - minR + 1;

    if (w === 1 && h === 1) {
      const tid = minR * cols + minC + 1;
      this.tools.selectSingleTile(tid);
      if (this.tools.activeTool() === 'stamp') {
        this.tools.setTool('tile-placer');
      }
    } else {
      const cells: number[] = [];
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const tid = r * cols + c + 1;
          cells.push(tid <= this.project.atlas.tileCount ? packCell(tid) : 0);
        }
      }
      this.tools.activeTileId.set(minR * cols + minC + 1);
      this.tools.activeStamp.set({ width: w, height: h, cells });
      this.tools.setTool('stamp');
    }

    this.dragStart = null;
    this.dragCurrent = null;
    this.drawAtlas();
  }

  updateName(ev: Event): void {
    const val = (ev.target as HTMLInputElement).value.trim();
    this.project.updateTileMetadata(this.tools.activeTileId(), { name: val });
  }

  updateSolid(ev: Event): void {
    const checked = (ev.target as HTMLInputElement).checked;
    this.project.updateTileMetadata(this.tools.activeTileId(), { solid: checked });
  }

  updateTags(ev: Event): void {
    const raw = (ev.target as HTMLInputElement).value;
    const tags = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    this.project.updateTileMetadata(this.tools.activeTileId(), { tags });
  }

  updateProps(ev: Event): void {
    const raw = (ev.target as HTMLTextAreaElement).value.trim();
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        this.propsError.set('Debe ser un objeto JSON clave-valor');
        return;
      }
      this.propsError.set('');
      this.project.updateTileMetadata(this.tools.activeTileId(), { properties: parsed });
    } catch {
      this.propsError.set('JSON inválido');
    }
  }
}
