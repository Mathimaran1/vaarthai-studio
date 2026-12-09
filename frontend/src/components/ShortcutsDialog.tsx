import { useEditor } from '../store/editorStore';
import { Dialog } from './ui';

const KEYS: [string, string][] = [
  ['Play / pause', 'Space'],
  ['Split caption (or clip)', 'S'],
  ['Cut at playhead', 'Ctrl + K'],
  ['Delete selected', 'Delete'],
  ['Copy / paste caption or overlay', 'Ctrl + C / Ctrl + V'],
  ['Duplicate caption or overlay', 'Ctrl + D'],
  ['Add caption at playhead', 'C'],
  ['Undo', 'Ctrl + Z'],
  ['Redo', 'Ctrl + Shift + Z'],
  ['Nudge caption', 'Arrow keys'],
  ['Step one frame (nothing selected)', '← / →'],
  ['New line in caption', 'Enter'],
  ['Edit caption on video', 'Double-click'],
  ['Find & replace', 'Ctrl + F'],
  ['Export', 'Ctrl + E'],
];

export default function ShortcutsDialog() {
  const set = useEditor((s) => s.set);
  return (
    <Dialog title="Keyboard shortcuts" onClose={() => set({ modal: null })}>
      <div className="flex flex-col">
        {KEYS.map(([a, k]) => (
          <div key={a} className="flex items-center justify-between py-1.5 border-b border-line">
            <span>{a}</span>
            <kbd className="bg-line border border-line3 rounded-md px-2 py-0.5 text-xs text-ink font-sans">{k}</kbd>
          </div>
        ))}
      </div>
      <p className="m-0 text-faint text-xs">Shortcuts are ignored while you type in a text box.</p>
    </Dialog>
  );
}
