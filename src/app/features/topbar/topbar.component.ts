import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { HistoryStore } from '../../core/commands/history.store';
import { isTauriRuntime } from '../../core/services/tauri-ipc.service';
import { UnsavedGuardService } from '../../core/services/unsaved-guard.service';
import { ProjectStore } from '../../core/state/project.store';
import { ToolStore } from '../../core/state/tool.store';
import { UiLayoutStore } from '../../core/state/ui-layout.store';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar-shell">
      <div
        class="title-bar"
        data-tauri-drag-region
        (mousedown)="onDragMouseDown($event)"
        (dblclick)="onTitlebarDoubleClick($event)"
      >
        <button
          type="button"
          class="brand-btn"
          title="Inicio"
          aria-label="Inicio"
          (click)="closeProject()"
        >
          <img src="icon.svg" width="22" height="22" alt="Lozet" />
        </button>

        <nav class="menubar" role="menubar" aria-label="Menú principal" (keydown)="onMenubarKeydown($event)">
          <!-- Archivo -->
          <button
            id="menu-trigger-file"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-file"
            tabindex="0"
            style="anchor-name: --menu-file"
            (pointerenter)="onTriggerHover('menu-file')"
          >
            Archivo
          </button>
          <div id="menu-file" popover="auto" class="app-menu-popover" style="position-anchor: --menu-file">
            <div class="menu-list" role="menu">
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-file', openNew)">
                <span>Nuevo nivel…</span>
                <span class="shortcut">Ctrl+N</span>
              </button>
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-file', openTmap)">
                <span>Abrir .tmap…</span>
                <span class="shortcut">Ctrl+O</span>
              </button>
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-file', openImport)">
                <span>Importar PNG / Deduplicar…</span>
              </button>
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-file', loadDemo)">
                <span>Abrir nivel de ejemplo</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-file', save)"
              >
                <span>Guardar</span>
                <span class="shortcut">Ctrl+S</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-file', saveAs)"
              >
                <span>Guardar como…</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-file', openExport)"
              >
                <span>Exportar nivel…</span>
                <span class="shortcut">Ctrl+E</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-file', repeatExport)"
              >
                <span>Repetir última exportación</span>
                <span class="shortcut">Ctrl+Shift+E</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-file', closeProject)"
              >
                <span>Cerrar proyecto</span>
              </button>
            </div>
          </div>

          <!-- Editar -->
          <button
            id="menu-trigger-edit"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-edit"
            tabindex="-1"
            style="anchor-name: --menu-edit"
            (pointerenter)="onTriggerHover('menu-edit')"
          >
            Editar
          </button>
          <div id="menu-edit" popover="auto" class="app-menu-popover" style="position-anchor: --menu-edit">
            <div class="menu-list" role="menu">
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject() || !history.canUndo()"
                (click)="run('menu-edit', undo)"
              >
                <span>Deshacer {{ history.undoLabel() }}</span>
                <span class="shortcut">Ctrl+Z</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject() || !history.canRedo()"
                (click)="run('menu-edit', redo)"
              >
                <span>Rehacer {{ history.redoLabel() }}</span>
                <span class="shortcut">Ctrl+Y</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-edit', rotateBrush)"
              >
                <span>Rotar pincel 90°</span>
                <span class="shortcut">R</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-edit', flipH)"
              >
                <span>Espejar horizontal</span>
                <span class="shortcut">H</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-edit', flipV)"
              >
                <span>Espejar vertical</span>
                <span class="shortcut">V</span>
              </button>
            </div>
          </div>

          <!-- Capa -->
          <button
            id="menu-trigger-layer"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-layer"
            tabindex="-1"
            style="anchor-name: --menu-layer"
            (pointerenter)="onTriggerHover('menu-layer')"
          >
            Capa
          </button>
          <div id="menu-layer" popover="auto" class="app-menu-popover" style="position-anchor: --menu-layer">
            <div class="menu-list" role="menu">
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-layer', addTileLayer)"
              >
                <span>Nueva capa de tiles</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-layer', addEntityLayer)"
              >
                <span>Nueva capa de entidades</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-layer', projectDown)"
              >
                <span>Proyectar a capa inferior</span>
              </button>
            </div>
          </div>

          <!-- Tileset -->
          <button
            id="menu-trigger-tileset"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-tileset"
            tabindex="-1"
            style="anchor-name: --menu-tileset"
            (pointerenter)="onTriggerHover('menu-tileset')"
          >
            Tileset
          </button>
          <div id="menu-tileset" popover="auto" class="app-menu-popover" style="position-anchor: --menu-tileset">
            <div class="menu-list" role="menu">
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-tileset', addTile)"
              >
                <span>Añadir tile vacío</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-tileset', cloneTile)"
              >
                <span>Clonar tile activo (Unmap)</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-tileset', extractAll)"
              >
                <span>Extraer tiles del lienzo</span>
              </button>
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-tileset', cleanUnused)"
              >
                <span>Limpiar tiles sin usar</span>
              </button>
            </div>
          </div>

          <!-- Vista -->
          <button
            id="menu-trigger-view"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-view"
            tabindex="-1"
            style="anchor-name: --menu-view"
            (pointerenter)="onTriggerHover('menu-view')"
          >
            Vista
          </button>
          <div id="menu-view" popover="auto" class="app-menu-popover" style="position-anchor: --menu-view">
            <div class="menu-list" role="menu">
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-view', toggleGrid)">
                <span>{{ tools.showGrid() ? '✓ ' : '' }}Rejilla de tiles</span>
                <span class="shortcut">G</span>
              </button>
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-view', toggleCollisions)">
                <span>{{ tools.showCollisions() ? '✓ ' : '' }}Overlay de colisiones</span>
                <span class="shortcut">K</span>
              </button>
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-view', toggleInstances)">
                <span>{{ tools.highlightInstances() ? '✓ ' : '' }}Resaltar instancias</span>
              </button>
              <hr class="menu-sep" />
              <button
                type="button"
                class="menu-item"
                role="menuitem"
                [disabled]="!project.hasActiveProject()"
                (click)="run('menu-view', toggleDock)"
              >
                <span>Mostrar/ocultar panel derecho</span>
              </button>
            </div>
          </div>

          <!-- Ayuda -->
          <button
            id="menu-trigger-help"
            type="button"
            class="menu-trigger"
            role="menuitem"
            aria-haspopup="menu"
            popovertarget="menu-help"
            tabindex="-1"
            style="anchor-name: --menu-help"
            (pointerenter)="onTriggerHover('menu-help')"
          >
            Ayuda
          </button>
          <div id="menu-help" popover="auto" class="app-menu-popover" style="position-anchor: --menu-help">
            <div class="menu-list" role="menu">
              <button type="button" class="menu-item" role="menuitem" (click)="run('menu-help', openAbout)">
                <span>Acerca de Lozet</span>
              </button>
            </div>
          </div>
        </nav>

        <!-- Center project pill -->
        <div class="title-center" data-tauri-drag-region>
          @if (project.hasActiveProject()) {
            <span class="project-pill">
              <span class="dot" [class.dirty]="project.dirty()"></span>
              <span class="name">{{ project.name() }}</span>
              <span class="sep">·</span>
              <span class="meta mono">{{ project.mapWidth() }}×{{ project.mapHeight() }}</span>
              <span class="sep">·</span>
              <span class="meta mono">{{ project.tileWidth() }}px</span>
            </span>
          } @else {
            <span class="app-label">Lozet</span>
          }
        </div>

        <!-- Quick actions + window controls -->
        <div class="right-controls">
          @if (project.hasActiveProject()) {
            <button
              type="button"
              class="icon-action"
              [disabled]="!history.canUndo()"
              title="Deshacer (Ctrl+Z)"
              aria-label="Deshacer"
              (click)="history.undo()"
            >
              <app-icon name="undo" [size]="15" />
            </button>
            <button
              type="button"
              class="icon-action"
              [disabled]="!history.canRedo()"
              title="Rehacer (Ctrl+Y)"
              aria-label="Rehacer"
              (click)="history.redo()"
            >
              <app-icon name="redo" [size]="15" />
            </button>
            <button
              type="button"
              class="icon-action"
              [class.active]="!layout.rightDockCollapsed()"
              title="Mostrar/ocultar panel derecho"
              aria-label="Alternar panel derecho"
              (click)="layout.toggleRightDock()"
            >
              <app-icon name="panel-right" [size]="15" />
            </button>
          }

          @if (isTauri) {
            <div class="win-controls">
              <button type="button" class="win-btn" aria-label="Minimizar" (click)="minimize()">
                <app-icon name="minimize" [size]="13" />
              </button>
              <button type="button" class="win-btn" aria-label="Maximizar" (click)="toggleMaximize()">
                <app-icon name="maximize" [size]="11" />
              </button>
              <button type="button" class="win-btn close" aria-label="Cerrar" (click)="close()">
                <app-icon name="close" [size]="13" />
              </button>
            </div>
          }
        </div>
      </div>
    </header>
  `,
  styles: `
    :host {
      display: block;
      width: 100%;
      flex-shrink: 0;
    }

    .topbar-shell {
      height: 36px;
      flex-shrink: 0;
      background: var(--bg-panel);
      border-bottom: 1px solid var(--border-subtle);
      display: flex;
      align-items: stretch;
      z-index: 20;
    }

    .title-bar {
      flex: 1;
      display: grid;
      grid-template-columns: auto auto 1fr auto;
      align-items: center;
      gap: 6px;
      padding-left: 8px;
    }

    .brand-btn {
      width: 28px;
      height: 28px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .brand-btn:hover {
      background: var(--bg-surface-hover);
    }

    .menubar {
      display: inline-flex;
      align-items: center;
    }

    .menu-trigger {
      height: 26px;
      padding: 0 9px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-secondary);
      font-size: 12px;
      font-weight: 500;
    }

    .menu-trigger:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }

    .menu-list {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .menu-item {
      height: 28px;
      padding: 0 10px;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-primary);
      font-size: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 18px;
      text-align: left;
    }

    .menu-item:hover:not(:disabled) {
      background: var(--accent-dim);
      color: var(--accent-hover);
    }

    .menu-item:disabled {
      opacity: 0.38;
      cursor: default;
    }

    .menu-sep {
      border: 0;
      border-top: 1px solid var(--border-subtle);
      margin: 4px 2px;
    }

    .shortcut {
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: var(--text-muted);
    }

    .title-center {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      height: 100%;
    }

    .app-label {
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: var(--text-secondary);
    }

    .project-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      font-size: 11.5px;
      max-width: 420px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .project-pill .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--emerald);
      flex-shrink: 0;
    }

    .project-pill .dot.dirty {
      background: var(--accent);
    }

    .project-pill .name {
      font-weight: 600;
      color: var(--text-primary);
    }

    .project-pill .sep {
      color: var(--text-muted);
    }

    .project-pill .meta {
      color: var(--teal);
      font-size: 11px;
    }

    .right-controls {
      display: inline-flex;
      align-items: center;
      height: 100%;
      gap: 4px;
      padding-right: 4px;
    }

    .icon-action {
      width: 26px;
      height: 26px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .icon-action:hover:not(:disabled) {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }

    .icon-action.active {
      color: var(--accent-hover);
    }

    .icon-action:disabled {
      opacity: 0.3;
      cursor: default;
    }

    .win-controls {
      display: inline-flex;
      height: 100%;
      margin-left: 4px;
    }

    .win-btn {
      width: 38px;
      height: 100%;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-secondary);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .win-btn:hover {
      background: var(--bg-surface-hover);
      color: var(--text-primary);
    }

    .win-btn.close:hover {
      background: var(--danger);
      color: #fff;
    }
  `,
})
export class TopbarComponent {
  readonly project = inject(ProjectStore);
  readonly history = inject(HistoryStore);
  readonly tools = inject(ToolStore);
  readonly layout = inject(UiLayoutStore);
  private readonly unsavedGuard = inject(UnsavedGuardService);

  readonly isTauri = isTauriRuntime();
  readonly maximized = signal(false);

  private readonly menuIds = [
    'menu-file',
    'menu-edit',
    'menu-layer',
    'menu-tileset',
    'menu-view',
    'menu-help',
  ];

  run(popoverId: string, action: () => void): void {
    const el = document.getElementById(popoverId) as
      | (HTMLElement & { hidePopover?: () => void })
      | null;
    try {
      el?.hidePopover?.();
    } catch {
      // ignore if already closed
    }
    action();
  }

  onTriggerHover(targetId: string): void {
    const openMenu = this.menuIds
      .map(
        (id) =>
          document.getElementById(id) as
            | (HTMLElement & { hidePopover?: () => void; showPopover?: () => void })
            | null,
      )
      .find((el) => el?.matches(':popover-open'));
    if (!openMenu || openMenu.id === targetId) return;
    openMenu.hidePopover?.();
    const next = document.getElementById(targetId) as
      | (HTMLElement & { showPopover?: () => void })
      | null;
    next?.showPopover?.();
  }

  onMenubarKeydown(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const triggers = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.menubar > button.menu-trigger'),
    );
    const active = document.activeElement as HTMLButtonElement | null;
    const idx = triggers.indexOf(active!);
    if (idx < 0) return;
    event.preventDefault();
    const dir = event.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = (idx + dir + triggers.length) % triggers.length;
    triggers.forEach((t, i) => (t.tabIndex = i === nextIdx ? 0 : -1));
    const currentId = this.menuIds[idx];
    const nextId = this.menuIds[nextIdx];
    const cur = document.getElementById(currentId) as
      | (HTMLElement & { hidePopover?: () => void })
      | null;
    const wasOpen = cur?.matches(':popover-open');
    cur?.hidePopover?.();
    triggers[nextIdx].focus();
    if (wasOpen) {
      const nxt = document.getElementById(nextId) as
        | (HTMLElement & { showPopover?: () => void })
        | null;
      nxt?.showPopover?.();
    }
  }

  openNew = () =>
    void this.unsavedGuard.confirmIfNeeded('crear un nuevo nivel').then((ok) => {
      if (ok) this.layout.openModal('newProject');
    });
  loadDemo = () =>
    void this.unsavedGuard.confirmIfNeeded('abrir el nivel de ejemplo').then((ok) => {
      if (ok) {
        this.project.loadDemoProject();
        this.layout.toast('Nivel demo cargado', 'info');
      }
    });
  openTmap = () =>
    void this.unsavedGuard.confirmIfNeeded('abrir otro proyecto').then((ok) => {
      if (ok) void this.project.openProject();
    });
  save = () => void this.project.saveProject(false);
  saveAs = () => void this.project.saveProject(true);
  openImport = () => this.layout.openModal('import');
  openExport = () => this.layout.openModal('export');
  repeatExport = () => void this.project.repeatLastExport();
  closeProject = () =>
    void this.unsavedGuard.confirmIfNeeded('cerrar el proyecto').then((ok) => {
      if (ok) this.project.closeProject();
    });
  undo = () => this.history.undo();
  redo = () => this.history.redo();
  rotateBrush = () => this.tools.rotateCW();
  flipH = () => this.tools.toggleFlipH();
  flipV = () => this.tools.toggleFlipV();
  addTileLayer = () => this.project.addTileLayer();
  addEntityLayer = () => this.project.addEntityLayer();
  projectDown = () => this.project.applyToNextLayerDown();
  addTile = () => this.project.addEmptyTile();
  cloneTile = () => this.project.unmapCloneTile(this.tools.activeTileId());
  extractAll = () => this.project.extractAllFreehandTiles();
  cleanUnused = () => this.project.removeUnusedTiles();
  toggleGrid = () => this.tools.showGrid.update((v) => !v);
  toggleCollisions = () => this.tools.showCollisions.update((v) => !v);
  toggleInstances = () => this.tools.highlightInstances.update((v) => !v);
  toggleDock = () => this.layout.toggleRightDock();
  openAbout = () => this.layout.openModal('about');

  onDragMouseDown(event: MouseEvent): void {
    if (!this.isTauri || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, [popover]')) return;
    void getCurrentWindow().startDragging();
  }

  onTitlebarDoubleClick(event: MouseEvent): void {
    if (!this.isTauri) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, [popover]')) return;
    void this.toggleMaximize();
  }

  async minimize(): Promise<void> {
    if (this.isTauri) await getCurrentWindow().minimize();
  }

  async toggleMaximize(): Promise<void> {
    if (!this.isTauri) return;
    const win = getCurrentWindow();
    await win.toggleMaximize();
    this.maximized.set(await win.isMaximized());
  }

  async close(): Promise<void> {
    if (this.isTauri) await getCurrentWindow().close();
  }
}
