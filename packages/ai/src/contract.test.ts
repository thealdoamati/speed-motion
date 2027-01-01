import { describe, expect, it } from 'vitest';
import { ENTRANCES, TOOLS, MAX_STRICT_TOOLS, UNDERSTAND_TOOL, SCRIPT_TOOL, BACKGROUNDS, TRANSITIONS, ADJUST_PROMPT, adjustMessages, summarizePlan } from './index';

/** Every schema object must be closed and require all fields (an API requirement). */
function openSet(no: unknown, where = '$'): string[] {
  if (Array.isArray(no)) return no.flatMap((x, i) => openSet(x, `${where}[${i}]`));
  if (!no || typeof no !== 'object') return [];
  const o = no as Record<string, unknown>;
  const here =
    o.type === 'object' && (o.additionalProperties !== false || (o.required as string[]).length !== Object.keys(o.properties as object).length) ? [where] : [];
  return [...here, ...Object.entries(o).flatMap(([k, v]) => openSet(v, `${where}.${k}`))];
}

describe('AI contract', () => {
  it('tools and schemas are closed', () => {
    expect(openSet([TOOLS.map((f) => f.input_schema), UNDERSTAND_TOOL.input_schema, SCRIPT_TOOL.input_schema])).toEqual([]);
  });

  it('the prompts present every vocabulary option', () => {
    for (const prompt of [ADJUST_PROMPT]) for (const id of [...BACKGROUNDS, ...ENTRANCES, ...TRANSITIONS]) expect(prompt).toContain(`${id} (`);
  });

  it('the video summary leaves out the logo and numbers the scenes', () => {
    const brand = { name: 'Lumo', theme: { title: 'Inter', primary: '#111111', accent: '#222222', background: '#FFFFFF', text: '#000000' }, logo: { light: '<svg/>' } };
    const summary = summarizePlan({ pace: 'medium', brand, scenes: [{ name: 'Opening' }] });
    expect(JSON.stringify(summary)).not.toContain('<svg');
    expect(summary.scenes[0]).toEqual({ scene: 1, name: 'Opening' });
  });

  it('the conversation starts with the person and ends with the request plus video', () => {
    const messages = adjustMessages({
      video: { pace: 'medium' },
      scene: 2,
      conversation: [{ who: 'ai', text: 'Done.' }, { who: 'user', text: 'dark background' }, { who: 'ai', text: 'Done.', achievements: ['Scene 2 background: dark'] }],
      request: 'back now',
    });
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(messages[1].content).toContain('applied: Scene 2 background: dark');
    expect(messages[2].content).toContain('Selected scene: 2');
    expect(messages[2].content).toContain('Request: back now');
  });
});

describe('API limit', () => {
  it('sends at most 20 strict tools (the 21st takes down the whole request)', () => {
    expect(TOOLS.filter((f) => f.strict).length).toBeLessThanOrEqual(MAX_STRICT_TOOLS);
    // the ones without strict are checked the same way: exact fields and plausible values
    expect(TOOLS.find((f) => f.name === 'use_image')?.strict).toBe(false);
  });
});
