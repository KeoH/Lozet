import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { HistoryStore } from './core/commands/history.store';
import { UnsavedGuardService } from './core/services/unsaved-guard.service';
import { ProjectStore } from './core/state/project.store';
import { ToolStore } from './core/state/tool.store';
import { UiLayoutStore } from './core/state/ui-layout.store';
import { AutotilePanelComponent } from './features/autotile-panel/autotile-panel.component';
import { LayersPanelComponent } from './features/layers-panel/layers-panel.component';
import { StudioModalsComponent } from './features/modals/studio-modals.component';
import { UnsavedChangesModalComponent } from './features/modals/unsaved-changes-modal.component';
import { PalettePanelComponent } from './features/palette-panel/palette-panel.component';
import { TilesetPanelComponent } from './features/tileset-panel/tileset-panel.component';
import { ToolbarComponent } from './features/toolbar/toolbar.component';
import { TopbarComponent } from './features/topbar/topbar.component';
import { ViewportComponent } from './features/viewport/viewport.component';
import { WelcomeScreenComponent } from './features/welcome-screen/welcome-screen.component';
import { IconComponent } from './shared/icon.component';
import type { DockTab, ToolId } from './shared/models';

const TOOL_SHORTCUTS: Record<string, ToolId> = {
  b: 'tile-placer',
  '1': 'tile-placer',
  m: 'stamp',
  '2': 'stamp',
  a: 'autotile',
  '3': 'autotile',
  o: 'entity',
  '4': 'entity',
  p: 'pencil',
  '5': 'pencil',
  e: 'eraser',
  '6': 'eraser',
  l: 'line',
  '7': 'line',
  u: 'rect',
  '8': 'rect',
  f: 'bucket',
  '9': 'bucket',
  w: 'offset',
  i: 'eyedropper',
  x: 'extract-tile',
};

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    TopbarComponent,
    ToolbarComponent,
    ViewportComponent,
    TilesetPanelComponent,
    LayersPanelComponent,
    PalettePanelComponent,
    AutotilePanelComponent,
    StudioModalsComponent,
    UnsavedChangesModalComponent,
    WelcomeScreenComponent,
    IconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class AppComponent implements OnInit {
  readonly project = inject(ProjectStore);
  readonly history = inject(HistoryStore);
  readonly tools = inject(ToolStore);
  readonly layout = inject(UiLayoutStore);
  private readonly unsavedGuard = inject(UnsavedGuardService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly unsavedModal = viewChild.required(UnsavedChangesModalComponent);
  private handlingCloseRequest = false;

  readonly resizing = signal(false);

  ngOnInit(): void {
    this.unsavedGuard.register((req) => this.unsavedModal().confirm(req));
    this.destroyRef.onDestroy(() => this.unsavedGuard.unregister());
    void this.registerTauriCloseGuard();
  }

  private async registerTauriCloseGuard(): Promise<void> {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      const unlisten = await win.onCloseRequested(async (event) => {
        if (!this.project.hasActiveProject() || !this.project.dirty()) {
          return;
        }
        event.preventDefault();
        if (this.handlingCloseRequest) return;
        this.handlingCloseRequest = true;
        try {
          const choice = await this.unsavedModal().confirm({
            projectName: this.project.name(),
            actionLabel: 'cerrar la aplicación',
          });
          if (choice === 'save') {
            const saved = await this.project.saveProject(false);
            if (saved) {
              await win.destroy();
            }
          } else if (choice === 'discard') {
            await win.destroy();
          }
        } finally {
          this.handlingCloseRequest = false;
        }
      });
      this.destroyRef.onDestroy(() => unlisten());
    } catch {
      // Ignore outside Tauri runtime
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.project.hasActiveProject() && this.project.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  readonly dockTabs: Array<{ id: DockTab; label: string; icon: string }> = [
    { id: 'tileset', label: 'Tileset', icon: 'tile' },
    { id: 'layers', label: 'Capas', icon: 'layers' },
    { id: 'palette', label: 'Paleta', icon: 'palette' },
    { id: 'autotile', label: 'Auto', icon: 'autotile' },
  ];

  startDockResize(ev: PointerEvent): void {
    ev.preventDefault();
    this.resizing.set(true);
    const startX = ev.clientX;
    const startWidth = this.layout.rightDockWidth();

    const onMove = (e: PointerEvent) => {
      this.layout.setRightDockWidth(startWidth + (startX - e.clientX));
    };
    const onUp = () => {
      this.resizing.set(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  @HostListener('window:keydown', ['$event'])
  onKeydown(ev: KeyboardEvent): void {
    const mod = ev.ctrlKey || ev.metaKey;
    const key = ev.key.toLowerCase();

    if (mod && key === 'n') {
      ev.preventDefault();
      void this.unsavedGuard.confirmIfNeeded('crear un nuevo nivel').then((ok) => {
        if (ok) this.layout.openModal('newProject');
      });
      return;
    }
    if (mod && key === 'o') {
      ev.preventDefault();
      void this.unsavedGuard.confirmIfNeeded('abrir otro proyecto').then((ok) => {
        if (ok) void this.project.openProject();
      });
      return;
    }
    if (!this.project.hasActiveProject()) return;

    if (mod && ev.shiftKey && key === 'e') {
      ev.preventDefault();
      void this.project.repeatLastExport();
      return;
    }
    if (mod && key === 'e') {
      ev.preventDefault();
      this.layout.openModal('export');
      return;
    }
    if (mod && key === 's') {
      ev.preventDefault();
      void this.project.saveProject(ev.shiftKey);
      return;
    }
    if (mod && key === 'z') {
      ev.preventDefault();
      if (ev.shiftKey) this.history.redo();
      else this.history.undo();
      return;
    }
    if (mod && key === 'y') {
      ev.preventDefault();
      this.history.redo();
      return;
    }

    // Ignore single-letter tool shortcuts while typing or inside modal
    const target = ev.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    if (this.layout.activeModal() !== null) return;

    if (TOOL_SHORTCUTS[key]) {
      this.tools.setTool(TOOL_SHORTCUTS[key]);
      return;
    }
    if (key === 'r') this.tools.rotateCW();
    else if (key === 'h') this.tools.toggleFlipH();
    else if (key === 'v') this.tools.toggleFlipV();
    else if (key === 'g') this.tools.showGrid.update((v) => !v);
    else if (key === 'k') this.tools.showCollisions.update((v) => !v);
  }
}
