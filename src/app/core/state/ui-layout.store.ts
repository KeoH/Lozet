import { Injectable, signal } from '@angular/core';
import type { DockTab, ToastMessage } from '../../shared/models';

export type ModalId = 'newProject' | 'import' | 'export' | 'about' | null;

@Injectable({ providedIn: 'root' })
export class UiLayoutStore {
  readonly rightDockWidth = signal(320);
  readonly rightDockCollapsed = signal(false);
  readonly activeDockTab = signal<DockTab>('tileset');
  readonly activeModal = signal<ModalId>(null);
  readonly toasts = signal<ToastMessage[]>([]);

  private nextToastId = 1;

  setRightDockWidth(width: number): void {
    this.rightDockWidth.set(Math.max(250, Math.min(480, Math.round(width))));
  }

  toggleRightDock(): void {
    this.rightDockCollapsed.update((v) => !v);
  }

  setDockTab(tab: DockTab): void {
    this.activeDockTab.set(tab);
    if (this.rightDockCollapsed()) {
      this.rightDockCollapsed.set(false);
    }
  }

  openModal(modal: ModalId): void {
    this.activeModal.set(modal);
  }

  closeModal(): void {
    this.activeModal.set(null);
  }

  toast(text: string, kind: 'info' | 'success' | 'error' = 'info'): void {
    const id = this.nextToastId++;
    this.toasts.update((list) => [...list.slice(-3), { id, text, kind }]);
    setTimeout(() => {
      this.toasts.update((list) => list.filter((t) => t.id !== id));
    }, 3400);
  }
}
