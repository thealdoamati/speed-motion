/** Pick a card seeing each one: thumbnail grid, search, groups and the hovered card animating. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, ChevronDown, Search } from 'lucide-react';
import { CARDS, CARD_GROUPS, CARD_GROUP, CARD_NAMES, CATALOG, type Frame, type CardKind } from '@speed-motion/ai';
import type { Scene, Plan } from '../../video/plan';
import { cardSample, thumbnail, prepare, play } from './samples';

/** A gallery entry: a card, or a frame of the image card (each is its own "template"). */
interface Entrance {
  key: string;
  type: CardKind;
  name: string;
  /** what changes in the card when picked */
  choice?: { frame: Frame };
  /** what changes in the sample card (the phone shows whole, to fit the crop) */
  sample?: object;
}

const IMAGE_TEMPLATES: { frame: Frame; name: string; sample?: object; use: string }[] = [
  { frame: 'plain', name: 'Image', use: 'a picture in a card, with a caption below', sample: { description: undefined } },
  { frame: 'top', name: 'Title and description', use: 'the picture at the top of the card, with title and description below' },
  { frame: 'side', name: 'Side by side', use: 'the picture on one side and the title and description on the other, in a low wide card' },
  { frame: 'browser', name: 'Browser window', use: 'a site screenshot inside a window, with the address', sample: { caption: 'yoursite.com', description: undefined } },
  { frame: 'phone', name: 'Phone', use: 'an app screenshot inside an iPhone Pro Max', sample: { position: 'side', caption: undefined, description: undefined } },
  { frame: 'full', name: 'Full screen with caption', use: 'the large picture, with the caption in a pill on top', sample: { caption: 'Caption over the picture', description: undefined } },
];

/** Gallery cards, with the image one expanded into one template per frame. */
const ENTRANCES: Entrance[] = CARDS.flatMap((type): Entrance[] =>
  type === 'image'
    ? IMAGE_TEMPLATES.map((m) => ({ key: `imagem:${m.frame}`, type, name: m.name, choice: { frame: m.frame }, sample: { frame: m.frame, ...m.sample } }))
    : [{ key: type, type, name: CARD_NAMES[type] }],
);

interface Props {
  plan: Plan;
  background: Scene['background'];
  current?: CardKind;
  /** the image card frame in use */
  frame?: Frame;
  /** `null` = no card; `frame` only comes on the image card */
  onPick: (type: CardKind | null, frame?: Frame) => void;
}

const withoutAccents = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const Gallery: React.FC<Props> = ({ plan, background, current, frame = 'plain', onPick }) => {
  const [opened, setOpened] = useState(false);
  const [grupo, setGrupo] = useState<string>('All');
  const [search, setQuery] = useState('');
  const [view, setView] = useState<Entrance | null>(null);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [place, setPlace] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);

  const list = useMemo(
    () => ENTRANCES.filter((e) => (grupo === 'All' || CARD_GROUP[e.type] === grupo) && withoutAccents(e.name).includes(withoutAccents(search))),
    [grupo, search],
  );
  const active = (e: Entrance) => current === e.type && (!e.choice || e.choice.frame === frame);
  const currentEntrance = ENTRANCES.find(active);

  const open = () => {
    const r = button.current!.getBoundingClientRect();
    const height = Math.min(560, window.innerHeight - 24);
    // beside the inspector, so the video stays in view; without room, in the middle of the window
    const leftover = r.left - 24;
    const width = leftover >= 560 ? Math.min(920, leftover) : Math.min(560, window.innerWidth - 24);
    setPlace({ width, height, left: leftover >= 560 ? leftover - width + 12 : (window.innerWidth - width) / 2, top: Math.max(12, Math.min(r.top - 40, window.innerHeight - height - 12)) });
    setView(currentEntrance ?? null);
    setOpened(true);
  };
  const close = () => {
    setOpened(false);
    button.current?.focus();
  };

  // thumbnails render one at a time without freezing the screen; finished ones show instantly
  useEffect(() => {
    if (!opened) return;
    let vale = true;
    const queue = [...ENTRANCES];
    const step = async () => {
      if (!vale) return;
      const batch: Record<string, string> = {};
      for (const e of queue.splice(0, 2)) batch[e.key] = await thumbnail(plan, e.type, background, e.sample);
      if (!vale) return;
      setPhotos((before) => ({ ...before, ...batch }));
      if (queue.length) setTimeout(() => void step(), 0);
    };
    void step();
    return () => {
      vale = false;
    };
  }, [opened, plan, background]);

  // the hovered (or focused) card plays in a loop
  useEffect(() => {
    if (!opened || !view || !screen.current) return;
    const sample = cardSample(plan, view.type, background, view.sample);
    if (!sample) return;
    let halt = () => {};
    let vale = true;
    void prepare(sample).then((ready) => {
      if (vale && screen.current) halt = play(screen.current, ready);
    });
    return () => {
      vale = false;
      halt();
    };
  }, [opened, view, plan, background]);

  useEffect(() => {
    if (!opened) return;
    const outside = (e: PointerEvent) => !panel.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && setOpened(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', onKey);
    };
  }, [opened]);

  const pick = (e: Entrance | null) => {
    setOpened(false);
    if (!e) return current && onPick(null);
    if (!active(e)) onPick(e.type, e.choice?.frame);
  };

  return (
    <>
      <button ref={button} type="button" className="create-gallery-button" aria-haspopup="dialog" aria-expanded={opened} onClick={() => (opened ? close() : open())}>
        <span>{currentEntrance?.name ?? (current ? CARD_NAMES[current] : 'No card')}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {opened &&
        place &&
        createPortal(
          <div ref={panel} className="create-gallery" role="dialog" aria-label="Pick the card" style={place}>
            <div className="create-gallery-list">
              <label className="create-gallery-search">
                <Search size={15} aria-hidden="true" />
                <input value={search} onChange={(e) => setQuery(e.target.value)} placeholder="Search card" aria-label="Search card" autoFocus />
              </label>
              <div className="create-gallery-groups" role="group" aria-label="Groups">
                {['All', ...CARD_GROUPS].map((g) => (
                  <button type="button" key={g} aria-pressed={grupo === g} onClick={() => setGrupo(g)}>
                    {g}
                  </button>
                ))}
              </div>
              <div className="create-gallery-grid">
                {!search && grupo === 'All' && (
                  <button type="button" className="create-gallery-card" data-none aria-pressed={!current} onClick={() => pick(null)} onMouseEnter={() => setView(null)} onFocus={() => setView(null)}>
                    <span className="create-gallery-none">
                      <Ban size={20} aria-hidden="true" />
                    </span>
                    <b>No card</b>
                  </button>
                )}
                {list.map((e) => (
                  <button type="button" key={e.key} className="create-gallery-card" aria-pressed={active(e)} onClick={() => pick(e)} onMouseEnter={() => setView(e)} onFocus={() => setView(e)}>
                    {photos[e.key] ? <img src={photos[e.key]} alt="" draggable={false} /> : <i className="create-bone" aria-hidden="true" />}
                    <b>{e.name}</b>
                  </button>
                ))}
                {!list.length && <p className="create-gallery-empty">No card with that name.</p>}
              </div>
            </div>
            <aside className="create-gallery-view" aria-live="polite">
              {view ? (
                <>
                  <canvas ref={screen} width={720} height={420} aria-label={`Preview: ${view.name}`} />
                  <strong>{view.name}</strong>
                  <p>{view.choice ? IMAGE_TEMPLATES.find((m) => m.frame === view.choice!.frame)?.use : CATALOG[view.type].use}</p>
                </>
              ) : (
                <p>Hover a card to see it animate.</p>
              )}
            </aside>
          </div>,
          document.querySelector('.create') ?? document.body,
        )}
    </>
  );
};
