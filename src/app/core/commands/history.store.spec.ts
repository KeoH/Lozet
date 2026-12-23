import { describe, expect, it } from 'vitest';
import { HistoryStore } from './history.store';

describe('HistoryStore', () => {
  it('supports execute, undo, redo, and truncates redo on new command', () => {
    const history = new HistoryStore();
    let value = 0;

    history.execute({
      label: 'add 1',
      execute: () => (value += 1),
      undo: () => (value -= 1),
    });
    history.execute({
      label: 'add 10',
      execute: () => (value += 10),
      undo: () => (value -= 10),
    });
    expect(value).toBe(11);
    expect(history.canUndo()).toBe(true);
    expect(history.canRedo()).toBe(false);

    history.undo();
    expect(value).toBe(1);
    expect(history.canRedo()).toBe(true);

    history.redo();
    expect(value).toBe(11);

    history.undo();
    history.execute({
      label: 'add 5',
      execute: () => (value += 5),
      undo: () => (value -= 5),
    });
    expect(value).toBe(6);
    expect(history.canRedo()).toBe(false);
  });
});
