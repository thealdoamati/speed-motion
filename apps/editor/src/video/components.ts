/**
 * Interface components ready for video (card, button, notices, metrics, lists…).
 * Measurements follow the language of two open libraries, shadcn/ui and HeroUI, so they do not
 * look made up. Colors and fonts always come from the brand theme.
 * Nothing here is copied from shadcncraft: its license forbids use inside a generator.
 *
 * Each component is a group (to animate as a whole) with separate parts (to animate one by one).
 */
import type { CardEntrance, CardStyle, EntrancePace } from '@speed-motion/ai';
import type { Layer } from '../types/motion';
import { CARD_STYLE, cardGlass } from './style';
import type { PlanImage } from './image';
import { animate, asLayer, shift, move, text } from './pieces';

export interface Theme {
  text: string;
  softText: string;
  /** main brand color (buttons) */
  primary: string;
  onPrimary: string;
  accent: string;
  /** very light version of the accent (badges, icon backgrounds) */
  softAccent: string;
  softSuccess: string;
  surface: string;
  border: string;
  background: string;
  title: string;
  body: string;
  mono: string;
  /** font weight as the brand site uses it (300 to 700); without it: title 700, body 400, button 600 */
  titleWeight?: number;
  textWeight?: number;
  buttonWeight?: number;
}

/** `fonte` is the family used in the measurement (in the browser, `measureText`). */
export type MeasureFont = (text: string, size: number, weight: number, tracking: number, font?: string) => number;

export interface Where {
  theme: Theme;
  measure: MeasureFont;
  from: number;
  until: number;
  /** component center, from the composition center */
  x?: number;
  y?: number;
  /** 1 = interface size; in 1920×1080 video the normal range is 2 to 2.6 */
  k?: number;
  /** without the card surface: it sits loose on the video background */
  noBackground?: boolean;
  /** the plan images, for the image card */
  images?: Record<string, PlanImage>;
  /** requested height in px, for the card that adjusts to the space (the phone) */
  height?: number;
  /** maximum height of the whole card in px, so the image card does not dominate the frame */
  maxHeight?: number;
  /** surface finish (only the image card uses it) */
  style?: CardStyle;
}

export interface ComponentPiece {
  grupo: Layer;
  /** from bottom to top; they already have the group's `parentId` */
  parts: Layer[];
  w: number;
  h: number;
  /** what happens inside after it lands; returns the frame where it ends */
  animate?: (em: number) => number;
}

/** Material Icons Outlined: the icon name becomes the drawing through the font itself. */
export const ICON_FONT = 'Material Icons Outlined';

let seq = 0;
export const effect = (color: string, opacity: number, y: number, blur: number) => ({
  id: `sombra_${(++seq).toString(36)}`,
  type: 'dropShadow' as const,
  enabled: true,
  color,
  opacity,
  x: 0,
  y,
  blur,
  spread: 0,
});

export type Brush = ReturnType<typeof brush>;

export function component(name: string, o: Where, w: number, h: number, draw: (d: Brush) => void): ComponentPiece {
  const grupo = asLayer({ name, type: 'null', from: o.from, until: o.until, x: o.x ?? 0, y: o.y ?? 0, w, h }, { isGroup: true });
  const parts: Layer[] = [];
  draw(brush(o, parts));
  for (const p of parts) p.parentId ??= grupo.id;
  return { grupo, parts, w, h };
}

function brush(o: Where, parts: Layer[]) {
  const { theme, measure, from, until } = o;
  const k = o.k ?? 2.2;
  const enters = <T extends Layer>(l: T) => (parts.push(l), l);
  const box = (name: string, x: number, y: number, w: number, h: number, fill: string, r = h / 2, extra: Partial<Layer> = {}) =>
    enters(asLayer({ name, type: 'rounded-rect', from, until, x, y, w, h }, { fill, cornerRadius: r, ...extra }));
  /** card surface: thin border and almost invisible shadow */
  const surface = (name: string, x: number, y: number, w: number, h: number, r: number) => {
    if (o.noBackground) return box(name, x, y, w, h, 'transparent', r, { effects: [] });
    if (o.style === 'glass')
      return box(name, x, y, w, h, 'transparent', r, {
        paint: { type: 'glass', angle: 0, cx: 0.5, cy: 0.5, stops: [], glass: cardGlass(theme.surface) },
        stroke: theme.border,
        strokeWidth: Math.max(1, k * 0.5),
        effects: [effect(theme.text, 9, 14 * k, 40 * k)],
      });
    const { shortShadow, longShadow } = CARD_STYLE.solid;
    return box(name, x, y, w, h, theme.surface, r, {
      stroke: theme.border,
      strokeWidth: Math.max(1, k * 0.7),
      effects: [effect(theme.text, shortShadow, 1 * k, 3 * k), effect(theme.text, longShadow, 10 * k, 30 * k)],
    });
  };
  const width = (s: string, size: number, weight: number, font: string, tracking = 0) => measure(s, size, weight, tracking, font);
  const write = (
    s: string,
    p: { x?: number; y?: number; size: number; color?: string; weight?: number; font?: string; tracking?: number; left?: number; right?: number },
  ) => {
    const { y = 0, size, color = theme.text, weight = theme.textWeight ?? 400, font = theme.body, tracking = 0 } = p;
    const w = width(s, size, weight, font, tracking);
    const x = p.left !== undefined ? p.left + w / 2 : p.right !== undefined ? p.right - w / 2 : (p.x ?? 0);
    return enters(text(s, { from, until, x, y, size, color, weight, tracking, font }, (a, b, c, d) => measure(a, b, c, d, font)));
  };
  const icon = (name: string, x: number, y: number, size: number, color: string) => {
    const l = enters(text(name, { from, until, x, y, size, color, weight: 400, tracking: 0, font: ICON_FONT }, () => size));
    l.name = `Icon ${name}`;
    return l;
  };
  const ball = (name: string, x: number, y: number, d: number, fill: string, extra: Partial<Layer> = {}) =>
    enters(asLayer({ name, type: 'circle', from, until, x, y, w: d, h: d }, { fill, ...extra }));
  return { k, box, surface, write, icon, ball, width, enters };
}

export type ButtonTone = 'solido' | 'contorno' | 'soft';

export function button(label: string, o: Where & { tone?: ButtonTone; icon?: string }): ComponentPiece {
  const { theme, tone = 'solido' } = o;
  const k = o.k ?? 2.2;
  const size = 14 * k;
  const h = 40 * k;
  const iconWidth = o.icon ? 24 * k : 0;
  const textW = o.measure(label, size, 600, 0, theme.body);
  const w = textW + iconWidth + 40 * k;
  return component(`Button ${label}`, o, w, h, (d) => {
    if (tone === 'contorno') d.surface('Background', 0, 0, w, h, h / 2);
    else d.box('Background', 0, 0, w, h, tone === 'solido' ? theme.primary : theme.softAccent);
    const color = tone === 'solido' ? theme.onPrimary : theme.text;
    d.write(label, { x: -iconWidth / 2, size, color, weight: theme.buttonWeight ?? 600 });
    if (o.icon) d.icon(o.icon, textW / 2 + 6 * k, 0, 18 * k, color);
  });
}

/** "A notification arrived" notice: icon, title, detail and time. */
export function notification(o: Where & { icon: string; title: string; detail: string; time?: string; w?: number }): ComponentPiece {
  const { theme } = o;
  const k = o.k ?? 2.2;
  const w = (o.w ?? 320) * k;
  const h = 68 * k;
  return component(`Notice ${o.title}`, o, w, h, (d) => {
    d.surface('Background', 0, 0, w, h, 16 * k);
    d.box('Icon background', -w / 2 + 34 * k, 0, 40 * k, 40 * k, theme.softAccent, 12 * k);
    d.icon(o.icon, -w / 2 + 34 * k, 0, 20 * k, theme.accent);
    const left = -w / 2 + 66 * k;
    d.write(o.title, { left, y: -10 * k, size: 14 * k, weight: 600 });
    d.write(o.detail, { left, y: 11 * k, size: 12 * k, color: theme.softText });
    if (o.time) d.write(o.time, { right: w / 2 - 14 * k, y: -10 * k, size: 12 * k, color: theme.softText, font: theme.mono });
  });
}

/** Number card: label, large value, change and small bars. */
export function metric(o: Where & { label: string; value: string; change?: string; bars?: number[]; w?: number }): ComponentPiece {
  const { theme, bars = [] } = o;
  const k = o.k ?? 2.2;
  const w = (o.w ?? 240) * k;
  const h = (bars.length ? 168 : 112) * k;
  const top = -h / 2;
  const left = -w / 2 + 22 * k;
  return component(`Metric ${o.label}`, o, w, h, (d) => {
    d.surface('Background', 0, 0, w, h, 16 * k);
    d.write(o.label, { left, y: top + 28 * k, size: 13 * k, color: theme.softText });
    d.write(o.value, { left, y: top + 62 * k, size: 30 * k, weight: 600, font: theme.title, tracking: -2 });
    if (o.change) d.write(o.change, { left, y: top + 92 * k, size: 12 * k, color: theme.primary, weight: 500 });
    const step = (w - 44 * k) / Math.max(1, bars.length);
    const larger = Math.max(1, ...bars);
    bars.forEach((value, i) => {
      const tall = Math.max(6 * k, (value / larger) * 40 * k);
      d.box(`Bar ${i + 1}`, left + step * i + step / 2, h / 2 - 18 * k - tall / 2, step * 0.62, tall, i === bars.length - 1 ? theme.accent : theme.softAccent, 3 * k);
    });
  });
}

/** Card with title, status badge and a timeline (time, dot, what happened). */
export function activity(o: Where & { title: string; status?: string; items: { time: string; text: string }[]; w?: number }): ComponentPiece {
  const { theme, items } = o;
  const k = o.k ?? 2.2;
  const w = (o.w ?? 380) * k;
  const row = 38 * k;
  const h = 76 * k + items.length * row;
  const top = -h / 2;
  const left = -w / 2 + 24 * k;
  return component(`Activity ${o.title}`, o, w, h, (d) => {
    d.surface('Background', 0, 0, w, h, 16 * k);
    d.write(o.title, { left, y: top + 30 * k, size: 16 * k, weight: 600, font: theme.title });
    if (o.status) {
      const sw = d.width(o.status, 12 * k, 500, theme.body) + 22 * k;
      d.box('Badge', w / 2 - 24 * k - sw / 2, top + 30 * k, sw, 24 * k, theme.softSuccess);
      d.write(o.status, { x: w / 2 - 24 * k - sw / 2, y: top + 30 * k, size: 12 * k, color: theme.primary, weight: 500 });
    }
    d.box('Divider', 0, top + 55 * k, w - 48 * k, Math.max(1, k * 0.7), theme.border, 0);
    const timeWidth = Math.max(...items.map((i) => d.width(i.time, 12 * k, 400, theme.mono)));
    const dotX = left + timeWidth + 18 * k;
    const y = (i: number) => top + 80 * k + i * row;
    if (items.length > 1) d.box('Track', dotX, (y(0) + y(items.length - 1)) / 2, Math.max(1, k * 0.7), (items.length - 1) * row, theme.border, 0);
    items.forEach((item, i) => {
      d.write(item.time, { left, y: y(i), size: 12 * k, color: theme.softText, font: theme.mono });
      d.ball(`Step ${i + 1}`, dotX, y(i), 8 * k, i === items.length - 1 ? theme.primary : theme.accent);
      d.write(item.text, { left: dotX + 18 * k, y: y(i), size: 13 * k });
    });
  });
}

/** List of items with icon, name and support text. No mark on every row: that is decoration. */
export function list(o: Where & { items: { icon: string; name: string; support: string }[]; w?: number }): ComponentPiece {
  const { theme, items } = o;
  const k = o.k ?? 2.2;
  const w = (o.w ?? 380) * k;
  const row = 62 * k;
  const h = items.length * row + 12 * k;
  return component('List', o, w, h, (d) => {
    d.surface('Background', 0, 0, w, h, 18 * k);
    items.forEach((item, i) => {
      const y = -h / 2 + 6 * k + row * i + row / 2;
      if (i) d.box(`Divider ${i}`, 0, y - row / 2, w - 36 * k, Math.max(1, k * 0.7), theme.border, 0);
      d.box(`Icon background ${i + 1}`, -w / 2 + 36 * k, y, 38 * k, 38 * k, theme.softAccent, 11 * k);
      d.icon(item.icon, -w / 2 + 36 * k, y, 19 * k, theme.accent);
      d.write(item.name, { left: -w / 2 + 68 * k, y: y - 9 * k, size: 14 * k, weight: 600 });
      d.write(item.support, { left: -w / 2 + 68 * k, y: y + 11 * k, size: 12 * k, color: theme.softText });
    });
  });
}

/** Aligns equal components in a centered row, with the same gap between them. */
export function inRow(items: ComponentPiece[], gap: number, y = 0): ComponentPiece[] {
  const total = items.reduce((s, c) => s + c.w, 0) + gap * (items.length - 1);
  let left = -total / 2;
  for (const c of items) {
    c.grupo.base.positionX = left + c.w / 2;
    c.grupo.base.positionY = y;
    left += c.w + gap;
  }
  return items;
}

/**
 * First the text, alone in the center; then it rises and the component enters below to highlight
 * what was said. Both end centered on screen, stacked.
 * `titulo` must be centered at y = 0 (lines may have their own y around zero).
 */
export function textAfterCard(title: Layer[], card: ComponentPiece, o: { em: number; titleHeight: number; gap?: number; duration?: number; entrance?: CardEntrance; pace?: EntrancePace }): void {
  const { em, titleHeight, gap = 56, duration = 20, ...entrance } = o;
  position(title, card, { em, duration, titleDy: -(card.h + gap) / 2, y: (titleHeight + gap) / 2, ...entrance });
}

/**
 * Takes text and card to their final places: the text moves `tituloDy` (0 = stays), the card lands at (x, y),
 * coming from below. Works for any arrangement (stacked, side by side, card leaving the screen).
 */
export function position(title: Layer[], card: ComponentPiece, o: { em: number; duration?: number; titleDy: number; x?: number; y: number; entrance?: CardEntrance; pace?: EntrancePace }): void {
  const { em, duration = 20, titleDy, x = 0, y } = o;
  if (titleDy) for (const l of title) shift(l, 'positionY', em, em + duration, titleDy);
  for (const l of [card.grupo, ...card.parts]) l.startFrame = em;
  card.grupo.base.positionX = x;
  // the card only appears with the text almost in place, otherwise they cross halfway
  const enters = em + Math.round(duration / 2);
  if (!o.entrance) {
    move(card.grupo, 'positionY', [enters, y + 60], [enters + duration, y]);
    for (const p of card.parts) move(p, 'opacity', [enters, 0], [enters + Math.round(duration * 0.7), p.base.opacity]);
    return;
  }
  enterCard(card, o.entrance, o.pace ?? 'normal', enters, x, y);
}

const PACE = { fast: 0.7, normal: 1, slow: 1.6 } as const;
/** How many frames the card entrance takes (30 fps): long and smooth, no hurry. */
export const entranceDuration = (pace: EntrancePace = 'normal') => Math.round(30 * PACE[pace]);

/**
 * Image card entrance, in a single movement (no jump at the end): the group moves with the project 70/70 ease,
 * the parts appear and come out of blur slightly before landing.
 *  - subir: rises from below, settling;  - deslizar: enters from the side;  - crescer: grows from 94% to 100%.
 */
function enterCard(card: ComponentPiece, entrance: CardEntrance, pace: EntrancePace, enters: number, x: number, y: number) {
  const dur = entranceDuration(pace);
  const end = enters + dur;
  const { grupo } = card;
  if (entrance === 'slide_up') move(grupo, 'positionY', [enters, y + 110], [end, y]);
  else if (entrance === 'slide') move(grupo, 'positionX', [enters, x + 260], [end, x]);
  else {
    for (const prop of ['scaleX', 'scaleY'] as const) move(grupo, prop, [enters, 94], [end, 100]);
    move(grupo, 'positionY', [enters, y + 24], [end, y]);
  }
  const light = enters + Math.round(dur * 0.6);
  for (const p of card.parts) {
    move(p, 'opacity', [enters, 0], [light, p.base.opacity]);
    // blur only on pieces that are not thin text: text arrives sharp
    if (p.kind !== 'text') animate(p, 'blur', [enters, entrance === 'grow' ? 6 : 12], [light, 0]);
  }
}

/** Shifts layers sideways (base and position keyframes). */
export function shiftX(layers: Layer[], dx: number): void {
  for (const l of layers) {
    l.base.positionX += dx;
    for (const k of l.keyframes.positionX) k.value += dx;
  }
}

/** The four background moods of a video (colors come from the brand theme; see `build.ts`). */
