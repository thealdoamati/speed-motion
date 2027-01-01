import { describe, expect, it } from 'vitest';
import { MAX_QUESTIONS, titleFont, mergeQuestions, defaultQuestions } from '../ai/questions';

const fixedList = () => defaultQuestions({ style: 'brand', pace: 'medium', tone: 'balanced', duration: '30', font: 'Inter', audience: ['Owner'], withReference: false });
const mia = (title: string, changes: 'scene' | 'datum' = 'scene') => ({ title, changes, options: ['A', 'B'], suggested: 'A' });

describe('merging questions', () => {
  it('the fixed ones are 6 and without tailored ones stay as they are', () => {
    expect(fixedList().map((q) => q.id)).toEqual(['style', 'pace', 'tone', 'duration', 'audience', 'font']);
    expect(mergeQuestions(fixedList(), []).map((q) => q.id)).toEqual(['style', 'pace', 'tone', 'duration', 'audience', 'font']);
  });

  const steps = (qs: ReturnType<typeof fixedList>) => qs.filter((q) => !q.outside);

  it('the font is not a conversation step: it stays on the brand screen', () => {
    expect(fixedList().find((q) => q.id === 'font')?.outside).toBe(true);
    expect(steps(fixedList()).map((q) => q.id)).toEqual(['style', 'pace', 'tone', 'duration', 'audience']);
  });

  it('never exceeds the maximum steps: duration already in the request gives way first', () => {
    const r = mergeQuestions(fixedList(), [mia('Highlight the cheapest?'), mia('What is the Pro price?', 'datum')], { duration: true });
    expect(steps(r)).toHaveLength(MAX_QUESTIONS);
    expect(steps(r).map((q) => q.id)).toEqual(['style', 'pace', 'tone', 'audience', 'p1', 'p2']);
    expect(r.find((q) => q.id === 'p1')?.changes).toBe('datum'); // data comes first
    expect(r.find((q) => q.id === 'p1')?.free).toBe(true);
    expect(r.find((q) => q.id === 'p2')?.free).toBeUndefined();
    expect(r.some((q) => q.id === 'font')).toBe(true); // the font answer stays in the data
  });

  it('without a duration the code knows, one tailored enters and the other leaves', () => {
    const r = mergeQuestions(fixedList(), [mia('Highlight the cheapest?'), mia('Show the team?')]);
    expect(steps(r).map((q) => q.id)).toEqual(['style', 'pace', 'tone', 'duration', 'audience', 'p1']);
  });

  it('tailored options use their own text as id', () => {
    const r = mergeQuestions(fixedList(), [mia('Highlight the cheapest?')]);
    expect(r.find((q) => q.id === 'p1')?.options).toEqual([{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }]);
  });
});

describe('site font', () => {
  it('picks the heading font among the ones the code read, without internal, icon or code ones', () => {
    expect(titleFont(['inherit!important', 'Montserrat'])).toBe('Montserrat');
    expect(titleFont(['JetBrains Mono Variable', 'Material Symbols Outlined', 'Bricolage Grotesque Variable'])).toBe('Bricolage Grotesque');
    expect(titleFont(['__Inter_a1b2c3', 'Poppins Fallback'])).toBe('Poppins');
    expect(titleFont(['SourceCodePro'])).toBeUndefined();
    expect(titleFont([])).toBeUndefined();
  });

  it('the site font becomes the suggested one, with a name saying where it came from', () => {
    const q = defaultQuestions({ style: 'brand', pace: 'medium', tone: 'balanced', duration: '30', font: 'Inter', siteFont: 'Montserrat', audience: ['Owner'], withReference: false }).find((p) => p.id === 'font')!;
    expect(q.suggested).toBe('Montserrat');
    expect(q.options[0]).toEqual({ id: 'Montserrat', name: 'Montserrat, from your site' });
  });
});
