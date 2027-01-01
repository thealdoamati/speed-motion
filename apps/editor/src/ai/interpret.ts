/**
 * Common requests in words become tools without calling the AI (instant and free).
 * Anything unrecognized returns `null` and goes to `Agent.adjust`.
 */
import { BLURS, PACES, type Target, type ToolCall } from '@speed-motion/ai';
import type { Scene, Plan } from '../video/plan';

const without = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const COLORS: Record<string, string> = {
  blue: '#2563EB', green: '#15803D', orange: '#D9531E', purple: '#7C3AED', red: '#DC2626', pink: '#DB2777', yellow: '#B7791F', black: '#111111',
};
const SPOKEN_BACKGROUNDS: Record<string, Scene['background']> = {
  'flat dark': 'flat_dark', flat: 'flat', light: 'light', dark: 'dark', glow: 'halo', halo: 'halo', diagonal: 'diagonal',
};
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

/** Which scene the request is about, if it says: by number ("slide 3"), by order or by name. */
function quoted(said: string, scenes: Scene[]): number | undefined {
  const n = /\b(?:scene|screen|slide) (\d+)\b/.exec(said);
  if (n) return Number(n[1]);
  if (/\blast\b/.test(said)) return scenes.length;
  const o = ORDINALS.findIndex((p) => new RegExp(`\\b${p} (scene|slide|screen)\\b`).test(said));
  if (o >= 0) return o + 1;
  const name = scenes.findIndex((c) => new RegExp(`\\bthe ${without(c.name)}\\b`).test(said));
  return name >= 0 ? name + 1 : undefined;
}

export interface Context {
  /** scene in focus (from 1); without it the request applies to the video */
  scene?: number;
  /** current duration of each scene, in seconds */
  durations?: number[];
}

/**
 * Common requests in words. Returns the tools to use, a question back (text) or
 * `null`, when only the AI can solve it.
 */
export function interpret(request: string, plan: Plan, { scene: focus, durations }: Context = {}): ToolCall[] | string | null {
  const said = without(request);
  const scene = quoted(said, plan.scenes) ?? focus;
  const which = 'Which scene? Say "scene 2", for example, or click it.';
  const inScene = (f: (n: number) => ToolCall) => (scene ? [f(scene)] : which);

  const text = /(?:\btext(?: of scene \d+)?\s*:|change (?:the )?(?:text|phrase)(?: of scene \d+)? to)\s*[:"“]?\s*(.+?)["”]?\s*$/i.exec(request.trim());
  if (text) return inScene((n) => ({ name: 'change_text', scene: n, text: text[1] }));

  const fresh = /(?:add|create|insert) (?:a )?(?:new )?scene(?: after (?:scene )?\d+)?(?: (?:saying|with the text))?\s*[:"“]\s*(.+?)["”]?\s*$/i.exec(request.trim());
  if (fresh) {
    const after = /after (?:scene )?(\d+)/.exec(said);
    return [{ name: 'add_scene', after: after ? Number(after[1]) : (focus ?? plan.scenes.length - 1), text: fresh[1] }];
  }

  if (/\b(remove|delete) (this |the )?((first|last) )?scene/.test(said)) return inScene((n) => ({ name: 'remove_scene', scene: n }));
  const move = /move scene (\d+) to (?:position )?(\d+)/.exec(said);
  if (move) return [{ name: 'move_scene', scene: Number(move[1]), to: Number(move[2]) }];

  // from here down only short single purpose requests: the rest has nuance and is the AI's job
  // a request for the whole video must not land on the selected scene
  if (said.split(/\s+/).length > 8 || /[,;]| and | but |\b(darker|lighter|less)\b|\b(all|every)\b|\b(background|card).*\b(video|everything)\b/.test(said)) return null;

  const hex = /#[0-9a-f]{6}\b/i.exec(request);
  const colorName = Object.keys(COLORS).find((c) => new RegExp(`\\b${c}\\b`).test(said));
  if ((hex || colorName) && /colou?r|highlight|accent|make|\buse\b/.test(said)) {
    const target: Target = /primary|\bmain\b|button/.test(said) ? 'primary' : /background colou?r/.test(said) ? 'background' : 'highlight';
    return [{ name: 'change_color', target, color: hex ? hex[0].toUpperCase() : COLORS[colorName!] }];
  }

  const background =
    /\b(flat dark|flat|light|dark|glow|halo|diagonal) background/.exec(said) ??
    /background (?:of scene \d+ )?(?:to )?(flat dark|flat|light|dark|glow|halo|diagonal)/.exec(said);
  if (background) return inScene((n) => ({ name: 'change_background', scene: n, background: SPOKEN_BACKGROUNDS[background[1]] }));
  if (/\b(remove|delete|no) (the )?card\b/.test(said)) return inScene((n) => ({ name: 'remove_card', scene: n }));

  if (/\bmore (motion ?blur|trail)\b/.test(said)) {
    const level = BLURS[BLURS.indexOf(plan.blur ?? 'normal') + 1];
    return level ? [{ name: 'change_motion_blur', level }] : 'Motion blur is already at the maximum.';
  }
  if (/\bmore (serious|formal|sober|corporate|elegant)|\b(serious|formal|sober|corporate) tone\b/.test(said)) return [{ name: 'change_tone', tone: 'serious' }];
  if (/\bmore (playful|lively|fun|vibrant)/.test(said)) return [{ name: 'change_tone', tone: 'balanced' }];
  if (/\bmore (punch|impact|energy)\b/.test(said)) return 'The motion is already the strongest.';

  const fast = /\bfaster\b|speed (it )?up/.test(said);
  const slow = /\b(slower|calmer)\b|slow (it )?down|more time/.test(said);
  if (!fast && !slow) return null;
  if (!scene || /video|pace|everything/.test(said) || !durations) {
    const pace = PACES[PACES.indexOf(plan.pace) + (fast ? 1 : -1)];
    return pace ? [{ name: 'change_pace', pace }] : `The video is already at the ${fast ? 'fastest' : 'calmest'} pace.`;
  }
  return [{ name: 'change_duration', scene, seconds: Math.round((durations[scene - 1] + (fast ? -0.4 : 0.6)) * 10) / 10 }];
}
