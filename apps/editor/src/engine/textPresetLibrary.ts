import type { Keyframe, TextAnimator } from '../types/motion';
import { createKeyframe } from './interpolation';

/**
 * "Fluid" text presets (Mister Horse style). Each preset becomes a `TextAnimator`
 * (per character/word/line, with stagger) whose properties use bezier easing in the AE model:
 *  - ease-out  → fast departure from the 1st keyframe (low influence) and slow arrival at the last (high)
 *  - ease-in   → the opposite (exits)
 * In frames at 30 fps.
 */

export type TextPresetCategory = 'Typing' | 'Characters' | 'Words' | 'Lines' | 'Effects' | 'Exits';

export interface TextPresetDef {
  id: string;
  name: string;
  description: string;
  /** Grouping in the panel (optional: without a category it only shows under "All"). */
  category?: TextPresetCategory;
  /** 'out' = already an exit (applies at the end of the layer, without reversing). */
  kind?: 'in' | 'out';
  buildAnimator: (startFrame: number) => TextAnimator;
}

type PropKey = keyof TextAnimator['properties'] | 'tracking';
type Basis = 'characters' | 'words' | 'lines';

type Track = Keyframe[];
type Ease = 'out' | 'in' | 'io';

/** Two keyframes f0→f1 with soft easing (slow-in / slow-out according to `ease`). */
const seg = (f: number, f0: number, v0: number, f1: number, v1: number, ease: Ease = 'out'): Track => {
  const [o, i] = ease === 'out' ? [16, 82] : ease === 'in' ? [72, 16] : [60, 60];
  return [
    createKeyframe(f + f0, v0, 'bezier', 'bezier', 33.33, o),
    createKeyframe(f + f1, v1, 'bezier', 'bezier', i, 33.33),
  ];
};

/** Quick, soft opacity 0→100 (or 100→0). */
const fade = (f: number, f0: number, f1: number, out = false): Track =>
  out ? seg(f, f0, 100, f1, 0, 'in') : seg(f, f0, 0, f1, 100, 'io');

/** Overshoot: rises to `peak` and settles at `end` (follow-through). */
const settle = (f: number, from: number, peak: number, end: number, tPeak: number, tEnd: number): Track => [
  createKeyframe(f, from, 'bezier', 'bezier', 33.33, 16),
  createKeyframe(f + tPeak, peak, 'auto-bezier'),
  createKeyframe(f + tEnd, end, 'bezier', 'bezier', 70, 33.33),
];

interface Spec {
  basedOn: Basis;
  stagger: number;
  props: Partial<Record<PropKey, Track>>;
  options?: TextAnimator['options'];
}

const make = (
  id: string,
  name: string,
  category: TextPresetCategory,
  description: string,
  build: (f: number) => Spec,
  kind: 'in' | 'out' = 'in',
): TextPresetDef => ({
  id,
  name,
  description,
  category,
  kind,
  buildAnimator: (f) => {
    const s = build(f);
    return {
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name,
      properties: s.props as TextAnimator['properties'],
      rangeSelector: {
        basedOn: s.basedOn,
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: s.stagger,
      },
      ...(s.options ? { options: s.options } : {}),
    };
  },
});

const list: TextPresetDef[] = [];

list.push(
  make(
    'spread-out',
    'Spread Out',
    'Exits',
    'Letters spread to the sides and vanish (adjust in "Letter spread")',
    (f) => ({
      basedOn: 'characters',
      stagger: 0,
      // animator tracking is worth 0.05 per unit: 2400 → +120 tracking
      props: { tracking: seg(f, 0, 0, 10, 2400, 'in'), opacity: fade(f, 3, 10, true) },
    }),
    'out',
  ),
);

// ───────────────────────── TYPING ─────────────────────────
list.push(
  make('type-smooth', 'Typing Smooth', 'Typing', 'Letter by letter, each one fades in with a slight rise and focus (1f between letters)', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { opacity: fade(f, 0, 6), positionY: seg(f, 0, 6, 7, 0), blur: seg(f, 0, 5, 6, 0) },
  })),
  make('type-blur', 'Typing Blur', 'Typing', 'Letters come out of the blur and settle, very fluid', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { opacity: fade(f, 0, 7), blur: seg(f, 0, 12, 9, 0), scaleX: seg(f, 0, 94, 9, 100), scaleY: seg(f, 0, 94, 9, 100) },
  })),
  make('type-fast', 'Typing Fast', 'Typing', 'Fast typing, 1f per letter, short 3f fade', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { opacity: fade(f, 0, 3) },
  })),
  make('type-slow', 'Typing Slow', 'Typing', 'Calm typing, 3f per letter, with soft fade and blur', (f) => ({
    basedOn: 'characters',
    stagger: 3,
    props: { opacity: fade(f, 0, 8), blur: seg(f, 0, 6, 8, 0), positionY: seg(f, 0, 4, 9, 0) },
  })),
  make('type-cursor', 'Typing Cursor', 'Typing', 'Typewriter with a blinking cursor, 2f per letter and 2f fade', (f) => ({
    basedOn: 'characters',
    stagger: 2,
    props: { opacity: fade(f, 0, 2) },
    options: { cursorBlink: true },
  })),
  make('type-cursor-soft', 'Typing Cursor Soft', 'Typing', 'Blinking cursor with letters appearing through blur and fade', (f) => ({
    basedOn: 'characters',
    stagger: 2,
    props: { opacity: fade(f, 0, 5), blur: seg(f, 0, 5, 5, 0) },
    options: { cursorBlink: true },
  })),
  make('type-pop', 'Typing Pop', 'Typing', 'Each letter grows with a soft overshoot, 1f between letters', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      scaleX: settle(f, 55, 108, 100, 5, 9),
      scaleY: settle(f, 55, 108, 100, 5, 9),
      opacity: fade(f, 0, 4),
    },
  })),
  make('type-slide', 'Typing Slide', 'Typing', 'Letters slide slightly from the left as they appear', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { opacity: fade(f, 0, 5), positionX: seg(f, 0, -12, 7, 0), blur: seg(f, 0, 4, 6, 0) },
  })),
  make('type-rise', 'Typing Rise', 'Typing', 'Letters rise out of a mask as they appear', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { positionY: seg(f, 0, 30, 9, 0), opacity: fade(f, 0, 4) },
  })),
  make('type-words', 'Typing Words', 'Typing', 'Word by word with fade, rise and blur (3f between words)', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { opacity: fade(f, 0, 8), positionY: seg(f, 0, 12, 10, 0), blur: seg(f, 0, 8, 9, 0) },
  })),
  make('type-flicker', 'Typing Flicker', 'Typing', 'Letters light up flickering quickly, terminal style', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      opacity: [
        createKeyframe(f, 0, 'hold'),
        createKeyframe(f + 1, 100, 'hold'),
        createKeyframe(f + 2, 25, 'hold'),
        createKeyframe(f + 3, 100, 'hold'),
        createKeyframe(f + 4, 55, 'hold'),
        createKeyframe(f + 5, 100, 'hold'),
      ],
    },
  })),
  make('type-tracking', 'Typing Tracking', 'Typing', 'Letters come into place, tracking open → normal', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { tracking: seg(f, 0, 40, 10, 0), opacity: fade(f, 0, 6), blur: seg(f, 0, 6, 8, 0) },
  })),
);

// ───────────────────────── CARACTERES ─────────────────────────
list.push(
  make('char-rise-blur', 'Char Rise Blur', 'Characters', 'Letters rise blurred and settle in cascade', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { positionY: seg(f, 0, 40, 16, 0), blur: seg(f, 0, 10, 14, 0), opacity: fade(f, 0, 9) },
  })),
  make('char-drop-settle', 'Char Drop', 'Characters', 'Letters fall from above and settle with overshoot', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { positionY: settle(f, -46, 5, 0, 10, 17), opacity: fade(f, 0, 6), blur: seg(f, 0, 8, 10, 0) },
  })),
  make('char-focus', 'Char Focus', 'Characters', 'Large blurred letters shrink into focus', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      scaleX: seg(f, 0, 160, 16, 100),
      scaleY: seg(f, 0, 160, 16, 100),
      blur: seg(f, 0, 16, 14, 0),
      opacity: fade(f, 0, 9),
    },
  })),
  make('char-twist', 'Char Twist', 'Characters', 'Letters spin and rise with a soft settle', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      rotation: settle(f, -28, 4, 0, 10, 17),
      positionY: seg(f, 0, 26, 15, 0),
      opacity: fade(f, 0, 8),
    },
  })),
  make('char-flip', 'Char Flip', 'Characters', 'Letters flip on the vertical axis (scaleY) with overshoot', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: { scaleY: settle(f, 0, 112, 100, 9, 15), opacity: fade(f, 0, 5) },
  })),
  make('char-wave-in', 'Char Wave In', 'Characters', 'Wave: letters enter rising and tilting, in a wide sequence', (f) => ({
    basedOn: 'characters',
    stagger: 2,
    props: {
      positionY: settle(f, 34, -6, 0, 11, 19),
      rotation: seg(f, 0, 10, 19, 0),
      opacity: fade(f, 0, 8),
    },
  })),
  make('char-stretch', 'Char Stretch', 'Characters', 'Letters stretch vertically on arrival and return (squash & stretch)', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      positionY: seg(f, 0, 38, 12, 0),
      scaleY: [
        createKeyframe(f, 140, 'bezier', 'bezier', 33.33, 16),
        createKeyframe(f + 12, 90, 'bezier', 'bezier', 60, 33.33),
        createKeyframe(f + 17, 100, 'bezier', 'bezier', 70, 33.33),
      ],
      scaleX: [
        createKeyframe(f, 78, 'bezier', 'bezier', 33.33, 16),
        createKeyframe(f + 12, 106, 'bezier', 'bezier', 60, 33.33),
        createKeyframe(f + 17, 100, 'bezier', 'bezier', 70, 33.33),
      ],
      opacity: fade(f, 0, 6),
    },
  })),
  make('char-fade', 'Char Fade', 'Characters', 'Plain linear fade, letter by letter', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      opacity: [createKeyframe(f, 0, 'linear'), createKeyframe(f + 8, 100, 'linear')],
    },
  })),
  make('char-spread', 'Char Spread', 'Characters', 'Letters open from a center point (tracking 100 → 0) with blur', (f) => ({
    basedOn: 'characters',
    stagger: 0,
    props: { tracking: seg(f, 0, 100, 22, 0), blur: seg(f, 0, 12, 18, 0), opacity: fade(f, 0, 12) },
  })),
);

// ───────────────────────── WORDS ─────────────────────────
list.push(
  make('word-rise-blur', 'Word Rise Blur', 'Words', 'Words rise blurred and focus, in cascade', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { positionY: seg(f, 0, 38, 16, 0), blur: seg(f, 0, 12, 14, 0), opacity: fade(f, 0, 10) },
  })),
  make('word-slide-left', 'Word Slide Left', 'Words', 'Words slide from the left with directional blur', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { positionX: seg(f, 0, -70, 16, 0), blur: seg(f, 0, 10, 14, 0), opacity: fade(f, 0, 9) },
  })),
  make('word-slide-right', 'Word Slide Right', 'Words', 'Words slide from the right with directional blur', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { positionX: seg(f, 0, 70, 16, 0), blur: seg(f, 0, 10, 14, 0), opacity: fade(f, 0, 9) },
  })),
  make('word-zoom', 'Word Zoom', 'Words', 'Words arrive large and settle with a slight overshoot', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: {
      scaleX: settle(f, 150, 97, 100, 11, 17),
      scaleY: settle(f, 150, 97, 100, 11, 17),
      blur: seg(f, 0, 14, 12, 0),
      opacity: fade(f, 0, 8),
    },
  })),
  make('word-drop', 'Word Drop', 'Words', 'Words fall inside a mask and settle', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { positionY: settle(f, -52, 4, 0, 11, 18), opacity: fade(f, 0, 6) },
  })),
  make('word-flip', 'Word Flip', 'Words', 'Words flip (scaleY) with overshoot inside a mask', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { scaleY: settle(f, 0, 110, 100, 10, 16), positionY: seg(f, 0, 14, 12, 0), opacity: fade(f, 0, 6) },
  })),
  make('word-stagger-fade', 'Word Fade', 'Words', 'Soft word by word fade with a slight rise', (f) => ({
    basedOn: 'words',
    stagger: 4,
    props: { opacity: fade(f, 0, 12), positionY: seg(f, 0, 10, 14, 0) },
  })),
  make('word-spring', 'Word Spring', 'Words', 'Words jump from below with overshoot and a spring settle', (f) => ({
    basedOn: 'words',
    stagger: 3,
    props: { positionY: settle(f, 56, -10, 0, 10, 18), scaleY: settle(f, 80, 104, 100, 10, 18), opacity: fade(f, 0, 6) },
  })),
);

// ───────────────────────── LINES ─────────────────────────
list.push(
  make('line-slide-left', 'Line Slide Left', 'Lines', 'Lines slide from the left with blur and fade', (f) => ({
    basedOn: 'lines',
    stagger: 5,
    props: { positionX: seg(f, 0, -120, 20, 0), blur: seg(f, 0, 14, 18, 0), opacity: fade(f, 0, 12) },
  })),
  make('line-slide-right', 'Line Slide Right', 'Lines', 'Lines slide from the right with blur and fade', (f) => ({
    basedOn: 'lines',
    stagger: 5,
    props: { positionX: seg(f, 0, 120, 20, 0), blur: seg(f, 0, 14, 18, 0), opacity: fade(f, 0, 12) },
  })),
  make('line-blur-rise', 'Line Blur Rise', 'Lines', 'Lines rise blurred and settle', (f) => ({
    basedOn: 'lines',
    stagger: 5,
    props: { positionY: seg(f, 0, 44, 20, 0), blur: seg(f, 0, 16, 18, 0), opacity: fade(f, 0, 12) },
  })),
  make('line-drop-mask', 'Line Drop', 'Lines', 'Lines drop out of a mask', (f) => ({
    basedOn: 'lines',
    stagger: 5,
    props: { positionY: settle(f, -64, 4, 0, 14, 22), opacity: fade(f, 0, 8) },
  })),
  make('line-unfold', 'Line Unfold', 'Lines', 'Lines unfold vertically (scaleY) with a settle', (f) => ({
    basedOn: 'lines',
    stagger: 5,
    props: { scaleY: settle(f, 0, 106, 100, 14, 22), opacity: fade(f, 0, 8) },
  })),
);

// ───────────────────────── EFEITOS ─────────────────────────
list.push(
  make('text-focus-in', 'Focus In', 'Effects', 'The whole text comes out of the blur with tracking closing in', (f) => ({
    basedOn: 'lines',
    stagger: 0,
    props: { blur: seg(f, 0, 22, 22, 0), tracking: seg(f, 0, 30, 24, 0), opacity: fade(f, 0, 14) },
  })),
  make('text-zoom-blur', 'Zoom Blur', 'Effects', 'The whole text arrives large and blurred and settles', (f) => ({
    basedOn: 'lines',
    stagger: 0,
    props: {
      scaleX: settle(f, 140, 98, 100, 14, 22),
      scaleY: settle(f, 140, 98, 100, 14, 22),
      blur: seg(f, 0, 20, 18, 0),
      opacity: fade(f, 0, 10),
    },
  })),
  make('text-glitch', 'Glitch In', 'Effects', 'Letters shake in position and opacity before stabilizing', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      positionX: [
        createKeyframe(f, -10, 'hold'),
        createKeyframe(f + 1, 8, 'hold'),
        createKeyframe(f + 2, -5, 'hold'),
        createKeyframe(f + 3, 3, 'hold'),
        createKeyframe(f + 4, 0, 'hold'),
      ],
      opacity: [
        createKeyframe(f, 0, 'hold'),
        createKeyframe(f + 1, 100, 'hold'),
        createKeyframe(f + 2, 30, 'hold'),
        createKeyframe(f + 3, 100, 'hold'),
      ],
      blur: [
        createKeyframe(f, 6, 'hold'),
        createKeyframe(f + 2, 3, 'hold'),
        createKeyframe(f + 3, 0, 'hold'),
      ],
    },
  })),
  make('text-decode', 'Decode', 'Effects', 'Letters flicker and focus quickly, as if decoding (random per letter)', (f) => ({
    basedOn: 'characters',
    stagger: 1,
    props: {
      opacity: [
        createKeyframe(f, 0, 'hold'),
        createKeyframe(f + 1, 90, 'hold'),
        createKeyframe(f + 2, 20, 'hold'),
        createKeyframe(f + 3, 100, 'hold'),
        createKeyframe(f + 4, 40, 'hold'),
        createKeyframe(f + 5, 100, 'hold'),
      ],
      blur: seg(f, 0, 7, 9, 0),
      positionY: seg(f, 0, -5, 8, 0),
    },
  })),
);

// ───────────────────────── EXITS ─────────────────────────
list.push(
  make(
    'text-out-blur',
    'Out Blur',
    'Exits',
    'Words blur and vanish in cascade',
    (f) => ({
      basedOn: 'words',
      stagger: 2,
      props: { blur: seg(f, 0, 0, 12, 14, 'in'), opacity: fade(f, 0, 12, true) },
    }),
    'out',
  ),
  make(
    'text-out-slide-up',
    'Out Slide Up',
    'Exits',
    'Words rise and vanish accelerating, in cascade',
    (f) => ({
      basedOn: 'words',
      stagger: 2,
      props: { positionY: seg(f, 0, 0, 12, -28, 'in'), opacity: fade(f, 0, 12, true), blur: seg(f, 0, 0, 12, 6, 'in') },
    }),
    'out',
  ),
  make(
    'text-out-slide-left',
    'Out Slide Left',
    'Exits',
    'Lines leave to the left with blur',
    (f) => ({
      basedOn: 'lines',
      stagger: 4,
      props: { positionX: seg(f, 0, 0, 16, -120, 'in'), opacity: fade(f, 0, 16, true), blur: seg(f, 0, 0, 16, 12, 'in') },
    }),
    'out',
  ),
  make(
    'text-out-chars',
    'Out Letters',
    'Exits',
    'Letters drop and vanish one by one (deleting)',
    (f) => ({
      basedOn: 'characters',
      stagger: 1,
      props: { positionY: seg(f, 0, 0, 9, 14, 'in'), opacity: fade(f, 0, 8, true), blur: seg(f, 0, 0, 8, 5, 'in') },
    }),
    'out',
  ),
  make(
    'text-out-scale',
    'Out Zoom',
    'Exits',
    'The whole text grows, blurs and vanishes',
    (f) => ({
      basedOn: 'lines',
      stagger: 0,
      props: {
        scaleX: seg(f, 0, 100, 14, 130, 'in'),
        scaleY: seg(f, 0, 100, 14, 130, 'in'),
        blur: seg(f, 0, 0, 14, 16, 'in'),
        opacity: fade(f, 0, 14, true),
      },
    }),
    'out',
  ),
);

export const PRO_TEXT_PRESETS: TextPresetDef[] = list;
