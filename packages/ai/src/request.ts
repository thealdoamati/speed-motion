/**
 * What the adjustment route accepts. The body comes from outside: the video is rebuilt with only the
 * known fields and a limited size, so nothing else reaches the model (or the bill).
 */
import type { Message } from './prompts/adjust';

export interface AdjustRequest {
  /** what `resumirPlano` returns */
  video: { scenes: object[] } & Record<string, unknown>;
  scene?: number;
  conversation: Message[];
  request: string;
}

export class InvalidRequest extends Error {}

const MAX_SCENES = 20;
const OF_SCENE = ['name', 'template', 'background', 'transition', 'seconds', 'text', 'highlight', 'entrance', 'size', 'address'];

const object = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const brief = (v: unknown, limit = 200) => (typeof v === 'string' ? v.slice(0, limit) : typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const fields = (from: Record<string, unknown>, names: string[]) => Object.fromEntries(names.flatMap((n) => (brief(from[n]) === undefined ? [] : [[n, brief(from[n])]])));

/** Card: up to two levels (list of items), all short. */
function card(v: unknown, level = 0): unknown {
  if (Array.isArray(v)) return v.slice(0, 8).map((x) => card(x, level));
  if (v && typeof v === 'object') return level > 1 ? undefined : Object.fromEntries(Object.entries(v).slice(0, 6).map(([k, x]) => [k.slice(0, 20), card(x, level + 1)]));
  return typeof v === 'boolean' ? v : brief(v, 120);
}

export function readAdjustRequest(raw: unknown): AdjustRequest {
  const body = object(raw);
  const video = object(body.video);
  const request = typeof body.request === 'string' ? body.request.trim() : '';
  if (!request) throw new InvalidRequest('Write what you want to change.');
  if (!Array.isArray(video.scenes) || !video.scenes.length || video.scenes.length > MAX_SCENES) throw new InvalidRequest('I did not receive the video to adjust.');

  const scenes = video.scenes.map((rawOne, i) => {
    const c = object(rawOne);
    return { scene: i + 1, ...fields(c, OF_SCENE), ...(c.card !== undefined && { card: card(c.card) }) };
  });
  // photos arrive only as id, short sentence and whether they are cutouts: the code never sends the image itself
  const images = Object.fromEntries(
    Object.entries(object(video.images))
      .filter(([id]) => /^i\d{1,2}$/.test(id))
      .slice(0, 8)
      .map(([id, rawOne]) => {
        const im = object(rawOne);
        return [id, { description: brief(im.description, 80) ?? brief(im.name, 40) ?? '', ...(im.transparent === true && { cropped: true }) }];
      }),
  );
  const scene = Number.isInteger(body.scene) && (body.scene as number) >= 1 && (body.scene as number) <= scenes.length ? (body.scene as number) : undefined;
  const conversation = (Array.isArray(body.conversation) ? body.conversation.slice(-8) : []).flatMap((rawOne): Message[] => {
    const f = object(rawOne);
    if ((f.who !== 'user' && f.who !== 'ai') || typeof f.text !== 'string') return [];
    const achievements = Array.isArray(f.achievements) ? f.achievements.filter((x): x is string => typeof x === 'string').slice(0, 10) : undefined;
    return [{ who: f.who, text: f.text, ...(achievements?.length && { achievements }) }];
  });

  return {
    video: { ...fields(video, ['brand', 'pace', 'motion_blur', 'font']), colors: fields(object(video.colors), ['primary', 'highlight', 'background', 'text']), ...(Object.keys(images).length && { images }), scenes },
    scene,
    conversation,
    request,
  };
}
