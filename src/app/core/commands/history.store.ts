import { Injectable, computed, signal } from '@angular/core';

export interface EditorCommand {
  readonly label: string;
  execute(): void;
  undo(): void;
}

const MAX_HISTORY = 200;

@Injectable({ providedIn: 'root' })
export class HistoryStore {
  private readonly undoStack = signal<EditorCommand[]>([]);
  private readonly redoStack = signal<EditorCommand[]>([]);

  readonly undoStackLength = computed(() => this.undoStack().length);
  readonly redoStackLength = computed(() => this.redoStack().length);
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);
  readonly undoLabel = computed(() => {
    const s = this.undoStack();
    return s.length > 0 ? s[s.length - 1].label : '';
  });
  readonly redoLabel = computed(() => {
    const s = this.redoStack();
    return s.length > 0 ? s[s.length - 1].label : '';
  });

  execute(cmd: EditorCommand): void {
    cmd.execute();
    this.pushAlreadyExecuted(cmd);
  }

  pushAlreadyExecuted(cmd: EditorCommand): void {
    this.undoStack.update((stack) => {
      const next = [...stack, cmd];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
    this.redoStack.set([]);
  }

  undo(): EditorCommand | null {
    const stack = this.undoStack();
    if (stack.length === 0) return null;
    const cmd = stack[stack.length - 1];
    cmd.undo();
    this.undoStack.set(stack.slice(0, -1));
    this.redoStack.update((r) => [...r, cmd]);
    return cmd;
  }

  redo(): EditorCommand | null {
    const stack = this.redoStack();
    if (stack.length === 0) return null;
    const cmd = stack[stack.length - 1];
    cmd.execute();
    this.redoStack.set(stack.slice(0, -1));
    this.undoStack.update((u) => [...u, cmd]);
    return cmd;
  }

  clear(): void {
    this.undoStack.set([]);
    this.redoStack.set([]);
  }
}
