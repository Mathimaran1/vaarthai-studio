import { describe, expect, it } from 'vitest';
import type { Project } from '../types';
import { panelLabels, setPanelLabel } from './layerOps';

const project = {
  layers: [{ kind: 'media', id: 'm', trackId: 'o', layout: 'side', start: 1, end: 4, transform: { x: 0.75, y: 0.5, w: 0.5, h: 1 } }],
  layerTracks: [], videoTrack: [], captions: [],
} as unknown as Project;

describe('two-panel labels', () => {
  it('adds one label per half for the length of the layout, renames and removes it', () => {
    let p = setPanelLabel(setPanelLabel(project, 'm', 0, 'Bombay'), 'm', 1, 'Delhi');
    expect(panelLabels(p, 'm')).toEqual(['Bombay', 'Delhi']);
    const texts = p.layers!.filter((l) => l.kind === 'text');
    expect(texts.map((l) => [l.start, l.end, l.transform.x])).toEqual([[1, 4, 0.25], [1, 4, 0.75]]);
    p = setPanelLabel(setPanelLabel(p, 'm', 0, 'Chennai'), 'm', 1, '');
    expect(panelLabels(p, 'm')).toEqual(['Chennai', '']);
    expect(p.layers!.filter((l) => l.kind === 'text')).toHaveLength(1);
  });
});
