// Projects saved on the server (data/projects) merged with the ones in this browser.

import type { Project, ProjectMeta } from '../types';
import { listServerProjects } from './api';
import { metaFor } from './db';

export type ListedProject = ProjectMeta & { server?: Project };

/** Minimal shape check so a broken file in data/projects can't crash Home/Editor. */
export function isProject(x: unknown): x is Project {
  const p = x as Project;
  return !!p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string'
    && typeof p.updatedAt === 'string' && Array.isArray(p.videoTrack) && Array.isArray(p.media) && Array.isArray(p.captions);
}

/**
 * Local projects plus server projects. A server copy is used only when the id is
 * not in this browser or the server copy is strictly newer (local work is never hidden by older server data).
 */
export function mergeProjects(local: ProjectMeta[], server: Project[]): ListedProject[] {
  const out = new Map<string, ListedProject>(local.map((m) => [m.id, m]));
  for (const p of server) {
    const cur = out.get(p.id);
    if (!cur) out.set(p.id, { ...metaFor(p), server: p });
    else if (p.updatedAt > cur.updatedAt) out.set(p.id, { ...metaFor(p, cur.createdAt), server: p });
  }
  return [...out.values()];
}

/** Server projects; empty list (with a quiet warning) if the backend is unreachable. */
export async function fetchServerProjects(): Promise<Project[]> {
  try {
    return (await listServerProjects()).filter(isProject);
  } catch (e) {
    console.warn('Could not load server projects', e);
    return [];
  }
}
