/**
 * What the product expects from an AI: understand the request, write the plan and handle what the code
 * cannot. The screen uses `server.ts`: adjustments go to the AI through `apps/api`; the rest is still
 * `sample.ts` (fixed data, no network).
 */
import type { ToolCall, BrandColor, Message, VideoKind } from '@speed-motion/ai';
import type { PlanImage } from '../video/image';
import type { Plan } from '../video/plan';
import type { SiteStyle } from '../video/siteStyle';

export const USAGES = ['light', 'dark', 'symbol'] as const;
export interface Logo {
  name: string;
  svg: string;
  usage: (typeof USAGES)[number];
}
/** Guess from the file name; the person can change it. */
export const logoUsage = (file: string): Logo['usage'] =>
  /symbol|icon|mark|favicon/i.test(file) ? 'symbol' : /white|negative|dark/i.test(file) ? 'dark' : 'light';

export interface Attachments {
  /** logo versions: each goes where it fits */
  logos?: Logo[];
  /** photos that go into the plan (uploaded or read from the site); image cards use these */
  images?: PlanImage[];
  site?: string;
  references: string[];
}

export interface Question {
  /** fixed ones have names (style, pace, tone, duration, audience, font); tailored ones are p1 and p2 */
  id: string;
  title: string;
  options: { id: string; name: string; description?: string }[];
  suggested: string;
  /** only a missing data question accepts typing a short answer */
  free?: boolean;
  /** does not become a conversation step: the answer lives elsewhere (the font, on the brand screen) */
  outside?: boolean;
  /** what the answer changes in the video (tailored ones only) */
  changes?: 'scene' | 'card' | 'tone' | 'datum';
}

export interface Understanding {
  summary: string;
  brand: string;
  colors: Record<BrandColor, string>;
  address: string;
  call: string;
  references: { origin: string; copy: string }[];
  questions: Question[];
  attachments: Attachments;
  /** the kind of video the AI recognized; without it the code decides from the request text */
  type?: VideoKind;
  /** what the request and the site say that may go into the video (plans, prices, numbers) */
  facts?: string[];
  /** customer testimonials the site already shows (exact text) */
  testimonials?: { phrase: string; name: string; jobTitle?: string }[];
  /** why something did not go in (e.g. the site did not open) */
  notification?: string;
  /** what the code found or did not find on the site (logo, font), in short sentences */
  warnings?: string[];
  /** the site's manner that the video copies (font weight, no gradient) */
  siteStyle?: SiteStyle;
}

export type Answers = Record<string, string>;

export interface Agent {
  understand(request: string, attachments: Attachments): Promise<Understanding>;
  writeScript(e: Understanding, answers: Answers): Promise<Plan>;
  /**
   * Only receives what the code could not do. Answers with tools (`tools.ts`),
   * never with the video: little text back and forth.
   */
  adjust(plan: Plan, scene: number | undefined, request: string, conversation: Message[]): Promise<{ calls: ToolCall[]; answer: string }>;
}
