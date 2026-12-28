import { describe, expect, it } from 'vitest';
import { beginGesture, endGesture, undo, useProjectStore } from '../store/projectStore';
import { emptyProject, newCaption } from './projectOps';
import { BUILTIN_PRESETS } from './presets';
import { addLine, applyLineStyleToAll, autoStackCaption, clampDelta, keepLineInside, lineByLine, lineByLineAll, makeStacked, moveLine, moveStack, setLine, setLinesTogether, snapBox, storyStack, syncLines } from './stackOps';
import { BOX_H, layoutLine, lineDelay, splitWords, stackFamilies } from '../../../shared/stack.ts';
import { applyLook, GRID_LOOKS, joinShortCaptions, lookOf, lookRoleStyle, LOOKS, reapplyStory, STORY, STORY_IDS, storyLookId, storySwitches, styleLike } from './storyLooks';
import { lineStyle, lookPreset } from '../../../shared/storyPreset.ts';
import { parseCaptions } from './parseCaptions';

const BLOCKS = `00:00 - 00:03
Oru chinna mistake
8,500 kodi roobai
valuation-la irundha

00:03 - 00:05
oru company-a
mudichiruchu.
Innaikki adhe thappa dhaan

00:06 - 00:08
neraya startup owners-um
pannittu irukkaanga.
Oru kaalathula
`;
import type { Caption, Project } from '../types';
import { captionsSpan, cutRange, defaultRange, rangeLabel, textSpan } from '../components/BehindPersonPanel';

const cap = (text: string, extra: Partial<Caption> = {}): Caption => ({ ...newCaption(0, '9:16', { ...BUILTIN_PRESETS.Bold }, text, 3), ...extra });

describe('stacked captions', () => {
  it('migrates old captions: their lines become lines[] with the caption style, still drawn the old way', () => {
    const old = cap('Hello there\nsecond line', { y: 0.7 });
    delete old.lines;
    const m = syncLines(old, '9:16');
    expect(m.lines!.map((l) => l.text)).toEqual(['Hello there', 'second line']);
    expect(m.lines!.every((l) => l.size === old.style.size && l.color === old.style.color && l.x === old.x && l.width === old.maxWidth)).toBe(true);
    expect(m.lines![0].y).toBeLessThan(0.7);
    expect(m.lines![1].y).toBeGreaterThan(0.7);
    expect(m.stacked).toBeFalsy(); // nothing changes visually
    expect(m.text).toBe(old.text);
    expect(syncLines(m, '9:16')).toBe(m); // in sync: same object
  });

  it('loading a project migrates every caption', () => {
    const p = { ...emptyProject('p', 'x', '9:16'), captions: [cap('one two')] };
    delete p.captions[0].lines;
    useProjectStore.getState().load(p);
    expect(useProjectStore.getState().project!.captions[0].lines?.[0].text).toBe('one two');
  });

  it('dragging one line changes only that line', () => {
    const c = makeStacked(cap('a b\nc d\ne f'), '9:16');
    const moved = setLine(c, 1, { x: 0.3, y: 0.1 });
    expect(moved.lines![1]).toMatchObject({ x: 0.3, y: 0.1 });
    expect(moved.lines![0]).toEqual(c.lines![0]);
    expect(moved.lines![2]).toEqual(c.lines![2]);
    expect(moved.text).toBe(c.text);
    const group = moveStack(c, 0.1, 0);
    expect(group.lines!.every((l, i) => Math.abs(l.x - c.lines![i].x - 0.1) < 1e-6 && l.y === c.lines![i].y)).toBe(true);
  });

  it('a drag is one undo step', () => {
    const c = makeStacked(cap('a b\nc d'), '9:16');
    useProjectStore.getState().load({ ...emptyProject('p', 'x', '9:16'), captions: [c] });
    beginGesture();
    for (let i = 1; i <= 5; i++) useProjectStore.getState().updateCaption(c.id, (x) => setLine(x, 0, { y: 0.1 + i / 100 }));
    endGesture();
    expect(useProjectStore.getState().project!.captions[0].lines![0].y).toBeCloseTo(0.15);
    undo();
    expect(useProjectStore.getState().project!.captions[0].lines![0].y).toBe(c.lines![0].y);
  });

  it('auto-stack splits into 2–3 word lines with no lone short word', () => {
    for (const t of ['if you have diabetes check your feet every day', 'do not eat sweets', 'please share this with a friend who needs it', 'a b c d e f g', 'wait']) {
      const parts = splitWords(t.split(' '));
      expect(parts.length).toBeLessThanOrEqual(3);
      expect(parts.flat().join(' ')).toBe(t);
      for (const p of parts) if (p.length === 1) expect(p[0].length).toBeGreaterThan(3);
    }
    expect(splitWords('do not eat sweets'.split(' ')).map((p) => p.length)).toEqual([2, 2]);
  });

  it('auto-stack puts the red emphasis style on the keyword line, else the middle line', () => {
    const s = autoStackCaption(cap('please do not eat sweets after dinner tonight'), '9:16', ['sweets']);
    expect(s.stacked).toBe(true);
    const red = s.lines!.findIndex((l) => l.color === '#E02020');
    expect(s.lines![red].text).toContain('sweets');
    expect(s.lines![red].uppercase).toBe(true);
    const n = autoStackCaption(cap('one two three four five six seven'), '9:16', ['zzz']);
    expect(n.lines!.findIndex((l) => l.color === '#E02020')).toBe(Math.floor(n.lines!.length / 2));
    expect(n.text.replace(/\n/g, ' ')).toBe('one two three four five six seven');
  });

  it('editing a stacked caption text keeps the lines', () => {
    const c = makeStacked(cap('a b\nc d'), '9:16');
    const e = syncLines({ ...c, text: 'x y\nz w' }, '9:16');
    expect(e.lines!.map((l) => l.text)).toEqual(['x y', 'z w']);
    expect(e.lines![0].y).toBe(c.lines![0].y);
  });

  it('apply line style to line N of all captions', () => {
    const a = setLine(makeStacked(cap('a\nb'), '9:16'), 1, { color: '#ff0000', size: 99 });
    const b = makeStacked(cap('c\nd'), '9:16');
    const p = applyLineStyleToAll({ ...emptyProject('p', 'x', '9:16'), captions: [a, b] }, a.id, 1);
    expect(p.captions[1].lines![1]).toMatchObject({ color: '#ff0000', size: 99, text: 'd', y: b.lines![1].y });
    expect(p.captions[1].lines![0]).toEqual(b.lines![0]);
  });

  it('Story looks: three independent line fonts; 3 families (+ white text) variants', () => {
    const measure = (t: string) => t.length * 40;
    const story = (id: string) => applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap("you don't need a huge\nINVESTMENT TO START A\nBusiness")] }, id, { measure }).project.captions[0];
    const s = story('story');
    expect(s.lines!.map((l) => [l.fontFamily, !!l.italic])).toEqual([['Tinos', true], ['Anton', false], ['Tinos', false]]);
    const changed = setLine(s, 2, { fontFamily: 'Gelasio', italic: undefined });
    expect(changed.lines![0]).toEqual(s.lines![0]);
    expect(changed.lines![1]).toEqual(s.lines![1]);
    expect(setLine(s, 0, { fontFamily: 'Anton', italic: undefined }).lines!.slice(1)).toEqual(s.lines!.slice(1));
    expect(stackFamilies()).toEqual(expect.arrayContaining(['Tinos', 'Anton', 'Gelasio', 'Inter', 'Montserrat']));
    const t = story('story-3');
    expect(t.lines!.map((l) => l.fontFamily)).toEqual(['Tinos', 'Anton', 'Gelasio']);
    expect(t.lines![0].stroke).toEqual({ width: 1, color: '#0D140D' });
    const tw = story('story-3-white');
    expect(tw.lines![0]).toMatchObject({ color: '#FFFFFF', stroke: { width: 1, color: '#FFFFFF' } });
    expect(tw.lines![2]).toMatchObject({ fontFamily: 'Gelasio', size: t.lines![2].size });
    expect(LOOKS.map((l) => l.id)).toEqual(['story', 'story-white', 'story-3', 'story-3-white', 'bold-yellow', 'clean-white', 'glow-serif-mix', 'neon']);
    expect(GRID_LOOKS.map((l) => l.label)).toEqual(['Story', 'Bold yellow', 'Clean white', 'Glow serif mix', 'Neon']);
  });

  it('Story tile switches pick the look id; switching re-applies to Story captions only, one undo step', () => {
    expect([[false, false], [true, false], [false, true], [true, true]].map(([w, t]) => storyLookId(w, t)))
      .toEqual(['story', 'story-white', 'story-3', 'story-3-white']);
    for (const id of STORY_IDS) expect(storyLookId(storySwitches(id)!.white, storySwitches(id)!.three)).toBe(id);
    expect(storySwitches('neon')).toBeNull();
    const measure = (t: string) => t.length * 40;
    const base = { ...emptyProject('p', 'x', '9:16'), captions: [cap('one two three four', { start: 0, end: 2 }), cap('five six seven eight', { start: 3, end: 5 })] };
    expect(reapplyStory(base, true, false, { measure })).toBeNull(); // no Story caption yet
    const storied = applyLook(base, 'story', { measure }).project;
    const mixed = applyLook(storied, 'neon', { measure, ids: [storied.captions[1].id] }).project;
    useProjectStore.getState().load(mixed);
    useProjectStore.getState().update((p) => reapplyStory(p, true, true, { measure })!.project);
    const now = useProjectStore.getState().project!.captions;
    expect(now.map((c) => lookOf(c))).toEqual(['story-3-white', 'neon']);
    undo();
    expect(useProjectStore.getState().project!.captions.map((c) => lookOf(c))).toEqual(['story', 'neon']);
  });

  it('snaps to the centre and to other lines', () => {
    const s = snapBox({ x: 100, y: 300, w: 80, h: 20 }, [{ x: 30, y: 100, w: 50, h: 20 }], 360, 640);
    expect(s.dx).toBe(0); // centre 140 vs 180 / 30, 55, 80: nothing within 6 px
    const c = snapBox({ x: 137, y: 300, w: 80, h: 20 }, [], 360, 640);
    expect(c.dx).toBe(3); // centre 177 -> 180
    expect(c.xs).toEqual([0.5]);
    const e = snapBox({ x: 33, y: 300, w: 80, h: 20 }, [{ x: 30, y: 100, w: 50, h: 20 }], 360, 640);
    expect(e.dx).toBe(-3);
  });

  // Fake 2D context: width = chars × 0.35 em (enough for the box maths; no canvas in the test env).
  const fakeCtx = () => {
    const ctx = { font: '', letterSpacing: '0px', measureText: (t: string) => ({ width: t.length * 0.35 * parseFloat(ctx.font) }) };
    return ctx as unknown as CanvasRenderingContext2D;
  };
  const W = 360, H = 640;
  const storyCap = (id: string) => applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap("you don't need a huge\nINVESTMENT TO START A\nBusiness")] }, id, { measure: (t) => t.length * 40 }).project.captions[0];
  const boxes = (c: Caption) => c.lines!.map((l) => layoutLine(fakeCtx(), l, W, H).box);
  const inside = (b: { x: number; y: number; w: number; h: number }) =>
    b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= W + 0.5 && b.y + b.h <= H + 0.5;

  it('every line of every Story look has its own non-empty hit box', () => {
    for (const id of ['story', 'story-white', 'story-3', 'story-3-white']) {
      expect(LOOKS.some((l) => l.id === id)).toBe(true);
      const bs = boxes(storyCap(id));
      expect(bs).toHaveLength(3);
      for (const b of bs) { expect(b.w).toBeGreaterThan(8); expect(b.h).toBeGreaterThan(8); }
    }
  });

  it('dragging a line far outside keeps its whole box inside the frame and leaves the other lines alone', () => {
    const s = storyCap('story');
    const b0 = boxes(s);
    for (const [dx, dy] of [[-5000, 0], [5000, 0], [0, -5000], [0, 5000], [4000, -4000]]) {
      for (let i = 0; i < 3; i++) {
        const m = moveLine(s, i, b0[i], dx, dy, W, H);
        expect(inside(boxes(m)[i])).toBe(true);
        expect(m.lines!.filter((_, k) => k !== i)).toEqual(s.lines!.filter((_, k) => k !== i));
      }
    }
    expect(clampDelta({ x: 10, y: 10, w: 50, h: 20 }, -100, 1000, W, H)).toEqual({ dx: -10, dy: H - 30 });
  });

  it('a corner resize near the edge shifts the line back inside', () => {
    const s = moveLine(storyCap('story'), 1, boxes(storyCap('story'))[1], 5000, 5000, W, H);
    const big = setLine(s, 1, { size: s.lines![1].size * 1.5 });
    const fixed = keepLineInside(big, 1, boxes(big)[1], W, H);
    expect(inside(boxes(fixed)[1])).toBe(true);
    expect(fixed.lines![0]).toEqual(s.lines![0]);
  });
  describe('Story split, roles and joining short captions', () => {
    const measure = (t: string) => t.length * 40;
    const proj = (captions: Caption[]) => ({ ...emptyProject('p', 'x', '9:16'), captions });
    const fam = (c: Caption) => c.lines!.map((l) => `${l.fontFamily}${l.italic ? 'i' : ''}${l.uppercase ? ' caps' : ''}`);
    it('3 words -> 3 lines: lead (Tinos Italic), emphasis (Anton caps), tail; <= 22 chars', () => {
      const c = applyLook(proj([cap('Aana business valaranum-naa', { start: 33.4, end: 34.7 })]), 'story', { measure }).project.captions[0];
      expect(c.lines).toHaveLength(3);
      expect(c.lines!.map((l) => l.role)).toEqual(['lead', 'emphasis', 'tail']);
      expect(fam(c).slice(0, 2)).toEqual(['Tinosi', 'Anton caps']);
      expect(c.lines!.every((l) => l.text.length <= 22)).toBe(true);
    });
    it('2-word caption that cannot be joined -> lead + emphasis, never emphasis on line 1', () => {
      const c = applyLook(proj([cap('Pudhu edam,', { start: 0, end: 1 })]), 'story', { measure }).project.captions[0];
      expect(c.lines!.map((l) => l.role)).toEqual(['lead', 'emphasis']);
      expect(c.lines![0].fontFamily).toBe('Tinos');
    });
    it('joins "nammalum valaranum." with its neighbour (gap <= 0.4 s) in one undo step', () => {
      const a = cap('Aana business valaranum-naa', { start: 33.4, end: 34.7 });
      const b = cap('nammalum valaranum.', { start: 34.7, end: 35.5 });
      const far = cap('pudhu peoples,', { start: 40, end: 41 });
      const before = proj([a, b, far]);
      useProjectStore.getState().load(before);
      let r = { count: 0, joined: 0 };
      useProjectStore.getState().update((p) => { const x = applyLook(p, 'story', { measure }); r = x; return x.project; });
      const caps = useProjectStore.getState().project!.captions;
      expect(r.joined).toBe(1);
      expect(caps).toHaveLength(2);
      expect(caps[0]).toMatchObject({ start: 33.4, end: 35.5 });
      expect(caps[0].text.replace(/\n/g, ' ')).toBe('Aana business valaranum-naa nammalum valaranum.');
      expect(caps[0].words).toHaveLength(5);
      expect(caps[0].lines![0].role).toBe('lead');
      expect(caps[1].lines!.map((l) => l.role)).toEqual(['lead', 'emphasis']); // gap 4.5 s: kept alone
      undo();
      expect(useProjectStore.getState().project!.captions.map((c) => c.text)).toEqual(['Aana business valaranum-naa', 'nammalum valaranum.', 'pudhu peoples,']);
    });

    const vid = (captions: Caption[]) => ({
      ...proj(captions), media: [{ id: 'm', kind: 'video', name: 'v.mp4', duration: 20, width: 576, height: 1024 }],
      videoTrack: [{ id: 'v', mediaId: 'm', trackStart: 0, in: 0, out: 20 }],
    }) as unknown as Project;
    const timesOf = (p: Project) => p.captions.map((c) => [c.start, c.end]);
    const sane = (p: Project) => {
      p.captions.forEach((c, i) => {
        expect(c.end - c.start).toBeGreaterThan(0.04);
        expect(c.start).toBeGreaterThanOrEqual(0);
        expect(c.end).toBeLessThanOrEqual(20);
        if (i) expect(c.start).toBeGreaterThanOrEqual(p.captions[i - 1].end - 1e-6);
        (c.words ?? []).forEach((w, k) => {
          expect(w.start).toBeGreaterThanOrEqual(c.start - 1e-6);
          expect(w.end).toBeLessThanOrEqual(c.end + 1e-6);
          if (k) expect(w.start).toBeGreaterThanOrEqual(c.words![k - 1].start);
        });
      });
    };
    it('applying a look twice gives the same times; no overlaps, words inside each caption', () => {
      const stale = cap('Oru chinna mistake inniku', { start: 0.3, end: 1.4 });
      stale.words = stale.words!.map((w, i) => ({ ...w, start: 9 - i, end: 9.5 - i })); // stale, out of order
      const before = vid([
        stale,
        cap('nammalum valaranum.', { start: 1.5, end: 2.2 }),
        cap('Comfort zone-a vittu veliya varaamale business pannittu irukkaanga', { start: 2.2, end: 6 }),
        cap('Pudhu edam,', { start: 6.1, end: 6.6 }),
        cap('pudhu peoples, pudhu language', { start: 6.6, end: 8 }),
        cap('Aana business valaranum-naa', { start: 10, end: 11 }),
        cap('kathukkanum.', { start: 15, end: 25 }), // past the video end
      ]);
      const once = applyLook(before, 'story', { measure }).project;
      sane(once);
      const twice = applyLook(once, 'story', { measure });
      sane(twice.project);
      expect(timesOf(twice.project)).toEqual(timesOf(once));
      expect(twice.joined).toBe(0);
      // A caption that is not joined keeps its times.
      expect(once.captions.find((c) => c.text.startsWith('Aana'))).toMatchObject({ start: 10, end: 11 });
    });
    it('time-block captions keep their exact lines and times through Story twice; never joined', () => {
      const blocks = parseCaptions(BLOCKS).captions.map((c) => cap(c.text, { start: c.start, end: c.end, manualLines: c.manualLines }));
      const short = cap('nammalum', { start: 8, end: 8.3 }); // short, right after a block: would be joined into it
      const before = vid([...blocks, short]);
      const lines = (p: Project) => p.captions.slice(0, 3).map((c) => c.lines!.map((l) => l.text));
      const want = [['Oru chinna mistake', '8,500 kodi roobai', 'valuation-la irundha'], ['oru company-a', 'mudichiruchu.', 'Innaikki adhe thappa dhaan'],
        ['neraya startup owners-um', 'pannittu irukkaanga.', 'Oru kaalathula']];
      const once = applyLook(before, 'story', { measure });
      const twice = applyLook(once.project, 'story', { measure });
      for (const r of [once, twice]) {
        expect(r.joined).toBe(0);
        expect(timesOf(r.project).slice(0, 3)).toEqual([[0, 3], [3, 5], [6, 8]]);
        expect(lines(r.project)).toEqual(want);
        expect(r.project.captions[0].lines!.map((l) => l.role)).toEqual(['lead', 'emphasis', 'tail']);
        expect(r.project.captions.slice(0, 3).every((c) => c.manualLines)).toBe(true);
      }
      const p = lookPreset(STORY, LOOKS[0]);
      const j = joinShortCaptions(blocks.concat(short), p, measure, new Set(), new Map());
      expect(j.joined).toBe(0);
      expect(j.captions.slice(0, 3)).toEqual(blocks);
    });
    it('"Cut out person" uses the range shown; a stacked caption under the playhead gives its whole time', () => {
      const s = applyLook(vid([cap('Oru chinna mistake', { start: 0.326, end: 0.976 }), cap('pudhu peoples, pudhu language', { start: 1, end: 3 })]), 'story', { measure }).project;
      expect(textSpan(s, null, 0.7)).toEqual([0.326, 0.976]);
      expect(defaultRange(s, null, 0.7)).toEqual([0.326, 0.976]);
      expect(captionsSpan(s)).toEqual([0.326, 3]);
      expect(cutRange(s, 0.7, 5.7)).toMatchObject({ start: 0.7, end: 5.7 });
      expect(cutRange(s, 0.7, 50).end).toBe(20); // kept on the main clip
      expect(rangeLabel(0.326, 0.976)).toBe('00:00.3–00:01.0');
    });
  });
});
describe('add line / line by line / new caption style', () => {
  const measure = (t: string) => t.length * 40;
  const H = 1920;
  const half = (l: { size: number }) => (l.size * BOX_H) / 2;
  it('Story: "+ Add line" gives line 3 the tail style (no red emphasis stroke), below line 2, inside the frame, one by one kept', () => {
    const c = applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap("you don't need a\nINVESTMENT")] }, 'story-3', { measure }).project.captions[0];
    expect(c.lines!.map((l) => l.role)).toEqual(['lead', 'emphasis']);
    expect(lookOf(c)).toBe('story'); // 2 lines match "story" too: the Story switches' look wins
    const a = addLine(c, '9:16', lookRoleStyle(c, 'story-3'));
    const [, l2, l3] = a.lines!;
    const tail = lineStyle(lookPreset(STORY, LOOKS.find((l) => l.id === 'story-3')!), 'tail');
    expect(l3).toMatchObject({ ...tail, text: 'New line' });
    expect(l3.stroke?.color).not.toBe('#E0230E');
    expect(l3.uppercase).toBeFalsy();
    expect(l3.y * H - half(l3)).toBeGreaterThanOrEqual(l2.y * H + half(l2));
    expect(l3.y * H + half(l3)).toBeLessThanOrEqual(H * 0.98 + 0.5);
    expect(lookOf(a)).toBe('story-3');
    expect(a.lineTiming).toBe('onebyone');
    const sa = { ...a, lines: a.lines! };
    expect(lineDelay(sa, 2)).toBeGreaterThan(lineDelay(sa, 1));
  });
  it('normal stacked caption: the new line is a full copy of the last line (font, colour and stroke together)', () => {
    const c = setLine(makeStacked(cap('a b\nc d'), '9:16'), 1, { color: '#00ff00', stroke: { width: 3, color: '#123456' }, uppercase: true });
    const l3 = addLine(c, '9:16').lines![2];
    const { text: _t, y: _y, ...style } = c.lines![1];
    expect(l3).toMatchObject({ ...style, text: 'New line' });
    expect(l3.y).toBeGreaterThan(c.lines![1].y);
  });
  it('"Show line by line (keep this style)" keeps font / size / colour / stroke of every line, keyword + highlight, one by one', () => {
    const base = cap('Build your startup today with us', { maxWidth: 0.5 });
    const c0 = { ...base, words: base.words!.map((w, i) => ({ ...w, emphasis: i === 2 || undefined })) };
    const m = (l: { text: string; size: number }) => l.text.length * l.size * 0.5;
    const c = lineByLine(c0, '9:16', m);
    expect(c.lines!.length).toBeGreaterThan(1);
    expect(c.lines!.map((l) => l.text).join(' ')).toBe(c0.text);
    const same = makeStacked({ ...c0, text: c.text }, '9:16').lines!;
    c.lines!.forEach((l, i) => {
      const { marks: _m, activeBox: _a, ...rest } = l;
      expect(rest).toEqual(same[i]);
      expect(l).toMatchObject({ size: c0.style.size, color: c0.style.color, stroke: { color: c0.style.stroke } });
      expect(l.activeBox).toEqual({ color: c0.style.highlightColor, text: '#0e0e11' });
    });
    const kwLine = c.lines!.find((l) => l.text.includes('startup'))!;
    expect(kwLine.marks).toEqual([{ from: kwLine.text.split(' ').indexOf('startup'), to: kwLine.text.split(' ').indexOf('startup'), color: c0.style.highlightColor }]);
    expect(c).toMatchObject({ stacked: true, lineTiming: 'onebyone', lineIn: { type: 'pop' }, start: c0.start, end: c0.end });
    expect(c.words!.map((w) => w.start)).toEqual(c0.words!.map((w) => w.start));
    const all = lineByLineAll({ ...emptyProject('p', 'x', '9:16'), captions: [c0, cap('Other text')] }, m);
    expect(all.captions.every((x) => x.stacked && x.lineTiming === 'onebyone')).toBe(true);
  });
  it('a new caption next to a Story caption gets the same look', () => {
    const n = applyLook({ ...emptyProject('p', 'x', '9:16'), captions: [cap('Oru chinna mistake panniten')] }, 'story-white', { measure }).project.captions[0];
    const c = styleLike(newCaption(3, '9:16', BUILTIN_PRESETS.Bold, 'New caption', 2), n, '9:16');
    expect(lookOf(c)).toBe('story-white');
    expect(c).toMatchObject({ start: 3, end: 5, text: expect.stringContaining('New') });
  });
});

describe('setLinesTogether', () => {
  const mk = () => storyStack({ id: 'c', text: 'a\nb\nc', start: 0, end: 2, x: 0.5, y: 0.5, maxWidth: 0.8, script: 'tanglish', style: {} } as never, '9:16', ['one', 'two', 'three']);
  it('style goes to every line, text stays per line', () => {
    const q = setLinesTogether(mk(), 1, { size: 90, color: '#ff0000', text: 'X' });
    expect(q.lines!.map((l) => l.size)).toEqual([90, 90, 90]);
    expect(q.lines!.map((l) => l.color)).toEqual(['#ff0000', '#ff0000', '#ff0000']);
    expect(q.lines!.map((l) => l.text)).toContain('one');
    expect(q.lines![0].text).not.toBe('X');
  });
  it('a move shifts the other lines by the same offset', () => {
    const c = mk();
    const q = setLinesTogether(c, 0, { y: c.lines![0].y + 40 });
    expect(q.lines!.map((l, k) => l.y - c.lines![k].y)).toEqual([40, 40, 40]);
  });
});
