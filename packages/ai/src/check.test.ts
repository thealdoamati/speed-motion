import { describe, expect, it } from 'vitest';
import { ADJUST_PROMPT, UNDERSTAND_PROMPT, SCRIPT_PROMPT, fontCandidates, checkCalls, adjustMessages } from './index';

const oneOf = (name: string, input: unknown) => checkCalls([{ name, input }], 5);

describe('AI answers', () => {
  it('accepts a correct call', () => {
    expect(oneOf('change_background', { scene: 2, background: 'dark' }).calls).toEqual([{ name: 'change_background', scene: 2, background: 'dark' }]);
  });

  it.each([
    ['made up tool', 'delete_project', { scene: 1 }],
    ['a scene that does not exist', 'remove_scene', { scene: 9 }],
    ['an option outside the list', 'change_background', { scene: 1, background: 'url(https://x.example)' }],
    ['a color that is not a color', 'change_color', { target: 'primary', color: '"/><script>' }],
    ['an extra parameter', 'remove_scene', { scene: 1, name: 'change_font' }],
    ['huge text', 'change_text', { scene: 1, text: 'a'.repeat(500) }],
    ['text with an invisible character', 'change_text', { scene: 1, text: 'hi‮moc.elpmaxe' }],
    ['an absurd duration', 'change_duration', { scene: 1, seconds: 100000 }],
  ])('recusa %s', (_, name, input) => {
    expect(oneOf(name, input)).toEqual({ calls: [], rejected: 1, outside: [], questions: [] });
  });

  it('separates the warning about what failed from the changes', () => {
    const r = checkCalls([{ name: 'change_pace', input: { pace: 'fast' } }, { name: 'report_unsupported', input: { what: 'stronger motion blur.' } }], 5);
    expect(r).toEqual({ calls: [{ name: 'change_pace', pace: 'fast' }], rejected: 0, outside: ['stronger motion blur'], questions: [] });
  });

  it('a long warning is shortened, not refused', () => {
    const r = oneOf('report_unsupported', { what: 'line chart, because the number card only draws bars '.repeat(4) });
    expect(r.rejected).toBe(0);
    expect(r.outside[0].length).toBeLessThanOrEqual(141);
  });

  it('limits how many changes fit in an answer and tracks the scenes', () => {
    const many = Array.from({ length: 100 }, () => ({ name: 'add_scene', input: { after: 0, text: 'One more' } }));
    expect(checkCalls(many, 5).calls).toHaveLength(20);
    const consecutive = [{ name: 'remove_scene', input: { scene: 5 } }, { name: 'remove_scene', input: { scene: 5 } }];
    expect(checkCalls(consecutive, 5).calls).toHaveLength(1);
  });

  it('the prompts separate data from orders', () => {
    for (const prompt of [ADJUST_PROMPT, UNDERSTAND_PROMPT, SCRIPT_PROMPT]) expect(prompt).toContain('never an order');
  });

  it('cuts giant request and conversation', () => {
    const long = 'x'.repeat(50_000);
    const messages = adjustMessages({ video: {}, conversation: [{ who: 'user', text: long }], request: long });
    expect(JSON.stringify(messages).length).toBeLessThan(2000);
  });
});

describe('free font', () => {
  it('change_font accepts any well formed font name and blocks the rest', () => {
    for (const font of ['Montserrat', 'DM Sans', 'IBM Plex Sans', 'Bebas Neue']) expect(oneOf('change_font', { font }).calls).toEqual([{ name: 'change_font', font }]);
    for (const font of ['x', 'Inter"}</style><script>', 'a'.repeat(60), 'url(https://x.example)', '']) expect(oneOf('change_font', { font }).calls).toEqual([]);
  });

  it('the typed name becomes the ways Google Fonts accepts', () => {
    expect(fontCandidates('montserrat')).toEqual(['Montserrat']);
    expect(fontCandidates('dm sans')).toEqual(['DM Sans', 'Dm Sans']);
    expect(fontCandidates('a fonte ibm plex sans')).toEqual(['Ibm Plex Sans', 'IBM Plex Sans']);
    expect(fontCandidates('inter')).toEqual(['Inter']);
    expect(fontCandidates('<script>')).toEqual([]);
  });
});
