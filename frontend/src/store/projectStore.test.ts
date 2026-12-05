import { describe, expect, it } from 'vitest';
import { beginGesture, endGesture, redo, undo, useProjectStore } from './projectStore';
import { emptyProject } from '../lib/projectOps';

describe('undo/redo', () => {
  it('records each update and groups a drag into one step', () => {
    const s = useProjectStore.getState();
    s.load(emptyProject('p', 'one', '9:16'));
    s.update((p) => ({ ...p, name: 'two' }));
    // drag: many updates -> one undo step
    beginGesture();
    for (let i = 0; i < 10; i++) useProjectStore.getState().update((p) => ({ ...p, name: 'drag' + i }));
    endGesture();
    expect(useProjectStore.getState().project!.name).toBe('drag9');
    undo();
    expect(useProjectStore.getState().project!.name).toBe('two');
    undo();
    expect(useProjectStore.getState().project!.name).toBe('one');
    redo();
    redo();
    expect(useProjectStore.getState().project!.name).toBe('drag9');
  });
});
