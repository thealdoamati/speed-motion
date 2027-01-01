/**
 * Everything a video plan can choose, and the on screen name of each choice. Editor, tools
 * and prompts read from here: a new option goes here and TypeScript points out what is missing.
 */
/** The `liso...` ones are a single color (to alternate colors without gradient); the others have a moving gradient. */
export const BACKGROUNDS = ['light', 'halo', 'diagonal', 'flat', 'flat_highlight', 'flat_support', 'dark', 'flat_dark'] as const;
export type Mood = (typeof BACKGROUNDS)[number];
/** A background that asks for light text. */
export const darkBackground = (background: string) => background === 'dark' || background === 'flat_dark';

export const PACES = ['calm', 'medium', 'fast'] as const;
export type Pace = (typeof PACES)[number];

/** Strength of movement in the whole video: entrances, transitions and camera zoom. */

/** How much motion blur what moves leaves. */
/** The card may come with its own surface (white, bordered) or loose, directly on the video background. */
/** how the card arrives: rises from below, or comes from the highlight word (the highlight becomes the card) */
export const CARD_ARRIVALS = ['rise', 'word'] as const;
export type CardArrival = (typeof CARD_ARRIVALS)[number];
export const ARRIVAL_NAMES: Record<CardArrival, string> = { rise: 'Rises from below', word: 'Comes from the word' };

export const CARD_BACKGROUNDS = ['with', 'without'] as const;
export type CardBackground = (typeof CARD_BACKGROUNDS)[number];
export const BLURS = ['low', 'normal', 'high'] as const;
export type Blur = (typeof BLURS)[number];

/** how a scene's text enters */
export const ENTRANCES = ['sweep', 'light_up', 'settle', 'dive', 'typing', 'throw', 'anticipate', 'drop', 'chain'] as const;
export type Entrance = (typeof ENTRANCES)[number];

/** how a scene passes to the next (always in motion) */
export const TRANSITIONS = ['up', 'dive', 'down', 'color', 'depth', 'focus'] as const;
export type Transition = (typeof TRANSITIONS)[number];

/**
 * The manner of movement in the whole video. Serious: B2B, executives, high income; only discreet entrances and transitions.
 * Balanced: everything, as it has always been.
 */
export const TONES = ['serious', 'balanced'] as const;
export type Tone = (typeof TONES)[number];
export const TONE_NAMES: Record<Tone, string> = { serious: 'Serious', balanced: 'Balanced' };
export const SERIOUS_ENTRANCES: readonly Entrance[] = ['sweep', 'light_up', 'settle'];
export const SERIOUS_TRANSITIONS: readonly Transition[] = ['up', 'down', 'focus'];

export const TEMPLATES = ['phrase', 'logo', 'closing'] as const;

export const SIZES = ['smaller', 'normal', 'larger'] as const;
export type Size = (typeof SIZES)[number];

/** The most modern ones, featured on screen. All from Google Fonts (free license), weights 400 to 700. */
export const FEATURED_FONTS = ['Geist', 'Bricolage Grotesque', 'Instrument Sans', 'Sora', 'Manrope', 'Outfit'] as const;
export const EXTRA_FONTS = ['Plus Jakarta Sans', 'Inter', 'DM Sans', 'Figtree', 'Space Grotesk', 'Onest', 'Urbanist', 'Albert Sans', 'Lexend', 'Public Sans'] as const;
export const FONTS = [...FEATURED_FONTS, ...EXTRA_FONTS] as const;

/** The three colors checked at the start; the others are fine tuning. */
export const BRAND_COLORS = ['primary', 'highlight', 'background'] as const;
export type BrandColor = (typeof BRAND_COLORS)[number];
export const TARGETS = [...BRAND_COLORS, 'text', 'text_on_dark', 'dark_background', 'highlight_on_dark'] as const;
export type Target = (typeof TARGETS)[number];

// ── names as the person sees them, without animation jargon ─────────────────
export const BACKGROUND_NAMES: Record<Mood, string> = { light: 'Light', halo: 'Glow', diagonal: 'Two tones', flat: 'Flat light', flat_highlight: 'Flat highlight', flat_support: 'Flat support', dark: 'Dark', flat_dark: 'Flat dark' };
export const ENTRANCE_NAMES: Record<Entrance, string> = {
  sweep: 'Letter by letter',
  light_up: 'Coloring in',
  settle: 'Rising',
  dive: 'Up close',
  typing: 'Typing',
  throw: 'Throw',
  anticipate: 'Wind up and shoot',
  drop: 'Heavy drop',
  chain: 'Chain reaction',
};
export const TRANSITION_NAMES: Record<Transition, string> = { up: 'Upward', dive: 'Zoom', down: 'Downward', color: 'Color circle', depth: 'In depth', focus: 'Rack focus' };
export const TARGET_NAMES: Record<Target, string> = {
  primary: 'primary',
  highlight: 'highlight',
  background: 'from the light background',
  text: 'of the text',
  text_on_dark: 'of text on dark',
  dark_background: 'from the dark background',
  highlight_on_dark: 'highlight on dark',
};

/** A font name that may go into the video: letters, numbers, space and hyphen (Google Fonts uses nothing else). */
export const FONT_NAME = /^[\p{L}\p{N}][\p{L}\p{N} \-]{1,38}$/u;

/**
 * Ways of writing the typed name as Google Fonts expects (it is case sensitive):
 * the catalog one, each word capitalized, and with words of up to 3 letters all in
 * capitals ("DM Sans", "IBM Plex Sans"). The browser checks whether it exists, on the spot.
 */
export function fontCandidates(text: string): string[] {
  const cleaned = text.replace(/^\s*(a\s+)?fonte\s+/i, '').replace(/\s+/g, ' ').trim();
  if (!FONT_NAME.test(cleaned)) return [];
  const fromCatalog = (FONTS as readonly string[]).find((f) => f.toLowerCase() === cleaned.toLowerCase());
  const words = cleaned.toLowerCase().split(' ');
  const initial = words.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
  const acronyms = words.map((p) => (p.length <= 3 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');
  return [...new Set([fromCatalog, initial, acronyms].filter((x): x is string => !!x))];
}
