import { describe, expect, it } from 'vitest';
import { parseCaptions } from './parseCaptions';
import {
  MIN_WORD, canAddCaptionAt, clampCaption, distributeWords, emptyProject, fixCaptionWords, setCaptionText, spreadEvenly, tapSyncTimes,
} from './projectOps';
import { ADD_CAPTION_BLOCKED, addCaptionAtPlayhead, applyCaptions } from './editorActions';
import { undo, useProjectStore } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import type { Caption, Project } from '../types';

const cap = (id: string, text: string, start: number, end: number, words?: Caption['words']): Caption =>
  ({ id, text, start, end, x: 0.5, y: 0.7, maxWidth: 0.8, script: 'tanglish', style: {} as Caption['style'], words });

const project = (videoSeconds: number, captions: Caption[] = []): Project => ({
  ...emptyProject('p', 't', '9:16'),
  videoTrack: [{ id: 'v', mediaId: 'm', trackStart: 0, in: 0, out: videoSeconds }],
  captions,
});

describe('caption files', () => {
  it('SRT and VTT keep their own times', () => {
    const srt = parseCaptions('1\n00:00:01,000 --> 00:00:02,500\nVanakkam\n\n2\n00:00:03,000 --> 00:00:04,000\nfriends\n');
    expect(srt.format).toBe('srt');
    expect(srt.captions.map((c) => [c.text, c.start, c.end])).toEqual([['Vanakkam', 1, 2.5], ['friends', 3, 4]]);
    const vtt = parseCaptions('WEBVTT\n\n00:00.500 --> 00:02.000\nIndha video\n');
    expect(vtt.timed && vtt.captions[0].start === 0.5 && vtt.captions[0].end === 2).toBe(true);
  });

  it('plain text: one line per caption, " / " and "|" break lines, not timed', () => {
    const r = parseCaptions('Line one / second row\n\nLine two|row');
    expect(r.timed).toBe(false);
    expect(r.captions.map((c) => c.text)).toEqual(['Line one\nsecond row', 'Line two\nrow']);
  });
});

describe('spread evenly', () => {
  it('gives every line the same share of start..end', () => {
    expect(spreadEvenly(4, 2, 10)).toEqual([{ start: 2, end: 4 }, { start: 4, end: 6 }, { start: 6, end: 8 }, { start: 8, end: 10 }]);
    expect(spreadEvenly(0, 0, 5)).toEqual([]);
  });
});

describe('tap to sync timing', () => {
  it('a line ends at the next tap, at most 6 s; the last ends at the video end or after 6 s', () => {
    expect(tapSyncTimes([1, 3, 12], 30)).toEqual([{ start: 1, end: 3 }, { start: 3, end: 9 }, { start: 12, end: 18 }]);
    expect(tapSyncTimes([1, 28], 30)).toEqual([{ start: 1, end: 7 }, { start: 28, end: 30 }]);
    expect(tapSyncTimes([], 30)).toEqual([]);
  });
});

describe('word timing', () => {
  it('splits by word length with at least 0.12 s per word, filling the caption exactly', () => {
    const ws = distributeWords(['a', 'Deepavalikku', 'to'], 1, 3);
    expect(ws[0].start).toBe(1);
    expect(ws[2].end).toBe(3);
    ws.forEach((w) => expect(w.end - w.start).toBeGreaterThanOrEqual(MIN_WORD - 0.001));
    expect(ws[1].end - ws[1].start).toBeGreaterThan(ws[0].end - ws[0].start);
    ws.slice(1).forEach((w, i) => expect(w.start).toBeCloseTo(ws[i].end, 3));
  });

  it('a very short caption shares its time equally', () => {
    const ws = distributeWords(['one', 'two', 'three'], 0, 0.3);
    expect(ws.map((w) => +(w.end - w.start).toFixed(2))).toEqual([0.1, 0.1, 0.1]);
  });

  it('never keeps stale word timings', () => {
    const c = cap('c', 'new words here', 5, 7, [{ text: 'old', start: 0, end: 1 }]);
    const fixed = fixCaptionWords(c);
    expect(fixed.words!.map((w) => w.text)).toEqual(['new', 'words', 'here']);
    expect(fixed.words![0].start).toBe(5);
    expect(fixCaptionWords(cap('d', 'two words', 0, 1)).words).toHaveLength(2); // missing words are added
    expect(setCaptionText(fixed, 'just two').words!.map((w) => w.text)).toEqual(['just', 'two']);
    expect(fixCaptionWords(fixed)).toBe(fixed); // fine timings: same object
  });

  it('re-spreads a zero-length word stuck at the caption end', () => {
    const c = cap('z', 'Innaikki\nadhe thappa\ndhaan', 4.752, 6.297, [
      { text: 'Innaikki', start: 4.752, end: 5.138 }, { text: 'adhe', start: 5.138, end: 5.718 },
      { text: 'thappa', start: 5.718, end: 6.297 }, { text: 'dhaan', start: 6.297, end: 6.297 }]);
    const ws = fixCaptionWords(c).words!;
    expect(ws[3].start).toBeLessThan(c.end);
    ws.forEach((w) => expect(w.end - w.start).toBeGreaterThanOrEqual(MIN_WORD - 0.001));
    expect(ws[3].end).toBe(c.end);
  });
});

describe('clamp and add at the end', () => {
  it('clamps caption times to the video', () => {
    expect(clampCaption(cap('a', 'x', 57.5, 60.9), 58.67)).toMatchObject({ start: 57.5, end: 58.67 });
    expect(clampCaption(cap('b', 'x', 60, 62), 58.67)).toMatchObject({ start: 58.37, end: 58.67 });
    const c = cap('c', 'x', 1, 2);
    expect(clampCaption(c, 0)).toBe(c);
  });

  it('add caption is blocked at or past the end and never extends the project', () => {
    const s = useProjectStore.getState();
    s.load(project(10));
    expect(canAddCaptionAt(useProjectStore.getState().project!, 10)).toBe(false);
    useEditor.setState({ time: 10, toasts: [] });
    expect(addCaptionAtPlayhead()).toBe(false);
    expect(useProjectStore.getState().project!.captions).toHaveLength(0);
    expect(useEditor.getState().toasts.some((t) => t.text === ADD_CAPTION_BLOCKED)).toBe(true);

    useEditor.setState({ time: 9 });
    expect(addCaptionAtPlayhead()).toBe(true);
    const c = useProjectStore.getState().project!.captions[0];
    expect(c.start).toBe(9);
    expect(c.end).toBeLessThanOrEqual(10);
  });
  it('add caption inside back-to-back captions splits the one under the playhead (one undo step, styled like it, selected)', () => {
    const a = { ...cap('a', 'first words here', 0, 3), style: { ...cap('a', 'x', 0, 1).style, color: '#ff00ff', size: 77 } };
    useProjectStore.getState().load(project(10, [a, cap('b', 'second', 3, 6)]));
    useEditor.setState({ time: 1.2, toasts: [], panel: 'captions', captionsTab: 'paste' });
    expect(addCaptionAtPlayhead()).toBe(true);
    const caps = useProjectStore.getState().project!.captions;
    expect(caps.map((c) => [c.start, c.end])).toEqual([[0, 1.2], [1.2, 3], [3, 6]]);
    expect(caps[0].text).toBe('first words here');
    expect(caps[1]).toMatchObject({ text: 'New caption', style: { color: '#ff00ff', size: 77 } });
    expect(useEditor.getState()).toMatchObject({ selection: { kind: 'caption', id: caps[1].id }, focusCaptionText: caps[1].id, captionsTab: 'list' });
    // Too close to the edge: the split point keeps 0.3 s on both sides.
    useEditor.setState({ time: 5.9 });
    expect(addCaptionAtPlayhead()).toBe(true);
    expect(useProjectStore.getState().project!.captions.slice(2).map((c) => [c.start, c.end])).toEqual([[3, 5.7], [5.7, 6]]);
    undo();
    undo();
    expect(useProjectStore.getState().project!.captions.map((c) => [c.start, c.end])).toEqual([[0, 3], [3, 6]]);
  });
});

describe('replace existing captions', () => {
  it('is one undo step', () => {
    const s = useProjectStore.getState();
    const old = [cap('o1', 'old one', 0, 2), cap('o2', 'old two', 2, 4)];
    s.load(project(10, old));
    applyCaptions([cap('n1', 'new one', 0.5, 3), cap('n2', 'new two', 3, 12)]);
    const now = useProjectStore.getState().project!.captions;
    expect(now.map((c) => c.id)).toEqual(['n1', 'n2']);
    expect(now[1].end).toBe(10); // clamped to the video
    expect(now.every((c) => c.words?.length === 2)).toBe(true);
    undo();
    expect(useProjectStore.getState().project!.captions.map((c) => c.id)).toEqual(['o1', 'o2']);
  });
});
