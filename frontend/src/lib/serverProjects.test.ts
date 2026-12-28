import { describe, expect, it } from 'vitest';
import type { Project, ProjectMeta } from '../types';
import { isProject, mergeProjects } from './serverProjects';

const proj = (id: string, updatedAt: string): Project =>
  ({ id, name: id, ratio: '9:16', updatedAt, videoTrack: [], media: [], captions: [] }) as unknown as Project;
const meta = (id: string, updatedAt: string): ProjectMeta =>
  ({ id, name: id, ratio: '9:16', duration: 0, captionCount: 0, updatedAt, createdAt: '2020-01-01T00:00:00Z' }) as ProjectMeta;

describe('mergeProjects', () => {
  it('shows server-only projects with their server copy', () => {
    const out = mergeProjects([meta('a', '2026-01-01T00:00:00Z')], [proj('refstyle01', '2026-01-02T00:00:00Z')]);
    expect(out.map((p) => p.id).sort()).toEqual(['a', 'refstyle01']);
    expect(out.find((p) => p.id === 'refstyle01')?.server?.id).toBe('refstyle01');
    expect(out.find((p) => p.id === 'a')?.server).toBeUndefined();
  });

  it('keeps newer local work and uses a strictly newer server copy', () => {
    const local = [meta('x', '2026-02-01T00:00:00Z'), meta('y', '2026-01-01T00:00:00Z')];
    const out = mergeProjects(local, [proj('x', '2026-01-15T00:00:00Z'), proj('y', '2026-03-01T00:00:00Z')]);
    expect(out.find((p) => p.id === 'x')?.server).toBeUndefined();
    const y = out.find((p) => p.id === 'y');
    expect(y?.server?.updatedAt).toBe('2026-03-01T00:00:00Z');
    expect(y?.createdAt).toBe('2020-01-01T00:00:00Z');
  });

  it('rejects malformed server entries', () => {
    expect(isProject({ id: 'a' })).toBe(false);
    expect(isProject(proj('a', '2026-01-01T00:00:00Z'))).toBe(true);
  });
});
