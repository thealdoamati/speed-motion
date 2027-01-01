/**
 * Numbers the AI may show: only the ones the person gave. The card examples in the prompt carry sample figures, and a
 * small model copies them as if they were the person's data, so the prompt alone is not enough.
 */
import type { Card } from './cards';

/** "R$ 2.480", "2,480" and "2480" are the same figure. A clock time ("09:12") is set dressing, not a claim. */
const figuresIn = (text: string): string[] => (text.replace(/\b\d{1,2}:\d{2}\b/g, ' ').match(/\d(?:[\d.,]*\d)?/g) ?? []).map((n) => n.replace(/[.,]/g, ''));

/** card fields that are positions, not data */
const LAYOUT = new Set(['active', 'startsOn', 'highlight']);

function everyFigure(value: unknown): string[] {
  if (typeof value === 'number') return figuresIn(String(value));
  // colors are not data
  if (typeof value === 'string') return /^#[0-9a-f]{6}$/i.test(value) ? [] : figuresIn(value);
  if (Array.isArray(value)) return value.flatMap(everyFigure);
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, v]) => (LAYOUT.has(key) ? [] : everyFigure(v)));
  return [];
}

/** Every text and number inside a value: what is already in a video counts as given. */
export function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'number') return [String(value)];
  if (value && typeof value === 'object') return Object.values(value).flatMap(textsIn);
  return [];
}

/** Figures of `value` (a phrase or a card) that appear nowhere in what the person gave. */
export function inventedFigures(value: string | Card, given: readonly string[]): string[] {
  const known = new Set(given.flatMap(figuresIn));
  return everyFigure(value).filter((n) => !known.has(n));
}

/** The person accepted made up data for the cards (in the languages the app sees most). */
export const allowsSampleData = (texts: readonly string[]) => texts.some((t) => /\bsample\b|example (data|numbers|values|figures)|placeholder|made.?up|make[^.]{0,20}\bup\b|\binvent(e|a|ar)?\b|(de|pode ser) exemplo|fict[ií]ci|de ejemplo/i.test(t));
