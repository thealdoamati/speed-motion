/** The video told in beats, each with its frame, and the AI beside to change it by chat. */
import React, { useEffect, useRef, useState } from 'react';
import { GripVertical, Trash2 } from 'lucide-react';
import { apply } from '../../ai/apply';
import { type ToolCall, CARD_NAMES } from '@speed-motion/ai';
import type { Plan } from '../../video/plan';
import { thumbnails } from './Player';
import { generateVideo } from './video';

/** Draws one frame per scene. The code builds it: no AI spent. */
function useFrames(plan: Plan) {
  const [isDone, setIsDone] = useState<{ plan?: Plan; frames: string[]; errors: string[] }>({ frames: [], errors: [] });
  useEffect(() => {
    let vale = true;
    void generateVideo(plan).then((r) => {
      if (!vale) return;
      // when it does not fit, the previous frames stay and the reason shows
      setIsDone((before) => (r.ok ? { plan, frames: thumbnails(r.video, 960), errors: [] } : { plan, frames: before.frames, errors: r.errors }));
    });
    return () => {
      vale = false;
    };
  }, [plan]);
  // on reorder, the frame moves along right away, without waiting for the rebuild
  const reorder = (from: number, to: number) =>
    setIsDone((before) => {
      const frames = [...before.frames];
      frames.splice(to, 0, ...frames.splice(from, 1));
      return { ...before, frames };
    });
  return { ...isDone, previous: isDone.plan !== plan, reorder };
}

interface Props {
  plan: Plan;
  errors: string[];
  chat: React.ReactNode;
  onChange: (plan: Plan) => void;
  onBuild: () => void;
}

export const Script: React.FC<Props> = ({ plan, errors, chat, onChange, onBuild }) => {
  /** beat in hand: where it came from, where it will drop, how far it moved and how much others make room */
  const [dragState, setDragState] = useState<{ from: number; to: number; dy: number; gap: number } | null>(null);
  // after the first drag the arrival animation does not repeat (and does not fight the movement)
  const [changed, setTouched] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const release = useRef<() => void>();
  useEffect(() => () => release.current?.(), []);
  const [enlarged, setEnlarged] = useState<number | null>(null);
  const windowSize = useRef<HTMLDialogElement>(null);
  const { frames, previous, errors: doesNotFit, reorder } = useFrames(plan);
  const reasons = errors.length ? errors : doesNotFit;
  // whoever releases the drag reads the current script, not the one from when it was grabbed
  const current = useRef(plan);
  current.current = plan;
  const use = (c: ToolCall) => onChange(apply(current.current, c));

  const move = (from: number, to: number) => {
    if (to === from || to < 0 || to >= current.current.scenes.length) return;
    setTouched(true);
    reorder(from, to);
    use({ name: 'move_scene', scene: from + 1, to: to + 1 });
  };

  const hold = (from: number, e: React.PointerEvent) => {
    const target = e.target as Element;
    const atHandle = !!target.closest('.create-handle');
    // on touch, only the handle drags: the rest of the row keeps scrolling the page
    if (e.button !== 0 || (!atHandle && (e.pointerType === 'touch' || target.closest('input, button')))) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    const lines = [...list.current!.children].map((l) => ({ top: (l as HTMLElement).offsetTop, height: (l as HTMLElement).offsetHeight }));
    const sheet = list.current!.closest('.create-panel')!;
    const start = e.clientY + sheet.scrollTop;
    const gap = lines[from].height + (lines.length > 1 ? lines[1].top - lines[0].top - lines[0].height : 0);
    let to = from;
    const advance = (ev: PointerEvent) => {
      const { top, bottom } = sheet.getBoundingClientRect();
      if (ev.clientY > bottom - 48) sheet.scrollTop += 14;
      else if (ev.clientY < top + 48) sheet.scrollTop -= 14;
      const dy = ev.clientY + sheet.scrollTop - start;
      const center = lines[from].top + lines[from].height / 2 + dy;
      to = lines.filter((l, i) => i !== from && l.top + l.height / 2 < center).length;
      setDragState({ from, to, dy, gap });
    };
    const end = (vale: boolean) => {
      release.current?.();
      setDragState(null);
      if (vale) move(from, to);
    };
    const drop = () => end(true);
    const giveUp = () => end(false);
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && end(false);
    window.addEventListener('pointermove', advance);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', giveUp);
    window.addEventListener('keydown', onKey);
    release.current = () => {
      window.removeEventListener('pointermove', advance);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', giveUp);
      window.removeEventListener('keydown', onKey);
    };
    // lifts right on click, before any movement: the sign it was grabbed
    setTouched(true);
    setDragState({ from, to, dy: 0, gap });
  };

  /** how much each beat shifts while another is in hand */
  const offset = (i: number) => {
    if (!dragState) return 0;
    const { from, to, dy, gap } = dragState;
    if (i === from) return dy;
    return i > from && i <= to ? -gap : i < from && i >= to ? gap : 0;
  };
  const seenList = new Map<string, number>();
  // the key follows the scene (not the position): reordering moves the row instead of recreating all
  const keys = plan.scenes.map((scene) => {
    const base = `${scene.name}|${scene.template === 'phrase' ? scene.text : ''}`;
    const n = seenList.get(base) ?? 0;
    seenList.set(base, n + 1);
    return `${base}|${n}`;
  });

  return (
    <div className="create-desk">
      {chat}
      <div className="create-panel">
        <div className="create-panel-top">
          <div>
            <h1 className="create-title create-title-small">The script</h1>
            <p className="create-sub">Check each frame. Ask for changes in the chat, or edit directly.</p>
          </div>
          <button type="button" className="create-button create-button-strong" onClick={onBuild}>
            Build video
          </button>
        </div>

        {reasons.length > 0 && (
          <ul className="create-error" role="alert">
            {reasons.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}

        <ol className="create-script" ref={list} data-moved={changed} data-sorting={!!dragState}>
          {plan.scenes.map((scene, i) => (
            <li
              className="create-beat"
              key={keys[i]}
              style={{ animationDelay: `${i * 60}ms`, ...(dragState && { translate: `0 ${offset(i)}px` }) }}
              data-dragging={dragState?.from === i}
              onPointerDown={(e) => hold(i, e)}
            >
              <button
                type="button"
                className="create-handle"
                aria-label={`Move scene ${i + 1}`}
                title="Drag to reorder (or use the arrows)"
                onKeyDown={(e) => {
                  const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  move(i, i + step);
                }}
              >
                <GripVertical size={16} />
              </button>
              <span className="create-number mono">{(dragState?.from === i ? dragState.to : dragState && i > dragState.from && i <= dragState.to ? i - 1 : dragState && i < dragState.from && i >= dragState.to ? i + 1 : i) + 1}</span>
              {frames[i] ? (
                <button
                  type="button"
                  className="create-frame"
                  data-stale={previous}
                  aria-label={`Enlarge the scene frame ${i + 1}`}
                  onClick={() => {
                    setEnlarged(i);
                    windowSize.current?.showModal();
                  }}
                >
                  <img src={frames[i]} alt="" draggable={false} />
                </button>
              ) : (
                <i className="create-bone create-frame" aria-hidden="true" />
              )}
              <div>
                <span className="create-tag">
                  {scene.name}
                  {scene.template === 'phrase' && scene.card && ` · ${CARD_NAMES[scene.card.type]}`}
                </span>
                {scene.template === 'logo' ? (
                  <p>The logo assembles on screen</p>
                ) : (
                  <input
                    defaultValue={scene.template === 'phrase' ? scene.text : scene.address}
                    aria-label={`Text of scene ${i + 1}`}
                    onBlur={(e) => e.target.value !== (scene.template === 'phrase' ? scene.text : scene.address) && use({ name: 'change_text', scene: i + 1, text: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                )}
              </div>
              <button type="button" className="create-icon" disabled={plan.scenes.length === 1} onClick={() => use({ name: 'remove_scene', scene: i + 1 })} aria-label={`Remove scene ${i + 1}`}>
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ol>
      </div>
      <dialog ref={windowSize} className="create-enlarged" onClick={() => windowSize.current?.close()}>
        {enlarged !== null && frames[enlarged] && <img src={frames[enlarged]} alt={`Scene frame ${enlarged + 1}`} />}
      </dialog>
    </div>
  );
};
