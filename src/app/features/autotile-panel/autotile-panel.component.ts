import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { IconComponent } from '../../shared/icon.component';

interface MaskDef {
  mask: number;
  n: boolean;
  e: boolean;
  s: boolean;
  w: boolean;
}

@Component({
  selector: 'app-autotile-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel">
      <section class="section">
        <header class="sec-head">
          <span>Terrenos (4-bit NESW)</span>
          <button type="button" class="btn-xs" (click)="addTerrain()">
            <app-icon name="plus" [size]="12" /> Nuevo
          </button>
        </header>

        <div class="new-row">
          <input
            type="text"
            class="txt"
            placeholder="Nombre del terreno…"
            [value]="newName()"
            (input)="newName.set($any($event.target).value)"
          />
        </div>

        <div class="terrain-list">
          @for (t of project.terrains(); track t.id) {
            <div
              class="terrain-item"
              [class.active]="tools.activeTerrainId() === t.id"
              (click)="selectTerrain(t.id)"
            >
              <span class="name">{{ t.name }}</span>
              <button
                type="button"
                class="icon-btn"
                title="Eliminar terreno"
                (click)="deleteTerrain($event, t.id)"
              >
                <app-icon name="trash" [size]="13" />
              </button>
            </div>
          } @empty {
            <div class="empty">Crea un terreno para configurar sus bordes automáticos.</div>
          }
        </div>
      </section>

      @if (activeTerrain(); as terrain) {
        <section class="section">
          <header class="sec-head">
            <span>Máscaras ({{ terrain.name }})</span>
            <button
              type="button"
              class="btn-xs"
              title="Asignar tile activo a las 16 máscaras"
              (click)="project.fillAllTerrainMasks(terrain.id, tools.activeTileId())"
            >
              Rellenar con #{{ tools.activeTileId() }}
            </button>
          </header>
          <p class="helper">
            Clic asigna el tile activo (<strong>#{{ tools.activeTileId() }}</strong>). Shift+Clic añade variante aleatoria.
          </p>

          <div class="mask-grid">
            @for (m of masks; track m.mask) {
              <button
                type="button"
                class="mask-card"
                [title]="'Máscara ' + m.mask + ' (N:' + (m.n ? 1 : 0) + ' E:' + (m.e ? 1 : 0) + ' S:' + (m.s ? 1 : 0) + ' W:' + (m.w ? 1 : 0) + ')'"
                (click)="assignMask($event, terrain.id, m.mask)"
              >
                <div class="mini-cross">
                  <span class="c-cell"></span>
                  <span class="c-cell" [class.on]="m.n"></span>
                  <span class="c-cell"></span>
                  <span class="c-cell" [class.on]="m.w"></span>
                  <span class="c-cell center"></span>
                  <span class="c-cell" [class.on]="m.e"></span>
                  <span class="c-cell"></span>
                  <span class="c-cell" [class.on]="m.s"></span>
                  <span class="c-cell"></span>
                </div>
                <span class="mask-val mono">{{ maskSummary(terrain.rules[m.mask]) }}</span>
              </button>
            }
          </div>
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
      gap: 6px;
    }

    .btn-xs {
      height: 22px;
      padding: 0 7px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      color: var(--text-primary);
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .btn-xs:hover {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .txt {
      width: 100%;
      height: 26px;
      padding: 0 8px;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      font-size: 12px;
    }

    .terrain-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .terrain-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      border: 1px solid transparent;
      cursor: pointer;
      font-size: 12px;
    }

    .terrain-item.active {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .icon-btn {
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .icon-btn:hover {
      color: var(--danger);
      background: var(--danger-dim);
    }

    .helper {
      margin: 0;
      font-size: 11px;
      color: var(--text-muted);
      line-height: 1.35;
    }

    .empty {
      font-size: 11.5px;
      color: var(--text-muted);
      text-align: center;
      padding: 8px;
    }

    .mask-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 5px;
    }

    .mask-card {
      background: var(--bg-panel);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      padding: 5px 3px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
    }

    .mask-card:hover {
      border-color: var(--accent-border);
      background: var(--accent-dim);
    }

    .mini-cross {
      display: grid;
      grid-template-columns: repeat(3, 6px);
      grid-template-rows: repeat(3, 6px);
      gap: 1px;
    }

    .c-cell {
      width: 6px;
      height: 6px;
      border-radius: 1px;
      background: rgba(255, 255, 255, 0.05);
    }

    .c-cell.on {
      background: var(--teal);
    }

    .c-cell.center {
      background: var(--accent);
    }

    .mask-val {
      font-size: 9.5px;
      color: var(--text-secondary);
    }
  `,
})
export class AutotilePanelComponent {
  readonly project = inject(ProjectStore);
  readonly tools = inject(ToolStore);
  readonly newName = signal('');

  readonly masks: MaskDef[] = Array.from({ length: 16 }, (_, mask) => ({
    mask,
    n: (mask & 1) !== 0,
    e: (mask & 2) !== 0,
    s: (mask & 4) !== 0,
    w: (mask & 8) !== 0,
  }));

  readonly activeTerrain = computed(() => {
    const id = this.tools.activeTerrainId();
    return this.project.terrains().find((t) => t.id === id) ?? null;
  });

  addTerrain(): void {
    this.project.addTerrain(this.newName() || `Terreno ${this.project.terrains().length + 1}`);
    this.newName.set('');
    this.tools.setTool('autotile');
  }

  selectTerrain(id: string): void {
    this.tools.activeTerrainId.set(id);
    this.tools.setTool('autotile');
  }

  deleteTerrain(ev: MouseEvent, id: string): void {
    ev.stopPropagation();
    this.project.deleteTerrain(id);
  }

  assignMask(ev: MouseEvent, terrainId: string, mask: number): void {
    const activeTid = this.tools.activeTileId();
    if (activeTid <= 0) return;
    const terrain = this.project.terrains().find((t) => t.id === terrainId);
    if (!terrain) return;
    const current = terrain.rules[String(mask)] ?? [];
    if (ev.shiftKey) {
      if (!current.includes(activeTid)) {
        this.project.setTerrainRuleMask(terrainId, mask, [...current, activeTid]);
      }
    } else {
      this.project.setTerrainRuleMask(terrainId, mask, [activeTid]);
    }
  }

  maskSummary(ids: number[] | undefined): string {
    if (!ids || ids.length === 0) return '—';
    return ids.length === 1 ? `#${ids[0]}` : `${ids.length}v`;
  }
}
