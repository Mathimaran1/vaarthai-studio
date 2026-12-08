import { beforeEach, describe, expect, it } from 'vitest';
import { useEditor } from './editorStore';
import { useProjectStore } from './projectStore';
import { deleteSelection } from '../lib/editorActions';
import type { Caption, Project } from '../types';

const cap = (id: string, x: number, y: number, size = 40): Caption => ({
  id, text: id, start: 0, end: 2, x, y, maxWidth: 0.8, script: 'tanglish', style: { size } as Caption['style'],
});
const load = () => {
  useProjectStore.getState().load({ id: 'p', name: 'p', ratio: '9:16', media: [], videoTrack: [], musicTrack: [], captions: [cap('a', 0.5, 0.5), cap('b', 0.3, 0.7), cap('c', 0.6, 0.2)] } as unknown as Project);
  useEditor.setState({ selection: null, group: [] });
};
const get = (id: string) => useProjectStore.getState().project!.captions.find((c) => c.id === id)!;

describe('selecting several captions', () => {
  beforeEach(load);

  it('toggleGroup builds a group from the current selection; toggling off shrinks it; one left = no group', () => {
    const ed = useEditor.getState();
    ed.select({ kind: 'caption', id: 'a' });
    ed.toggleGroup('b');
    expect(useEditor.getState().group).toEqual(['a', 'b']);
    useEditor.getState().toggleGroup('c');
    expect(useEditor.getState().group).toEqual(['a', 'b', 'c']);
    useEditor.getState().toggleGroup('c');
    useEditor.getState().toggleGroup('b');
    expect(useEditor.getState().group).toEqual([]);
    expect(useEditor.getState().selection).toEqual({ kind: 'caption', id: 'a' });
  });

  it('picking a member keeps the group, picking anything else ends it', () => {
    useEditor.getState().selectGroup(['a', 'b', 'c']);
    useEditor.getState().select({ kind: 'caption', id: 'b' });
    expect(useEditor.getState().group).toEqual(['a', 'b', 'c']);
    useEditor.getState().select({ kind: 'layer', id: 'x' });
    expect(useEditor.getState().group).toEqual([]);
  });

  it('a style edit with the group flag changes every selected caption, and only those', () => {
    useEditor.getState().selectGroup(['a', 'b']);
    useProjectStore.getState().updateCaption('a', (c) => ({ ...c, style: { ...c.style, size: 77 } }), true);
    expect([get('a').style.size, get('b').style.size, get('c').style.size]).toEqual([77, 77, 40]);
  });

  it('without the flag only the one caption changes', () => {
    useEditor.getState().selectGroup(['a', 'b']);
    useProjectStore.getState().updateCaption('a', (c) => ({ ...c, style: { ...c.style, size: 77 } }));
    expect(get('b').style.size).toBe(40);
  });

  it('dragging one moves the others by the same offset (not onto the same spot), kept inside the frame', () => {
    useEditor.getState().selectGroup(['a', 'b', 'c']);
    useProjectStore.getState().updateCaption('a', { x: 0.6, y: 0.4 }, true); // +0.1, -0.1
    expect([get('a').x, get('a').y]).toEqual([0.6, 0.4]);
    expect(get('b').x).toBeCloseTo(0.4); expect(get('b').y).toBeCloseTo(0.6);
    useProjectStore.getState().updateCaption('a', { x: 1.5, y: 0.4 }, true); // +0.9 would push c off the frame
    expect(get('c').x).toBe(1);
  });

  it('one undo step reverts the whole group edit; delete removes the group together', () => {
    useEditor.getState().selectGroup(['a', 'b']);
    useProjectStore.getState().updateCaption('a', (c) => ({ ...c, style: { ...c.style, size: 77 } }), true);
    useProjectStore.temporal.getState().undo();
    expect([get('a').style.size, get('b').style.size]).toEqual([40, 40]);
    deleteSelection();
    expect(useProjectStore.getState().project!.captions.map((c) => c.id)).toEqual(['c']);
  });
});
