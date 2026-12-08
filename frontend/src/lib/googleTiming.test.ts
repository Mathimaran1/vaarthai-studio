import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyGoogleTiming, timeCaptionsWithGoogle } from './googleTiming';
import { emptyProject } from './projectOps';
import { undo, useProjectStore } from '../store/projectStore';
import { useEditor } from '../store/editorStore';
import type { GoogleTiming } from './api';
import type { Caption, Project } from '../types';

const cap = (id: string, text: string, start: number, end: number, extra: Partial<Caption> = {}): Caption =>
  ({ id, text, start, end, x: 0.5, y: 0.7, maxWidth: 0.8, script: 'tanglish', style: { fontSize: 77 } as unknown as Caption['style'], ...extra });

const project = (captions: Caption[]): Project => ({
  ...emptyProject('p', 't', '9:16'),
  videoTrack: [{ id: 'v', mediaId: 'm', trackStart: 0, in: 0, out: 10 }],
  captions,
  captionTiming: { estimated: true, shift: 0.4 },
});

const result: GoogleTiming = {
  model: 'gemini-3.5-transcribe', matchRate: 0.9, warnings: [],
  captions: [
    { id: 'a', start: 0.5, end: 2.2, words: [{ text: 'Hello', start: 0.5, end: 0.9 }, { text: 'there', start: 1, end: 1.4 }, { text: 'my', start: 1.5, end: 1.7 }, { text: 'friend', start: 1.8, end: 2.2 }] },
    { id: 'b', start: 3, end: 4, words: [{ text: 'good', start: 3, end: 3.3 }, { text: 'morning', start: 3.4, end: 4 }] },
  ],
};

afterEach(() => vi.unstubAllGlobals());

describe('Time with Google', () => {
  it('applies the result in one undo step and keeps text, manual lines and styling', () => {
    const before = [cap('a', 'Hello there\nmy friend', 0, 1, { manualLines: true, stacked: true } as Partial<Caption>), cap('b', 'good morning', 1, 2)];
    useProjectStore.getState().load(project(before));
    useProjectStore.getState().update((p) => applyGoogleTiming(p, result));
    const now = useProjectStore.getState().project!;
    expect(now.captions.map((c) => [c.id, c.text, c.start, c.end])).toEqual([['a', 'Hello there\nmy friend', 0.5, 2.2], ['b', 'good morning', 3, 4]]);
    expect(now.captions[0].manualLines).toBe(true);
    expect((now.captions[0] as Caption & { stacked?: boolean }).stacked).toBe(true);
    expect(now.captions[0].style).toEqual(before[0].style);
    expect(now.captions[0].words!.map((w) => w.start)).toEqual([0.5, 1, 1.5, 1.8]);
    expect(now.captionTiming).toEqual({ estimated: false, shift: 0 });
    undo();
    const back = useProjectStore.getState().project!;
    expect(back.captions.map((c) => [c.start, c.end])).toEqual([[0, 1], [1, 2]]);
    expect(back.captionTiming).toEqual({ estimated: true, shift: 0.4 });
  });

  it('on a Google error nothing changes and the error is shown', async () => {
    useProjectStore.getState().load(project([cap('a', 'one two', 0, 1)]));
    useEditor.setState({ toasts: [] });
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/api/timing/google') ? json({ jobId: 'j1' }) : json({
      id: 'j1', status: 'error', progress: 0, step: '', result: null, warnings: [], eta: null,
      error: { code: 'rate_limited', message: 'Google limit reached (free tier: 3 per minute, 25 per day). Try again later.' },
    }))));
    const before = useProjectStore.getState().project;
    await timeCaptionsWithGoogle();
    expect(useProjectStore.getState().project).toBe(before);
    expect(useEditor.getState().toasts.some((t) => t.kind === 'error' && t.text.includes('Google limit reached'))).toBe(true);
  });
});
