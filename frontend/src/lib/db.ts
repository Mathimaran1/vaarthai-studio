// IndexedDB persistence (idb-keyval): full projects + a small index for Home.

import { del, get, set } from 'idb-keyval';
import type { Project, ProjectMeta } from '../types';
import { timelineDuration } from './projectOps';
import { backupProject } from './api';

const INDEX_KEY = 'projects:index';
const key = (id: string) => `project:${id}`;

export async function listProjects(): Promise<ProjectMeta[]> {
  return (await get<ProjectMeta[]>(INDEX_KEY)) || [];
}

export async function loadProject(id: string): Promise<Project | undefined> {
  return get<Project>(key(id));
}

export function metaFor(p: Project, createdAt?: string): ProjectMeta {
  const first = p.videoTrack[0] && p.media.find((m) => m.id === p.videoTrack[0].mediaId);
  return {
    id: p.id,
    name: p.name,
    ratio: p.ratio,
    duration: p.videoTrack.length ? timelineDuration(p) : 0,
    captionCount: p.captions.length,
    thumbUrl: first?.thumbUrl,
    updatedAt: p.updatedAt,
    createdAt: createdAt || p.updatedAt,
  };
}

export async function saveProject(p: Project): Promise<void> {
  await set(key(p.id), p);
  const index = await listProjects();
  const prev = index.find((m) => m.id === p.id);
  const next = [metaFor(p, prev?.createdAt), ...index.filter((m) => m.id !== p.id)];
  await set(INDEX_KEY, next);
  void backupProject(p); // best-effort copy in data/projects
}

export async function deleteProject(id: string): Promise<void> {
  await del(key(id));
  await set(INDEX_KEY, (await listProjects()).filter((m) => m.id !== id));
}
