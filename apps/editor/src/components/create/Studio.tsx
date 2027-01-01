/** Watch and tweak: conversation on the left, big video and the scenes; manual adjustment only for who opens it. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, SlidersHorizontal } from 'lucide-react';
import { apply } from '../../ai/apply';
import type { ToolCall } from '@speed-motion/ai';
import type { Plan } from '../../video/plan';
import { Inspector } from './Inspector';
import { thumbnails, Player } from './Player';
import type { Video } from './video';

export interface Change {
  call?: ToolCall;
  text: string;
  /** the video already with the change */
  video: Video;
}

/** Where to look after a change: from which frame to which to play (equal = paused on it). */
export function excerpt(call: ToolCall | undefined, video: Video, opened: number): { from: number; until: number } {
  const total = video.project.totalFrames - 1;
  const n = call && 'scene' in call ? call.scene - 1 : opened;
  const c = video.scenes[Math.min(n, video.scenes.length - 1)];
  const settled = Math.max(c.from, c.until - 11);
  if (call?.name === 'change_pace' || call?.name === 'change_tone' || call?.name === 'change_motion_blur') return { from: 0, until: total };
  if (call?.name === 'change_transition') return { from: Math.max(c.from, c.until - 30), until: Math.min(total, c.until + 30) };
  // color, background and manual card edits are seen still: replaying the scene on every click makes the screen flicker
  if (!call || call.name === 'change_color' || call.name === 'change_background' || call.name === 'change_card_background') return { from: settled, until: settled };
  return { from: c.from, until: settled };
}

interface Props {
  video: Video;
  chat: React.ReactNode;
  /** scene in focus, from 0; null = whole video */
  focus: number | null;
  onFocused: (i: number) => void;
  /** builds the new plan; returns the reasons when it does not fit (and the previous video stays) */
  onChange: (plan: Plan, call?: ToolCall) => Promise<string[]>;
  lastChange: Change | null;
  onUndo: () => void;
  frame: number;
  playing: boolean;
  onFrame: (f: number) => void;
  onPlay: (t: boolean) => void;
}

export const Studio: React.FC<Props> = ({ video, chat, focus, onFocused, onChange, lastChange, onUndo, frame, playing, onFrame, onPlay }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [halt, setStop] = useState<number | null>(null);
  const [notification, setWarning] = useState<string | null>(null);
  const frames = useMemo(() => thumbnails(video), [video]);
  const playingNow = video.scenes.findIndex((c) => frame >= c.from && frame <= c.until);
  const i = Math.min(focus ?? Math.max(0, playingNow), video.scenes.length - 1);

  // shows what changed: a notice and the right stretch playing
  useEffect(() => {
    if (!lastChange) return;
    const { from, until } = excerpt(lastChange.call, lastChange.video, i);
    onFrame(from);
    setStop(until > from ? until : null);
    onPlay(until > from);
    setWarning(lastChange.text);
    const t = setTimeout(() => setWarning(null), 4000);
    return () => clearTimeout(t);
    // only when a new change arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastChange]);

  useEffect(() => {
    if (halt === null || frame < halt) return;
    setStop(null);
    onPlay(false);
    onFrame(halt);
  }, [frame, halt, onFrame, onPlay]);

  const change = async (plan: Plan, call?: ToolCall) => setErrors(await onChange(plan, call));
  // panel changes are queued: each starts from the plan the previous one asked for (uploading a photo and picking the card
  // happen together, and the second must not erase the first by starting from the old plan)
  const base = useRef(video.plan);
  const pending = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!pending.current) base.current = video.plan;
  }, [video.plan]);
  const changeInQueue = (make: (plan: Plan) => Plan, call?: ToolCall) => {
    const next = make(base.current);
    base.current = next;
    pending.current++;
    queue.current = queue.current.then(() => change(next, call)).finally(() => {
      pending.current--;
    });
  };
  const still = (n: number) => {
    setStop(null);
    onPlay(false);
    onFrame(Math.max(video.scenes[n].from, video.scenes[n].until - 11));
  };

  return (
    <div className="create-desk create-studio" data-inspector={isOpen}>
      {chat}
      <section className="create-stage">
        <div className="create-stage-screen">
          <Player
            video={video}
            frame={frame}
            playing={playing}
            onFrame={onFrame}
            onPlay={(t) => {
              setStop(null);
              onPlay(t);
            }}
          />
          {notification && (
            <div className="create-changed" role="status" key={notification}>
              <Check size={14} />
              <span>{notification}</span>
              <button
                type="button"
                onClick={() => {
                  setWarning(null);
                  onUndo();
                }}
              >
                Revert
              </button>
            </div>
          )}
        </div>

        {errors.length > 0 && (
          <div className="create-error" role="alert">
            {errors.join(' ')} The video stays as it was.{' '}
            <button type="button" onClick={() => setErrors([])}>
              Got it
            </button>
          </div>
        )}

        <div className="create-rail">
          <div className="create-scenes" role="listbox" aria-label="Scenes">
            {video.scenes.map((c, n) => (
              <button
                type="button"
                role="option"
                aria-selected={n === focus}
                data-playing={n === playingNow}
                key={`${c.name}-${n}`}
                className="create-scene"
                onClick={() => {
                  onFocused(n);
                  still(n);
                }}
              >
                <img src={frames[n]} alt="" />
                <span>
                  {n + 1}. {c.name}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="create-button create-manual"
            aria-expanded={isOpen}
            onClick={() => {
              // opening the adjustments stops the video, to work on a still scene
              if (!isOpen) {
                onFocused(i);
                still(i);
              }
              setIsOpen((a) => !a);
            }}
          >
            <SlidersHorizontal size={15} /> Adjust by hand
          </button>
        </div>
      </section>

      {isOpen && (
        <Inspector
          video={video}
          i={i}
          onClose={() => setIsOpen(false)}
          onUse={(c) => changeInQueue((plan) => apply(plan, c), c.name === 'keep_image' || c.name === 'remove_image' ? undefined : c)}
          onCard={(card) =>
            changeInQueue((plan) => ({ ...plan, scenes: plan.scenes.map((c, n) => (n === i && c.template === 'phrase' ? { ...c, card, seconds: undefined } : c)) }))
          }
        />
      )}
    </div>
  );
};
