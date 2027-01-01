import { describe, expect, it } from 'vitest';
import { readAiUnderstanding } from './index';

const base = { summary: 'App', type: 'launch', brand: 'Lumo', colors: {}, address: '', call: '', style: 'brand', pace: 'medium', duration: '30', font: 'Inter', audience: ['Owner'], facts: [], references: [] };
const read = (questions: unknown) => {
  const r = readAiUnderstanding({ ...base, questions });
  if (!r.ok) throw new Error(r.errors.join());
  return r.value.questions;
};
const p = (extra: object = {}) => ({ title: 'Want to highlight the cheapest plan?', changes: 'scene', options: ['Yes, the cheapest', 'No, the full one'], suggested: 'Yes, the cheapest', ...extra });

describe('tailored questions', () => {
  it('accepts up to 2, with 2 to 4 options and the suggested one among them', () => {
    expect(read([p(), p({ title: 'Which card shows the result best?', changes: 'card', options: ['Metric', 'Chart', 'List', 'Line', 'Extra'], suggested: 'made up' }), p({ title: 'One more question here?' })])).toHaveLength(2);
    const [, second] = read([p(), p({ title: 'Which card shows the result best?', changes: 'card', options: ['Metric', 'Chart', 'List', 'Line', 'Extra'], suggested: 'made up' })]);
    expect(second.options).toHaveLength(4);
    expect(second.suggested).toBe('Metric');
  });

  it('drops what the code already asks, what is not a question and what does not change the video', () => {
    expect(read([p({ title: 'Which pace do you prefer?' }), p({ title: 'How long should it last?' }), p({ title: 'Which font fits best?' }), p({ title: 'Who is the video for?' })])).toEqual([]);
    expect(read([p({ title: 'This is a statement' }), p({ changes: 'qualquer' }), p({ options: ['Only one'] }), p({ title: 'Oi?' })])).toEqual([]);
  });

  it('a data question accepts a single option; the others ask for at least two', () => {
    expect(read([p({ title: 'What is the Pro plan price?', changes: 'datum', options: ['Without this data'], suggested: 'Without this data' })])).toHaveLength(1);
    expect(read([p({ options: ['Only one'] })])).toEqual([]);
  });

  it('without the field, there are no questions', () => {
    expect(read(undefined)).toEqual([]);
  });
});
