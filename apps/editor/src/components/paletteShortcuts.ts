/**
 * Shortcuts listed in the command palette. Picking one repeats the key, so the App `keydown`
 * stays the only place that says what each shortcut does.
 */
export interface Shortcut {
  label: string;
  shortcut: string;
  key: KeyboardEventInit;
}

const press = (key: string, mods: KeyboardEventInit = {}): KeyboardEventInit => ({ key, ...mods });
const ctrl = (key: string, mods: KeyboardEventInit = {}) => press(key, { ctrlKey: true, ...mods });
const shift = (key: string) => press(key, { shiftKey: true });

export const SHORTCUTS: Shortcut[] = [
  { label: 'Group marked layers', shortcut: 'Ctrl G', key: ctrl('g') },
  { label: 'Ungroup', shortcut: 'Ctrl ⇧ G', key: ctrl('g', { shiftKey: true }) },
  { label: 'Stagger: more interval', shortcut: '⇧ Page Down', key: shift('PageDown') },
  { label: 'Stagger: less interval', shortcut: '⇧ Page Up', key: shift('PageUp') },
  { label: 'Delete selection', shortcut: 'Delete', key: press('Delete') },
  { label: 'Undo', shortcut: 'Ctrl Z', key: ctrl('z') },
  { label: 'Redo', shortcut: 'Ctrl ⇧ Z', key: ctrl('z', { shiftKey: true }) },
  { label: 'Save project', shortcut: 'Ctrl S', key: ctrl('s') },
  { label: 'Open projects', shortcut: 'Ctrl O', key: ctrl('o') },
  { label: 'Import files', shortcut: 'Ctrl I', key: ctrl('i') },
  { label: 'Selection tool', shortcut: 'V', key: press('v') },
  { label: 'Text tool', shortcut: 'T', key: press('t') },
  { label: 'Shape tool', shortcut: 'Q', key: press('q') },
  { label: 'Pen tool', shortcut: 'P', key: press('p') },
  { label: 'Hand tool', shortcut: 'H', key: press('h') },
  { label: 'Previous frame', shortcut: '←', key: press('ArrowLeft') },
  { label: 'Next frame', shortcut: '→', key: press('ArrowRight') },
  { label: 'Back 10 frames', shortcut: '⇧ ←', key: shift('ArrowLeft') },
  { label: 'Forward 10 frames', shortcut: '⇧ →', key: shift('ArrowRight') },
  { label: 'Previous keyframe', shortcut: 'J', key: press('j') },
  { label: 'Next keyframe', shortcut: 'K', key: press('k') },
  { label: 'Select all keyframes', shortcut: 'Ctrl A', key: ctrl('a') },
  { label: 'Copy keyframes', shortcut: 'Ctrl C', key: ctrl('c') },
  { label: 'Paste keyframes', shortcut: 'Ctrl V', key: ctrl('v') },
  { label: 'Easy Ease', shortcut: 'F9', key: press('F9') },
  { label: 'Smooth 70/70', shortcut: 'Alt F9', key: press('F9', { altKey: true }) },
  { label: 'Ease In', shortcut: '⇧ F9', key: shift('F9') },
  { label: 'Ease Out', shortcut: 'Ctrl ⇧ F9', key: ctrl('F9', { shiftKey: true }) },
  { label: 'Keyframe Hold', shortcut: 'Ctrl Alt H', key: ctrl('h', { altKey: true }) },
  { label: 'Collapse left panel', shortcut: '[', key: press('[') },
  { label: 'Collapse right panel', shortcut: ']', key: press(']') },
];
