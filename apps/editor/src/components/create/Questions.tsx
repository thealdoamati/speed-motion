/** One thing at a time: check the brand, then each question, with the AI field attached to the card. */
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Pencil } from 'lucide-react';
import { FontField } from './FontField';
import { findGoogleFont } from '../../services/fontsService';
import { USAGES, type Understanding, type Logo, type Question, type Answers } from '../../ai/agent';
import { COLORS } from '../../ai/interpret';
import { BRAND_COLORS, type BrandColor } from '@speed-motion/ai';
import { Composer } from './Composer';

const COLOR_NAMES: Record<BrandColor, string> = { primary: 'Primary', highlight: 'Highlight', background: 'Background' };
const USAGE_NAMES: Record<Logo['usage'], string> = { light: 'Light background', dark: 'Dark background', symbol: 'Symbol' };
const without = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Reads a spoken or typed answer: marks the options and colors mentioned. */
export function readResponse(text: string, e: Understanding, answers: Answers): { e: Understanding; answers: Answers; understood: string[] } {
  const said = without(text);
  const freshList = { ...answers };
  const understood: string[] = [];
  for (const p of e.questions) {
    const found = p.options.find((o) => !o.name.startsWith('Not sure') && new RegExp(`\\b${without(o.name)}\\b`).test(said));
    if (found) {
      freshList[p.id] = found.id;
      understood.push(found.name);
    }
  }
  const color = Object.keys(COLORS).find((c) => new RegExp(`\\b${c.replace(/o$/, '[oa]')}\\b`).test(said));
  if (color) understood.push(`color ${color}`);
  return { e: color ? { ...e, colors: { ...e.colors, highlight: COLORS[color] } } : e, answers: freshList, understood };
}

/** Sample of how each mood distributes light and dark. */
const Sample: React.FC<{ id: string; colors: Understanding['colors'] }> = ({ id, colors }) => {
  const light = `linear-gradient(135deg, ${colors.background}, color-mix(in srgb, ${colors.highlight} 22%, ${colors.background}))`;
  const dark = `linear-gradient(135deg, ${colors.primary}, color-mix(in srgb, ${colors.highlight} 35%, ${colors.primary}))`;
  const strips = id === 'light' ? [light, light, light, dark] : id === 'dark' ? [dark, dark, light, dark] : [light, dark, light, dark];
  return (
    <span className="create-sample" aria-hidden="true">
      {strips.map((t, i) => (
        <i key={i} style={{ background: t }} />
      ))}
    </span>
  );
};

/** The video font, styled like the other brand data: typing another name checks Google Fonts. */
const FontDatum: React.FC<{ current: string; onFound: (font: string) => void }> = ({ current, onFound }) => {
  const [text, setText] = useState(current);
  const [state, setStatus] = useState<'' | 'buscando' | 'nao-achei'>('');
  useEffect(() => setText(current), [current]);
  const confirm = async () => {
    const name = text.trim();
    if (!name || name === current || state === 'buscando') return setText(current);
    setStatus('buscando');
    const found = await findGoogleFont(name);
    if (!found) return setStatus('nao-achei');
    setStatus('');
    onFound(found);
  };
  return (
    <label className="create-fact">
      <span>Font</span>
      <span className="create-fact-field">
        <input
          value={text}
          size={Math.max(6, text.length)}
          aria-label="Video font"
          onChange={(ev) => {
            setText(ev.target.value);
            setStatus('');
          }}
          onBlur={() => void confirm()}
          onKeyDown={(ev) => ev.key === 'Enter' && ev.currentTarget.blur()}
        />
        <Pencil size={12} />
      </span>
      {state === 'buscando' && <small role="status">Searching Google Fonts…</small>}
      {state === 'nao-achei' && <small role="alert" className="create-fact-error">Not found on Google Fonts.</small>}
    </label>
  );
};

interface Props {
  e: Understanding;
  answers: Answers;
  onChange: (e: Understanding, answers: Answers) => void;
  onContinue: () => void;
  /** why the script did not come out (no key, no credit...) */
  notification?: string;
}

export const Questions: React.FC<Props> = ({ e, answers, onChange, onContinue, notification }) => {
  const [step, setStep] = useState(0);
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState('');
  const [free, setIsFree] = useState('');
  // "Not sure" has the same value as the suggestion: keep which button was clicked
  const [clicked, setClicked] = useState<Record<string, string>>({});
  // step 0 checks the brand; 1..n are the questions; then ready (the font stays on the brand screen)
  const steps = e.questions.filter((q) => !q.outside);
  const total = steps.length;
  const p: Question | undefined = steps[step - 1];
  const font = answers.font ?? e.questions.find((q) => q.id === 'font')?.suggested ?? '';
  const ready = step > total;

  const nameOf = (q: Question) => clicked[q.id] ?? q.options.find((o) => o.id === (answers[q.id] ?? q.suggested))?.name;
  const ir = (n: number) => {
    setFeedback('');
    setStep(n);
  };
  const pick = (q: Question, id: string, name: string) => {
    setClicked((c) => ({ ...c, [q.id]: name }));
    onChange(e, { ...answers, [q.id]: id });
    ir(step + 1);
  };
  const respond = () => {
    const r = readResponse(text, e, answers);
    setText('');
    if (!r.understood.length) return setFeedback('I did not catch that. You can mention a mood, a pace, an audience, a font or a color.');
    setClicked({});
    onChange(r.e, r.answers);
    setFeedback(`Noted: ${r.understood.join(', ')}.`);
    // a color alone answers no question: stay where you are
    if (e.questions.every((q) => r.answers[q.id] === answers[q.id])) return;
    const missing = steps.findIndex((q) => !r.answers[q.id]);
    setStep(missing < 0 ? total + 1 : missing + 1);
  };

  const edit = (field: 'brand' | 'address' | 'call', label: string) => (
    <label className="create-fact">
      <span>{label}</span>
      <span className="create-fact-field">
        <input value={e[field]} size={Math.max(6, e[field].length)} onChange={(ev) => onChange({ ...e, [field]: ev.target.value }, answers)} />
        <Pencil size={12} />
      </span>
    </label>
  );
  const useAs = (name: string, usage: Logo['usage']) =>
    onChange({ ...e, attachments: { ...e.attachments, logos: e.attachments.logos!.map((l) => (l.name === name ? { ...l, usage } : l)) } }, answers);

  if (ready)
    return (
      <div className="create-center create-start">
        <div className="create-aura" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <div className="create-width create-final create-appear" key="ready">
          <h2 className="create-title">
            I have what <span className="create-ai-highlight">I need</span>.
          </h2>
          <ul className="create-summary" aria-label="What we agreed">
            {[...steps.map(nameOf), font].filter(Boolean).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          {notification && <p className="create-error" role="alert">{notification}</p>}
          <button type="button" className="create-button create-button-strong" onClick={onContinue} autoFocus>
            Write the script
          </button>
          <button type="button" className="create-skip" onClick={() => ir(0)}>
            Change answers
          </button>
        </div>
      </div>
    );

  return (
    <div className="create-center">
      <div className="create-width create-column">
        <div className="create-sheet-ai create-glow">
          <div className="create-sheet-body create-appear" key={step}>
            <header>
              {step > 0 && (
                <button type="button" className="create-icon" onClick={() => ir(step - 1)} aria-label="Back">
                  <ArrowLeft size={16} />
                </button>
              )}
              <h2>{p ? p.title : 'Is the brand right?'}</h2>
              <span className="create-progress" aria-label={`Step ${step + 1} of ${total + 1}`}>
                {Array.from({ length: total + 1 }, (_, n) => (
                  <i key={n} data-active={n === step} />
                ))}
              </span>
            </header>

            {p ? (
              <>
              <div className={p.id === 'style' ? 'create-options create-options-visual' : 'create-options'} role="group" aria-label={p.title}>
                {p.options.map((o, n) => (
                  <button type="button" key={o.name} className="create-option" aria-pressed={nameOf(p) === o.name} onClick={() => pick(p, o.id, o.name)}>
                    {p.id === 'style' ? <Sample id={o.id} colors={e.colors} /> : <span className="create-key mono">{n + 1}</span>}
                    <span className="create-option-text">
                      <strong>{o.name}</strong>
                      {o.description && <span>{o.description}</span>}
                    </span>
                    {o.id === p.suggested && !o.name.startsWith('Not sure') && <em>Suggested</em>}
                  </button>
                ))}
              </div>
              {p.id === 'font' && <FontField onFound={(f) => pick(p, f, f)} />}
              {p.free && (
                <input
                  className="create-free"
                  value={free}
                  maxLength={60}
                  placeholder="Or write here, in a few words"
                  aria-label="Write the answer"
                  onChange={(ev) => setIsFree(ev.target.value)}
                  onKeyDown={(ev) => {
                    if (ev.key !== 'Enter' || !free.trim()) return;
                    pick(p, free.trim(), free.trim());
                    setIsFree('');
                  }}
                />
              )}
              </>
            ) : (
              <div className="create-brand-check">
                {e.notification && <p className="create-error" role="status">{e.notification} I only used what you wrote.</p>}
                {e.warnings?.map((n) => <p className="create-note" role="status" key={n}>{n}</p>)}
                <div className="create-facts">
                  {edit('brand', 'Brand')}
                  {edit('address', 'Site')}
                  {edit('call', 'Final button')}
                  <FontDatum current={font} onFound={(f) => onChange(e, { ...answers, font: f })} />
                </div>
                <div className="create-colors">
                  {BRAND_COLORS.map((target) => (
                    <label key={target} className="create-color">
                      <i style={{ background: e.colors[target] }} />
                      <input type="color" value={e.colors[target]} onChange={(ev) => onChange({ ...e, colors: { ...e.colors, [target]: ev.target.value.toUpperCase() } }, answers)} aria-label={`Color ${COLOR_NAMES[target]}`} />
                      {COLOR_NAMES[target]}
                    </label>
                  ))}
                </div>
                {!!e.attachments.logos?.length && (
                  <ul className="create-logos">
                    {e.attachments.logos.map((l) => (
                      <li key={l.name}>
                        <img src={`data:image/svg+xml,${encodeURIComponent(l.svg)}`} alt={l.name} data-usage={l.usage} />
                        <select value={l.usage} onChange={(ev) => useAs(l.name, ev.target.value as Logo['usage'])} aria-label={`Where to use ${l.name}`}>
                          {USAGES.map((u) => (
                            <option key={u} value={u}>
                              {USAGE_NAMES[u]}
                            </option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                )}
                {e.references.map((r) => (
                  <p className="create-note" key={r.origin}>
                    From the reference <strong>{r.origin}</strong>: {r.copy.toLowerCase()}.
                  </p>
                ))}
              </div>
            )}
          </div>

          {feedback && (
            <p className="create-note create-feedback" role="status">
              {feedback}
            </p>
          )}
          <p className="create-tip">{p ? 'Prefer to answer in your own words? Type or speak.' : 'Want to change something? Type or speak. Optional.'}</p>
          <Composer
            value={text}
            onValue={setText}
            onSend={respond}
            lines={1}
            label="Answer in your own words"
            placeholder={p ? 'E.g.: the audience is shop owners' : 'E.g.: make the color blue'}
          />
        </div>

        {!p && (
          <button type="button" className="create-button create-button-strong create-continue" onClick={() => ir(1)}>
            Looks right
          </button>
        )}
        <button type="button" className="create-skip" onClick={onContinue}>
          Go on with the suggestions
        </button>
      </div>
    </div>
  );
};
