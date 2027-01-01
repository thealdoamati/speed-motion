# Shortcuts

Global registry: `apps/editor/src/App.tsx` (a single `keydown` on `window`). Ignored while focus is in `input`/`textarea`/contentEditable or with the command palette open (except Ctrl+K and Ctrl+I). `Ctrl` = `Cmd` on Mac.

The command palette lists shortcuts from `components/paletteShortcuts.ts` (choosing one replays the key). A new shortcut goes in both places.

## Global (`App.tsx`)
| Shortcut | Action |
|---|---|
| Ctrl+K | Open/close the command palette |
| Ctrl+I | Import files |
| Ctrl+Z / Ctrl+Shift+Z | Undo / Redo |
| Ctrl+A | Select all keyframes (in Graph: only the active channels of the layer) |
| Ctrl+C / Ctrl+V | Copy / paste selected keyframes at the playhead |
| Ctrl+S | Save the project to the local library |
| Ctrl+O | Open projects |
| V | Selection tool |
| P | Pen tool (freeform mask; Enter/Esc finishes) |
| T | Text tool |
| Q | Shape tool |
| H | Hand tool |
| J / K | Previous / next keyframe |
| F9 | Easy Ease on the selection |
| Alt+F9 | Smooth 70/70 (speed graph) on the selection |
| Shift+F9 | Ease In |
| Ctrl+Shift+F9 | Ease Out |
| Ctrl+Alt+H | Hold |
| Space | Play / Pause |
| ← / → | Frame −1 / +1 |
| Shift+← / Shift+→ | Frame −10 / +10 |
| G | Toggle Timeline ↔ Graph |
| Ctrl+G / Ctrl+Shift+G | Group the selection / Ungroup |
| Shift + click on a name or bar | Mark a range of layers |
| Ctrl + click on a name or bar | Mark or unmark one layer |
| Shift+Page Down / Shift+Page Up | Stagger the marked layers (or group pieces) more / less, 2 frames at 30 fps |
| Drag a bar (with several marked) | Move all in time, with keyframes and presets |
| Ctrl + scroll (preview) | Zoom at the cursor; "Fit" goes back |
| Scroll / Shift + scroll (zoomed preview) | Pan |
| Double click a group piece | Select only the piece |
| [ / ] | Collapse the left / right panel |
| Shift+T | Toggle light/dark theme |
| Delete / Backspace | Delete the selection (`DELETE_SELECTED`) |
| Ctrl+V (image/SVG/Figma URL in the clipboard) | Separate `paste` event |

## Inside components
| Shortcut | Action | File |
|---|---|---|
| Y (hold) | Move the anchor point ("pan behind") | `CanvasStage.tsx` |
| Esc | Leave text editing on the canvas | `CanvasStage.tsx` |
| ↑ ↓ Enter Esc | Navigate/run/close the command palette | `CommandPalette.tsx` |
| Enter / Esc | Confirm/cancel a numeric field | `properties/controls.tsx` |
| Enter / Esc | Confirm/cancel the project name | `TopBar.tsx` |
| Shift while dragging a number | Fine scale | `properties/controls.tsx` |
| Ctrl+click a keyframe | Linear | `TimelineView.tsx` / `GraphEditorView.tsx` |
| Shift+click/drag | Multi selection; snap to playhead (≤2 frames) | `TimelineView.tsx`, `GraphEditorView.tsx` |
| Ctrl+wheel | Zoom | `TimelineView.tsx`, `GraphEditorView.tsx` |

## ⚠️ Known
- Keys without a modifier filter: **G**, **[**, **]**, **Space**, arrows and **Delete** also fire with Ctrl/Alt pressed (for example Ctrl+G toggles the view).
- There is no Ctrl+Y to redo (only Ctrl+Shift+Z).
- Ctrl+C is consumed only when keyframes are selected. `COPY_SELECTED_LAYER`, `PASTE_LAYER`, `DUPLICATE_LAYER` and `SET_LAYER_PARENT` exist in the reducer but no component dispatches them.

## Adding a shortcut
1. Add an `if` in `App.tsx` **before** the `Space/Arrow` block and respect the `isInput` guard.
2. Check modifiers explicitly (`!e.ctrlKey && !e.metaKey`).
3. Add used dependencies to the `useEffect` array.
4. Update this table and, if applicable, the button's `title=`/`shortcut:`.

## Mouse (modifiers)
| Gesture | Action |
|---|---|
| Alt/Ctrl/Cmd + scroll on the timeline | Zoom anchored at the cursor |
| Scroll on the timeline | Scrolls tracks and names together |
| Shift + drag a layer in the preview | Locks to the dominant axis |
| Shift + drag a keyframe or curve handle in the graph editor | Locks to time or value only, or influence or speed only |
