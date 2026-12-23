import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TauriIpcService } from '../../core/services/tauri-ipc.service';
import { ProjectStore } from '../../core/state/project.store';
import { UiLayoutStore } from '../../core/state/ui-layout.store';
import type { ExportFormat } from '../../shared/models';

@Component({
  selector: 'app-studio-modals',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- New Project Modal (native dialog per Modern Web Guidance) -->
    <dialog
      #newDlg
      class="studio-dialog"
      closedby="any"
      aria-labelledby="dlg-new-title"
      (close)="onNativeClose(newDlg)"
    >
      <div class="dlg-head">
        <h1 id="dlg-new-title">Nuevo nivel</h1>
      </div>
      <form method="dialog" class="dlg-body" (submit)="submitNew($event)">
        <label class="field">
          <span>Nombre</span>
          <input
            type="text"
            class="txt"
            autofocus
            [value]="newName()"
            (input)="newName.set($any($event.target).value)"
          />
        </label>
        <div class="grid-2">
          <label class="field">
            <span>Ancho mapa (tiles)</span>
            <input
              type="number"
              class="txt mono"
              min="4"
              max="256"
              [value]="newMapW()"
              (input)="newMapW.set(+$any($event.target).value)"
            />
          </label>
          <label class="field">
            <span>Alto mapa (tiles)</span>
            <input
              type="number"
              class="txt mono"
              min="4"
              max="256"
              [value]="newMapH()"
              (input)="newMapH.set(+$any($event.target).value)"
            />
          </label>
        </div>
        <label class="field">
          <span>Tamaño de tile (px)</span>
          <select class="txt mono" [value]="newTileSize()" (change)="newTileSize.set(+$any($event.target).value)">
            <option value="8">8</option>
            <option value="16">16</option>
            <option value="24">24</option>
            <option value="32">32</option>
            <option value="64">64</option>
          </select>
        </label>
        <div class="dlg-foot">
          <button type="submit" value="cancel" class="btn">Cancelar</button>
          <button type="submit" value="create" class="btn primary">Crear nivel</button>
        </div>
      </form>
    </dialog>

    <!-- Import PNG / Deduplicate Modal -->
    <dialog
      #importDlg
      class="studio-dialog"
      closedby="any"
      aria-labelledby="dlg-import-title"
      (close)="onNativeClose(importDlg)"
    >
      <div class="dlg-head">
        <h1 id="dlg-import-title">Importar PNG / Deduplicar (Rust)</h1>
      </div>
      <div class="dlg-body">
        <div class="path-row">
          <input
            type="text"
            class="txt mono"
            placeholder="Ruta del PNG o mockup…"
            [value]="importPath()"
            (input)="importPath.set($any($event.target).value)"
          />
          <button type="button" class="btn" (click)="browseImportImage()">Elegir…</button>
        </div>
        <div class="grid-4">
          <label class="field">
            <span>Tile W</span>
            <input type="number" class="txt mono" min="4" [value]="impTileW()" (input)="impTileW.set(+$any($event.target).value)" />
          </label>
          <label class="field">
            <span>Tile H</span>
            <input type="number" class="txt mono" min="4" [value]="impTileH()" (input)="impTileH.set(+$any($event.target).value)" />
          </label>
          <label class="field">
            <span>Margen</span>
            <input type="number" class="txt mono" min="0" [value]="impMargin()" (input)="impMargin.set(+$any($event.target).value)" />
          </label>
          <label class="field">
            <span>Espacio</span>
            <input type="number" class="txt mono" min="0" [value]="impSpacing()" (input)="impSpacing.set(+$any($event.target).value)" />
          </label>
        </div>
        <label class="check-row">
          <input type="checkbox" [checked]="impDedup()" (change)="impDedup.set($any($event.target).checked)" />
          <span>Deduplicar tiles idénticos automáticamente</span>
        </label>
        <label class="check-row">
          <input type="checkbox" [checked]="impTransforms()" (change)="impTransforms.set($any($event.target).checked)" />
          <span>Detectar rotaciones y espejados (grupo D4)</span>
        </label>
        @if (!ipc.isTauri) {
          <p class="note">Nota: la deduplicación nativa en Rust se ejecuta al abrir Lozet con Tauri.</p>
        }
        <div class="dlg-foot">
          <button type="button" class="btn" (click)="layout.closeModal()">Cancelar</button>
          <button type="button" class="btn primary" [disabled]="!importPath() || !ipc.isTauri" (click)="runImport()">
            Importar y compactar
          </button>
        </div>
      </div>
    </dialog>

    <!-- Export Level Modal -->
    <dialog
      #exportDlg
      class="studio-dialog"
      closedby="any"
      aria-labelledby="dlg-export-title"
      (close)="onNativeClose(exportDlg)"
    >
      <div class="dlg-head">
        <h1 id="dlg-export-title">Exportar nivel</h1>
      </div>
      <div class="dlg-body">
        <label class="field">
          <span>Formato</span>
          <select class="txt" [value]="expFormat()" (change)="expFormat.set($any($event.target).value)">
            <option value="lozetJson">Lozet JSON + Tileset PNG</option>
            <option value="tiledTmj">Tiled (.tmj) + Tileset PNG</option>
            <option value="divyrBundle">Divyr (.tilemap.json + .dfpg)</option>
          </select>
        </label>
        <label class="field">
          <span>Nombre base</span>
          <input type="text" class="txt mono" [value]="expBase()" (input)="expBase.set($any($event.target).value)" />
        </label>
        @if (ipc.isTauri) {
          <div class="path-row">
            <input
              type="text"
              class="txt mono"
              placeholder="Carpeta de salida…"
              [value]="expDir()"
              (input)="expDir.set($any($event.target).value)"
            />
            <button type="button" class="btn" (click)="browseExportDir()">Elegir…</button>
          </div>
        }
        <p class="note">
          Escritura atómica en disco (temp + rename). Después usa <strong class="mono">Ctrl+Shift+E</strong> para repetir al instante.
        </p>
        <div class="dlg-foot">
          <button type="button" class="btn" (click)="layout.closeModal()">Cancelar</button>
          <button
            type="button"
            class="btn primary"
            [disabled]="ipc.isTauri && !expDir()"
            (click)="runExport()"
          >
            Exportar
          </button>
        </div>
      </div>
    </dialog>

    <!-- About Modal -->
    <dialog
      #aboutDlg
      class="studio-dialog"
      closedby="any"
      aria-labelledby="dlg-about-title"
      (close)="onNativeClose(aboutDlg)"
    >
      <div class="dlg-head about-head">
        <img src="icon.svg" width="38" height="38" alt="" />
        <div>
          <h1 id="dlg-about-title">Lozet</h1>
          <span class="sub mono">v0.1.0 · dev.lozet.studio</span>
        </div>
      </div>
      <div class="dlg-body">
        <p class="about-desc">
          Editor de tilesets, tilemaps y niveles pixel-perfect de <strong>KeoH Game Suite</strong>.
          Combina edición de tiles instanciados en vivo (estilo Pyxel Edit) con auto-tiling, stamps multitile,
          capas de entidades y exportación directa a <strong>JSON</strong>, <strong>Tiled (.tmj)</strong> y
          <strong>Divyr (.tilemap.json + .dfpg)</strong>.
        </p>
        <div class="shortcuts-box mono">
          <div><span>B / M / A / O</span><span>Nivel: Placer / Stamp / Auto-Tile / Entidades</span></div>
          <div><span>P / E / L / U / F</span><span>Pixel: Lápiz / Goma / Línea / Rect / Bote</span></div>
          <div><span>R / H / V</span><span>Rotar 90° / Espejar H / Espejar V</span></div>
          <div><span>Ctrl+Shift+E</span><span>Repetir última exportación</span></div>
        </div>
        <div class="dlg-foot">
          <button type="button" class="btn primary" autofocus (click)="layout.closeModal()">Cerrar</button>
        </div>
      </div>
    </dialog>
  `,
  styles: `
    .dlg-head {
      padding: 16px 18px 10px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .dlg-head h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .about-head {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .sub {
      font-size: 11.5px;
      color: var(--teal);
    }

    .dlg-body {
      padding: 14px 18px 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .dlg-foot {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 6px;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 11.5px;
      color: var(--text-secondary);
    }

    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }

    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }

    .path-row {
      display: flex;
      gap: 8px;
    }

    .path-row .txt {
      flex: 1;
    }

    .txt {
      height: 30px;
      padding: 0 9px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-input);
      font-size: 12.5px;
    }

    .check-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      cursor: pointer;
    }

    .align-end {
      align-self: end;
      height: 30px;
    }

    .btn {
      height: 30px;
      padding: 0 14px;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--bg-surface);
      color: var(--text-primary);
      font-size: 12px;
      font-weight: 500;
    }

    .btn:hover:not(:disabled) {
      background: var(--bg-surface-hover);
    }

    .btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-text);
      font-weight: 600;
    }

    .btn.primary:hover:not(:disabled) {
      background: var(--accent-hover);
    }

    .btn:disabled {
      opacity: 0.4;
      cursor: default;
    }

    .note {
      margin: 0;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .about-desc {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: var(--text-secondary);
    }

    .shortcuts-box {
      background: var(--bg-input);
      border: 1px solid var(--border-subtle);
      border-radius: var(--radius-md);
      padding: 10px 12px;
      font-size: 11px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .shortcuts-box > div {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }

    .shortcuts-box > div > span:first-child {
      color: var(--accent-hover);
      font-weight: 600;
    }

    .shortcuts-box > div > span:last-child {
      color: var(--text-secondary);
    }
  `,
})
export class StudioModalsComponent {
  readonly layout = inject(UiLayoutStore);
  readonly project = inject(ProjectStore);
  readonly ipc = inject(TauriIpcService);

  private readonly newDlg = viewChild<ElementRef<HTMLDialogElement>>('newDlg');
  private readonly importDlg = viewChild<ElementRef<HTMLDialogElement>>('importDlg');
  private readonly exportDlg = viewChild<ElementRef<HTMLDialogElement>>('exportDlg');
  private readonly aboutDlg = viewChild<ElementRef<HTMLDialogElement>>('aboutDlg');

  // New project form
  readonly newName = signal('Nuevo Nivel');
  readonly newMapW = signal(32);
  readonly newMapH = signal(20);
  readonly newTileSize = signal(16);

  // Import form
  readonly importPath = signal('');
  readonly impTileW = signal(16);
  readonly impTileH = signal(16);
  readonly impMargin = signal(0);
  readonly impSpacing = signal(0);
  readonly impDedup = signal(true);
  readonly impTransforms = signal(true);

  // Export form
  readonly expFormat = signal<ExportFormat>('divyrBundle');
  readonly expBase = signal('nivel_1');
  readonly expDir = signal('');

  constructor() {
    effect(() => {
      const m = this.layout.activeModal();
      this.syncDialog(this.newDlg()?.nativeElement, m === 'newProject');
      this.syncDialog(this.importDlg()?.nativeElement, m === 'import');
      this.syncDialog(this.exportDlg()?.nativeElement, m === 'export');
      this.syncDialog(this.aboutDlg()?.nativeElement, m === 'about');

      if (m === 'export') {
        const last = this.project.lastExport();
        if (last) {
          this.expFormat.set(last.format);
          this.expBase.set(last.baseName);
          this.expDir.set(last.directory);
        } else {
          this.expBase.set(this.project.name().toLowerCase().replace(/[^a-z0-9]+/g, '_'));
        }
      }
    });
  }

  private syncDialog(el: HTMLDialogElement | undefined, shouldOpen: boolean): void {
    if (!el) return;
    if (shouldOpen && !el.open) {
      el.showModal?.();
    } else if (!shouldOpen && el.open) {
      el.close?.();
    }
  }

  onNativeClose(el: HTMLDialogElement): void {
    el.returnValue = '';
    if (this.layout.activeModal() !== null) {
      this.layout.closeModal();
    }
  }

  submitNew(ev: Event): void {
    const submitter = (ev as SubmitEvent).submitter as HTMLButtonElement | null;
    if (submitter?.value === 'create') {
      this.project.createNewProject({
        name: this.newName(),
        mapWidth: this.newMapW(),
        mapHeight: this.newMapH(),
        tileWidth: this.newTileSize(),
        tileHeight: this.newTileSize(),
        seedDemoTiles: false,
      });
      this.layout.toast(`Creado: ${this.newName()}`, 'success');
    }
    this.layout.closeModal();
  }

  async browseImportImage(): Promise<void> {
    const p = await this.ipc.pickImagePath();
    if (p) this.importPath.set(p);
  }

  async runImport(): Promise<void> {
    if (!this.importPath()) return;
    const stats = await this.project.importAndDeduplicateFromRust({
      path: this.importPath(),
      tileWidth: this.impTileW(),
      tileHeight: this.impTileH(),
      margin: this.impMargin(),
      spacing: this.impSpacing(),
      deduplicate: this.impDedup(),
      detectTransforms: this.impTransforms(),
    });
    if (stats) this.layout.closeModal();
  }

  async browseExportDir(): Promise<void> {
    const d = await this.ipc.pickDirectory();
    if (d) this.expDir.set(d);
  }

  async runExport(): Promise<void> {
    const ok = await this.project.exportTo(this.expDir(), this.expBase(), this.expFormat());
    if (ok) this.layout.closeModal();
  }
}
