import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import type {
  ExportRequest,
  ExportResult,
  ImportRequest,
  ImportResult,
  LoadedTmap,
  ProjectManifest,
} from '../../shared/models';

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as unknown as Record<string, unknown>)['__TAURI_INTERNALS__'])
  );
}

@Injectable({ providedIn: 'root' })
export class TauriIpcService {
  readonly isTauri = isTauriRuntime();

  async pickOpenTmapPath(): Promise<string | null> {
    if (!this.isTauri) return null;
    const res = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'Lozet Project', extensions: ['tmap'] }],
    });
    return typeof res === 'string' ? res : null;
  }

  async pickSaveTmapPath(defaultName = 'nivel.tmap'): Promise<string | null> {
    if (!this.isTauri) return null;
    const res = await save({
      defaultPath: defaultName,
      filters: [{ name: 'Lozet Project', extensions: ['tmap'] }],
    });
    return res ?? null;
  }

  async pickImagePath(): Promise<string | null> {
    if (!this.isTauri) return null;
    const res = await open({
      multiple: false,
      directory: false,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    return typeof res === 'string' ? res : null;
  }

  async pickDirectory(): Promise<string | null> {
    if (!this.isTauri) return null;
    const res = await open({
      multiple: false,
      directory: true,
    });
    return typeof res === 'string' ? res : null;
  }

  async saveTmapProject(
    path: string,
    manifest: ProjectManifest,
    tilesetPngBase64: string,
  ): Promise<void> {
    if (!this.isTauri) {
      throw new Error('El guardado nativo .tmap requiere ejecutar Lozet con Tauri');
    }
    await invoke('save_tmap_project', { path, manifest, tilesetPngBase64 });
  }

  async loadTmapProject(path: string): Promise<LoadedTmap> {
    if (!this.isTauri) {
      throw new Error('La apertura nativa .tmap requiere ejecutar Lozet con Tauri');
    }
    return invoke<LoadedTmap>('load_tmap_project', { path });
  }

  async importAndDeduplicate(request: ImportRequest): Promise<ImportResult> {
    if (!this.isTauri) {
      throw new Error('La deduplicación en Rust requiere ejecutar Lozet con Tauri');
    }
    return invoke<ImportResult>('import_and_deduplicate', { request });
  }

  async exportProject(request: ExportRequest): Promise<ExportResult> {
    if (!this.isTauri) {
      throw new Error('La exportación atómica a disco requiere ejecutar Lozet con Tauri');
    }
    return invoke<ExportResult>('export_project', { request });
  }

  downloadBrowserFile(filename: string, content: BlobPart, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
