/**
 * Plan → ordinary editor layers, already animated. Code without luck: the same plan always gives the
 * same video. Each scene is a group; it moves to the next with a Match Cut, without gaps, and a single
 * fluid background crosses the whole video.
 */
import { readSvg, splitIntoParts } from '../engine/vector';
import type { Layer, ProjectMeta } from '../types/motion';
import { animate, asLayer, enter, fluidBackground, buildBrand, move, wheel, leave, type Step, type Ink } from './pieces';
import { fixBrand, darkMixed, halo, legibleLogo } from './contrast';
import { trimLogo, logoOnPlate } from './logoSvg';
import { ALREADY_STRONG } from './entrances';
import { ENTRANCES, SERIOUS_ENTRANCES, SERIOUS_TRANSITIONS, darkBackground, type CardArrival, type Blur, type Entrance, type Transition, type PhonePosition } from '@speed-motion/ai';
import { phoneHeight } from './device';
import { phrase, highlightedPhrase } from './texts';
import { buttonColors, wordsOf, wordCanBecomeCard, validate, type PlanCard, type Scene, type Plan } from './plan';
import * as C from './components';
import { DRAWINGS } from './cards';

const W = 1920;
const H = 1080;
const FPS = 30;
/** duration of each side of a Match Cut: with the strong travel, less than this lands like a blow (peak of 150 px per frame) */
const CUT = 12;
/** the incoming one has already started moving when the cut happens */
const BEFORE = 6;
const LOGO = 460;
/** gap between text and phone when side by side, and the maximum text width */
const PHONE_SPACE = 120;
const TEXT_COLUMN = 1000;
/** maximum logo height in the closing scene, and the gap between it and the address */
const TALL_LOGO = 260;
const ADDRESS_GAP = 70;

const DIRECTION: Record<Exclude<Transition, 'color'>, string> = { up: 'up', down: 'down', dive: 'zoom', depth: 'up', focus: 'focus' };
/**
 * Movement is always strong: if it is not strong, it is bad. Travel of entrances and transitions and camera zoom
 * (on each side of 100%); zoom up to 5, more than that and the text exceeds the maximum size.
 */
const MOTION = { entrances: 2, transition: 1.4, zoom: 5 };
/** exposure, in frames: 0.5 is the cinema 180° shutter */
const EXPOSURE: Record<Blur, number> = { low: 0.2, normal: 0.5, high: 1.2 };
const pass = (direction: string, k: number): Record<string, number> => (direction === 'focus' ? {} : direction === 'zoom' ? { intensity: k, blur: 16 * k } : { distance: 520 * k, blur: 20 * k });
/** in depth, text moves more than the rest of the scene: 60% extra travel */
const TEXT_EXTRA = 0.6;

/**
 * Increases or shortens the travel of what is appearing (the first position and scale keyframe
 * of what starts transparent). Growing bars and things that only change place stay as they are.
 */
function dose(layers: Layer[], k: number) {
  if (k === 1) return;
  for (const l of layers) {
    if (ALREADY_STRONG.has(l)) continue;
    const alpha = l.keyframes.opacity[0];
    const appears = l.isGroup || alpha?.value === 0;
    // the mouse arrow does not count: with twice the travel it would start off screen
    if (!appears || l.name === 'Cursor' || l.animated?.width || l.animated?.height) continue;
    // in strong mode, the word that only lit up in place also arrives rising (the typed one does not)
    const stop = !l.keyframes.positionY.length && !l.keyframes.scaleY.length;
    if (k > 1 && l.kind === 'text' && !l.isGroup && stop && l.keyframes.opacity[1].frame - alpha.frame > 2)
      move(l, 'positionY', [alpha.frame, l.base.positionY + 28], [alpha.frame + 12, l.base.positionY]);
    else
    for (const prop of ['positionX', 'positionY', 'scaleX', 'scaleY'] as const) {
      const [from, until] = l.keyframes[prop];
      // more than two keyframes is a pulse (the button click: 100, 92, 100), not an arrival: doubling the first would make the button grow before sinking
      if (!until || l.keyframes[prop].length > 2 || (!l.isGroup && from.frame !== alpha.frame)) continue;
      const value = until.value + (from.value - until.value) * k;
      l.keyframes[prop][0] = { ...from, value: prop.startsWith('scale') ? Math.max(10, value) : value };
    }
  }
}

const mix = (a: string, b: string, q: number) => {
  const read = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [read(a), read(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * q).toString(16).padStart(2, '0')).join('');
};

export interface Assets {
  measure: C.MeasureFont;
  ink: Ink;
}

export type Assembly =
  | { ok: false; errors: string[] }
  | { ok: true; project: ProjectMeta; layers: Layer[]; scenes: { name: string; from: number; until: number; entrance?: Entrance; transition?: Transition; arrival?: CardArrival }[] };

/** Measurements taken in the browser, with the brand fonts already loaded. */
export function browserMetrics(defaultFont: string): Pick<Assets, 'measure' | 'ink'> {
  const ctx = document.createElement('canvas').getContext('2d')!;
  const use = (size: number, weight: number, font: string) => (ctx.font = `${weight} ${size}px "${font}"`);
  return {
    measure: (s, size, weight, tracking, font = defaultFont) => {
      use(size, weight, font);
      return ctx.measureText(s).width + tracking * 0.01 * size * [...s].length;
    },
    ink: (s, size, weight) => {
      use(size, weight, defaultFont);
      ctx.textBaseline = 'middle';
      const m = ctx.measureText(s);
      return { up: -m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent };
    },
  };
}

interface Context {
  plan: Plan;
  r: Assets;
  /** start of the animations: slightly before the cut */
  from: number;
  until: number;
  entrance: Entrance;
  /** this scene's card comes from the highlight word (the highlight becomes the card) */
  wordTurn: boolean;
  /** on a light background, the highlight word gets the shape; otherwise only the color, which is most common */
  shapeHighlight: boolean;
  /** from bottom to top */
  items: Layer[];
  errors: string[];
  /** where the color that takes the screen starts from */
  focus: { x: number; y: number };
}

/** Title lines and size: never above the limit, breaks into two before shrinking too much. */
function layOut(phrase: string, candidates: number[], { measure }: Assets, font: string, limit = 1500) {
  const width = (s: string, size: number) => measure(s, size, 700, -2, font) + wordsOf(s).length * size * 0.05;
  const fits = (lines: string[], size: number) => lines.every((l) => width(l, size) <= limit);
  const result = (lines: string[], size: number) => ({ lines, size, width: Math.max(...lines.map((l) => width(l, size))) });
  // narrow column (text beside the phone): breaks by word, up to three lines
  if (limit < 1500) {
    for (const size of candidates) {
      const lines = phrase.split(String.fromCharCode(10)).flatMap((excerpt) => {
        const result: string[] = [];
        let current = '';
        for (const p of excerpt.split(/\s+/).filter(Boolean)) {
          const joint = current ? `${current} ${p}` : p;
          if (!current || width(joint, size) <= limit) current = joint;
          else (result.push(current), (current = p));
        }
        return current ? [...result, current] : result;
      });
      if (lines.length <= 3 && fits(lines, size)) return result(lines, size);
    }
    return null;
  }
  const given = phrase.split('\n').map((l) => l.trim());
  const options = [given];
  const list = wordsOf(phrase);
  if (given.length === 1 && list.length > 3) {
    const half = list
      .map((_, i) => [list.slice(0, i).join(' '), list.slice(i).join(' ')])
      .slice(1)
      .sort((a, b) => Math.max(...a.map((s) => s.length)) - Math.max(...b.map((s) => s.length)))[0];
    options.push(half);
  }
  for (const lines of options) {
    const size = candidates.find((t) => fits(lines, t));
    if (size) return result(lines, size);
  }
  return null;
}

/** Title centered at y = 0, with the scene entrance. Returns the layers and the space they take. */
function title(c: Context, scene: Extract<Scene, { template: 'phrase' }>, limit = 1500) {
  const { brand } = c.plan;
  const { theme } = brand;
  const dark = darkBackground(scene.background);
  // from largest to smallest: the first that fits stays
  const normal = [80, 76, 72, 68, 64].filter((t) => t <= (scene.card ? 76 : 80));
  const candidates = scene.size === 'larger' ? [96, 88, ...normal] : scene.size === 'smaller' ? [60, 56] : normal;
  const d = layOut(scene.text, candidates, c.r, theme.title, limit);
  if (!d) {
    c.errors.push(`${scene.name}: the text does not fit on screen. Shorten the phrase.`);
    return null;
  }
  const { lines, size, width } = d;
  const lineHeight = Math.round(size * 1.22);
  const measure = (s: string, t: number, p: number, k: number) => c.r.measure(s, t, p, k, theme.title);
  const layers: Layer[] = [];
  const markedList = new Set(scene.highlight ? wordsOf(scene.highlight) : []);
  let from = c.from;
  let ready = from;
  let gap: { px: number; before: Layer[]; after: Layer[] } | undefined;
  lines.forEach((row, i) => {
    const y = (i - (lines.length - 1) / 2) * lineHeight;
    const list = row.split(' ');
    const o = {
      // close to the camera, two lines run over each other
      entrance: lines.length > 1 && c.entrance === 'dive' ? ('settle' as const) : c.entrance, from, until: c.until, y, size, weight: theme.titleWeight ?? 700, font: theme.title,
      color: dark ? brand.lightOnDark : theme.text,
      accent: dark ? brand.glow : theme.accent,
    };
    const index = !dark && scene.highlight && c.shapeHighlight ? list.findIndex((p) => p.includes(scene.highlight!)) : -1;
    const built = index >= 0 ? highlightedPhrase(row, index, { ...o, background: mix(theme.softAccent, theme.accent, 0.2) }, measure, c.r.ink) : phrase(row, o, measure);
    // color only: always on dark, and on light when the scene does not ask for the shape
    if (dark || !c.shapeHighlight) {
      const highlightColor = dark ? brand.glow : theme.accent;
      list.forEach((word, n) => {
        if (!markedList.has(word)) return;
        for (const l of built.words[n]) {
          l.fill = highlightColor;
          l.text!.typography.color = highlightColor;
          if (l.animated?.fill) l.animated.fill[l.animated.fill.length - 1].value = highlightColor;
        }
      });
    }
    if ('highlight' in built) {
      layers.push(built.highlight as Layer);
      // the words on each side of the highlight, to close the highlight space when it leaves
      const { breathing } = built as { breathing?: number };
      if (breathing) gap = { px: breathing, before: built.words.slice(0, index).flat(), after: built.words.slice(index + 1).flat() };
    }
    layers.push(...built.layers);
    ready = built.ready;
    // the second line starts before the first settles
    from = Math.round(from + (built.ready - from) * 0.6);
  });
  return { layers, height: size + (lines.length - 1) * lineHeight, ready, width, gap };
}

/**
 * The word becomes the card: the highlight behind the highlight word moves, grows and changes radius and color into the
 * card box. On the arrival frame, the highlight disappears and the card surface (same size and color) takes over, with no jump.
 * The rest of the card appears over it on the way. The card does not rise from below: it is already in place.
 */
/** motion blur widens the highlight edge by 2 px on each side; it arrives slightly smaller so the swap with the card does not shrink */
const BLUR_MARGIN = [4, 2] as const;

/**
 * When the highlight leaves, the words on each side of the highlighted one slide together and take its space
 * (without this there was a gap: "each  step."). Follows the highlight path, with the same ease.
 */
function closeGap(gap: { px: number; before: Layer[]; after: Layer[] }, m0: number, duration: number) {
  const advance = (l: Layer, dx: number) => {
    const already = l.keyframes.positionX;
    const last = already[already.length - 1];
    const still = last ? last.value : l.base.positionX;
    move(l, 'positionX', ...already.map((q): Step => [q.frame, q.value]), [Math.max(m0, (last?.frame ?? 0) + 1), still], [Math.max(m0, (last?.frame ?? 0) + 1) + duration, still + dx]);
  };
  gap.before.forEach((l) => advance(l, gap.px));
  gap.after.forEach((l) => advance(l, -gap.px));
}

function morphIntoCard(highlight: Layer, comp: C.ComponentPiece, m0: number, duration: number, until: number) {
  const m1 = m0 + duration;
  const background = comp.parts.find((p) => p.name === 'Background')!;
  const posY = comp.grupo.keyframes.positionY;
  const destination = posY.length ? posY[posY.length - 1].value : comp.grupo.base.positionY;
  comp.grupo.keyframes.positionY = [];
  comp.grupo.base.positionY = destination;
  // the card is already in place: `dosar` must not treat the start of the float as an arrival (it doubled 66 to 82 and the button jumped 16 px on the swap)
  ALREADY_STRONG.add(comp.grupo);
  const [x0, y0] = [highlight.base.positionX, highlight.base.positionY];
  const widths = (highlight.animated?.width ?? []).map((q): Step => [q.frame, Number(q.value)]);
  // arrives and holds still 2 frames before the swap: with it still moving, motion blur left a light outline around the button
  const swap = m1 + 4;
  move(highlight, 'positionX', [m0, x0], [m1, comp.grupo.base.positionX], [swap, comp.grupo.base.positionX]);
  move(highlight, 'positionY', [m0, y0], [m1, destination], [swap, destination]);
  animate(highlight, 'width', ...widths, [m0, widths[widths.length - 1]?.[1] ?? highlight.width], [m1, comp.w - BLUR_MARGIN[0]], [swap, comp.w - BLUR_MARGIN[0]]);
  animate(highlight, 'height', [m0, highlight.height], [m1, comp.h - BLUR_MARGIN[1]], [swap, comp.h - BLUR_MARGIN[1]]);
  animate(highlight, 'cornerRadius', [m0, highlight.cornerRadius ?? 0], [m1, background.cornerRadius ?? comp.h / 2], [swap, background.cornerRadius ?? comp.h / 2]);
  if (typeof highlight.fill === 'string' && typeof background.fill === 'string') animate(highlight, 'fill', [m0, highlight.fill], [m1, background.fill], [swap, background.fill]);
  // the card surface (with border and shadow) appears ON TOP of the highlight, both still at the same size, and the highlight only leaves once it is
  // opaque. Blending both in partial transparency let the scene background through and the color flashed lighter for 2 frames.
  move(highlight, 'opacity', [highlight.startFrame, 0], [highlight.startFrame + 5, 100], [swap, 100], [swap + 1, 0]);
  move(background, 'opacity', [m1 + 1, 0], [swap, background.base.opacity]);
  // after settling, the card keeps floating, like the others
  move(comp.grupo, 'positionY', [swap, destination], [until + 20, destination - 16]);
  // the rest of the card only appears when the pill already has its size: before that the label leaked outside
  for (const p of comp.parts) if (p !== background) move(p, 'opacity', [Math.round(m0 + duration * 0.75), 0], [swap + 4, p.base.opacity]);
}

/** The card (photo plus text) never exceeds 55% of the frame, nor what is left below the title. */
const maxCardHeight = (titleHeight: number) => Math.max(320, Math.min(Math.round(H * 0.55), H - 160 - titleHeight - 56));

/** The components of a plan card. */
function drawCard(c: Context, card: PlanCard, dark: boolean, noBackground = false, height?: number, maxHeight?: number): C.ComponentPiece[] {
  const { brand } = c.plan;
  let theme = card.type === 'button' ? { ...brand.theme, ...buttonColors(brand, dark) } : brand.theme;
  // loose on the dark: card colors switch to the light version
  if (noBackground && dark) {
    const [e, light] = [brand.dark, brand.lightOnDark];
    theme = { ...theme, ...buttonColors(brand, true), text: light, softText: mix(e, light, 0.65), surface: e, background: mix(e, light, 0.1), border: mix(e, light, 0.2), accent: brand.glow, softAccent: mix(e, brand.glow, 0.25), softSuccess: mix(e, brand.glow, 0.2) };
  }
  const where = (k: number) => ({ theme, measure: c.r.measure, from: c.from, until: c.until, k, noBackground, images: c.plan.images, height, maxHeight });
  switch (card.type) {
    case 'notification':
      return [C.notification({ ...where(2.3), ...card })];
    case 'list':
      return [C.list({ ...where(2.1), items: card.items })];
    case 'activity':
      return [C.activity({ ...where(2.2), ...card })];
    case 'metric':
      return [C.metric({ ...where(2.4), ...card })];
    case 'button':
      return [C.button(card.label, { ...where(2.6), icon: card.icon })];
    case 'names':
      return [names(c, card.names, dark)];
    default:
      // the other catalog types
      return [(DRAWINGS[card.type] as (d: PlanCard, o: C.Where) => C.ComponentPiece)(card, where(2.1))];
  }
}

/** Names that swap in the same place (e.g. integrates with), one faded neighbor on each side. */
function names(c: Context, list: string[], dark: boolean): C.ComponentPiece {
  const { theme } = c.plan.brand;
  // without a box, the name sits directly on the scene background: light on dark, dark on light
  const color = dark ? c.plan.brand.lightOnDark : theme.text;
  const size = 56;
  const gap = 88;
  const w = Math.max(...list.map((n) => c.r.measure(n, size, 500, -1, theme.mono)));
  const h = 2 * gap + Math.ceil(size * 1.3);
  const grupo = asLayer({ name: 'Names', type: 'null', from: c.from, until: c.until, w, h }, { isGroup: true });
  const parts = wheel(list, { from: c.from, until: c.until, size, color, weight: 500, tracking: -1, font: theme.mono, gap, duration: 8, swaps: [] }, (s, t, p, k) => c.r.measure(s, t, p, k, theme.mono));
  for (const l of parts) l.parentId = grupo.id;
  return { grupo, parts, w, h };
}

/** Mouse arrow, with the tip at (x, y). */
function cursor(c: Context, x: number, y: number): Layer {
  const { theme } = c.plan.brand;
  const points = [[-12, -19], [-12, 17], [-3, 9], [3, 21], [10, 18], [4, 6], [15, 6]].map(([px, py]) => ({ x: px * 1.6, y: py * 1.6, inX: 0, inY: 0, outX: 0, outY: 0 }));
  return asLayer(
    { name: 'Cursor', type: 'path', from: c.from, until: c.until, x: x + 12 * 1.6, y: y + 19 * 1.6, w: 43, h: 64 },
    { fill: theme.text, stroke: theme.surface, strokeWidth: 2.5, vector: { paths: [{ points, closed: true }], fillRule: 'nonzero', lineCap: 'round', lineJoin: 'round', miterLimit: 4 } },
  );
}

/** Each card's text must fit inside it, and the card inside the screen. */
function checkCard(c: Context, scene: Scene, comps: C.ComponentPiece[], titleHeight: number, phone: PhonePosition | null, titleWidth: number) {
  const { theme } = c.plan.brand;
  for (const comp of comps)
    for (const p of comp.parts) {
      if (p.kind !== 'text' || p.text!.typography.fontFamily === C.ICON_FONT) continue;
      const { fontSize, fontWeight, tracking, fontFamily } = p.text!.typography;
      const width = c.r.measure(p.text!.content, fontSize, fontWeight, tracking, fontFamily || theme.body);
      if (Math.abs(p.base.positionX) + width / 2 > comp.w / 2) c.errors.push(`${scene.name}: "${p.text!.content}" does not fit in the card. Shorten it.`);
    }
  const total = comps.reduce((s, x) => s + x.w, 0) + 40 * (comps.length - 1);
  if (phone === 'side') {
    if (titleWidth + PHONE_SPACE + comps[0].w > W - 160) c.errors.push(`${scene.name}: the text and the phone do not fit side by side. Shorten the phrase.`);
    return;
  }
  if (total > W - 160) c.errors.push(`${scene.name}: the cards do not fit side by side. Use fewer or shorter texts.`);
  // exiting at the bottom, the phone goes past the screen on purpose
  if (phone !== 'down' && titleHeight + 56 + comps[0].h > H - 160) c.errors.push(`${scene.name}: the text and the card do not fit one below the other.`);
}

/** List and history rows enter one after another; the status appears at the end. */
function staggerBy(comp: C.ComponentPiece, em: number, status?: string) {
  const fixedList = new Set(['Background', 'Track', 'Divider']);
  const ofSituation = (l: Layer) => l.name === 'Badge' || (!!status && l.name === status);
  const movable = comp.parts.filter((l) => !fixedList.has(l.name) && !ofSituation(l));
  // parts less than 60 px apart in height are on the same row
  const heights = movable.map((l) => l.base.positionY).sort((a, b) => a - b);
  const lines = heights.filter((y, i) => !i || y - heights[i - 1] > 60);
  const row = (l: Layer) => lines.filter((y) => y <= l.base.positionY).length - 1;
  const arrive = (l: Layer, start: number) => {
    move(l, 'opacity', [start, 0], [start + 10, l.base.opacity]);
    move(l, 'positionY', [start, l.base.positionY + 18], [start + 16, l.base.positionY]);
  };
  for (const l of movable) arrive(l, em + row(l) * 4);
  for (const l of comp.parts.filter(ofSituation)) arrive(l, em + lines.length * 4 + 6);
  return em + lines.length * 4 + 22;
}

const cardWords = (card: PlanCard) =>
  wordsOf(
    Object.entries(card)
      .filter(([field]) => !['type', 'icon', 'bars', 'frame', 'position', 'device', 'shape', 'corner', 'file'].includes(field))
      .map(([, v]) => JSON.stringify(v).replace(/"[a-z]+":|[{}[\],]|"icone":"[^"]*"/g, ' '))
      .join(' '),
  ).length;

const paceOf = { calm: 1.15, medium: 1, fast: 0.85 } as const;

/** Builds a scene and returns until when it must stay (end frame). */
function buildScene(c: Context, scene: Scene): number {
  const { brand } = c.plan;
  const { theme } = brand;
  const pace = paceOf[c.plan.pace];
  const hold = (s: number) => Math.round(s * FPS * pace);

  if (scene.template !== 'phrase') {
    const dark = darkBackground(scene.background);
    if (scene.template === 'logo' && brand.logo.symbol) {
      // large, almost invisible symbol in the back, approaching
      for (const l of logo(c, brand.logo.symbol, 700, 330, 1000)) {
        if (!l.isGroup) l.base.opacity = 9;
        else {
          move(l, 'scaleX', [c.from, 80], [c.from + 70, 112]);
          move(l, 'scaleY', [c.from, 80], [c.from + 70, 112]);
          move(l, 'rotation', [c.from, -8], [c.from + 70, 0]);
        }
        c.items.push(l);
      }
    }
    let logoReady = c.from + 28;
    // where the logo ends, so the address sits below without touching
    let addressY = 90;
    if (brand.logo.word) {
      // no logo file: the brand name, in large letters
      const f = theme.title;
      const p = phrase(brand.name, { entrance: 'settle', from: c.from + 4, until: c.until, y: scene.template === 'closing' ? -30 : 0, size: 150, color: dark ? brand.lightOnDark : theme.text, weight: theme.titleWeight ?? 700, tracking: -4, font: f }, (x, y, z, w) => c.r.measure(x, y, z, w, f));
      c.items.push(...p.layers);
      logoReady = Math.max(logoReady, p.ready);
    } else {
      const readable = trimLogo(legibleLogo(dark ? brand.logo.dark : brand.logo.light, dark ? brand.dark : theme.background, brand));
      const svg = dark ? logoOnPlate(readable) : readable;
      const [lw, lh] = logoSize(svg);
      // a tall logo cannot exceed LOGO_ALTO, or it eats the address space
      const width = Math.min(LOGO, (TALL_LOGO * lw) / lh);
      const height = (width * lh) / lw;
      const y = scene.template === 'closing' ? -(ADDRESS_GAP + 36) / 2 : 0;
      addressY = y + height / 2 + ADDRESS_GAP / 2 + 18;
      const pieces = logo(c, svg, 0, y, width);
      const parts = pieces.filter((l) => !l.isGroup);
      if (parts.length > 1) buildBrand(parts, { from: c.from, step: 3, duration: 18 });
      else {
        const [single] = parts;
        move(single, 'opacity', [c.from, 0], [c.from + 10, 100]);
        move(single, 'scaleX', [c.from, 70], [c.from + 18, 100]);
        move(single, 'scaleY', [c.from, 70], [c.from + 18, 100]);
      }
      c.items.push(...pieces);
    }
    if (scene.template === 'logo') return logoReady + hold(0.8);
    // the address uses the brand text font, thinner, in the most readable color on the background (never the code font)
    const font = theme.body;
    const address = phrase(scene.address, { entrance: 'sweep', from: c.from + 16, until: c.until, y: addressY, size: 38, color: dark ? brand.lightOnDark : theme.text, weight: 300, tracking: 1, font }, (a, b, d, e) => c.r.measure(a, b, d, e, font));
    c.items.push(...address.layers);
    // the final call stays at least 2.5 s on screen
    return address.ready + Math.max(Math.round(2.5 * FPS), hold(2.8));
  }

  const card = scene.card;
  const phone = card?.type === 'image' && card.frame === 'phone' ? (card.position ?? 'side') : null;
  const t = title(c, scene, phone === 'side' ? TEXT_COLUMN : 1500);
  if (!t) return c.from + 60;
  const reading = Math.round((0.2 * wordsOf(scene.text).length + 0.4) * FPS * pace);
  // the highlight word becomes the button: the highlight leaves the title and grows into the card box (see below)
  const highlight = c.wordTurn ? t.layers.find((l) => l.name.startsWith('Highlight bar ')) : undefined;
  if (highlight) t.layers.splice(t.layers.indexOf(highlight), 1);
  c.items.push(...(highlight ? [highlight] : []), ...t.layers);
  if (!card) return Math.max(t.ready + 12, c.from + BEFORE + reading) + CUT;

  const comps = drawCard(c, card, darkBackground(scene.background), scene.noBackground, phone ? phoneHeight(phone, t.height, { w: W, h: H }) : undefined, maxCardHeight(t.height));
  checkCard(c, scene, comps, t.height, phone, t.width);
  // with the highlight, the card waits for it to finish appearing (12 frames) plus a breath
  const em = Math.max(t.ready - 2, c.from + Math.round(reading * 0.5), highlight ? highlight.startFrame + 18 : 0);
  const duration = 16;
  // the image card enters the chosen way (default: rises and settles), in a single movement
  const image = card.type === 'image' ? { entrance: card.entrance ?? ('slide_up' as const), pace: card.pace } : undefined;
  const stretch = image ? C.entranceDuration(image.pace) : 0;
  const enters = em + duration / 2 + stretch;
  let end = enters + duration;
  comps.forEach((comp, i) => {
    const start = em + i * 4;
    // the names have their own movement: here only the set appears
    if (phone === 'side') {
      // text on the left and phone on the right, the set centered in the scene
      const left = -(t.width + PHONE_SPACE + comp.w) / 2;
      C.shiftX(t.layers, left + t.width / 2);
      C.position(t.layers, comp, { em: start, duration, titleDy: 0, x: left + t.width + PHONE_SPACE + comp.w / 2, y: 0, ...image });
    } else if (phone === 'down') {
      // text at the top and the phone rising from below, its base cut by the screen
      const top = -H / 2 + 90;
      C.position(t.layers, comp, { em: start, duration, titleDy: top + t.height / 2, y: top + t.height + 56 + comp.h / 2, ...image });
    } else C.textAfterCard(i ? [] : t.layers, card.type === 'names' ? { ...comp, parts: [] } : comp, { em: start, titleHeight: t.height, duration, ...image });
    if (highlight && !i) {
      morphIntoCard(highlight, comp, start, 18, c.until);
      if (t.gap) closeGap(t.gap, start, 18);
    }
    end = Math.max(end, start + duration * 1.5 + stretch);
    c.items.push(...comp.parts, comp.grupo);
  });
  // with the highlight, the card is already in place and the content waits for the pill to settle (`cheio`)
  const full = highlight ? em + 18 + 4 : enters + 2;
  const [comp] = comps;
  if (comp.animate) end = Math.max(end, comp.animate(full));
  // the side entrance (slide) does not touch Y: the card is already where it will stay
  const [lastY] = comp.grupo.keyframes.positionY.slice(-1);
  const destination = lastY ? lastY.value : comp.grupo.base.positionY;
  c.focus = { x: comp.grupo.base.positionX, y: destination };

  // each kind of card arrives its own way
  if (!highlight && (card.type === 'notification' || card.type === 'metric'))
    for (const prop of ['scaleX', 'scaleY'] as const) move(comp.grupo, prop, [enters, 55], [enters + duration, 100]);
  if (card.type === 'list' || card.type === 'activity') end = staggerBy(comp, full, card.type === 'activity' ? card.status : undefined);
  if (card.type === 'names') {
    move(comp.grupo, 'opacity', [enters, 0], [enters + 8, 100]);
    const swaps = card.names.slice(1).map((_, i) => enters + 14 + i * 11);
    const nextList = wheel(card.names, { from: c.from, until: c.until, size: 56, color: darkBackground(scene.background) ? brand.lightOnDark : theme.text, weight: 500, tracking: -1, font: theme.mono, gap: 88, duration: 8, swaps }, (s, a, b, d) => c.r.measure(s, a, b, d, theme.mono));
    comp.parts.forEach((l, i) => (l.keyframes = nextList[i].keyframes));
    end = (swaps[swaps.length - 1] ?? enters) + 14;
  }
  if (card.type === 'button') {
    // the cursor arrives in an arc, the button sinks
    const click = end + 8;
    const arrow = cursor(c, comp.w / 2 - 46, destination + 14);
    const { positionX: x, positionY: y } = arrow.base;
    move(arrow, 'positionX', [enters + 4, x + 420], [click, x]);
    move(arrow, 'positionY', [enters + 4, y + 120], [click - 6, y]);
    move(arrow, 'opacity', [enters + 4, 0], [enters + 10, 100]);
    for (const prop of ['scaleX', 'scaleY'] as const) move(comp.grupo, prop, [click, 100], [click + 4, 92], [click + 12, 100]);
    c.items.push(arrow);
    return click + 14 + CUT;
  }
  // after landing, the card keeps floating
  if (card.type !== 'names') {
    const ys = comp.grupo.keyframes.positionY;
    if (comps.length === 1 && ys.length) move(comp.grupo, 'positionY', ...ys.map((q): Step => [q.frame, q.value]), [c.until + 20, destination - 16]);
  }
  return end + hold(Math.min(0.8, 0.2 + 0.035 * cardWords(card))) + CUT;
}

/** Width and height of the logo drawing (from the viewBox), to know the space it takes. */
export function logoSize(svg: string): [number, number] {
  const box = /viewBox="\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(svg);
  const parsed = readSvg(svg);
  const [vw, vh] = parsed.reason ? [Number(box?.[1]) || 1, Number(box?.[2]) || 1] : [parsed.viewBox[2], parsed.viewBox[3]];
  return [vw || 1, vh || 1];
}

/** Logo in parts (group + parts). If the file cannot be separated, it goes in whole. */
function logo(c: Context, svg: string, x: number, y: number, width: number): Layer[] {
  const [vw, vh] = logoSize(svg);
  const whole = asLayer({ name: `Logo ${c.plan.brand.name}`, type: 'svg', from: c.from, until: c.until, x, y, w: width, h: (width * vh) / vw }, { svgMarkup: svg });
  const separate = splitIntoParts(whole, svg).layers;
  if (!separate) return [whole];
  const [control, ...parts] = separate;
  for (const p of parts) p.parentId = control.id;
  return [...parts, control];
}

/** A single fluid background: colors and direction transform on each scene, seamlessly. */
function background(plan: Plan, scenes: { scene: Scene; from: number }[], total: number): Layer {
  const { theme, dark } = plan.brand;
  const colors: Record<Scene['background'], string[]> = {
    light: [theme.surface, theme.background, theme.softAccent, theme.surface],
    halo: [theme.surface, halo(plan.brand), theme.background, theme.softAccent],
    diagonal: [theme.softSuccess, theme.surface, theme.softAccent, theme.background],
    dark: [dark, darkMixed(plan.brand)[0], dark, darkMixed(plan.brand)[1]],
    // flat: the same color on all four points, no gradient
    flat: [theme.background, theme.background, theme.background, theme.background],
    flat_dark: [dark, dark, dark, dark],
    flat_highlight: [theme.softAccent, theme.softAccent, theme.softAccent, theme.softAccent],
    flat_support: [theme.softSuccess, theme.softSuccess, theme.softSuccess, theme.softSuccess],
  };
  const moods = scenes.map(({ scene, from }, i) => ({ em: i ? from + 7 : 0, transition: 18, colors: colors[scene.background], angle: 40 + i * 47 }));
  return fluidBackground(moods, { until: total - 1, w: W, h: H, speed: 90 });
}

/** Number from the video name: each video starts the rotation at a different point. */
const seed = (name: string) => [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** The next option of the wheel that repeats neither the previous one nor the one already asked for the next scene. */
function alternate<T>(runs: T[], start: number, avoid: (T | undefined)[]): { value: T; next: number } {
  for (let i = 0; i < runs.length; i++) {
    const value = runs[(start + i) % runs.length];
    if (!avoid.includes(value)) return { value, next: start + i + 1 };
  }
  return { value: runs[start % runs.length], next: start + 1 };
}

export function build(raw: Plan, r: Assets, scale = 1): Assembly {
  const errors = validate(raw);
  if (errors.length) return { ok: false, errors };
  // unreadable color (dark text on dark background) is fixed here, wherever it comes from
  const plan: Plan = { ...raw, brand: fixBrand(raw.brand) };

  const selected: { scene: Scene; from: number; until: number; entrance: Entrance; transition?: Transition; arrival?: CardArrival }[] = [];
  const content: Layer[] = [];
  const over: Layer[] = [];
  let from = 0;
  let textSpin = seed(plan.name);
  // >>> and not >>: a negative number would fall off the wheel and the scene would get no transition
  let cutSpin = seed(plan.name) >>> 3;
  let entranceBefore: Entrance | undefined;
  // serious tone: only discreet entrances and transitions (what the person asked on a scene still applies)
  const serious = plan.tone === 'serious';
  let eligible = 0;
  let withLightHighlight = 0;
  let came: Transition | undefined;
  plan.scenes.forEach((scene, i) => {
    const lastOne = i === plan.scenes.length - 1;
    const following = plan.scenes[i + 1];

    let entrance: Entrance = 'sweep';
    if (scene.template === 'phrase') {
      if (scene.entrance) entrance = scene.entrance;
      else {
        // typing only suits a short single line phrase
        const short = !scene.text.includes('\n') && wordsOf(scene.text).length <= 5;
        const runs = (serious ? SERIOUS_ENTRANCES : ENTRANCES).filter((e) => (e !== 'typing' || short) && (e !== 'dive' || !scene.text.includes('\n')) && (e !== 'chain' || wordsOf(scene.text).length <= 5));
        const nextOne = following?.template === 'phrase' ? following.entrance : undefined;
        ({ value: entrance, next: textSpin } = alternate(runs, textSpin, [entranceBefore, nextOne]));
      }
      entranceBefore = entrance;
    }

    // the word becomes the card in half of the scenes that can (alternating, from a video seed); the person's choice wins
    let turns = false;
    if (wordCanBecomeCard(scene)) {
      const requested = scene.template === 'phrase' ? scene.arrival : undefined;
      turns = requested ? requested === 'word' : (eligible + seed(plan.name)) % 2 === 0;
      eligible += 1;
    }

    // the highlight on a light background is mostly just color; the shape comes in one of three, and always where the word becomes the card
    let shapeHighlight = turns;
    if (scene.template === 'phrase' && scene.highlight && !darkBackground(scene.background)) {
      shapeHighlight ||= (withLightHighlight + seed(plan.name)) % 3 === 0;
      withLightHighlight += 1;
    }

    let transition = scene.transition;
    if (!transition && !lastOne) {
      if (!serious && scene.template === 'phrase' && scene.card?.type === 'button' && came !== 'color') transition = 'color';
      else ({ value: transition, next: cutSpin } = alternate<Transition>(serious ? [...SERIOUS_TRANSITIONS] : ['up', 'dive', 'down', 'depth', 'focus'], cutSpin, [came, following?.transition]));
    }

    const start = i ? from - BEFORE : 0;
    const next = (until: number): Context => ({ plan, r, from: start, until, entrance, wordTurn: turns, shapeHighlight, items: [], errors: [], focus: { x: 0, y: 0 } });
    // first pass only to know how long the scene lasts
    const sample = next(from + 600);
    const natural = buildScene(sample, scene) - from;
    errors.push(...sample.errors);
    const requestedSeconds = scene.seconds === undefined ? Math.round(natural * scale) : Math.round(scene.seconds * FPS);
    const minima = Math.round(natural * 0.75);
    if (requestedSeconds < minima) errors.push(`${scene.name}: ${scene.seconds} s is too little to read. It needs at least ${(minima / FPS).toFixed(1)} s.`);
    const until = from + requestedSeconds - 1;
    const c = next(until);
    buildScene(c, scene);
    const motion = MOTION;
    dose(c.items, motion.entrances);

    const grupo = asLayer({ name: `Scene ${String(i + 1).padStart(2, '0')} ${scene.name}`, type: 'null', from, until, w: W, h: H }, { isGroup: true });
    // the camera is already moving and continues after the cut: zooms in or out, never slides sideways
    const leftover = Math.round(requestedSeconds * 0.4);
    const [de0, ate0] = [Math.max(0, from - leftover), until + leftover];
    const [near, far] = [100 + motion.zoom, 100 - motion.zoom];
    const [s0, s1] = (i + seed(plan.name)) % 2 ? [far, near] : [near, far];
    move(grupo, 'scaleX', [de0, s0], [ate0, s1]);
    move(grupo, 'scaleY', [de0, s0], [ate0, s1]);
    grupo.motionBlur = false;
    if (came && came !== 'color') enter(grupo, `cut-${DIRECTION[came]}-in`, CUT, pass(DIRECTION[came], motion.transition));
    if (transition && transition !== 'color') leave(grupo, `cut-${DIRECTION[transition]}-out`, CUT, pass(DIRECTION[transition], motion.transition));
    if (transition === 'color') {
      // the color grows from the focus point, takes the screen at the cut and dissolves into the new scene
      const button = scene.template === 'phrase' && scene.card?.type === 'button';
      const color = button ? plan.brand.theme.primary : darkBackground(following.background) ? plan.brand.dark : plan.brand.theme.softAccent;
      const ball = asLayer({ name: 'Transition', type: 'circle', from: until - CUT, until: until + CUT + 3, x: c.focus.x, y: c.focus.y, w: 4600, h: 4600 }, { fill: color });
      for (const prop of ['scaleX', 'scaleY'] as const) move(ball, prop, [until - CUT, 2], [until + 1, 100]);
      move(ball, 'opacity', [until + 1, 100], [until + CUT + 3, 0]);
      ball.motionBlur = false;
      over.push(ball);
    }

    for (const l of c.items) {
      l.parentId ??= grupo.id;
      l.startFrame = Math.max(l.startFrame, from);
    }
    // in depth the text moves more than the rest of the scene: the same cut, with extra travel, only on the words
    for (const l of c.items.filter((x) => x.kind === 'text')) {
      const extra = { distance: 520 * motion.transition * TEXT_EXTRA, blur: 20 * motion.transition * TEXT_EXTRA };
      if (came === 'depth') enter(l, 'cut-up-in', CUT, extra);
      if (transition === 'depth') leave(l, 'cut-up-out', CUT, extra);
    }
    content.push(...c.items, grupo);
    selected.push({ scene, from, until, entrance, transition, arrival: wordCanBecomeCard(scene) ? (turns ? 'word' : 'rise') : undefined });
    came = transition;
    from = until + 1;
  });
  if (errors.length) return { ok: false, errors };

  const total = selected[selected.length - 1].until + 1;
  // requested duration: a second build with each scene stretched (or shortened) by the same ratio
  if (plan.duration && scale === 1) {
    const e = Math.min(1.7, Math.max(0.85, (plan.duration * FPS) / total));
    if (Math.abs(e - 1) > 0.04) return build(raw, r, e);
  }
  return {
    ok: true,
    // index 0 is the top layer, and each group comes before its members
    layers: [background(plan, selected, total), ...content, ...over].reverse(),
    project: { name: plan.name, width: W, height: H, fps: FPS, totalFrames: total, background: plan.brand.theme.background, shutter: EXPOSURE[plan.blur ?? 'normal'] },
    scenes: selected.map(({ scene, from, until, entrance, transition, arrival }) => ({ name: scene.name, from, until, entrance: scene.template === 'phrase' ? entrance : undefined, transition, arrival })),
  };
}
