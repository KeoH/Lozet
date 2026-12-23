import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { IconComponent } from '../../shared/icon.component';
import type { ToolId } from '../../shared/models';

interface ToolItem {
  id: ToolId;
  label: string;
  icon: string;
  shortcut: string;
}

@Component({
  selector: 'app-toolbar',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="toolbar" aria-label="Herramientas">
      <div class="group" aria-label="Nivel">
        @for (t of levelTools; track t.id) {
          <button
            type="button"
            class="tool-btn"
            [class.active]="tools.activeTool() === t.id"
            [title]="t.label + ' (' + t.shortcut + ')'"
            [attr.aria-label]="t.label"
            [attr.aria-pressed]="tools.activeTool() === t.id"
            (click)="tools.setTool(t.id)"
          >
            <app-icon [name]="t.icon" [size]="17" />
          </button>
        }
      </div>

      <hr class="sep" />

      <div class="group" aria-label="Pixel Art en vivo">
        @for (t of pixelTools; track t.id) {
          <button
            type="button"
            class="tool-btn"
            [class.active]="tools.activeTool() === t.id"
            [class.teal]="tools.activeTool() === t.id"
            [title]="t.label + ' (' + t.shortcut + ')'"
            [attr.aria-label]="t.label"
            [attr.aria-pressed]="tools.activeTool() === t.id"
            (click)="tools.setTool(t.id)"
          >
            <app-icon [name]="t.icon" [size]="17" />
          </button>
        }
      </div>

      <hr class="sep" />

      <div class="group" aria-label="Transformación">
        <button
          type="button"
          class="tool-btn small"
          [class.has-state]="tools.brushRotation() !== 0"
          title="Rotar 90° (R)"
          aria-label="Rotar 90 grados"
          (click)="tools.rotateCW()"
        >
          <app-icon name="rotate" [size]="15" />
        </button>
        <button
          type="button"
          class="tool-btn small"
          [class.has-state]="tools.brushFlipH()"
          title="Espejar horizontal (H)"
          aria-label="Espejar horizontal"
          (click)="tools.toggleFlipH()"
        >
          <app-icon name="flip-h" [size]="15" />
        </button>
        <button
          type="button"
          class="tool-btn small"
          [class.has-state]="tools.brushFlipV()"
          title="Espejar vertical (V)"
          aria-label="Espejar vertical"
          (click)="tools.toggleFlipV()"
        >
          <app-icon name="flip-v" [size]="15" />
        </button>
        <button
          type="button"
          class="tool-btn small"
          title="Clonar / desvincular tile activo (Unmap)"
          aria-label="Clonar tile activo"
          (click)="project.unmapCloneTile(tools.activeTileId())"
        >
          <app-icon name="clone" [size]="15" />
        </button>
      </div>

      <div class="spacer"></div>

      <hr class="sep" />

      <div class="group" aria-label="Vistas superpuestas">
        <button
          type="button"
          class="tool-btn small"
          [class.toggle-on]="tools.showGrid()"
          title="Rejilla de tiles (G)"
          aria-label="Alternar rejilla"
          [attr.aria-pressed]="tools.showGrid()"
          (click)="tools.showGrid.update(toggle)"
        >
          <app-icon name="grid" [size]="15" />
        </button>
        <button
          type="button"
          class="tool-btn small"
          [class.toggle-on]="tools.showCollisions()"
          title="Overlay de colisiones (K)"
          aria-label="Alternar colisiones"
          [attr.aria-pressed]="tools.showCollisions()"
          (click)="tools.showCollisions.update(toggle)"
        >
          <app-icon name="shield" [size]="15" />
        </button>
        <button
          type="button"
          class="tool-btn small"
          [class.toggle-on]="tools.highlightInstances()"
          title="Resaltar instancias del tile activo"
          aria-label="Resaltar instancias"
          [attr.aria-pressed]="tools.highlightInstances()"
          (click)="tools.highlightInstances.update(toggle)"
        >
          <app-icon name="instances" [size]="15" />
        </button>
      </div>

      <div class="color-swatch" [style.background]="tools.activeColor()" [title]="'Color activo: ' + tools.activeColor()"></div>
    </aside>
  `,
  styles: `
    :host {
      display: flex;
      flex-shrink: 0;
    }

    .toolbar {
      width: 44px;
      flex-shrink: 0;
      background: var(--bg-panel);
      border-right: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 6px 0 8px;
      gap: 4px;
      overflow-y: auto;
    }

    .group {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
    }

    .sep {
      width: 24px;
      border: 0;
      border-top: 1px solid var(--border-subtle);
      margin: 3px 0;
    }

    .spacer {
      flex: 1;
    }

    .tool-btn {
      width: 32px;
      height: 32px;
      padding: 0;
      border: 1px solid transparent;
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .tool-btn.small {
      width: 30px;
      height: 28px;
    }

    .tool-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }

    .tool-btn.active {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .tool-btn.active.teal {
      background: var(--teal-dim);
      border-color: var(--teal-border);
      color: var(--teal);
    }

    .tool-btn.has-state {
      color: var(--accent-hover);
      background: rgba(245, 158, 11, 0.1);
    }

    .tool-btn.toggle-on {
      color: var(--teal);
      background: rgba(45, 212, 191, 0.1);
    }

    .color-swatch {
      width: 24px;
      height: 24px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--border-strong);
      margin-top: 4px;
      flex-shrink: 0;
    }
  `,
})
export class ToolbarComponent {
  readonly tools = inject(ToolStore);
  readonly project = inject(ProjectStore);

  readonly levelTools: ToolItem[] = [
    { id: 'tile-placer', label: 'Tile Placer', icon: 'tile', shortcut: 'B' },
    { id: 'stamp', label: 'Stamp Multitile', icon: 'stamp', shortcut: 'M' },
    { id: 'autotile', label: 'Auto-Tile (4-bit)', icon: 'autotile', shortcut: 'A' },
    { id: 'entity', label: 'Entidades', icon: 'entity', shortcut: 'O' },
  ];

  readonly pixelTools: ToolItem[] = [
    { id: 'pencil', label: 'Lápiz (en vivo)', icon: 'pencil', shortcut: 'P' },
    { id: 'eraser', label: 'Goma (en vivo)', icon: 'eraser', shortcut: 'E' },
    { id: 'line', label: 'Línea', icon: 'line', shortcut: 'L' },
    { id: 'rect', label: 'Rectángulo', icon: 'rect', shortcut: 'U' },
    { id: 'bucket', label: 'Bote (Shift = vecinos)', icon: 'bucket', shortcut: 'F' },
    { id: 'offset', label: 'Offset Wrap (seamless)', icon: 'offset', shortcut: 'W' },
    { id: 'eyedropper', label: 'Cuentagotas de color', icon: 'eyedropper', shortcut: 'I' },
    { id: 'extract-tile', label: 'Extraer al Tileset', icon: 'extract', shortcut: 'X' },
  ];

  toggle = (v: boolean) => !v;
}
