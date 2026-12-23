import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  signal,
  viewChild,
} from '@angular/core';
import type {
  UnsavedChoice,
  UnsavedConfirmRequest,
} from '../../core/services/unsaved-guard.service';

@Component({
  selector: 'app-unsaved-changes-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dlg
      class="studio-dialog"
      aria-labelledby="dlg-unsaved-title"
      (close)="onClose(dlg)"
    >
      <div class="dlg-head">
        <h1 id="dlg-unsaved-title">Cambios sin guardar</h1>
      </div>
      <form method="dialog" class="dlg-body">
        <p class="msg">
          El nivel <strong>{{ projectName() }}</strong> tiene cambios sin guardar.
          ¿Qué quieres hacer antes de {{ actionLabel() }}?
        </p>
        <div class="dlg-foot">
          <button type="submit" value="cancel" class="btn" autofocus>Cancelar</button>
          <button type="submit" value="discard" class="btn danger">Descartar cambios</button>
          <button type="submit" value="save" class="btn primary">Guardar</button>
        </div>
      </form>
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

    .dlg-body {
      padding: 14px 18px 18px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .msg {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text-secondary);
    }

    .msg strong {
      color: var(--text-primary);
    }

    .dlg-foot {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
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

    .btn:hover {
      background: var(--bg-surface-hover);
    }

    .btn.danger {
      border-color: rgba(239, 68, 68, 0.45);
      background: var(--danger-dim);
      color: #fca5a5;
    }

    .btn.danger:hover {
      background: var(--danger);
      color: #fff;
    }

    .btn.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-text);
      font-weight: 600;
    }

    .btn.primary:hover {
      background: var(--accent-hover);
    }
  `,
})
export class UnsavedChangesModalComponent {
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  readonly projectName = signal('');
  readonly actionLabel = signal('cerrar');

  private resolver: ((choice: UnsavedChoice) => void) | null = null;

  confirm(req: UnsavedConfirmRequest): Promise<UnsavedChoice> {
    this.projectName.set(req.projectName);
    this.actionLabel.set(req.actionLabel);
    return new Promise<UnsavedChoice>((resolve) => {
      this.resolver = resolve;
      const el = this.dlg().nativeElement;
      if (!el.open) {
        el.showModal?.();
      }
    });
  }

  onClose(el: HTMLDialogElement): void {
    const val = el.returnValue;
    el.returnValue = '';
    const res = this.resolver;
    this.resolver = null;
    if (res) {
      res(val === 'save' || val === 'discard' ? val : 'cancel');
    }
  }
}
