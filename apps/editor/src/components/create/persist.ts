/**
 * Only in `pnpm dev`: keeps the Create screen session in the browser so refresh does not lose what the AI
 * already answered (and does not spend again). The video is not stored, only the plan: the code
 * rebuilds it, without AI. Outside dev it does nothing.
 */
import type { Session } from './CreateScreen';
import { begin } from './history';
import { generateVideo } from './video';

const STORAGE_KEY = 'speed-motion-create-session-v2';
export const storing = import.meta.env.DEV;

export function store(s: Session): void {
  if (!storing) return;
  try {
    if (s.step === 'request' && !s.conversation.length) return localStorage.removeItem(STORAGE_KEY);
    const { video, ...rest } = s;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...rest, plan: video?.now.plan }));
  } catch {
    // full or blocked: refresh just starts from zero
  }
}

export async function recover(): Promise<Session | null> {
  if (!storing) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const { plan, ...rest } = JSON.parse(raw) as Omit<Session, 'video'> & { plan?: Session['script'] };
    if (!plan) return rest.step === 'studio' ? null : rest;
    const assembled = await generateVideo(plan);
    return assembled.ok ? { ...rest, video: begin(assembled.video) } : { ...rest, step: 'script', script: plan };
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}
