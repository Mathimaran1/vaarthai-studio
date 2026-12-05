import { create } from 'zustand';

/** "Replace existing captions" / "Keep both" prompt, shown before Generate, Import or Paste adds captions
 *  to a project that already has some. Resolves to 'replace' | 'keep' | null (cancelled). */
type Choice = 'replace' | 'keep' | null;
export const useReplaceDialog = create<{ count: number; resolve: ((c: Choice) => void) | null }>(() => ({ count: 0, resolve: null }));

export function askReplaceExisting(count: number): Promise<Choice> {
  if (count <= 0) return Promise.resolve('replace');
  return new Promise((resolve) => {
    useReplaceDialog.setState({ count, resolve: (c) => { useReplaceDialog.setState({ count: 0, resolve: null }); resolve(c); } });
  });
}
