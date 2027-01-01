/** Manual adjustment of the image card: pick the image, drag to position, zoom (wheel, pinch or buttons), crop and corner. */
import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { PHONE_POSITIONS, type Card, type Frame } from '@speed-motion/ai';
import type { ScreenCall } from '../../ai/apply';
import { IMAGE_AREA, photoArea, marginOf, photoBox, imagePosition, svgOfImage, CORNER_RADIUS, type PlanImage } from '../../video/image';
import { readImage, nextImageId } from './images';

type PlanImageRef = Extract<Card, { type: 'image' }>;
const POSITION_NAMES = { side: 'On the side', down: 'From below', center: 'Whole' } as const;
/** what the card phrase is in each frame */
const CAPTION_LABEL: Record<Frame, string> = { plain: 'Caption', top: 'Title', side: 'Title', browser: 'Address', phone: '', full: 'Caption' };

interface Props {
  card: PlanImageRef;
  images: Record<string, PlanImage>;
  onCard: (c: PlanImageRef) => void;
  onUse: (c: ScreenCall) => void;
}

export const ImageAdjust: React.FC<Props> = ({ card, images, onCard, onUse }) => {
  const [local, setLocal] = useState<PlanImageRef>(card);
  const [error, setError] = useState('');
  const dragState = useRef<{ px: number; py: number; x: number; y: number; scale: number } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  // what the plan says wins when it changes from outside (switching scene, undo)
  const [seen, setSeen] = useState(card);
  if (seen !== card) {
    setSeen(card);
    setLocal(card);
  }

  const ids = Object.keys(images);
  const current = images[local.file];
  const store = (next: PlanImageRef) => {
    setLocal(next);
    onCard(next);
  };
  const canDrag = (next: Partial<PlanImageRef>) => setLocal((l) => ({ ...l, ...next }));

  const send = async (f?: File) => {
    if (!f) return;
    setError('');
    try {
      const image = await readImage(f);
      const id = nextImageId(ids);
      onUse({ name: 'keep_image', id, image });
      store({ ...local, file: id, shape: 'contain' });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const frame = local.frame ?? 'plain';
  const phone = frame === 'phone';
  // whole photo: the preview follows the card format, which adjusts to the photo
  const FRAME = phone ? IMAGE_AREA.phone : photoArea(IMAGE_AREA[frame], current, local.shape);
  const slack = phone ? 0 : marginOf(current);
  const mini = svgOfImage(current, FRAME, local, phone ? 70 : CORNER_RADIUS[local.corner], '#00000014', slack);
  // zoom directly on the preview: mouse wheel, trackpad pinch and buttons
  const last = useRef(local);
  last.current = local;
  const toCard = useRef(onCard);
  toCard.current = onCard;
  const preview = useRef<HTMLDivElement>(null);
  const end = useRef<number>();
  const approach = (zoom: number) => {
    const next = { ...last.current, zoom: Math.min(400, Math.max(100, Math.round(zoom))) };
    last.current = next;
    setLocal(next);
    window.clearTimeout(end.current);
    end.current = window.setTimeout(() => toCard.current(last.current), 250);
  };
  const hasPhoto = Boolean(current);
  useEffect(() => {
    const el = preview.current;
    if (!el || !hasPhoto) return;
    const runs = (e: WheelEvent) => {
      e.preventDefault();
      approach(last.current.zoom * Math.exp(-e.deltaY / (e.ctrlKey ? 100 : 500)));
    };
    el.addEventListener('wheel', runs, { passive: false });
    return () => el.removeEventListener('wheel', runs);
  }, [hasPhoto]);
  useEffect(() => () => window.clearTimeout(end.current), []);
  const options = <T extends string>(label: string, list: readonly (readonly [T, string])[], value: T, pick: (v: T) => void, columns = list.length) => (
    <div className="create-segments" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>
      {list.map(([v, name]) => (
        <button type="button" key={v} aria-pressed={value === v} onClick={() => value !== v && pick(v)}>
          {name}
        </button>
      ))}
    </div>
  );

  const screenColor = (label: string, key: 'screen' | 'screenUntil', fallback: string) => (
    <input
      type="color"
      aria-label={label}
      value={local[key] ?? fallback}
      onChange={(e) => canDrag({ [key]: e.target.value })}
      onBlur={() => store(local)}
    />
  );
  // behind the photo, on the phone screen: the chosen background shows where the photo does not cover
  const screenBackground = phone ? (local.screenUntil ? `linear-gradient(to bottom, ${local.screen ?? '#000000'}, ${local.screenUntil})` : local.screen ?? '#000000') : undefined;

  return (
    <div className="create-image">
      <span className="create-tag">Image</span>
      <div className="create-images" role="group" aria-label="Video images">
        {ids.map((id) => (
          <span key={id} className="create-image-item">
            <button type="button" aria-pressed={local.file === id} aria-label={`Use ${images[id].name}`} onClick={() => local.file !== id && store({ ...local, file: id, shape: 'contain' })}>
              <img src={images[id].url} alt="" />
            </button>
            <button type="button" className="create-image-remove" aria-label={`Remove ${images[id].name}`} onClick={() => onUse({ name: 'remove_image', id })}>
              <X size={12} />
            </button>
          </span>
        ))}
        <button type="button" className="create-image-new" onClick={() => file.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" /> Send
        </button>
        <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Send image" onChange={(e) => void send(e.target.files?.[0]).then(() => (e.target.value = ''))} />
      </div>
      {error && <p className="create-error" role="alert">{error}</p>}
      {!current && <p className="create-sub">Pick or send an image. Without one, the card shows an empty frame.</p>}

      {phone && (
        <>
          <span className="create-tag">Phone position</span>
          {options('Phone position', PHONE_POSITIONS.map((p) => [p, POSITION_NAMES[p]] as const), local.position ?? 'side', (position) => store({ ...local, position }), 3)}
          <span className="create-tag">Screen background</span>
          {options('Screen background', [['flat', 'Flat'], ['degrade', 'Gradient']] as const, local.screenUntil ? 'degrade' : 'flat', (v) => store({ ...local, screenUntil: v === 'flat' ? undefined : local.screenUntil ?? '#27272a' }))}
          <div className="create-colors">
            {screenColor('Screen color', 'screen', '#000000')}
            {local.screenUntil && screenColor('Screen end color', 'screenUntil', '#27272a')}
          </div>
        </>
      )}
      {!phone && (
        <>
          <span className="create-tag">Style</span>
          {options('Style', [['solid', 'Solid white'], ['glass', 'Frosted glass']] as const, local.style ?? 'solid', (style) => store({ ...local, style }))}
        </>
      )}
      <span className="create-tag">Entrance</span>
      {options('Entrance', [['slide_up', 'Rises'], ['slide', 'Slides'], ['grow', 'Grows']] as const, local.entrance ?? 'slide_up', (entrance) => store({ ...local, entrance }))}
      {options('Pace', [['fast', 'Fast'], ['normal', 'Normal'], ['slow', 'Slow']] as const, local.pace ?? 'normal', (pace) => store({ ...local, pace }))}

      <div className="create-image-frame">
      <div
        ref={preview}
        className="create-image-preview"
        role="img"
        aria-label="Drag to position the image"
        style={{ aspectRatio: `${FRAME.w} / ${FRAME.h}`, cursor: current ? 'grab' : 'default', ...(screenBackground && { background: screenBackground }), ...(phone && { width: `${Math.round((340 * FRAME.w) / FRAME.h)}px`, margin: '0 auto' }) }}
        onPointerDown={(e) => {
          if (!current) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          dragState.current = { px: e.clientX, py: e.clientY, x: local.x, y: local.y, scale: e.currentTarget.clientWidth / FRAME.w };
        }}
        onPointerMove={(e) => {
          const a = dragState.current;
          if (!a || !current) return;
          const box = photoBox(FRAME, local.shape, slack);
          const p = imagePosition(current, box, local);
          const [leftoverX, leftoverY] = [p.dw - box.w, p.dh - box.h];
          const move = (start: number, delta: number, leftover: number) => (leftover > 0 ? Math.min(100, Math.max(0, start - ((delta / a.scale) / leftover) * 100)) : start);
          canDrag({ x: move(a.x, e.clientX - a.px, leftoverX), y: move(a.y, e.clientY - a.py, leftoverY) });
        }}
        onPointerUp={() => {
          if (!dragState.current) return;
          dragState.current = null;
          store(local);
        }}
      >
        <img src={`data:image/svg+xml,${encodeURIComponent(mini)}`} alt="" draggable={false} />
      </div>
      {current && (
        <div className="create-image-zoom" role="group" aria-label="Image zoom">
          <button type="button" aria-label="Zoom out" disabled={local.zoom <= 100} onClick={() => approach(local.zoom - 25)}>
            <Minus size={14} aria-hidden="true" />
          </button>
          <output>{Math.round(local.zoom)}%</output>
          <button type="button" aria-label="Zoom in" disabled={local.zoom >= 400} onClick={() => approach(local.zoom + 25)}>
            <Plus size={14} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Reset image" onClick={() => store({ ...local, zoom: 100, x: 50, y: 50 })}>
            <RotateCcw size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      </div>

      {options('Crop', [['cover', 'Fill'], ['contain', 'Fit']] as const, local.shape, (shape) => store({ ...local, shape }))}
      {!phone && <span className="create-tag">Corners</span>}
      {!phone && options('Corners', [['square', 'Square'], ['soft', 'Soft'], ['round', 'Round']] as const, local.corner, (corner) => store({ ...local, corner }))}
      {!phone && (
      <label className="create-row">
        <span>{CAPTION_LABEL[frame]}</span>
        <input
          defaultValue={local.caption ?? ''}
          key={local.caption ?? ''}
          maxLength={80}
          onBlur={(e) => {
            const caption = e.target.value.trim();
            if (caption !== (local.caption ?? '')) store({ ...local, ...(caption ? { caption } : { caption: undefined }) });
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </label>
      )}
      {(frame === 'top' || frame === 'side') && (
        <label className="create-row">
          <span>Description</span>
          <input
            defaultValue={local.description ?? ''}
            key={`d${local.description ?? ''}`}
            maxLength={120}
            onBlur={(e) => {
              const description = e.target.value.trim();
              if (description !== (local.description ?? '')) store({ ...local, description: description || undefined });
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
      )}
    </div>
  );
};
