import type { TextAnimator, TextConfig } from '../types/motion';
import { clamp, createKeyframe, evaluateProperty } from './interpolation';

export interface EvaluatedTextUnit {
  text: string;
  index: number;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  blur: number;
  tracking: number;
  maskReveal: boolean;
  highlightColor?: string;
}

import { PRO_TEXT_PRESETS, type TextPresetCategory, type TextPresetDef } from './textPresetLibrary';
export type { TextPresetCategory, TextPresetDef };

const BASE_TEXT_PRESETS: TextPresetDef[] = [
  {
    id: 'text-rise',
    name: 'Text Rise',
    description: 'Per word, rises 100%→0 inside a mask, 18f, stagger 2f, smooth-out',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Text Rise',
      properties: {
        positionY: [
          createKeyframe(f, 48, 'bezier', 'bezier', 33.33, 20),
          createKeyframe(f + 18, 0, 'bezier', 'bezier', 75, 33.33),
        ],
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 10, 100, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 2,
      },
    }),
  },
  {
    id: 'text-fade-up',
    name: 'Text Fade Up',
    description: 'Per character, y +12→0 and opacity 0→100, 12f, stagger 1f, smooth-out',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Text Fade Up',
      properties: {
        positionY: [
          createKeyframe(f, 12, 'bezier', 'bezier', 33.33, 20),
          createKeyframe(f + 12, 0, 'bezier', 'bezier', 75, 33.33),
        ],
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 12, 100, 'bezier', 'bezier', 75, 33.33),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 1,
      },
    }),
  },
  {
    id: 'typewriter',
    name: 'Typewriter',
    description: 'Opacity per character, stagger 1f, optional cursor',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Typewriter',
      properties: {
        opacity: [
          createKeyframe(f, 0, 'hold'),
          createKeyframe(f + 1, 100, 'hold'),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 1,
      },
      options: { cursorBlink: true },
    }),
  },
  {
    id: 'text-blur-in',
    name: 'Text Blur In',
    description: 'Per word, blur 12→0 and opacity 0→100, 15f, stagger 2f',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Text Blur In',
      properties: {
        blur: [
          createKeyframe(f, 12, 'bezier'),
          createKeyframe(f + 15, 0, 'bezier', 'bezier', 70, 33.33),
        ],
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 15, 100, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 2,
      },
    }),
  },
  {
    id: 'text-scale-pop',
    name: 'Text Scale Pop',
    description: 'Per character, scale 0→100, back-out, stagger 1f',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Text Scale Pop',
      properties: {
        scaleX: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 25),
          createKeyframe(f + 10, 114, 'auto-bezier'),
          createKeyframe(f + 14, 100, 'bezier'),
        ],
        scaleY: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 25),
          createKeyframe(f + 10, 114, 'auto-bezier'),
          createKeyframe(f + 14, 100, 'bezier'),
        ],
        opacity: [
          createKeyframe(f, 0, 'linear'),
          createKeyframe(f + 4, 100, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 1,
      },
    }),
  },
  {
    id: 'line-reveal',
    name: 'Line Reveal',
    description: 'Per line, bottom up mask, 20f, stagger 4f, smooth-in-out',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Line Reveal',
      properties: {
        positionY: [
          createKeyframe(f, 56, 'bezier', 'bezier', 33.33, 45),
          createKeyframe(f + 20, 0, 'bezier', 'bezier', 55, 33.33),
        ],
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 12, 100, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'lines',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 4,
      },
    }),
  },
  {
    id: 'tracking-in',
    name: 'Tracking In',
    description: 'Tracking +200→0 and opacity 0→100, 24f, smooth-out',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Tracking In',
      properties: {
        tracking: [
          createKeyframe(f, 200, 'bezier', 'bezier', 33.33, 20),
          createKeyframe(f + 24, 0, 'bezier', 'bezier', 75, 33.33),
        ],
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 16, 100, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 0,
      },
    }),
  },
  {
    id: 'word-highlight',
    name: 'Word Highlight',
    description: 'A background slides in behind the chosen word, 10f, smooth-out',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Word Highlight',
      properties: {
        scaleX: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 20),
          createKeyframe(f + 10, 100, 'bezier', 'bezier', 75, 33.33),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 0,
      },
      options: {
        wordHighlight: { color: '#5B6CFF', targetWordIndex: 0 },
      },
    }),
  },
  {
    id: 'counter',
    name: 'Counter',
    description: 'Number animates from A to B, optional thousands separator',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Counter',
      properties: {
        opacity: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 30, 100, 'bezier', 'bezier', 70, 33.33),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 0,
      },
      options: {
        counter: { from: 0, to: 1000, thousands: true, decimals: 0 },
      },
    }),
  },
  {
    id: 'text-out',
    name: 'Text Out',
    description: 'Per word, y 0→-20 and opacity 100→0, 10f, stagger 1f, smooth-in',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Text Out',
      properties: {
        positionY: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 65),
          createKeyframe(f + 10, -20, 'bezier', 'bezier', 33.33, 33.33),
        ],
        opacity: [
          createKeyframe(f, 100, 'bezier', 'bezier', 33.33, 65),
          createKeyframe(f + 10, 0, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 1,
      },
    }),
  },
  {
    id: 'bounce-letters',
    name: 'Bounce Letters',
    description: 'Per character, falls, bounces and squashes on landing, stagger 2f',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Bounce Letters',
      properties: {
        positionY: [
          createKeyframe(f, -60, 'bezier', 'bezier', 33.33, 60),
          createKeyframe(f + 7, 0, 'bezier', 'bezier', 60, 33.33),
          createKeyframe(f + 10, -14, 'auto-bezier'),
          createKeyframe(f + 13, 0, 'bezier', 'bezier', 60, 33.33),
          createKeyframe(f + 15, -3, 'auto-bezier'),
          createKeyframe(f + 17, 0, 'bezier'),
        ],
        scaleY: [
          createKeyframe(f + 6, 100, 'bezier'),
          createKeyframe(f + 8, 78, 'bezier'),
          createKeyframe(f + 11, 104, 'bezier'),
          createKeyframe(f + 14, 100, 'bezier'),
        ],
        scaleX: [
          createKeyframe(f + 6, 100, 'bezier'),
          createKeyframe(f + 8, 112, 'bezier'),
          createKeyframe(f + 11, 98, 'bezier'),
          createKeyframe(f + 14, 100, 'bezier'),
        ],
        opacity: [
          createKeyframe(f, 0, 'linear'),
          createKeyframe(f + 3, 100, 'linear'),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 2,
      },
    }),
  },
  {
    id: 'elastic-words',
    name: 'Elastic Words',
    description: 'Per word, elastic scale with overshoot, stagger 3f',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Elastic Words',
      properties: {
        scaleX: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 25),
          createKeyframe(f + 8, 120, 'auto-bezier'),
          createKeyframe(f + 12, 92, 'auto-bezier'),
          createKeyframe(f + 16, 104, 'auto-bezier'),
          createKeyframe(f + 20, 100, 'bezier'),
        ],
        scaleY: [
          createKeyframe(f, 0, 'bezier', 'bezier', 33.33, 25),
          createKeyframe(f + 8, 120, 'auto-bezier'),
          createKeyframe(f + 12, 92, 'auto-bezier'),
          createKeyframe(f + 16, 104, 'auto-bezier'),
          createKeyframe(f + 20, 100, 'bezier'),
        ],
        opacity: [
          createKeyframe(f, 0, 'linear'),
          createKeyframe(f + 3, 100, 'linear'),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 3,
      },
    }),
  },
  {
    id: 'text-wave',
    name: 'Wave',
    description: 'Per character, vertical wave across the text, stagger 2f',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Wave',
      properties: {
        positionY: [
          createKeyframe(f, 0, 'bezier'),
          createKeyframe(f + 6, -16, 'auto-bezier'),
          createKeyframe(f + 12, 0, 'auto-bezier'),
          createKeyframe(f + 18, 10, 'auto-bezier'),
          createKeyframe(f + 24, 0, 'bezier'),
        ],
      },
      rangeSelector: {
        basedOn: 'characters',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 2,
      },
    }),
  },
  {
    id: 'slot-roll',
    name: 'Slot Roll',
    description: 'Per word, rolls up inside a mask with overshoot and blur',
    buildAnimator: (f) => ({
      id: `anim_${Math.random().toString(36).slice(2, 8)}`,
      name: 'Slot Roll',
      properties: {
        positionY: [
          createKeyframe(f, 60, 'bezier', 'bezier', 33.33, 20),
          createKeyframe(f + 10, -6, 'bezier', 'bezier', 70, 33.33),
          createKeyframe(f + 14, 0, 'bezier'),
        ],
        blur: [
          createKeyframe(f, 8, 'bezier'),
          createKeyframe(f + 10, 0, 'bezier'),
        ],
        opacity: [
          createKeyframe(f, 0, 'linear'),
          createKeyframe(f + 4, 100, 'linear'),
        ],
      },
      rangeSelector: {
        basedOn: 'words',
        start: [createKeyframe(f, 0, 'linear')],
        end: [createKeyframe(f, 100, 'linear')],
        offset: [createKeyframe(f, 0, 'linear')],
        staggerFrames: 3,
      },
    }),
  },
];

const BASE_CATEGORY: Record<string, TextPresetCategory> = {
  'text-rise': 'Words',
  'text-fade-up': 'Characters',
  typewriter: 'Typing',
  'text-blur-in': 'Words',
  'text-scale-pop': 'Characters',
  'line-reveal': 'Lines',
  'tracking-in': 'Effects',
  'word-highlight': 'Effects',
  counter: 'Effects',
  'text-out': 'Exits',
  'bounce-letters': 'Characters',
  'elastic-words': 'Words',
  'text-wave': 'Characters',
  'slot-roll': 'Words',
};

export const TEXT_PRESETS: TextPresetDef[] = [
  ...BASE_TEXT_PRESETS.map((p) => ({
    ...p,
    category: BASE_CATEGORY[p.id],
    kind: p.id === 'text-out' ? ('out' as const) : ('in' as const),
  })),
  ...PRO_TEXT_PRESETS,
];

export const TEXT_PRESET_CATEGORIES: TextPresetCategory[] = ['Typing', 'Characters', 'Words', 'Lines', 'Effects', 'Exits'];

function splitByRangeMode(
  content: string,
  basedOn: 'characters' | 'words' | 'lines',
): string[] {
  if (basedOn === 'lines') return content.split('\n');
  if (basedOn === 'words') return content.split(/(\s+)/);
  return Array.from(content);
}

/** First/last keyframe frame across the animator's properties (null when it has none). */
export function animatorKeyRange(anim: TextAnimator): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  Object.values(anim.properties).forEach((arr) =>
    arr?.forEach((k) => {
      min = Math.min(min, k.frame);
      max = Math.max(max, k.frame);
    }),
  );
  return Number.isFinite(min) ? { min, max } : null;
}

/** Extra frames after the last keyframe caused by per-unit stagger. */
export function animatorTail(anim: TextAnimator, content: string): number {
  const basedOn = anim.rangeSelector.basedOn;
  const tokens = splitByRangeMode(content, basedOn);
  const n = tokens.filter((t) => t.trim().length > 0 || basedOn === 'characters').length;
  return Math.max(0, n - 1) * (anim.rangeSelector.staggerFrames ?? 0);
}

/** Timeline span of an animator: `end` includes the stagger tail, `kfEnd` is the last keyframe. */
export function animatorSpan(
  anim: TextAnimator,
  content: string,
): { start: number; end: number; kfEnd: number; tail: number } | null {
  const r = animatorKeyRange(anim);
  if (!r) return null;
  const tail = animatorTail(anim, content);
  return { start: r.min, end: r.max + tail, kfEnd: r.max, tail };
}

export function evaluateTextUnits(
  textConfig: TextConfig,
  frame: number,
  fps = 30,
): {
  units: EvaluatedTextUnit[];
  basedOn: 'characters' | 'words' | 'lines';
  showCursor: boolean;
  displayOverride?: string;
} {
  const animators = textConfig.animators ?? [];
  if (animators.length === 0) {
    return {
      units: [
        {
          text: textConfig.content,
          index: 0,
          x: 0,
          y: 0,
          scaleX: 100,
          scaleY: 100,
          rotation: 0,
          opacity: 100,
          blur: 0,
          tracking: textConfig.typography.tracking,
          maskReveal: false,
        },
      ],
      basedOn: 'lines',
      showCursor: false,
    };
  }

  // Handle Counter animator
  const counterAnim = animators.find((a) => a.options?.counter);
  let effectiveContent = textConfig.content;
  if (counterAnim?.options?.counter) {
    const { from, to, thousands, decimals = 0 } = counterAnim.options.counter;
    const progress =
      evaluateProperty(counterAnim.properties.opacity ?? [], 100, frame, fps) / 100;
    const val = from + (to - from) * clamp(progress, 0, 1);
    effectiveContent = thousands
      ? val.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : val.toFixed(decimals);
    return {
      units: [
        {
          text: effectiveContent,
          index: 0,
          x: 0,
          y: 0,
          scaleX: 100,
          scaleY: 100,
          rotation: 0,
          opacity: 100,
          blur: 0,
          tracking: textConfig.typography.tracking,
          maskReveal: false,
        },
      ],
      basedOn: 'words',
      showCursor: false,
      displayOverride: effectiveContent,
    };
  }

  const primaryBasedOn = animators[0].rangeSelector.basedOn;
  const tokens = splitByRangeMode(effectiveContent, primaryBasedOn);
  const nonWhitespaceCount = Math.max(
    1,
    tokens.filter((t) => t.trim().length > 0 || primaryBasedOn === 'characters').length,
  );

  let nonWsIdx = 0;
  const units: EvaluatedTextUnit[] = tokens.map((tok, rawIdx) => {
    const isSpace = primaryBasedOn === 'words' && tok.trim().length === 0;
    const unitIdx = isSpace ? nonWsIdx : nonWsIdx++;

    let x = 0;
    let y = 0;
    let scaleX = 100;
    let scaleY = 100;
    let rotation = 0;
    let opacity = 100;
    let blur = 0;
    let tracking = textConfig.typography.tracking;
    let maskReveal = false;
    let highlightColor: string | undefined;

    if (!isSpace) {
      const unitPct = (unitIdx / nonWhitespaceCount) * 100;

      animators.forEach((anim) => {
        const rs = anim.rangeSelector;
        const startPct = evaluateProperty(rs.start, 0, frame, fps);
        const endPct = evaluateProperty(rs.end, 100, frame, fps);
        const offsetPct = evaluateProperty(rs.offset, 0, frame, fps);
        const lo = Math.min(startPct, endPct) + offsetPct;
        const hi = Math.max(startPct, endPct) + offsetPct;

        const inRange = unitPct >= lo && unitPct <= hi ? 1 : 0;
        if (inRange === 0) return;

        let evalF = frame - unitIdx * (rs.staggerFrames ?? 0);
        if (anim.reverse) {
          const kr = animatorKeyRange(anim);
          if (kr) {
            const total = kr.max - kr.min + animatorTail(anim, effectiveContent);
            evalF = 2 * kr.min + total - frame - unitIdx * (rs.staggerFrames ?? 0);
          }
        }

        if (anim.options?.wordHighlight) {
          const targetIdx = anim.options.wordHighlight.targetWordIndex ?? 0;
          if (unitIdx === targetIdx) {
            const prog = evaluateProperty(anim.properties.scaleX ?? [], 100, evalF, fps);
            if (prog > 5) {
              highlightColor = anim.options.wordHighlight.color;
            }
          }
          return;
        }

        if (anim.properties.positionX?.length) {
          x += evaluateProperty(anim.properties.positionX, 0, evalF, fps);
        }
        if (anim.properties.positionY?.length) {
          y += evaluateProperty(anim.properties.positionY, 0, evalF, fps);
        }
        if (anim.properties.scaleX?.length) {
          scaleX *= evaluateProperty(anim.properties.scaleX, 100, evalF, fps) / 100;
        }
        if (anim.properties.scaleY?.length) {
          scaleY *= evaluateProperty(anim.properties.scaleY, 100, evalF, fps) / 100;
        }
        if (anim.properties.rotation?.length) {
          rotation += evaluateProperty(anim.properties.rotation, 0, evalF, fps);
        }
        if (anim.properties.opacity?.length) {
          opacity *= evaluateProperty(anim.properties.opacity, 100, evalF, fps) / 100;
        }
        if (anim.properties.blur?.length) {
          blur += evaluateProperty(anim.properties.blur, 0, evalF, fps);
        }
        if (anim.properties.tracking?.length) {
          tracking += evaluateProperty(anim.properties.tracking, 0, evalF, fps) * 0.05;
        }
        if (anim.options?.maskReveal) {
          maskReveal = true;
        }
      });
    }

    return {
      text: tok,
      index: rawIdx,
      x,
      y,
      scaleX,
      scaleY,
      rotation,
      opacity: clamp(opacity, 0, 100),
      blur: Math.max(0, blur),
      tracking,
      maskReveal,
      highlightColor,
    };
  });

  const showCursor = animators.some((a) => a.options?.cursorBlink);

  return { units, basedOn: primaryBasedOn, showCursor };
}
