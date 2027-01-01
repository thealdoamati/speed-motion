/**
 * The AI answer is untrusted input: it may be wrong or have been steered by pasted text.
 * Only a known tool passes, with exactly its parameters and plausible values.
 * This is the main barrier against prompt injection: the worst that gets through is a video change, and it can be undone.
 */
import { aiCard } from './cards';
import { WARNING, TOOLS, QUESTION, numberRule, textRule, type ToolCall } from './tools';

const MAX_CALLS = 20;
/** control and invisible characters (which hide text); line breaks are allowed */
const HIDDEN = /[^\P{Cc}\n]|\p{Cf}/u;

type Field = { type: string; enum?: string[] };

function isValidValue(name: string, field: Field, value: unknown, scenes: number): boolean {
  if (field.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    return numberRule(name, value, scenes);
  }
  if (typeof value !== 'string' || HIDDEN.test(value)) return false;
  if (field.enum) return field.enum.includes(value);
  return textRule(name, value);
}

/** One line, no final period, cut at a whole word. */
function shorten(phrase: string, limit = 140): string {
  const clean = phrase.replace(/\s+/g, ' ').replace(/[\s.]+$/, '').trim();
  return clean.length <= limit ? clean : `${clean.slice(0, limit).replace(/\s+\S*$/, '')}…`;
}

/**
 * Receives the tool blocks as the API returns them and the number of video scenes. `fora` is what the
 * AI reported it did not do; it counts neither as a change nor as a refusal.
 */
export function checkCalls(blocks: { name: string; input: unknown }[], sceneCount: number, photos: readonly string[] = []): { calls: ToolCall[]; rejected: number; outside: string[]; questions: string[] } {
  const calls: ToolCall[] = [];
  const outside: string[] = [];
  const questions: string[] = [];
  let notifications = 0;
  let scenes = sceneCount;
  for (const { name, input } of blocks.slice(0, MAX_CALLS)) {
    const tool = TOOLS.find((f) => f.name === name);
    if (!tool || !input || typeof input !== 'object') continue;
    const fields = tool.input_schema.properties as Record<string, Field>;
    const data = input as Record<string, unknown>;
    const names = Object.keys(fields);
    if (Object.keys(data).length !== names.length) continue;
    if (!names.every((n) => n in data && isValidValue(n, fields[n], data[n], scenes))) continue;
    if (name === WARNING) {
      notifications++;
      if (outside.length < 4) outside.push(shorten(data.what as string));
      continue;
    }
    if (name === QUESTION) {
      notifications++;
      if (questions.length < 2) questions.push(shorten(data.question as string, 220));
      continue;
    }
    if (name === 'set_card' && !aiCard(data.type, data.content)) continue;
    // only a photo that exists in the video counts
    if (name === 'use_image' && !photos.includes(data.photo as string)) continue;
    calls.push({ ...data, name } as ToolCall);
    if (name === 'add_scene') scenes++;
    if (name === 'remove_scene') scenes--;
  }
  return { calls, rejected: blocks.length - calls.length - notifications, outside, questions };
}
