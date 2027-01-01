/** The conversation questions belong to the code; the AI (or the sample) only suggests each answer. */
import { FONTS, FONT_NAME } from '@speed-motion/ai';
import type { Question } from './agent';

export interface Suggestions {
  style: 'brand' | 'light' | 'dark';
  pace: 'calm' | 'medium' | 'fast';
  tone: 'serious' | 'balanced';
  duration: '15' | '30' | '45' | '60';
  font: string;
  /** the first one is the suggestion */
  audience: string[];
  withReference: boolean;
  /** font the site uses that exists on Google Fonts (checked beforehand) */
  siteFont?: string;
}

/**
 * Among the fonts the code read on the site, the one usable for headings: skipping icon and code fonts,
 * Next's internal names (`__Inter_a1b2`) and Fontsource's "Variable" suffix.
 */
export function siteFonts(fonts: string[]): string[] {
  return fonts
    .map((f) => f.replace(/\s+Variable$/i, '').replace(/\s*Fallback$/i, '').trim())
    .filter((f) => FONT_NAME.test(f) && !/^__|mono|code|symbols|icons?|inherit|important/i.test(f));
}

export const titleFont = (fonts: string[]): string | undefined => siteFonts(fonts)[0];

export function defaultQuestions(s: Suggestions): Question[] {
  const font = s.siteFont ?? ((FONTS as readonly string[]).includes(s.font) ? s.font : 'Plus Jakarta Sans');
  const fonts = [...new Set([font, 'Inter', 'Plus Jakarta Sans', 'Geist'])].slice(0, 3);
  const audience = s.audience.length ? s.audience : ['Business owner'];
  return [
    {
      id: 'style', title: 'Which mood fits?', suggested: s.style,
      options: [
        { id: 'brand', name: s.withReference ? 'Like the reference' : 'True to the brand', description: 'Alternating light and dark' },
        { id: 'light', name: 'Light and editorial', description: 'Almost all light, dark closing' },
        { id: 'dark', name: 'Night', description: 'Dark with touches of color' },
      ],
    },
    { id: 'pace', title: 'At what pace?', suggested: s.pace, options: [{ id: 'calm', name: 'Calm' }, { id: 'medium', name: 'Medium' }, { id: 'fast', name: 'Fast' }] },
    { id: 'tone', title: 'What tone of motion?', suggested: s.tone, options: [{ id: 'serious', name: 'Serious', description: 'Discreet, for executives and B2B companies' }, { id: 'balanced', name: 'Balanced', description: 'More movement and variety' }] },
    { id: 'duration', title: 'How long?', suggested: s.duration, options: [{ id: '15', name: '15 seconds' }, { id: '30', name: '30 seconds' }, { id: '45', name: '45 seconds' }, { id: '60', name: '1 minute' }] },
    { id: 'audience', title: 'Who is it for?', suggested: audience[0], options: audience.map((name) => ({ id: name, name })) },
    // the font is checked on the brand screen, along with everything else the site said
    { id: 'font', title: 'Which font?', outside: true, suggested: font, options: [...fonts.map((f) => ({ id: f, name: f === s.siteFont ? `${f}, from your site` : f })), { id: font, name: 'Not sure, you choose' }] },
  ];
}

/** How many questions fit on screen at most: more than this is tiring. */
export const MAX_QUESTIONS = 6;

export interface Custom {
  title: string;
  changes: NonNullable<Question['changes']>;
  options: string[];
  suggested: string;
}

/**
 * Joins the fixed ones with up to 2 tailored ones without passing 5 steps (the font does not count: it is on the
 * brand screen). When room is short, duration goes first, if the request already says it; then tailored ones
 * from the bottom up. Data questions come before the others.
 */
export function mergeQuestions(fixedList: Question[], custom: Custom[], knows: { duration?: boolean } = {}): Question[] {
  const extras: Question[] = [...custom].sort((a, b) => Number(b.changes === 'datum') - Number(a.changes === 'datum')).slice(0, 2).map((p, i) => ({
    id: `p${i + 1}`,
    title: p.title,
    changes: p.changes,
    ...(p.changes === 'datum' && { free: true }),
    suggested: p.suggested,
    options: p.options.map((name) => ({ id: name, name })),
  }));
  let remaining = [...fixedList];
  const steps = () => remaining.filter((q) => !q.outside).length + extras.length;
  if (steps() > MAX_QUESTIONS && knows.duration) remaining = remaining.filter((q) => q.id !== 'duration');
  while (steps() > MAX_QUESTIONS && extras.length) extras.pop();
  // tailored ones go before the font, which is the simplest
  const i = remaining.findIndex((q) => q.id === 'font');
  return i < 0 ? [...remaining, ...extras] : [...remaining.slice(0, i), ...extras, ...remaining.slice(i)];
}
