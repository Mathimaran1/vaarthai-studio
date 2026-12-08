import { describe, expect, it } from 'vitest';
import { setLineAcross } from './stackOps';
import type { Project } from '../types';

type Cap = { lines: { size: number; y: number; text: string }[] };
const line = (text: string, y: number) => ({ text, x: 0.5, y, size: 40 });
const cap = (id: string, ys: number[]) => ({ id, start: 0, end: 1, text: id, x: 0.5, y: 0.5, stacked: true, lines: ys.map((y, k) => line(`${id}${k}`, y)) });
const proj = () => ({ captions: [cap('a', [0.2, 0.3, 0.4]), cap('b', [0.2, 0.3]), cap('c', [0.6])] }) as unknown as Project;
const caps = (p: Project) => p.captions as unknown as Cap[];

describe('line edits across the selected captions (Ctrl+A)', () => {
  it('sets line 2 on every selected caption that has one, never the text', () => {
    const q = caps(setLineAcross(proj(), ['a', 'b', 'c'], 'a', 1, { size: 70 }, false));
    expect(q[0].lines.map((l) => l.size)).toEqual([40, 70, 40]);
    expect(q[1].lines.map((l) => l.size)).toEqual([40, 70]);
    expect(q[2].lines.map((l) => l.size)).toEqual([40]); // no line 2: left alone
    expect(q[1].lines[1].text).toBe('b1');
  });
  it('together: every line of every selected caption; position moves by the same offset', () => {
    const q = caps(setLineAcross(proj(), ['a', 'b'], 'a', 0, { y: 0.3, size: 55 }, true));
    expect(q[1].lines.map((l) => l.size)).toEqual([55, 55]);
    expect(q[1].lines.map((l) => +l.y.toFixed(2))).toEqual([0.3, 0.4]);
    expect(q[2].lines[0].y).toBe(0.6); // not selected
  });
});
