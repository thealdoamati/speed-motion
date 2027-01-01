/**
 * The brand site's manner that the video copies: the font weight of each role (heading, text, button) and flat backgrounds
 * when the site uses no gradient. It comes from reading the CSS (code, not AI) and enters the plan after the script is ready.
 */
import type { Scene, Plan } from './plan';

export interface SiteStyle {
  /** how the site CSS weights the font (100 to 900) in each role */
  weights?: { title?: number; text?: number; button?: number };
  /** the CSS was read and has no brand gradient: no gradient backgrounds */
  noGradient?: boolean;
}

/** The weights Google fonts usually have and the video knows how to request: 300 to 700, in hundreds. */
const weight = (n: number) => Math.min(700, Math.max(300, Math.round(n / 100) * 100));

/** Gradient background (halo, diagonal, dark) → the most similar flat one. */
const FLAT: Partial<Record<Scene['background'], Scene['background']>> = { halo: 'flat', diagonal: 'flat_support', dark: 'flat_dark' };

export function withSiteStyle(plan: Plan, style?: SiteStyle): Plan {
  if (!style) return plan;
  let result = plan;
  const { title, text, button } = style.weights ?? {};
  if (title || text || button) {
    const theme = {
      ...plan.brand.theme,
      ...(title && { titleWeight: weight(title) }),
      ...(text && { textWeight: weight(text) }),
      ...(button && { buttonWeight: weight(button) }),
    };
    result = { ...result, brand: { ...plan.brand, theme } };
  }
  if (style.noGradient) result = { ...result, scenes: result.scenes.map((c): Scene => ({ ...c, background: FLAT[c.background] ?? c.background })) };
  return result;
}
