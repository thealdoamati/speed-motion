/**
 * Text entrances, taken from the owner's references (see `apps/api/library/references.json`).
 * Each builds the phrase a different way; every keyframe with 70/70 ease.
 */
import type { Entrance } from '@speed-motion/ai';
import type { Layer } from '../types/motion';
import { animateWord, plansOf, byWord } from './entrances';
import { animate, asLayer, move, text, type Marquee, type Measure, type Step, type Ink } from './pieces';

export type Phrase = Marquee & {
  entrance: Entrance;
  /** extra space on both sides of a word (so a highlight does not touch the neighbors) */
  breathing?: { index: number; px: number };
  /** color the word arrives with in `acende` (and the cursor color in `digita`) */
  accent?: string;
};

export interface BuiltPhrase {
  layers: Layer[];
  /** layers of each word (one, or one per letter) */
  words: Layer[][];
  /** center and width of each word */
  boxes: { x: number; w: number }[];
  /** frame where each word settles */
  settle: number[];
  /** frame where the whole phrase is ready */
  ready: number;
}

const k = <T,>(frame: number, value: T): Step<T> => [Math.max(0, Math.round(frame)), value];

export function phrase(content: string, o: Phrase, measure: Measure): BuiltPhrase {
  const { entrance, x = 0, y = 0, size, weight = 500, tracking = -2, breathing, accent = o.color } = o;
  const list = content.split(' ');
  const space = size * 0.27;
  const widths = list.map((p) => measure(p, size, weight, tracking));
  const margin = (i: number) => (breathing?.index === i ? breathing.px : 0);
  const total = widths.reduce((a, b, i) => a + b + 2 * margin(i), 0) + space * (list.length - 1);
  let left = x - total / 2;
  const boxes = widths.map((w, i) => {
    const box = { x: left + margin(i) + w / 2, w };
    left += w + 2 * margin(i) + space;
    return box;
  });

  const layers: Layer[] = [];
  const words: Layer[][] = [];
  const settle: number[] = [];
  const fresh = (content: string, cx: number, from: number) => {
    const l = text(content, { ...o, from: Math.max(0, Math.round(from)), x: cx, y }, measure);
    layers.push(l);
    return l;
  };
  let letter = 0;
  let cursor: Step[] = [];
  const plans = byWord(entrance) ? plansOf(entrance, list.length) : [];

  list.forEach((word, i) => {
    const { x: cx, w } = boxes[i];
    if (byWord(entrance)) {
      const l = fresh(word, cx, o.from + plans[i].b * 30);
      settle.push(animateWord(l, entrance, i, plans, o.from, y));
      words.push([l]);
      return;
    }
    if (entrance === 'sweep' || entrance === 'typing') {
      // one layer per letter, at the place it takes inside the word
      const letters = [...word];
      const step = entrance === 'typing' ? 1.4 : 0.8;
      const grupo = letters.map((c, j) => {
        const before = j ? measure(letters.slice(0, j).join(''), size, weight, tracking) : 0;
        const px = cx - w / 2 + before + measure(c, size, weight, tracking) / 2;
        const start = o.from + letter * step;
        letter += 1;
        const l = fresh(c, px, start);
        if (entrance === 'typing') {
          move(l, 'opacity', k(start, 0), k(start + 1, 100));
          // on the same frame the letter appears the cursor is already after it
          cursor.push(k(Math.round(start) + 1, cx - w / 2 + before + measure(c, size, weight, tracking) + 8));
        } else {
          move(l, 'opacity', k(start, 0), k(start + 7, 100));
          animate(l, 'blur', k(start, 10), k(start + 10, 0));
        }
        return l;
      });
      words.push(grupo);
      // the space is typed too: the cursor moves to the start of the next word
      if (entrance === 'typing' && i < list.length - 1) cursor.push(k(o.from + letter * step + 1, boxes[i + 1].x - boxes[i + 1].w / 2));
      settle.push(Math.round(o.from + letter * step + (entrance === 'typing' ? 2 : 12)));
      letter += 1;
      return;
    }
    // close to the camera the phrase comes whole; otherwise the words run over each other
    const start = o.from + i * (entrance === 'dive' ? 0 : 4);
    const l = fresh(word, cx, start);
    if (entrance === 'light_up') {
      move(l, 'opacity', k(start, 0), k(start + 5, 100));
      animate(l, 'fill', k(start, accent), k(start + 4, accent), k(start + 14, o.color));
      settle.push(start + 14);
    } else if (entrance === 'settle') {
      // short rise, one after another
      move(l, 'positionY', k(start, y + size * 0.5), k(start + 13, y));
      move(l, 'opacity', k(start, 0), k(start + 6, 100));
      settle.push(start + 13);
    } else {
      // comes from close to the camera and settles in place
      move(l, 'positionX', k(start, x + (cx - x) * 1.3), k(start + 14, cx));
      move(l, 'scaleX', k(start, 130), k(start + 14, 100));
      move(l, 'scaleY', k(start, 130), k(start + 14, 100));
      move(l, 'opacity', k(start, 0), k(start + 7, 100));
      animate(l, 'blur', k(start, 22), k(start + 12, 0));
      settle.push(start + 14);
    }
    words.push([l]);
  });

  const ready = settle[settle.length - 1];
  if (entrance === 'typing') {
    const startAt = Math.max(0, Math.round(o.from));
    const before = boxes[0].x - boxes[0].w / 2;
    // moves in steps: still until the previous frame, at the new place on the right frame
    const steps: Step[] = [[startAt, before]];
    for (const [f, v] of cursor) {
      const [lastFrame, last] = steps[steps.length - 1];
      if (f - 1 > lastFrame) steps.push([f - 1, last]);
      if (f > lastFrame) steps.push([f, v]);
      else steps[steps.length - 1] = [lastFrame, v];
    }
    const stroke = asLayer({ name: 'Text cursor', type: 'rounded-rect', from: startAt, until: o.until, x: before, y, w: 4, h: size }, { fill: accent, cornerRadius: 2 });
    move(stroke, 'positionX', ...steps);
    move(stroke, 'opacity', k(ready + 8, 100), k(ready + 12, 0));
    stroke.motionBlur = false;
    layers.push(stroke);
  }
  return { layers, words, boxes, settle, ready };
}

/**
 * Phrase with a word marked by a soft cornered rectangle, centered on the word ink and
 * with the same slack on both sides. The highlight only appears with the word already still.
 * Draw `realce` under the phrase layers.
 */
export function highlightedPhrase(
  content: string,
  index: number,
  o: Phrase & { background: string },
  measure: Measure,
  ink: Ink,
): BuiltPhrase & { highlight: Layer; breathing: number } {
  const { size, weight = 500, tracking = -2, y = 0 } = o;
  // when typing, the text has normal spacing: the highlight is slightly tighter to fit
  const typing = o.entrance === 'typing';
  const sideX = size * (typing ? 0.13 : 0.18);
  const sideY = size * 0.2;
  const built = phrase(content, typing ? o : { ...o, breathing: { index, px: sideX } }, measure);
  const target = content.split(' ')[index];
  const { up, down } = ink(target, size, weight);
  const width = measure(target, size, weight, tracking);
  const start = built.settle[index];
  const highlight = asLayer(
    { name: `Highlight bar ${target}`, type: 'rounded-rect', from: start, until: o.until, x: built.boxes[index].x, y: y + (up + down) / 2, w: width + 2 * sideX, h: down - up + 2 * sideY },
    { fill: o.background, cornerRadius: size * 0.2 },
  );
  animate(highlight, 'width', k(start, sideX), k(start + 12, width + 2 * sideX));
  move(highlight, 'opacity', k(start, 0), k(start + 5, 100));
  // `respiro`: the extra space on each side of the word (0 when typing), left over when the highlight goes away
  return { ...built, highlight, breathing: typing ? 0 : sideX };
}
