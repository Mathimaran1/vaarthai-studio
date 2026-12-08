import { describe, expect, it } from 'vitest';
import { undo, useProjectStore } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import { emptyProject, newCaption } from './projectOps';
import { BUILTIN_PRESETS } from './presets';
import { deleteKey } from './editorActions';
import { applyLook, NUMBER_POP_GAP } from './storyLooks';
import { DEFAULT_FACE_ZONE, type Caption, type Project } from '../types';

const measure = (t: string) => t.length * 40;
const cap = (text: string): Caption => newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, text, 3);
const storyProject = (): Project => applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap('8,500 kodi roobai')] }, 'story', { measure }).project;
const caption = () => useProjectStore.getState().project!.captions[0];

describe('number pop', () => {
  it('applyLook adds a number pop by default, below the face zone with a gap, and none when the option is off', () => {
    const on = storyProject().captions[0];
    expect(on.numberPop?.text).toBeTruthy();
    const z = DEFAULT_FACE_ZONE;
    if (on.numberPop!.x === 0.5) expect(on.numberPop!.y).toBeGreaterThan(z.y + z.h + NUMBER_POP_GAP);
    const off = applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap('8,500 kodi roobai')] }, 'story', { measure, numberPop: false }).project;
    expect(off.captions.every((c) => !c.numberPop)).toBe(true);
  });

  it('Delete on the selected number pop removes only the number pop (one undo step)', () => {
    useProjectStore.getState().load(storyProject());
    const before = caption();
    useEditor.getState().select({ kind: 'caption', id: before.id });
    useEditor.getState().set({ lineIndex: -1, lineFocus: true });
    deleteKey();
    const after = useProjectStore.getState().project!.captions;
    expect(after).toHaveLength(1);
    expect(after[0].numberPop).toBeUndefined();
    expect(after[0].lines).toEqual(before.lines);
    undo();
    expect(caption().numberPop).toEqual(before.numberPop);
  });

  it('Delete on a selected line removes only that line; the caption itself only when no line is selected', () => {
    useProjectStore.getState().load(storyProject());
    const before = caption();
    expect(before.lines!.length).toBeGreaterThan(1);
    useEditor.getState().select({ kind: 'caption', id: before.id });
    useEditor.getState().set({ lineIndex: 1, lineFocus: true });
    deleteKey();
    const c = caption();
    expect(c.lines).toHaveLength(before.lines!.length - 1);
    expect(c.lines!.map((l) => l.text)).toEqual(before.lines!.filter((_, k) => k !== 1).map((l) => l.text));
    expect(c.numberPop).toEqual(before.numberPop);
    useEditor.getState().select({ kind: 'caption', id: c.id });
    deleteKey();
    expect(useProjectStore.getState().project!.captions).toHaveLength(0);
  });
});
