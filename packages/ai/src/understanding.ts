/**
 * What the "understand" route accepts and returns, checked. The body comes from outside and the site text is from
 * third parties: everything is rebuilt field by field, with limited size, and the AI answer only passes
 * if it is in the format (valid color, catalog font, short text).
 */
import { luminance, normalizeColor } from './contrast';
import { VIDEO_KINDS, readDuration, type Duration, type VideoKind } from './skeletons';
import { STYLES, CHANGES } from './prompts/understand';
import { BRAND_COLORS, FONTS, PACES, TONES, type BrandColor, type Tone } from './vocabulary';

export interface UnderstandRequest {
  request: string;
  site?: string;
  references: string[];
  /** names of the uploaded logos (the content does not go to the AI) */
  logos: string[];
}

export class InvalidUnderstandRequest extends Error {}

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const brief = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);

export function readUnderstandRequest(raw: unknown): UnderstandRequest {
  const c = object(raw);
  const request = brief(c.request, 1500);
  if (!request) throw new InvalidUnderstandRequest('Write what the video needs to sell.');
  return {
    request,
    site: brief(c.site, 300) || undefined,
    references: list(c.references, 3).map((r) => brief(r, 300)).filter(Boolean),
    logos: list(c.logos, 4).map((l) => brief(l, 80)).filter(Boolean),
  };
}

export interface CustomQuestion {
  title: string;
  changes: (typeof CHANGES)[number];
  options: string[];
  suggested: string;
}

export interface AiUnderstanding {
  /** up to 2, only what changes the video (the code decides how many fit on screen) */
  questions: CustomQuestion[];
  summary: string;
  type: VideoKind;
  brand: string;
  /** only the colors that came in a valid format */
  colors: Partial<Record<BrandColor, string>>;
  address: string;
  call: string;
  style: (typeof STYLES)[number];
  pace: (typeof PACES)[number];
  /** serious for B2B, executives and high income; without a sign, balanced */
  tone: Tone;
  duration: Duration;
  font?: string;
  /** the first one is the suggestion */
  audience: string[];
  facts: string[];
  references: { origin: string; copy: string }[];
}

/** The fixed questions already cover these subjects: repeating only clutters the flow. */
const ALREADY_ASKED = /\b(mood|style|pace|tone|duration|how long|seconds|font|typography|audience|who is (it|this|the video) for)\b/i;

function readQuestions(raw: unknown): CustomQuestion[] {
  const result: CustomQuestion[] = [];
  for (const p of list(raw, 4)) {
    const o = object(p);
    const title = brief(o.title, 90);
    const changes = (CHANGES as readonly unknown[]).includes(o.changes) ? (o.changes as CustomQuestion['changes']) : undefined;
    const options = [...new Set(list(o.options, 6).map((x) => brief(x, 40)).filter(Boolean))].slice(0, 4);
    const minimum = changes === 'datum' ? 1 : 2;
    if (!changes || title.length < 8 || !title.endsWith('?') || ALREADY_ASKED.test(title) || options.length < minimum) continue;
    if (result.some((x) => x.title.toLowerCase() === title.toLowerCase())) continue;
    const suggested = options.find((x) => x === brief(o.suggested, 40)) ?? options[0];
    result.push({ title, changes, options, suggested });
  }
  return result.slice(0, 2);
}

export type ParsedUnderstanding = { ok: true; value: AiUnderstanding } | { ok: false; errors: string[] };

export function readAiUnderstanding(raw: unknown): ParsedUnderstanding {
  const r = object(raw);
  const errors: string[] = [];
  const summary = brief(r.summary, 400);
  // without a name (or "unknown"): stays empty and the person fills it in on screen
  const brand = /^[<\[(]?\s*(unknown|n\/?a|no name|unnamed|none)/i.test(brief(r.brand, 40)) ? '' : brief(r.brand, 40);
  if (!summary) errors.push('The summary is missing.');
  if (errors.length) return { ok: false, errors };

  const colors: AiUnderstanding['colors'] = {};
  for (const c of BRAND_COLORS) {
    const color = normalizeColor(brief(object(r.colors)[c], 9));
    if (color) colors[c] = color;
  }
  // a brand color is neither white nor stuck to the other: what does not work is discarded (the person sees the default and adjusts)
  if (colors.primary && luminance(colors.primary) > 0.7) delete colors.primary;
  if (colors.highlight && (colors.highlight === colors.primary || luminance(colors.highlight) > 0.85)) delete colors.highlight;
  if (colors.background && luminance(colors.background) < 0.5) delete colors.background;
  const domain = brief(r.address, 80).replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  const call = brief(r.call, 40).split(' ').slice(0, 4).join(' ');
  const audience = list(r.audience, 3).map((p) => brief(p, 40)).filter(Boolean);
  return {
    ok: true,
    value: {
      summary,
      type: (VIDEO_KINDS as readonly unknown[]).includes(r.type) ? (r.type as VideoKind) : 'launch',
      brand,
      colors,
      address: /^[\w.-]+\.[a-z]{2,}$/i.test(domain) ? domain.toLowerCase() : '',
      call,
      style: (STYLES as readonly unknown[]).includes(r.style) ? (r.style as AiUnderstanding['style']) : 'brand',
      pace: (PACES as readonly unknown[]).includes(r.pace) ? (r.pace as AiUnderstanding['pace']) : 'medium',
      tone: (TONES as readonly unknown[]).includes(r.tone) ? (r.tone as Tone) : 'balanced',
      duration: readDuration(r.duration),
      font: (FONTS as readonly unknown[]).includes(r.font) ? (r.font as string) : undefined,
      audience: audience.length ? audience : ['Business owner'],
      questions: readQuestions(r.questions),
      facts: list(r.facts, 8).map((f) => brief(f, 140)).filter(Boolean),
      references: list(r.references, 3).flatMap((x) => {
        const o = object(x);
        return brief(o.origin, 300) ? [{ origin: brief(o.origin, 300), copy: brief(o.copy, 200) }] : [];
      }),
    },
  };
}
