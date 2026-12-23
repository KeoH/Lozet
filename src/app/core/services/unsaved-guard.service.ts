import { Injectable, inject } from '@angular/core';
import { ProjectStore } from '../state/project.store';

export type UnsavedChoice = 'save' | 'discard' | 'cancel';

export interface UnsavedConfirmRequest {
  projectName: string;
  actionLabel: string;
}

@Injectable({ providedIn: 'root' })
export class UnsavedGuardService {
  private readonly project = inject(ProjectStore);
  private handler: ((req: UnsavedConfirmRequest) => Promise<UnsavedChoice>) | null = null;

  register(fn: (req: UnsavedConfirmRequest) => Promise<UnsavedChoice>): void {
    this.handler = fn;
  }

  unregister(): void {
    this.handler = null;
  }

  async confirm(actionLabel: string): Promise<UnsavedChoice> {
    if (!this.project.hasActiveProject() || !this.project.dirty()) {
      return 'discard';
    }
    if (!this.handler) {
      return 'discard';
    }
    return this.handler({
      projectName: this.project.name(),
      actionLabel,
    });
  }

  async confirmIfNeeded(actionLabel: string): Promise<boolean> {
    if (!this.project.hasActiveProject() || !this.project.dirty()) {
      return true;
    }
    const choice = await this.confirm(actionLabel);
    if (choice === 'save') {
      return this.project.saveProject(false);
    }
    return choice === 'discard';
  }
}
