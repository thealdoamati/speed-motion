/**
 * Manual adjustment. Shows only what exists in the open scene, with samples instead of explanations.
 * Each control uses the same tool the AI uses.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { CARD_ARRIVALS, ARRIVAL_NAMES, CARD_BACKGROUNDS, SIZES, type Target, type ToolCall, BACKGROUNDS, TRANSITIONS, PACES, TONES, TONE_NAMES, darkBackground, BLURS, ENTRANCES, CATALOG, CARD_NAMES, BACKGROUND_NAMES, ENTRANCE_NAMES, TRANSITION_NAMES } from '@speed-motion/ai';
import { buttonColors, wordsOf, type Brand } from '../../video/plan';
import { cardFields } from './labels';
import type { Video } from './video';
import { FontPickerField } from './FontPickerField';
import { Gallery } from './Gallery';
import { ImageAdjust } from './ImageAdjust';
import type { ScreenCall } from '../../ai/apply';

/** A scene color: applies shortly after the picker stops moving, no need to click outside. */
const Color: React.FC<{ name: string; where: string; value: string; onChange: (color: string) => void }> = ({ name, where, value, onChange }) => {
  const [chosen, setChosen] = useState(value);
  const wait = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => setChosen(value), [value]);
  useEffect(() => () => clearTimeout(wait.current), []);
  return (
    <label className="create-color-row">
      <i style={{ background: chosen }} />
      <span>
        {name}
        <small>{where}</small>
      </span>
      <input
        type="color"
        value={chosen.toLowerCase()}
        aria-label={`Color: ${name}`}
        onChange={(e) => {
          const color = e.target.value.toUpperCase();
          setChosen(color);
          clearTimeout(wait.current);
          wait.current = setTimeout(() => color !== value.toUpperCase() && onChange(color), 450);
        }}
      />
    </label>
  );
};

/** Background sample with this brand's colors. */
function sample(background: (typeof BACKGROUNDS)[number], { theme, dark, glow }: Brand) {
  if (background === 'flat') return theme.background;
  if (background === 'flat_highlight') return theme.softAccent;
  if (background === 'flat_support') return theme.softSuccess;
  if (background === 'flat_dark') return dark;
  if (background === 'dark') return `linear-gradient(135deg, ${dark}, ${theme.primary} 55%, ${dark})`;
  if (background === 'halo') return `radial-gradient(circle at 75% 20%, ${glow}, transparent 65%), ${theme.surface}`;
  if (background === 'diagonal') return `linear-gradient(115deg, ${theme.softSuccess} 20%, ${theme.surface} 50%, ${theme.softAccent} 80%)`;
  return `linear-gradient(135deg, ${theme.surface}, ${theme.background})`;
}

interface Props {
  video: Video;
  /** a partir de 0 */
  i: number;
  onUse: (c: ToolCall | ScreenCall) => void;
  /** the card is edited field by field, without its own tool */
  onCard: (card: ReturnType<ReturnType<typeof cardFields>[number]['swap']>) => void;
  onClose: () => void;
}

export const Inspector: React.FC<Props> = ({ video, i, onUse, onCard, onClose }) => {
  const scene = video.plan.scenes[i];
  const excerpt = video.scenes[i];
  const n = i + 1;
  const seconds = (excerpt.until - excerpt.from + 1) / video.project.fps;
  const { brand } = video.plan;
  const { theme } = brand;
  const dark = darkBackground(scene.background);
  const card = scene.template === 'phrase' ? scene.card : undefined;

  const color = (name: string, where: string, target: Target, value: string) => <Color key={`${target}-${name}`} name={name} where={where} value={value} onChange={(c) => onUse({ name: 'change_color', target, color: c })} />;
  const group = (title: string, content: React.ReactNode) => (
    <section className="create-section">
      <h3>{title}</h3>
      {content}
    </section>
  );
  const segments = <T extends string>(label: string, list: readonly T[], current: T, name: (v: T) => string, pick: (v: T) => void) => (
    <div className="create-segments" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${list.length}, 1fr)` }}>
      {list.map((v) => (
        <button type="button" key={v} aria-pressed={current === v} onClick={() => current !== v && pick(v)}>
          {name(v)}
        </button>
      ))}
    </div>
  );
  /** Buttons with the motion drawn inside. */
  const motions = <T extends string>(label: string, type: 'text' | 'swapping', list: readonly T[], current: T | undefined, name: (v: T) => string, pick: (v: T) => void) => (
    <div className="create-samples" role="group" aria-label={label}>
      {list.map((v) => (
        <button type="button" key={v} aria-pressed={current === v} onClick={() => current !== v && pick(v)}>
          <span className="create-demo" aria-hidden="true">
            <i className={`create-demo-${type}`} data-demo={v}>
              {type === 'text' && 'Abc'}
            </i>
          </span>
          {name(v)}
        </button>
      ))}
    </div>
  );
  const field = (label: string, value: string, save: (v: string) => void) => (
    <label className="create-row" key={`${n}-${label}-${value}`}>
      <span>{label}</span>
      <input defaultValue={value} onBlur={(e) => e.target.value !== value && save(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  );

  return (
    <aside className="create-inspector" aria-label="Adjust by hand">
      <header>
        <strong>
          Scene {n} · {excerpt.name}
        </strong>
        <button type="button" className="create-icon" onClick={onClose} aria-label="Close adjustments">
          <X size={16} />
        </button>
      </header>
      <div className="create-inspector-body">
        {scene.template === 'phrase' &&
          group(
            'Text',
            <>
              <textarea
                key={`${n}-${scene.text}`}
                defaultValue={scene.text}
                rows={2}
                aria-label="Text"
                onBlur={(e) => e.target.value.trim() !== scene.text && onUse({ name: 'change_text', scene: n, text: e.target.value.trim() })}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.shiftKey) return;
                  e.preventDefault();
                  e.currentTarget.blur();
                }}
              />
              <span className="create-tag">Click a word to highlight it</span>
              <div className="create-words" role="group" aria-label="Highlighted word">
                {wordsOf(scene.text).map((p, k) => (
                  <button type="button" key={`${k}-${p}`} aria-pressed={scene.highlight === p} onClick={() => onUse({ name: 'highlight_word', scene: n, word: scene.highlight === p ? '' : p })}>
                    {p}
                  </button>
                ))}
              </div>
              <span className="create-tag">Size</span>
              {segments('Text size', SIZES, scene.size ?? 'normal', (t) => ({ smaller: 'Smaller', normal: 'Normal', larger: 'Larger' })[t], (size) => onUse({ name: 'change_size', scene: n, size }))}
              <span className="create-tag">How the text appears</span>
              {motions('How the text appears', 'text', ENTRANCES, excerpt.entrance, (e) => ENTRANCE_NAMES[e], (entrance) => onUse({ name: 'change_animation', scene: n, entrance }))}
            </>,
          )}

        {scene.template === 'closing' && group('Closing line', field('Site or phrase', scene.address, (text) => onUse({ name: 'change_text', scene: n, text })))}

        {scene.template === 'phrase' &&
          group(
            card ? `Card: ${CARD_NAMES[card.type].toLowerCase()}` : 'Card',
            <>
              <div className="create-row">
                <span>Template</span>
                <Gallery
                  plan={video.plan}
                  background={scene.background}
                  current={card?.type}
                  frame={card?.type === 'image' ? card.frame : undefined}
                  onPick={(type, frame) => {
                    if (!type) return onUse({ name: 'remove_card', scene: n });
                    // swapping only the frame of an image card keeps the photo and adjustments
                    if (type === 'image' && card?.type === 'image') return onCard({ ...card, frame });
                    const [firstOne] = Object.entries(video.plan.images ?? {});
                    const content = type === 'image' ? { ...CATALOG.image.example, file: firstOne?.[0] ?? 'i1', frame } : CATALOG[type].example;
                    onUse({ name: 'set_card', scene: n, type, content: JSON.stringify(content) });
                  }}
                />
              </div>
              {card && card.type !== 'button' && card.type !== 'names' && (
                <>
                  <span className="create-tag">Card background</span>
                  {segments('Card background', CARD_BACKGROUNDS, scene.noBackground ? 'without' : 'with', (f) => ({ with: 'With background', without: 'Floating' })[f], (background) => onUse({ name: 'change_card_background', scene: n, background }))}
                </>
              )}
              {excerpt.arrival && (
                <>
                  <span className="create-tag">How the card arrives</span>
                  {segments('How the card arrives', CARD_ARRIVALS, excerpt.arrival, (c) => ARRIVAL_NAMES[c], (arrival) => onUse({ name: 'change_card_arrival', scene: n, arrival }))}
                </>
              )}
              {card?.type === 'image' && <ImageAdjust card={card} images={video.plan.images ?? {}} onCard={onCard} onUse={onUse} />}
              {card && card.type !== 'image' && cardFields(card).map((c) => field(c.label, c.value, (v) => onCard(c.swap(v))))}
              {card?.type === 'testimonial' && Object.keys(video.plan.images ?? {}).length > 0 && (
                <>
                  <span className="create-tag">Testimonial photo or logo</span>
                  {segments('Testimonial photo', ['', ...Object.keys(video.plan.images ?? {})], card.photo ?? '', (id) => (id ? id.replace('i', 'Image ') : 'Initials'), (photo) => onCard({ ...card, photo: photo || undefined }))}
                </>
              )}
              {card && (
                <button type="button" className="create-skip" onClick={() => onUse({ name: 'remove_card', scene: n })}>
                  Remove the card
                </button>
              )}
            </>,
          )}

        {group(
          'Background',
          <div className="create-samples create-samples-background" role="group" aria-label="Background">
            {BACKGROUNDS.map((f) => (
              <button type="button" key={f} aria-pressed={scene.background === f} onClick={() => scene.background !== f && onUse({ name: 'change_background', scene: n, background: f })}>
                <span className="create-demo" style={{ background: sample(f, brand) }} aria-hidden="true" />
                {BACKGROUND_NAMES[f]}
              </button>
            ))}
          </div>,
        )}

        {group(
          'Colors',
          <>
            {scene.template === 'phrase' && (dark ? color('Text', 'In every dark scene', 'text_on_dark', brand.lightOnDark) : color('Text', 'In light scenes and cards', 'text', theme.text))}
            {scene.template === 'phrase' && (dark ? color('Highlighted word', 'In every dark scene', 'highlight_on_dark', brand.glow) : color('Highlight', 'Marked word, icons and charts', 'highlight', theme.accent))}
            {dark ? color('Background', 'In every dark scene', 'dark_background', brand.dark) : scene.background !== 'flat_highlight' && scene.background !== 'flat_support' && color('Background', 'In every light scene', 'background', theme.background)}
            {card?.type === 'button' && color('Button', dark ? 'A color too dark here turns light' : 'Main brand color', 'primary', buttonColors(brand, dark).primary)}
            {card && card.type !== 'button' && dark && color('Card icons', 'In the whole video', 'highlight', theme.accent)}
            {scene.template !== 'phrase' && <p className="create-note">The logo keeps the colors of the file.</p>}
          </>,
        )}

        {group(
          'Time',
          <>
            <div className="create-duration">
              <span>On screen</span>
              <button type="button" className="create-icon" aria-label="Less time" onClick={() => onUse({ name: 'change_duration', scene: n, seconds: Math.round((seconds - 0.3) * 10) / 10 })}>
                <Minus size={15} />
              </button>
              <span className="mono">{seconds.toFixed(1)} s</span>
              <button type="button" className="create-icon" aria-label="More time" onClick={() => onUse({ name: 'change_duration', scene: n, seconds: Math.round((seconds + 0.3) * 10) / 10 })}>
                <Plus size={15} />
              </button>
            </div>
            {i < video.scenes.length - 1 && (
              <>
                <span className="create-tag">How it moves to the next scene</span>
                {motions('How it moves to the next scene', 'swapping', TRANSITIONS, excerpt.transition, (p) => TRANSITION_NAMES[p], (transition) => onUse({ name: 'change_transition', scene: n, transition }))}
              </>
            )}
          </>,
        )}

        {group(
          'Whole video',
          <>
            <span className="create-tag">Font</span>
            <FontPickerField current={theme.title} onPick={(font) => onUse({ name: 'change_font', font })} />
            <span className="create-tag">Pace</span>
            {segments('Pace', PACES, video.plan.pace, (r) => ({ calm: 'Calm', medium: 'Medium', fast: 'Fast' })[r], (pace) => onUse({ name: 'change_pace', pace }))}
            <span className="create-tag">Motion tone</span>
            {segments('Motion tone', TONES, video.plan.tone ?? 'balanced', (t) => TONE_NAMES[t], (tone) => onUse({ name: 'change_tone', tone }))}
            <span className="create-tag">Motion blur</span>
            {segments('Motion blur', BLURS, video.plan.blur ?? 'normal', (b) => ({ low: 'Little', normal: 'Normal', high: 'A lot' })[b], (level) => onUse({ name: 'change_motion_blur', level }))}
          </>,
        )}

        {video.scenes.length > 1 && (
          <button type="button" className="create-button create-remove" onClick={() => onUse({ name: 'remove_scene', scene: n })}>
            <Trash2 size={14} /> Remove this scene
          </button>
        )}
      </div>
    </aside>
  );
};
