import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { commitLinesGoogle, defaultLineMode, TimingDialog } from './CaptionsPanel';
import { refreshGoogleKey } from '../lib/googleTiming';
import { emptyProject } from '../lib/projectOps';
import { undo, useProjectStore } from '../store/projectStore';
import type { Project } from '../types';

const project = (): Project => ({
  ...emptyProject('p', 't', '9:16'),
  media: [{ id: 'm', kind: 'video', duration: 10, hasAudio: true } as Project['media'][number]],
  videoTrack: [{ id: 'v', mediaId: 'm', trackStart: 0, in: 0, out: 10 }],
});
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'Content-Type': 'application/json' } });
const stubApi = (hasKey: boolean, onGoogle?: (body: { captions: { id: string; text: string }[] }) => unknown) =>
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('/api/settings/google')) return json({ hasKey, model: 'gemini-3.5-transcribe' });
    if (u.includes('/api/timing/google')) {
      stubbed.result = onGoogle?.(JSON.parse(String(init?.body)));
      return json({ jobId: 'j1' });
    }
    return json({ id: 'j1', status: 'done', progress: 1, step: '', result: stubbed.result, warnings: [], eta: null, error: null });
  }));
const stubbed: { result?: unknown } = {};
// Server rendering reads zustand's *initial* state (no project), so copy the loaded state into it for the render.
const render = (lines: string[]) => {
  const init = useProjectStore.getInitialState();
  const saved = { ...init };
  Object.assign(init, useProjectStore.getState());
  try {
    return renderToStaticMarkup(createElement(TimingDialog, { lines }));
  } finally {
    Object.assign(init, saved);
  }
};
const googleRadio = (html: string) => html.match(/<input[^>]*value="google"[^>]*>/)![0];

afterEach(() => vi.unstubAllGlobals());

describe('plain-text timing dialog: Time with Google', () => {
  it('is listed first and disabled with a Settings link when no key is saved', async () => {
    useProjectStore.getState().load(project());
    stubApi(false);
    await refreshGoogleKey();
    const html = render(['one', 'two']);
    expect(html.indexOf('Time with Google')).toBeGreaterThan(-1);
    expect(html.indexOf('Time with Google')).toBeLessThan(html.indexOf('Estimate from audio'));
    expect(html).toContain('Exact: each line starts when you say it. Sends only the audio to Google (your key).');
    expect(googleRadio(html)).toContain('disabled');
    expect(html).toContain('Add a Google AI key in Settings');
    expect(html).toContain('href="/settings#google"');
    expect(html.match(/<input[^>]*value="estimate"[^>]*>/)![0]).toContain('checked');
    expect(defaultLineMode(false, 10)).toBe('estimate');
  });

  it('is enabled and selected by default when a key is saved', async () => {
    useProjectStore.getState().load(project());
    stubApi(true);
    await refreshGoogleKey();
    const html = render(['one', 'two']);
    expect(googleRadio(html)).not.toContain('disabled');
    expect(googleRadio(html)).toContain('checked');
    expect(html).not.toContain('Add a Google AI key in Settings');
    expect(defaultLineMode(true, 10)).toBe('google');
    expect(defaultLineMode(true, 0)).toBe('spread');
  });

  it('adds the captions with Google times in ONE undo step', async () => {
    useProjectStore.getState().load(project());
    stubApi(true, (body) => ({
      model: 'gemini-3.5-transcribe', matchRate: 1, warnings: [],
      captions: body.captions.map((c, i) => ({ id: c.id, start: 1 + i * 2, end: 2.5 + i * 2, words: [{ text: c.text, start: 1 + i * 2, end: 2.5 + i * 2 }] })),
    }));
    await commitLinesGoogle(['Vanakkam friends', 'Naan work panren']);
    const now = useProjectStore.getState().project!;
    expect(now.captions.map((c) => [c.text, c.start, c.end])).toEqual([['Vanakkam friends', 1, 2.5], ['Naan work panren', 3, 4.5]]);
    expect(now.captions[0].words?.[0].start).toBe(1);
    expect(now.captionTiming).toEqual({ estimated: false, shift: 0 });
    undo();
    expect(useProjectStore.getState().project!.captions).toEqual([]);
  });

  it('on a Google error nothing is added', async () => {
    useProjectStore.getState().load(project());
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/api/timing/google') ? json({ jobId: 'j1' }) : json({
      id: 'j1', status: 'error', progress: 0, step: '', result: null, warnings: [], eta: null, error: { code: 'rate_limited', message: 'Google limit reached' },
    }))));
    const before = useProjectStore.getState().project;
    await expect(commitLinesGoogle(['one'])).rejects.toThrow('Google limit reached');
    expect(useProjectStore.getState().project).toBe(before);
  });
});
