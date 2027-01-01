/**
 * Surface finish of the image card, in one place: changing a number here changes every card.
 * "Flat white" is the default (smooth surface, thin border, almost invisible shadow); "Frosted glass" uses the
 * engine glass (background blur, edge light and long diffuse shadow), tinted with the theme surface color.
 */
import type { CardStyle } from '@speed-motion/ai';
import type { GlassConfig } from '../types/motion';
import { defaultGlass } from '../engine/shapeStyle';

export const CARD_STYLE = {
  solid: { shortShadow: 6, longShadow: 7 },
  glass: {
    /** blur of what is behind, in px */
    blurAmount: 30,
    /** how much the edge bends the background (0 to 100) */
    refraction: 14,
    /** edge shine (0 to 100) */
    border: 45,
    /** how much the theme color tints the glass (0 to 100): higher, less transparent */
    ink: 62,
    /** soft outer shadow (0 to 100) */
    shadow: 24,
  },
} as const;

export const styleOrDefault = (e?: CardStyle): CardStyle => (e === 'glass' ? 'glass' : 'solid');

/** The engine glass configuration for the given tint color. */
export function cardGlass(ink: string): GlassConfig {
  const v = CARD_STYLE.glass;
  return { ...defaultGlass('frosted'), blur: v.blurAmount, refraction: v.refraction, rim: v.border, tint: ink, tintOpacity: v.ink, shadow: v.shadow, glow: 0, saturation: 130 };
}
