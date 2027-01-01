/**
 * Reference library: what the AI consults before writing the script and frames.
 * The data lives in `../library/references.json` (text and links only; videos stay out of Git).
 *
 * Feed it: pnpm --filter @speed-motion/api reference <link> <goals> <pace> "what to copy; something else" "animation; another"
 * Before that: node tools/video-ai/read-reference.mjs <link> and look at the `movement-N.jpg` sheets.
 * Query: pnpm --filter @speed-motion/api reference company
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const GOALS = ['company', 'launch', 'demo', 'ad', 'logo'] as const;
export const PACES = ['calm', 'medium', 'fast'] as const;
export type Goal = (typeof GOALS)[number];
export type Pace = (typeof PACES)[number];

export interface Reference {
  id: string;
  link: string;
  goals: Goal[];
  pace: Pace;
  format?: string;
  duration?: number;
  background?: string;
  copy: string[];
  /** how things move: the most important part of a reference */
  animations?: string[];
}

const FILE = new URL('../library/references.json', import.meta.url);

export const load = (): Reference[] => JSON.parse(readFileSync(FILE, 'utf8'));

/** Most useful references first: same goal, then same pace and format. */
export function lookUp(library: Reference[], request: { goal: Goal; pace?: Pace; format?: string }, limit = 3): Reference[] {
  const score = (r: Reference) => (r.pace === request.pace ? 2 : 0) + (r.format === request.format ? 1 : 0) + (r.goals[0] === request.goal ? 3 : 0);
  return library
    .filter((r) => r.goals.includes(request.goal))
    .sort((a, b) => score(b) - score(a))
    .slice(0, limit);
}

/** Returns the library with the new reference (a repeated link updates the previous one). */
export function add(library: Reference[], fresh: Omit<Reference, 'id'>): Reference[] {
  if (!/^https?:\/\//.test(fresh.link)) throw new Error('The link must start with http.');
  if (!fresh.goals.length || fresh.goals.some((o) => !GOALS.includes(o))) throw new Error(`Accepted goals: ${GOALS.join(', ')}.`);
  if (!PACES.includes(fresh.pace)) throw new Error(`Accepted paces: ${PACES.join(', ')}.`);
  if (!fresh.animations?.length) throw new Error('Describe the animations of this reference (see the movement-N.jpg sheets).');
  if (!fresh.copy.length) throw new Error('Say what to copy from this reference.');
  const previous = library.find((r) => r.link === fresh.link);
  const id = previous?.id ?? `ref-${Buffer.from(fresh.link).toString('base64url').slice(-10)}`;
  return [...library.filter((r) => r !== previous), { ...previous, ...fresh, id }];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [first, goals, pace, copy, animations] = process.argv.slice(2);
  const parts = (s?: string) => (s ?? '').split(';').map((p) => p.trim()).filter(Boolean);
  if (first?.startsWith('http')) {
    const next = add(load(), {
      link: first,
      goals: (goals ?? '').split(',').filter(Boolean) as Goal[],
      pace: pace as Pace,
      copy: parts(copy),
      animations: parts(animations),
    });
    writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`Saved. The library has ${next.length} references.`);
  } else if (GOALS.includes(first as Goal)) {
    console.log(lookUp(load(), { goal: first as Goal }, 10));
  } else {
    console.log(`Usage: reference <goal>  or  reference <link> <goals> <pace> "what to copy" "animations"`);
  }
}
