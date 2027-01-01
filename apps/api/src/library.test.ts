import { describe, expect, it } from 'vitest';
import { GOALS, PACES, add, load, lookUp } from './library';

describe('reference library', () => {
  const library = load();

  it('is well filled: no repeated link, with goal, pace and what to copy', () => {
    expect(new Set(library.map((r) => r.link)).size).toBe(library.length);
    for (const r of library) {
      expect(r.goals.every((o) => GOALS.includes(o)), r.id).toBe(true);
      expect(PACES.includes(r.pace), r.id).toBe(true);
      expect(r.copy.length, r.id).toBeGreaterThan(0);
    }
  });

  it('keeps the animations of each watched reference', () => {
    expect(library.filter((r) => !r.animations?.length).map((r) => r.id)).toEqual(['scribe-v3']);
  });

  it('brings references for the requested goal, same pace first', () => {
    const [a, ...rest] = lookUp(library, { goal: 'company', pace: 'medium', format: '16:9' });
    expect([a, ...rest].every((r) => r.goals.includes('company'))).toBe(true);
    expect(a.pace).toBe('medium');
  });

  it('accepts a new reference, updates a repeated one and refuses an incomplete one', () => {
    const fresh = { link: 'https://example.com/video', goals: ['ad' as const], pace: 'fast' as const, copy: ['cut on the beat'], animations: ['zoom on the button'] };
    const one = add(library, fresh);
    expect(one.length).toBe(library.length + 1);
    expect(add(one, { ...fresh, pace: 'calm' }).length).toBe(one.length);
    expect(() => add(library, { ...fresh, copy: [] })).toThrow('what to copy');
    expect(() => add(library, { ...fresh, animations: [] })).toThrow('animations');
  });
});
