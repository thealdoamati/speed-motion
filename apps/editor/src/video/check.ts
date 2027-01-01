/**
 * Layout check: refuses what gives an "AI look" before the frame reaches the owner.
 * Each rule came from a critique of a generated video (docs/video-style.md).
 */
import { evaluateLayerWithPresets } from '../engine/presets';
import type { Layer } from '../types/motion';
import { ICON_FONT } from './components';

export const LIMITS = {
  /** px em 1920×1080 */
  maxText: 84,
  minText: 23,
  frameMargin: 80,
};

interface Block {
  name: string;
  component: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Problems of a frame, as sentences. Empty list = can be shown. */
export function check(layers: Layer[], frame: number, screen: { width: number; height: number; fps?: number }): string[] {
  const problems = new Set<string>();
  const groups = new Map(layers.filter((l) => l.isGroup).map((l) => [l.id, l]));
  const blocks = new Map<string, Block>();

  for (const l of layers) {
    if (!l.visible || l.isGroup || l.kind === 'null' || l.kind === 'svg') continue;
    if (frame < l.startFrame || frame > l.endFrame) continue;
    const background = l.width >= screen.width && l.height >= screen.height;
    const blot = (l.blur ?? 0) > 20;
    if (background || blot) continue;
    // in the middle of a Match Cut things leave the screen on purpose
    if (inTransition(l, groups, frame)) continue;
    const t = evaluateLayerWithPresets(l, layers, frame, screen.fps ?? 30);
    // below this it is a watermark (e.g. the large symbol in the back), which may bleed off the edge
    if (t.opacity < 12) continue;

    const grupo = l.parentId ? groups.get(l.parentId) : undefined;
    const component = !!grupo && /^(Button|Notice|Metric|Activity|List|Badge|Card)/.test(grupo.name);
    const name = component ? grupo.name : l.name;
    const thin = Math.min(l.width, l.height) < 4;

    if (Math.abs(t.rotation) > 0.5 && !thin) problems.add(`"${name}" is tilted`);
    if (component && grupo.name.startsWith('Badge ')) problems.add(`"${grupo.name}" is a loose badge: say it in the text`);

    const letter = l.kind === 'text' ? l.text!.typography : undefined;
    if (letter && letter.fontFamily !== ICON_FONT) {
      const px = letter.fontSize * (t.scaleY / 100);
      // text still arriving (growing or shrinking) does not count
      const isSettled = [-4, 4].every((d) => Math.abs(evaluateLayerWithPresets(l, layers, frame + d, screen.fps ?? 30).scaleY - t.scaleY) < 1.5);
      if (px > LIMITS.maxText + 1 && isSettled) problems.add(`"${l.name}" has ${Math.round(px)} px: the maximum is ${LIMITS.maxText}`);
      if (px < LIMITS.minText && isSettled) problems.add(`"${l.name}" has ${Math.round(px)} px: too small to read`);
    }

    const w = (letter ? l.width - 8 : l.width) * (t.scaleX / 100);
    const h = (letter ? letter.fontSize : l.height) * (t.scaleY / 100);
    const box = { x0: t.positionX - w / 2, y0: t.positionY - h / 2, x1: t.positionX + w / 2, y1: t.positionY + h / 2 };
    const limitX = screen.width / 2 - LIMITS.frameMargin;
    const limitY = screen.height / 2 - LIMITS.frameMargin;
    if (box.x0 < -limitX || box.x1 > limitX || box.y0 < -limitY || box.y1 > limitY) {
      // movement is always strong: what is still arriving crosses the edge on purpose. The edge applies to what has settled
      // (like text size): still in the 4 frames on each side, within 6 px. The slow camera does not count as movement.
      const still = [-4, 4].every((d) => {
        const o = evaluateLayerWithPresets(l, layers, frame + d, screen.fps ?? 30);
        return Math.hypot(o.positionX - t.positionX, o.positionY - t.positionY) < 6;
      });
      if (still) problems.add(`"${name}" touches or leaves the edge`);
    }

    // a faded decorative card is what gives the AI look the most
    if (component && l.name === 'Background' && t.opacity > 20 && t.opacity < 95) {
      // opacity still rising or falling (its own or the group's) is animation, not decoration
      const stop = [-6, 6].every((d) => Math.abs(evaluateLayerWithPresets(l, layers, frame + d, screen.fps ?? 30).opacity - t.opacity) < 1);
      if (stop) problems.add(`"${name}" is faded like decoration`);
    }

    // highlights sit under the word on purpose
    if (!component && !letter) continue;
    // a word in flight (drop, throw) crosses the others on purpose: the overlap only counts for what has settled
    if (letter && ![-4, 4].every((d) => {
      const o = evaluateLayerWithPresets(l, layers, frame + d, screen.fps ?? 30);
      return Math.hypot(o.positionX - t.positionX, o.positionY - t.positionY) < 6;
    })) continue;
    const key = component ? grupo.id : l.id;
    const b = blocks.get(key);
    if (!b) blocks.set(key, { name, component, ...box });
    else Object.assign(b, { x0: Math.min(b.x0, box.x0), y0: Math.min(b.y0, box.y0), x1: Math.max(b.x1, box.x1), y1: Math.max(b.y1, box.y1) });
  }

  const list = [...blocks.values()];
  list.forEach((a, i) => {
    for (const b of list.slice(i + 1)) {
      // neighboring letters touch from rounding: only counts from 3 px
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 3 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 3) problems.add(`"${a.name}" is on top of "${b.name}"`);
    }
  });
  return [...problems];
}

/** Is some group above in the middle of a transition (Match Cut preset)? */
function inTransition(l: Layer, groups: Map<string, Layer>, frame: number): boolean {
  for (let g = l.parentId ? groups.get(l.parentId) : undefined; g; g = g.parentId ? groups.get(g.parentId) : undefined)
    if (g.presetBlocks?.some((b) => frame >= b.start && frame <= b.start + b.duration)) return true;
  return false;
}

/** Is there anything on screen besides the background? */
function hasContent(layers: Layer[], frame: number, screen: { width: number; fps?: number }): boolean {
  return layers.some(
    (l) =>
      l.visible && !l.isGroup && l.kind !== 'null' && frame >= l.startFrame && frame <= l.endFrame &&
      (l.name === 'Transition' || l.width < screen.width) && evaluateLayerWithPresets(l, layers, frame, screen.fps ?? 30).opacity >= 30,
  );
}

/**
 * Checks the whole video, including the middle of animations (one frame every `passo`).
 * Each problem appears once, with the second it starts.
 */
export function checkVideo(layers: Layer[], screen: { width: number; height: number; fps?: number }, total: number, step = 3): string[] {
  const seenList = new Map<string, number>();
  let empty = 0;
  for (let frame = step * 2; frame < total; frame += step) {
    empty = hasContent(layers, frame, screen) ? 0 : empty + step;
    if (empty > 6) seenList.set('empty screen: the next thing must enter when the previous one leaves', frame);
  }
  for (let frame = 0; frame < total; frame += step)
    for (const p of check(layers, frame, screen)) if (!seenList.has(p)) seenList.set(p, frame);
  return [...seenList].map(([p, frame]) => `${(frame / (screen.fps ?? 30)).toFixed(1)} s: ${p}`);
}
