import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-layers-panel',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="panel">
      <section class="section">
        <header class="sec-head">
          <span>Capas ({{ project.layers().length }})</span>
          <div class="head-actions">
            <button
              type="button"
              class="btn-xs"
              title="Nueva capa de tiles"
              (click)="project.addTileLayer()"
            >
              <app-icon name="plus" [size]="12" /> Tile
            </button>
            <button
              type="button"
              class="btn-xs"
              title="Nueva capa de entidades"
              (click)="project.addEntityLayer()"
            >
              <app-icon name="plus" [size]="12" /> Ent.
            </button>
            <button
              type="button"
              class="btn-xs"
              title="Proyectar a capa inferior (Apply down)"
              (click)="project.applyToNextLayerDown()"
            >
              <app-icon name="merge-down" [size]="12" />
            </button>
          </div>
        </header>

        <div class="layer-list">
          @for (layer of reversedLayers(); track layer.id) {
            <div
              class="layer-item"
              [class.active]="project.activeLayerId() === layer.id"
              (click)="selectLayer(layer.id, layer.type)"
            >
              <div class="layer-main">
                <button
                  type="button"
                  class="icon-btn"
                  [title]="layer.visible ? 'Ocultar' : 'Mostrar'"
                  (click)="toggleVisible($event, layer.id, layer.visible)"
                >
                  <app-icon [name]="layer.visible ? 'eye' : 'eye-off'" [size]="13" />
                </button>
                <button
                  type="button"
                  class="solo-btn"
                  [class.on]="layer.solo"
                  title="Solo"
                  (click)="toggleSolo($event, layer.id, layer.solo)"
                >
                  S
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  [title]="layer.locked ? 'Desbloquear' : 'Bloquear'"
                  (click)="toggleLock($event, layer.id, layer.locked)"
                >
                  <app-icon [name]="layer.locked ? 'lock' : 'unlock'" [size]="12" />
                </button>
                <span class="kind-badge" [class.ent]="layer.type === 'entity'">
                  {{ layer.type === 'entity' ? 'E' : 'T' }}
                </span>
                <span class="lname">{{ layer.name }}</span>
                <div class="order-btns">
                  <button
                    type="button"
                    class="icon-btn"
                    title="Subir capa"
                    (click)="move($event, layer.id, 1)"
                  >
                    <app-icon name="up" [size]="12" />
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    title="Bajar capa"
                    (click)="move($event, layer.id, -1)"
                  >
                    <app-icon name="down" [size]="12" />
                  </button>
                  <button
                    type="button"
                    class="icon-btn del"
                    title="Eliminar capa"
                    [disabled]="project.layers().length <= 1"
                    (click)="remove($event, layer.id)"
                  >
                    <app-icon name="trash" [size]="12" />
                  </button>
                </div>
              </div>
            </div>
          }
        </div>
      </section>

      @if (project.activeLayer(); as active) {
        <section class="section">
          <header class="sec-head">
            <span>Propiedades de Capa</span>
          </header>

          <label class="field">
            <span>Nombre</span>
            <input
              type="text"
              class="txt"
              [value]="active.name"
              (change)="project.updateLayer(active.id, { name: $any($event.target).value })"
            />
          </label>

          <label class="field">
            <span>Opacidad ({{ Math.round(active.opacity * 100) }}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              [value]="active.opacity"
              (input)="project.updateLayer(active.id, { opacity: +$any($event.target).value })"
            />
          </label>

          @if (active.type === 'tile') {
            <div class="two-col">
              <label class="field">
                <span>Parallax X</span>
                <input
                  type="number"
                  step="0.1"
                  class="txt mono"
                  [value]="active.parallaxX"
                  (change)="project.updateLayer(active.id, { parallaxX: +$any($event.target).value })"
                />
              </label>
              <label class="field">
                <span>Parallax Y</span>
                <input
                  type="number"
                  step="0.1"
                  class="txt mono"
                  [value]="active.parallaxY"
                  (change)="project.updateLayer(active.id, { parallaxY: +$any($event.target).value })"
                />
              </label>
            </div>
            <label class="check-row">
              <input
                type="checkbox"
                [checked]="active.solid"
                (change)="project.updateLayer(active.id, { solid: $any($event.target).checked })"
              />
              <span>Capa sólida completa (Divyr)</span>
            </label>
          }
        </section>

        @if (active.type === 'entity') {
          <section class="section">
            <header class="sec-head">
              <span>Entidades ({{ active.entities.length }})</span>
              <label class="snap-toggle">
                <input
                  type="checkbox"
                  [checked]="tools.snapEntitiesToGrid()"
                  (change)="tools.snapEntitiesToGrid.set($any($event.target).checked)"
                />
                Snap
              </label>
            </header>

            <div class="ent-list">
              @for (e of active.entities; track e.id) {
                <div
                  class="ent-item"
                  [class.selected]="project.selectedEntityId() === e.id"
                  (click)="project.selectedEntityId.set(e.id)"
                >
                  <span class="ent-dot" [style.background]="e.color"></span>
                  <span class="ename">{{ e.name }}</span>
                  <span class="ekind mono">{{ e.kind }}</span>
                  <button
                    type="button"
                    class="icon-btn del"
                    title="Eliminar entidad"
                    (click)="deleteEnt($event, e.id)"
                  >
                    <app-icon name="trash" [size]="12" />
                  </button>
                </div>
              } @empty {
                <div class="empty">Selecciona la herramienta Entidades (O) y haz clic en el mapa.</div>
              }
            </div>

            @if (project.selectedEntity(); as ent) {
              <div class="ent-inspector">
                <div class="two-col">
                  <label class="field">
                    <span>Nombre</span>
                    <input
                      type="text"
                      class="txt"
                      [value]="ent.name"
                      (change)="project.updateEntity(ent.id, { name: $any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>Tipo</span>
                    <input
                      type="text"
                      class="txt"
                      [value]="ent.kind"
                      (change)="project.updateEntity(ent.id, { kind: $any($event.target).value })"
                    />
                  </label>
                </div>
                <div class="four-col">
                  <label class="field">
                    <span>X</span>
                    <input
                      type="number"
                      class="txt mono"
                      [value]="ent.x"
                      (change)="project.updateEntity(ent.id, { x: +$any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>Y</span>
                    <input
                      type="number"
                      class="txt mono"
                      [value]="ent.y"
                      (change)="project.updateEntity(ent.id, { y: +$any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>W</span>
                    <input
                      type="number"
                      class="txt mono"
                      [value]="ent.width"
                      (change)="project.updateEntity(ent.id, { width: +$any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>H</span>
                    <input
                      type="number"
                      class="txt mono"
                      [value]="ent.height"
                      (change)="project.updateEntity(ent.id, { height: +$any($event.target).value })"
                    />
                  </label>
                </div>
                <label class="field">
                  <span>Color</span>
                  <input
                    type="color"
                    class="color-line"
                    [value]="ent.color"
                    (input)="project.updateEntity(ent.id, { color: $any($event.target).value })"
                  />
                </label>
                <label class="field">
                  <span>Propiedades JSON</span>
                  <textarea
                    class="txt area mono"
                    rows="2"
                    [value]="entPropsJson(ent.properties)"
                    (change)="updateEntProps(ent.id, $event)"
                  ></textarea>
                </label>
                @if (entJsonErr()) {
                  <span class="err">{{ entJsonErr() }}</span>
                }
              </div>
            }
          </section>
        }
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
      padding: 0 6px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      color: var(--text-primary);
      font-size: 11px;
      display: inline-flex;
      align-items: center;
      gap: 3px;
    }

    .btn-xs:hover {
      background: var(--accent-dim);
      border-color: var(--accent-border);
      color: var(--accent-hover);
    }

    .layer-list,
    .ent-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .layer-item,
    .ent-item {
      border-radius: var(--radius-sm);
      background: var(--bg-panel);
      border: 1px solid transparent;
      padding: 4px 5px;
      cursor: pointer;
    }

    .layer-item.active,
    .ent-item.selected {
      background: var(--accent-dim);
      border-color: var(--accent-border);
    }

    .layer-main {
      display: flex;
      align-items: center;
      gap: 3px;
    }

    .ent-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
    }

    .ent-dot {
      width: 9px;
      height: 9px;
      border-radius: 2px;
      flex-shrink: 0;
    }

    .lname,
    .ename {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12px;
    }

    .ekind {
      font-size: 10px;
      color: var(--text-muted);
    }

    .order-btns {
      display: inline-flex;
      align-items: center;
    }

    .icon-btn {
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .icon-btn:hover:not(:disabled) {
      color: var(--text-primary);
      background: rgba(255, 255, 255, 0.08);
    }

    .icon-btn.del:hover:not(:disabled) {
      color: var(--danger);
      background: var(--danger-dim);
    }

    .icon-btn:disabled {
      opacity: 0.28;
      cursor: default;
    }

    .solo-btn {
      width: 18px;
      height: 18px;
      padding: 0;
      border: 1px solid var(--border-subtle);
      border-radius: 3px;
      background: transparent;
      color: var(--text-muted);
      font-size: 9.5px;
      font-weight: 700;
    }

    .solo-btn.on {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .kind-badge {
      font-size: 9px;
      font-weight: 700;
      padding: 1px 4px;
      border-radius: 3px;
      background: var(--teal-dim);
      color: var(--teal);
    }

    .kind-badge.ent {
      background: var(--accent-dim);
      color: var(--accent-hover);
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 11px;
      color: var(--text-secondary);
    }

    .two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }

    .four-col {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
    }

    .txt {
      width: 100%;
      height: 25px;
      padding: 0 6px;
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      font-size: 11.5px;
    }

    .txt.area {
      height: auto;
      padding: 5px 6px;
      resize: vertical;
      font-size: 11px;
    }

    .color-line {
      width: 100%;
      height: 24px;
      padding: 0;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: transparent;
    }

    .check-row,
    .snap-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      cursor: pointer;
    }

    .ent-inspector {
      border-top: 1px solid var(--border-subtle);
      padding-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .empty {
      font-size: 11px;
      color: var(--text-muted);
      text-align: center;
      padding: 6px;
    }

    .err {
      font-size: 11px;
      color: var(--danger);
    }
  `,
})
export class LayersPanelComponent {
  readonly project = inject(ProjectStore);
  readonly tools = inject(ToolStore);
  readonly Math = Math;
  readonly entJsonErr = signal('');

  readonly reversedLayers = computed(() => [...this.project.layers()].reverse());

  selectLayer(id: string, type: 'tile' | 'entity'): void {
    this.project.activeLayerId.set(id);
    if (type === 'entity') {
      this.tools.setTool('entity');
    } else if (this.tools.activeTool() === 'entity') {
      this.tools.setTool('tile-placer');
    }
    this.project.bump();
  }

  toggleVisible(ev: MouseEvent, id: string, cur: boolean): void {
    ev.stopPropagation();
    this.project.updateLayer(id, { visible: !cur });
  }

  toggleSolo(ev: MouseEvent, id: string, cur: boolean): void {
    ev.stopPropagation();
    this.project.updateLayer(id, { solo: !cur });
  }

  toggleLock(ev: MouseEvent, id: string, cur: boolean): void {
    ev.stopPropagation();
    this.project.updateLayer(id, { locked: !cur });
  }

  move(ev: MouseEvent, id: string, dir: -1 | 1): void {
    ev.stopPropagation();
    this.project.moveLayer(id, dir);
  }

  remove(ev: MouseEvent, id: string): void {
    ev.stopPropagation();
    this.project.deleteLayer(id);
  }

  deleteEnt(ev: MouseEvent, id: string): void {
    ev.stopPropagation();
    this.project.deleteEntity(id);
  }

  entPropsJson(props: Record<string, string | number | boolean>): string {
    return JSON.stringify(props ?? {}, null, 2);
  }

  updateEntProps(id: string, ev: Event): void {
    const raw = (ev.target as HTMLTextAreaElement).value.trim();
    try {
      const parsed = raw ? JSON.parse(raw) : {};
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        this.entJsonErr.set('Debe ser un objeto JSON');
        return;
      }
      this.entJsonErr.set('');
      this.project.updateEntity(id, { properties: parsed });
    } catch {
      this.entJsonErr.set('JSON inválido');
    }
  }
}
