import { describe, expect, it } from 'vitest';
import { undo, useProjectStore } from '../store/projectStore';
import { emptyProject, newCaption } from './projectOps';
import { BUILTIN_PRESETS, applyPreset } from './presets';
import { storyStack } from './stackOps';
import { patchStackedLines, pickBackdrop, restyleCaptions, tileCrop } from './stackStyle';
import { LOOKS, STORY } from './storyLooks';
import { familyStyles } from '../../../shared/stack.ts';
import { lineStyle, lookPreset, type Role } from '../../../shared/storyPreset.ts';

const stacked = () => storyStack(newCaption(1, '9:16', { ...BUILTIN_PRESETS.Bold }, 'x', 3), '9:16', ['you don\'t need a huge', 'INVESTMENT TO START A', 'Business']);

describe('normal style on a stacked caption', () => {
  it('unstacks, keeps text with line breaks and times, one undo step', () => {
    const c = stacked();
    const name = Object.keys(BUILTIN_PRESETS)[0];
    useProjectStore.getState().load({ ...emptyProject('p', 'x', '9:16'), captions: [c] });
    useProjectStore.getState().update((p) => restyleCaptions(p, 'all', (x) => ({ ...x, style: applyPreset(x.style, BUILTIN_PRESETS[name], name) })).project);
    const after = useProjectStore.getState().project!.captions[0];
    expect(after.stacked).toBe(false);
    expect(after.text).toBe('you don\'t need a huge\nINVESTMENT TO START A\nBusiness');
    expect([after.start, after.end]).toEqual([c.start, c.end]);
    expect(after.style.preset).toBe(name);
    undo();
    const back = useProjectStore.getState().project!.captions[0];
    expect(back.stacked).toBe(true);
    expect(back.style.preset).toBe(c.style.preset);
  });
});

describe('Text tab on a stacked caption', () => {
  it('font change goes to every line (nearest bundled weight)', () => {
    const c = patchStackedLines(stacked(), { font: 'Montserrat' });
    for (const l of c.lines!) {
      expect(l.fontFamily).toBe('Montserrat');
      expect(familyStyles('Montserrat').some((s) => s.weight === l.weight && s.italic === !!l.italic)).toBe(true);
    }
  });
  it('size scales every line, colour goes to every line', () => {
    const c0 = stacked();
    const max = Math.max(...c0.lines!.map((l) => l.size));
    const c = patchStackedLines(c0, { size: max * 2, color: '#123456' });
    c.lines!.forEach((l, i) => {
      expect(l.size).toBe(Math.round(c0.lines![i].size * 2));
      expect(l.color).toBe('#123456');
    });
  });
});

describe('stacked-look tile', () => {
  it('crop fits the stack at 85 % of the width with the tile aspect', () => {
    const b = { x: 100, y: 200, w: 850, h: 300 };
    const r = tileCrop(b, 4 / 3, 0.85);
    expect(r.w / r.h).toBeCloseTo(4 / 3);
    expect(b.w / r.w).toBeCloseTo(0.85);
    expect(r.x).toBeLessThanOrEqual(b.x);
    expect(r.y).toBeLessThanOrEqual(b.y);
    expect(r.x + r.w).toBeGreaterThanOrEqual(b.x + b.w);
    expect(r.y + r.h).toBeGreaterThanOrEqual(b.y + b.h);
    // Tall stack: widened so it still fits vertically.
    const t = tileCrop({ x: 0, y: 0, w: 100, h: 400 }, 4 / 3);
    expect(t.h).toBeGreaterThanOrEqual(400);
    expect(t.w / t.h).toBeCloseTo(4 / 3);
  });
  it('white text gets the dark backdrop, dark text the light one', () => {
    expect(pickBackdrop([{ color: '#ffffff' }, { color: '#f5f5f5' }])).toBe('dark');
    expect(pickBackdrop([{ color: '#111111' }])).toBe('light');
  });
  it('real look presets get a backdrop their fills read on (thin / same-colour strokes still count)', () => {
    const roles: Role[] = ['lead', 'emphasis', 'tail'];
    const pick = (id: string) => {
      const p = lookPreset(STORY, LOOKS.find((l) => l.id === id)!);
      return pickBackdrop(roles.map((r) => lineStyle(p, r)));
    };
    expect(pick('story')).toBe('light');
    expect(pick('story-3')).toBe('light');
    expect(pick('story-white')).toBe('dark');
    expect(pick('story-3-white')).toBe('dark');
    expect(pick('neon')).toBe('dark');
    expect(pick('clean-white')).toBe('dark');
    // Bold yellow: every line has a thick black stroke, so it reads on both (default light).
    expect(pick('bold-yellow')).toBe('light');
  });
  it('a thin or same-colour stroke does not make a line read anywhere', () => {
    expect(pickBackdrop([{ color: '#111111', stroke: { width: 1, color: '#ffffff' } }])).toBe('light');
    expect(pickBackdrop([{ color: '#111111', stroke: { width: 3, color: '#111111' } }])).toBe('light');
    expect(pickBackdrop([{ color: '#111111', stroke: { width: 3, color: '#ffffff' } }, { color: '#ffffff' }])).toBe('dark');
  });
});

describe('Glow serif mix look (reference reel 2)', () => {
  it('sans / yellow serif italic caps with glow + letters rise / script, lower half, short blocks', () => {
    const look = LOOKS.find((l) => l.id === 'glow-serif-mix')!;
    expect(look.label).toBe('Glow serif mix');
    const p = lookPreset(STORY, look);
    expect(p.stack.topPercent).toBe(56);
    expect(p.stack.wordsPerStack).toEqual([2, 4]);
    const lead = lineStyle(p, 'lead'), emph = lineStyle(p, 'emphasis'), tail = lineStyle(p, 'tail');
    expect([lead.fontFamily, lead.weight, lead.anim?.in?.type]).toEqual(['Inter', 700, 'blurRise']);
    expect([emph.fontFamily, emph.weight, emph.italic, emph.uppercase, emph.color]).toEqual(['Playfair Display', 700, true, true, '#F2D012']);
    expect(emph.glow?.color).toBe('#F2D012');
    expect(emph.anim?.in?.type).toBe('letters');
    expect(tail.fontFamily).toBe('Caveat');
    for (const s of [lead, emph, tail]) expect(familyStyles(s.fontFamily).some((x) => x.weight === s.weight && x.italic === !!s.italic), s.fontFamily).toBe(true); // bundled font
  });
});
