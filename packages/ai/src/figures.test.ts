import { describe, expect, it } from 'vitest';
import { allowsSampleData, inventedFigures } from './figures';
import { readScript, givenData, readScriptRequest } from './script';
import { phraseBeats } from './skeletons';

const notice = { type: 'notification', icon: 'mail', title: 'Bill overdue', detail: 'Supplier, $2,480', time: '09:12' } as const;

describe('numbers the person did not give', () => {
  it('finds the figures copied from a card example', () => {
    expect(inventedFigures(notice, ['A finance app'])).toEqual(['2480']);
    expect(inventedFigures({ type: 'columns', label: 'Sales', items: [{ name: 'Site', value: 72 }, { name: 'App', value: 96 }] }, [])).toEqual(['72', '96']);
  });

  it('accepts a given figure in any number format', () => {
    expect(inventedFigures('Only R$ 2.480 a month', ['the plan costs 2,480'])).toEqual([]);
    expect(inventedFigures('$49.90 per month', ['R$ 49,90'])).toEqual([]);
  });

  const request = readScriptRequest({ type: 'launch', duration: 30, summary: 'A finance app', answers: [{ question: 'How long?', answer: '30 seconds' }] });
  const beats = phraseBeats('launch', 30, 0);
  const plain = { text: 'Bills pile up every month', highlight: '', card: 'none', content: '', photo: '' };
  const at = beats.findIndex((b) => b.card === 'maybe');
  const scenes = (extra: object) => beats.map((_, i) => (i === at ? { ...plain, ...extra } : plain));
  const read = (list: object[], lastTry = false) => readScript({ name: 'x', scenes: list, missing: [] }, 'launch', 30, 0, [], givenData(request), lastTry);

  it('drops the card with invented numbers and refuses a phrase with one', () => {
    const { type, ...content } = notice;
    const withCard = read(scenes({ card: type, content: JSON.stringify(content) }));
    expect(withCard.ok && withCard.scenes[at].card).toBeUndefined();
    // the video duration the person picked is not a product figure
    expect(read(scenes({ text: 'Save 30 hours every week' })).ok).toBe(false);
  });

  it('cuts an extra scene only on the last attempt', () => {
    const long = [...scenes({}), plain];
    expect(read(long).ok).toBe(false);
    const cut = read(long, true);
    expect(cut.ok && cut.scenes.length).toBe(beats.length);
  });

  it('made up data is allowed only when the person asks for it', () => {
    expect(allowsSampleData(['add a chart, sample data is fine'])).toBe(true);
    expect(allowsSampleData(['add a chart'])).toBe(false);
    expect(allowsSampleData(['add a card, for example a chart'])).toBe(false);
  });
});
