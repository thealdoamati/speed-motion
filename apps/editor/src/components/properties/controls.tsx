/** Property panel controls: draggable number, row with keyframe and diamond. */
import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Layer } from '../../types/motion';
import type { EditorAction } from '../../state/editorReducer';

export interface ScrubNumberProps {
  unit: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  onChange: (nextVal: number, commit: boolean) => void;
}

export const ScrubNumber: React.FC<ScrubNumberProps> = ({
  unit,
  value,
  step,
  min,
  max,
  disabled,
  onChange,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const dragRef = useRef<{ startX: number; startVal: number; moved: boolean } | null>(null);

  const clampVal = (v: number) => {
    let out = Math.round(v * 10) / 10;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  if (editing) {
    return (
      <input
        type="text"
        className="prop-inline-input prop-inline-input-sm tabular"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const parsed = Number(draft.replace(',', '.'));
          if (!Number.isNaN(parsed)) onChange(clampVal(parsed), true);
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const parsed = Number(draft.replace(',', '.'));
            if (!Number.isNaN(parsed)) onChange(clampVal(parsed), true);
            setEditing(false);
          }
          if (e.key === 'Escape') setEditing(false);
        }}
        autoFocus
      />
    );
  }

  return (
    <button
      type="button"
      className={`prop-scrub-value tabular ${disabled ? 'is-disabled' : ''}`}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { startX: e.clientX, startVal: value, moved: false };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current) return;
        const dx = e.clientX - dragRef.current.startX;
        if (Math.abs(dx) > 2) dragRef.current.moved = true;
        if (!dragRef.current.moved) return;
        const speed = e.shiftKey ? 0.2 : 0.6;
        onChange(clampVal(dragRef.current.startVal + dx * step * speed), false);
      }}
      onPointerUp={(e) => {
        if (!dragRef.current) return;
        const { moved, startVal } = dragRef.current;
        const dx = e.clientX - dragRef.current.startX;
        dragRef.current = null;
        if (moved) {
          const speed = e.shiftKey ? 0.2 : 0.6;
          onChange(clampVal(startVal + dx * step * speed), true);
        } else if (!disabled) {
          setDraft(String(Math.round(value * 10) / 10));
          setEditing(true);
        }
      }}
      title="Drag to adjust (scrub) or click to type"
    >
      <span>{Math.round(value * 10) / 10}</span>
      {unit && <span className="prop-unit">{unit}</span>}
    </button>
  );
};

export const hex6 = (c: string | undefined, fallback = '#5B6CFF') =>
  c && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback;

/** Keyframe state/actions of a dynamic property (color, gradient, glass, effect, mask, size…). */
export function kfBind(layer: Layer, path: string, frame: number, dispatch: React.Dispatch<EditorAction>) {
  const list = layer.animated?.[path] ?? [];
  return {
    hasKeyframes: list.length > 0,
    atKeyframe: list.some((k) => k.frame === frame),
    onToggleKeyframe: () => dispatch({ type: 'TOGGLE_PROP_KEYFRAME', layerId: layer.id, path, frame }),
    onJumpKeyframe: (dir: -1 | 1) => {
      const t = dir < 0 ? [...list].reverse().find((k) => k.frame < frame) : list.find((k) => k.frame > frame);
      if (t) dispatch({ type: 'SET_FRAME', frame: t.frame });
    },
  };
}

export const KfDiamond: React.FC<{ bind: ReturnType<typeof kfBind>; disabled?: boolean; label: string }> = ({ bind, disabled, label }) => (
  <button
    type="button"
    className={`kf-diamond-btn ${bind.atKeyframe ? 'is-active' : ''} ${bind.hasKeyframes ? 'has-track' : ''}`}
    onClick={bind.onToggleKeyframe}
    disabled={disabled}
    title={bind.atKeyframe ? 'Remove keyframe' : 'Add keyframe'}
    aria-label={`Keyframe of ${label}`}
  >
    <span className="kf-diamond-glyph" />
  </button>
);

export interface ScrubRowProps {
  label: string;
  unit: string;
  value: number;
  step: number;
  min?: number;
  max?: number;
  disabled?: boolean;
  hasKeyframes?: boolean;
  atKeyframe?: boolean;
  onChange: (nextVal: number, commit: boolean) => void;
  onToggleKeyframe?: () => void;
  onJumpKeyframe?: (dir: -1 | 1) => void;
}

export const ScrubRow: React.FC<ScrubRowProps> = ({
  label,
  unit,
  value,
  step,
  min,
  max,
  disabled,
  hasKeyframes,
  atKeyframe,
  onChange,
  onToggleKeyframe,
  onJumpKeyframe,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const dragRef = useRef<{ startX: number; startVal: number; moved: boolean } | null>(null);

  const clampVal = (v: number) => {
    let out = Math.round(v * 10) / 10;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (disabled || editing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startVal: value, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 2) dragRef.current.moved = true;
    if (!dragRef.current.moved) return;
    const speed = e.shiftKey ? 0.2 : 0.6;
    const next = clampVal(dragRef.current.startVal + dx * step * speed);
    onChange(next, false);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const { moved, startVal } = dragRef.current;
    const dx = e.clientX - dragRef.current.startX;
    dragRef.current = null;
    if (moved) {
      const speed = e.shiftKey ? 0.2 : 0.6;
      onChange(clampVal(startVal + dx * step * speed), true);
    } else if (!disabled) {
      setDraft(String(Math.round(value * 10) / 10));
      setEditing(true);
    }
  };

  const commitDraft = () => {
    const parsed = Number(draft.replace(',', '.'));
    if (!Number.isNaN(parsed)) {
      onChange(clampVal(parsed), true);
    }
    setEditing(false);
  };

  return (
    <div className="prop-row">
      <span className="prop-label">{label}</span>
      <div className="prop-value-group">
        {onJumpKeyframe && hasKeyframes && (
          <div className="kf-jump-group">
            <button
              type="button"
              className="kf-nav-btn"
              onClick={() => onJumpKeyframe(-1)}
              title="Previous keyframe"
              aria-label={`Previous keyframe of ${label}`}
            >
              <ChevronLeft size={12} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="kf-nav-btn"
              onClick={() => onJumpKeyframe(1)}
              title="Next keyframe"
              aria-label={`Next keyframe of ${label}`}
            >
              <ChevronRight size={12} strokeWidth={1.5} />
            </button>
          </div>
        )}

        {editing ? (
          <input
            type="text"
            className="prop-inline-input tabular"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDraft();
              if (e.key === 'Escape') setEditing(false);
            }}
            autoFocus
          />
        ) : (
          <button
            type="button"
            className={`prop-scrub-value tabular ${disabled ? 'is-disabled' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            title="Drag to adjust (scrub) or click to type"
          >
            <span>{Math.round(value * 10) / 10}</span>
            <span className="prop-unit">{unit}</span>
          </button>
        )}

        {onToggleKeyframe && (
          <button
            type="button"
            className={`kf-diamond-btn ${atKeyframe ? 'is-active' : ''} ${
              hasKeyframes ? 'has-track' : ''
            }`}
            onClick={onToggleKeyframe}
            disabled={disabled}
            title={atKeyframe ? 'Remove keyframe' : 'Add keyframe'}
            aria-label={`Keyframe of ${label}`}
          >
            <span className="kf-diamond-glyph" />
          </button>
        )}
      </div>
    </div>
  );
};
