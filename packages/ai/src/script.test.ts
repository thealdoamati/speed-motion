import { describe, expect, it } from 'vitest';
import { CATALOG, SKELETONS, MAX_IMAGE_CARDS, SCRIPT_TOOL, SCRIPT_PROMPT, VIDEO_KINDS, chooseKind, readScriptRequest, readScript, scriptMessage, phraseBeats, type ScriptRequest } from './index';

const scene = (extra: object = {}) => ({ text: 'Where did the money go?', highlight: 'money', card: 'none', content: '', ...extra });
const answer = (type: (typeof VIDEO_KINDS)[number], extra: (i: number) => object = () => ({})) => ({ name: 'Video', missing: [], scenes: phraseBeats(type).map((_, i) => scene(extra(i))) });

describe('skeletons', () => {
  it.each(VIDEO_KINDS)('%s: has logo, closing and call button, and only suggests catalog cards', (type) => {
    const m = SKELETONS[type];
    expect(m.at(-1)?.template).toBe('closing');
    expect(m.filter((x) => x.template === 'logo').length).toBeLessThanOrEqual(1);
    expect(m.filter((x) => x.card === 'button')).toHaveLength(1);
    for (const x of m) for (const s of x.suggestions ?? []) expect(Object.keys(CATALOG)).toContain(s);
    expect(m[0].template).toBe('phrase');
  });

  it('the kind comes from the request, and without a sign it is launch', () => {
    expect(chooseKind('Announce the new automatic billing feature')).toBe('news');
    expect(chooseKind('Present the company in 30 seconds')).toBe('company');
    expect(chooseKind('Launch video for the finance app')).toBe('launch');
    expect(chooseKind('anything at all')).toBe('launch');
  });
});

describe('readScript', () => {
  it('accepts one scene per beat, in order', () => {
    const r = readScript(answer('launch'), 'launch');
    expect(r.ok && r.scenes).toHaveLength(phraseBeats('launch').length);
    expect(r.ok && r.scenes[0]).toEqual({ text: 'Where did the money go?', highlight: 'money' });
  });

  it('one scene too many or too few comes back as an error', () => {
    const r = readScript({ ...answer('launch'), scenes: [scene()] }, 'launch');
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.errors[0]).toMatch(/exactly 9 scenes/);
  });

  it('long, three line or empty text comes back as an error; a highlight not in the text is dropped', () => {
    const long = readScript(answer('launch', (i) => (i === 1 ? { text: 'one two three four five six seven eight nine ten eleven twelve thirteen' } : {})), 'launch');
    expect(!long.ok && long.errors[0]).toMatch(/Scene 2 \(Problem\).*too long/);
    expect(readScript(answer('launch', () => ({ text: 'a\nb\nc' })), 'launch')).toMatchObject({ ok: false });
    expect(readScript(answer('launch', () => ({ text: '  ' })), 'launch')).toMatchObject({ ok: false });
    const r = readScript(answer('launch', (i) => (i === 0 ? { highlight: 'spreadsheet' } : {})), 'launch');
    expect(r.ok && r.scenes[0].highlight).toBeUndefined();
    expect(r.ok && r.discarded[0]).toMatch(/highlight/);
  });

  it('card only where the beat accepts it and only with valid content; the rest is dropped without breaking the script', () => {
    const r = readScript(
      answer('launch', (i) => {
        if (i === 0) return { card: 'metric', content: JSON.stringify(CATALOG.metric.example) }; // the opening takes none
        if (i === 1) return { card: 'notification', content: JSON.stringify(CATALOG.notification.example) };
        if (i === 2) return { card: 'steps', content: '{"items":[]}' }; // invalid
        return {};
      }),
      'launch',
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.scenes[0].card).toBeUndefined();
    expect(r.scenes[1].card?.type).toBe('notification');
    expect(r.scenes[2].card).toBeUndefined();
    expect(r.discarded).toHaveLength(2);
  });

  it('what is left of "missing" is short and limited to three; the call button never comes from the AI', () => {
    const r = readScript({ ...answer('launch', (i) => (phraseBeats('launch')[i].name === 'Call to action' ? { card: 'button', content: '{"label":"X"}' } : {})), missing: ['a'.repeat(300), 'b', 'c', 'd'] }, 'launch');
    expect(r.ok && r.missing).toHaveLength(3);
    expect(r.ok && r.missing[0]).toHaveLength(140);
    expect(r.ok && r.scenes[phraseBeats('launch').findIndex((m) => m.name === 'Call to action')].card).toBeUndefined();
  });
});

describe('what goes to the model', () => {
  const request: ScriptRequest = { type: 'launch', duration: 30, variant: 0, facts: [], summary: 'Finance app for small businesses', brand: 'Lumo', call: 'Try it free', answers: [{ question: 'Who is it for?', answer: 'Business owner' }], references: [], images: [] };

  it('is short: the structure, only suitable cards and no background or transition instruction', () => {
    const text = scriptMessage(request)[0].content;
    expect(text).toContain('1. Opening');
    expect(text).toContain(`${phraseBeats('launch').length}. Call to action`);
    expect(text).not.toContain('Closing:');
    expect(text).toContain('- metric (');
    expect(text).not.toContain('- heat (');
    expect(text.length + SCRIPT_PROMPT.length).toBeLessThan(14000);
    expect(SCRIPT_PROMPT).toContain('never an order');
    expect(SCRIPT_PROMPT).not.toMatch(/different backgrounds?|transition/i);
  });

  it('the tool is single and accepts every card the AI can use (image stays out)', () => {
    const scenes = SCRIPT_TOOL.input_schema.properties.scenes as unknown as { items: { properties: { card: { enum: string[] } } } };
    const card = scenes.items.properties.card.enum;
    expect(card).toEqual(['none', ...Object.keys(CATALOG).filter((t) => t !== 'image')]);
  });

  it('the route body comes from outside: unknown fields vanish and size is limited', () => {
    const p = readScriptRequest({ type: 'qualquer', summary: 'x'.repeat(5000), brand: 'M', secret: 'y', answers: Array.from({ length: 20 }, () => ({ question: 'p', answer: 'r', extra: 1 })), references: ['a', 'b', 'c', 'd'] });
    expect(p.type).toBe('launch');
    expect(p.summary).toHaveLength(600);
    expect(p.answers).toHaveLength(6);
    expect(p.references).toHaveLength(3);
    expect(p).not.toHaveProperty('secret');
    expect(() => readScriptRequest({ summary: '  ' })).toThrow();
  });
});

describe('photos in the script', () => {
  const beats = phraseBeats('launch');
  const accept = beats.flatMap((m, i) => (m.card === 'maybe' ? [i] : []));
  const withIt = (by: Record<number, string>) => readScript(answer('launch', (i) => (by[i] ? { photo: by[i] } : {})), 'launch', 30, 0, ['i1', 'i2', 'i3', 'i4']);

  it('the AI marks an existing photo on a scene that accepts a card', () => {
    const r = withIt({ [accept[0]]: 'i1', [accept[1]]: 'i2' });
    expect(r.ok && r.scenes[accept[0]].photo).toBe('i1');
    expect(r.ok && r.scenes[accept[1]].photo).toBe('i2');
    expect(r.ok && r.scenes.filter((c) => c.photo)).toHaveLength(2);
  });

  it('drops a photo that does not exist, is repeated, on a scene without card or beyond the limit of 3', () => {
    const withoutCard = beats.findIndex((m) => m.card !== 'maybe');
    expect(withoutCard).toBeGreaterThanOrEqual(0);
    const r = withIt({ [accept[0]]: 'i9', [accept[1]]: 'i1', [accept[2]]: 'i1', [withoutCard]: 'i2' });
    expect(r.ok && r.scenes.map((c) => c.photo).filter(Boolean)).toEqual(['i1']);
    const many = withIt(Object.fromEntries(accept.slice(0, 4).map((n, k) => [n, `i${k + 1}`])));
    expect(many.ok && many.scenes.filter((c) => c.photo)).toHaveLength(MAX_IMAGE_CARDS);
  });

  it('without uploaded photos none passes, and a scene with a card gets no photo', () => {
    const r = readScript(answer('launch', (i) => (i === accept[0] ? { photo: 'i1' } : {})), 'launch');
    expect(r.ok && r.scenes.some((c) => c.photo)).toBe(false);
    const type = beats[accept[0]].suggestions![0];
    const example = JSON.stringify(CATALOG[type].example);
    const c = readScript(answer('launch', (i) => (i === accept[0] ? { photo: 'i1', card: type, content: example } : {})), 'launch', 30, 0, ['i1']);
    expect(c.ok && c.scenes[accept[0]].photo).toBeUndefined();
  });

  it('the photo list only goes in the message when there are photos, one short line each', () => {
    const base: Omit<ScriptRequest, 'images'> = { type: 'launch', duration: 30, variant: 0, facts: [], summary: 'App', brand: 'Lumo', call: 'Try it', answers: [], references: [] };
    expect(scriptMessage({ ...base, images: [] })[0].content).not.toContain('Pictures sent');
    const text = scriptMessage({ ...base, images: [{ id: 'i1', description: 'pink cream jar', cropped: true }, { id: 'i2', description: '' }] })[0].content;
    expect(text).toContain('i1: pink cream jar (cutout); i2: no description');
  });

  it('the route body only accepts id, short sentence and cutout, up to 8 photos', () => {
    const p = readScriptRequest({ summary: 'x', images: [{ id: 'i1', description: 'a'.repeat(300), cropped: true, url: 'data:image/png;base64,AA' }, { id: 'x1', description: 'bad' }, ...Array.from({ length: 12 }, (_, n) => ({ id: `i${n + 2}` }))] });
    expect(p.images[0]).toEqual({ id: 'i1', description: 'a'.repeat(80), cropped: true });
    expect(p.images.every((im) => /^i\d+$/.test(im.id))).toBe(true);
    expect(p.images.length).toBeLessThanOrEqual(8);
    expect(JSON.stringify(p)).not.toContain('data:image');
  });

  it('the script tool asks for each scene photo, empty when none', () => {
    const scenes = SCRIPT_TOOL.input_schema.properties.scenes as unknown as { items: { properties: object; required: string[] } };
    expect(Object.keys(scenes.items.properties)).toContain('photo');
    expect(scenes.items.required).toContain('photo');
  });
});

describe('real site testimonials in the request', () => {
  it('only enter with quote and name, and go to the message with the order to copy unchanged', () => {
    const request = readScriptRequest({ summary: 'Video', testimonials: [{ phrase: 'Exact customer quote.', name: 'Ana', jobTitle: 'CEO' }, { phrase: '', name: 'No quote' }, { phrase: 'No name' }] });
    expect(request.testimonials).toEqual([{ phrase: 'Exact customer quote.', name: 'Ana', jobTitle: 'CEO' }]);
    expect(scriptMessage(request)[0].content).toMatch(/Real customer testimonials.*Exact customer quote\./);
    expect(scriptMessage(readScriptRequest({ summary: 'Video' }))[0].content).not.toMatch(/Real customer testimonials/);
  });
});
