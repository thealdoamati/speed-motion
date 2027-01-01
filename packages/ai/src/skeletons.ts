/**
 * The structure of each kind of video, decided by the code. The AI picks no scenes, backgrounds, entrances,
 * transitions or durations: it only writes what each beat says (`script.ts`). New kind = an item here.
 */
import type { CardKind } from './cards';

export const VIDEO_KINDS = ['launch', 'news', 'company'] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];

export const KIND_NAMES: Record<VideoKind, string> = { launch: 'Product launch', news: 'Feature news', company: 'Company' };

export const DURATIONS = [15, 30, 45, 60] as const;
export type Duration = (typeof DURATIONS)[number];
export const DEFAULT_DURATION: Duration = 30;
export const readDuration = (v: unknown): Duration => ((DURATIONS as readonly unknown[]).includes(Number(v)) ? (Number(v) as Duration) : DEFAULT_DURATION);

export interface Beat {
  name: string;
  template: 'phrase' | 'logo' | 'closing';
  /** what this scene says, in one line: it is what the AI reads */
  purpose?: string;
  /** `button` = the card is always the call button (the code builds it, the AI does not write it) */
  card: 'no' | 'maybe' | 'button';
  /** cards that suit the beat (the AI only sees these, to spend less) */
  suggestions?: CardKind[];
  /** from how many video seconds the beat is included; without it, always */
  since?: Duration;
}

type M = Beat;
const phrase = (name: string, purpose: string, card: M['card'] = 'no', suggestions?: CardKind[], since?: Duration): M => ({ name, template: 'phrase', purpose, card, suggestions, since });
const logo: M = { name: 'Brand', template: 'logo', card: 'no' };
const closing: M = { name: 'Closing', template: 'closing', card: 'no' };
const call = (purpose: string): M => phrase('Call to action', purpose, 'button');

/** Each kind lists all beats of the longest video; the ones with a higher `from` leave in short videos. */
export const SKELETONS: Record<VideoKind, Beat[]> = {
  launch: [
    phrase('Opening', 'the audience pain, as a question or short fact'),
    phrase('Problem', 'the everyday friction, preferably shown by a card', 'maybe', ['notification', 'notifications', 'activity', 'conversation', 'tasks']),
    phrase('Aggravation', 'what gets worse when the problem goes on', 'maybe', ['notification', 'activity', 'tasks', 'status'], 30),
    logo,
    phrase('How it works', 'how the product solves it, as a single idea', 'maybe', ['list', 'steps', 'board', 'search', 'command', 'toggles', 'file', 'form']),
    phrase('Feature 1', 'the most important feature, shown in use', 'maybe', ['search', 'command', 'form', 'tabs', 'file', 'toast'], 30),
    phrase('Feature 2', 'the second feature, another angle of the same benefit', 'maybe', ['board', 'list', 'toggles', 'status', 'timeline'], 30),
    phrase('Day to day', 'what the routine looks like after using it', 'maybe', ['tasks', 'activity', 'timeline', 'date_range'], 45),
    phrase('Before and after', 'the contrast between before and after', 'maybe', ['comparison', 'metric'], 45),
    phrase('Result', 'what the viewer gains (the answer turns the opening question around)', 'maybe', ['metric', 'lines', 'columns', 'donut', 'progress', 'meta', 'indicators', 'rating']),
    phrase('Proof', 'why trust it: only what was given (number, client name, score)', 'maybe', ['indicators', 'rating', 'testimonial', 'names'], 30),
    phrase('Start', 'how easy it is to start, in one step', 'maybe', ['steps', 'form', 'command'], 45),
    phrase('Who it is for', 'who the product is made for', 'maybe', ['profile', 'team', 'names'], 60),
    phrase('Detail', 'a detail the customer did not expect, only if it was given', 'maybe', ['toggles', 'status', 'tabs', 'code'], 60),
    call('the invitation to act'),
    closing,
  ],
  news: [
    phrase('Hook', 'the news in one phrase, for existing customers'),
    phrase('Before', 'how it was without the news', 'maybe', ['comparison', 'activity', 'tasks', 'notification']),
    phrase('Pain point', 'what got in the way the most', 'maybe', ['notification', 'tasks', 'status'], 30),
    logo,
    phrase('News', 'the new feature at work', 'maybe', ['toast', 'command', 'tabs', 'form', 'search', 'toggles', 'status', 'file']),
    phrase('Detail 1', 'the first detail that makes a difference in the feature', 'maybe', ['toggles', 'tabs', 'status', 'file'], 30),
    phrase('Detail 2', 'the second detail, another use of the same feature', 'maybe', ['list', 'board', 'timeline'], 30),
    phrase('How to use it', 'the shortest way to use it', 'maybe', ['steps', 'list', 'command', 'file']),
    phrase('Who gains', 'who benefits the most', 'maybe', ['profile', 'team', 'names'], 45),
    phrase('Result', 'what changes day to day, only with what was given', 'maybe', ['metric', 'progress', 'meta', 'indicators'], 45),
    phrase('To turn it on', 'where to turn it on, in one phrase', 'maybe', ['tabs', 'toggles', 'command'], 60),
    phrase('Coming soon', 'what comes next, only if it was given', 'maybe', ['timeline', 'date_range'], 60),
    call('the invitation to try it'),
    closing,
  ],
  company: [
    phrase('Opening', 'the question the company answers'),
    phrase('Challenge', 'the customers\' challenge', 'maybe', ['notification', 'activity', 'conversation', 'tasks']),
    phrase('Consequence', 'what that challenge costs', 'maybe', ['notification', 'status', 'metric'], 30),
    logo,
    phrase('What we do', 'what the company does, without jargon', 'maybe', ['list', 'names', 'board', 'steps', 'indicators']),
    phrase('How we do it', 'the way of working that sets us apart', 'maybe', ['steps', 'timeline', 'board'], 30),
    phrase('Proof', 'why trust it (only what was given)', 'maybe', ['indicators', 'rating', 'testimonial', 'names', 'lines']),
    phrase('Clients', 'who already trusts it, only if it was given', 'maybe', ['names', 'testimonial', 'rating'], 30),
    phrase('Time', 'who is behind it', 'maybe', ['team', 'profile'], 45),
    phrase('Values', 'what we believe, as one idea', 'maybe', ['list', 'toggles'], 45),
    phrase('Story', 'where we come from, only if it was given', 'maybe', ['timeline', 'date_range'], 60),
    phrase('Future', 'where we are going', 'maybe', ['meta', 'progress', 'timeline'], 60),
    phrase('Commitment', 'what we promise the customer, only if it was given', 'maybe', ['status', 'rating', 'toggles'], 60),
    call('the invitation to get to know us'),
    closing,
  ],
};

export const VARIANTS = 3;
/** Stable number from 0 to 2 from the text: the same request always gives the same video, different requests give different ones. */
export const variantOf = (text: string) => [...text.toLowerCase()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % VARIANTS;
export const readVariant = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < VARIANTS ? Number(v) : 0);

/**
 * The beats of a video of this duration, in order. The variant changes where the brand appears:
 * 0 = after the problem, 1 = right after the opening (the brand as the answer), 2 = later (the story first).
 */
export function skeleton(type: VideoKind, duration: Duration = DEFAULT_DURATION, variant = 0): Beat[] {
  const list = SKELETONS[type].filter((m) => !m.since || m.since <= duration);
  if (!variant) return list;
  const i = list.findIndex((m) => m.template === 'logo');
  if (i < 0) return list;
  const [logo] = list.splice(i, 1);
  list.splice(variant === 1 ? 1 : Math.min(4, list.length - 3), 0, logo);
  return list;
}

/** The kind of video from what the person wrote. Without a clear sign, launch. */
export function chooseKind(request: string): VideoKind {
  const p = request.toLowerCase();
  if (/company (video|profile|presentation)|who we are|about (us|our company|the company)|(present|introduc)\w* (our |the )?company|our company/.test(p)) return 'company';
  if (/new feature|announc\w+|we (just )?(launched|released|shipped)|now (has|you can)|\bupdate\b/.test(p)) return 'news';
  return 'launch';
}

/** The beats the AI writes (the ones with a phrase). */
export const phraseBeats = (type: VideoKind, duration: Duration = DEFAULT_DURATION, variant = 0) => skeleton(type, duration, variant).filter((m) => m.template === 'phrase');
