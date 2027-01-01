import { describe, expect, it } from 'vitest';
import { checkTestimonials } from '../ai/testimonials';
import type { SceneContent } from '@speed-motion/ai';

const testimonials = [{ phrase: 'Exact site text for the testimonial.', name: 'Ana Souza', jobTitle: 'CEO of Vela' }];
const scene = (phrase: string, name: string, extra = {}): SceneContent => ({ text: 'Proof.', card: { type: 'testimonial', phrase, name, ...extra } });

describe('real testimonials in the script', () => {
  it('without site testimonials, nothing changes', () => {
    const scenes = [scene('Made up.', 'Someone')];
    expect(checkTestimonials(scenes, undefined)).toBe(scenes);
    expect(checkTestimonials(scenes, [])).toBe(scenes);
  });

  it('a testimonial with a real name gets the exact site text', () => {
    const [c] = checkTestimonials([scene('Paraphrased by the AI.', 'ana souza', { photo: 'i1' })], testimonials);
    expect(c.card).toEqual({ type: 'testimonial', phrase: 'Exact site text for the testimonial.', name: 'Ana Souza', jobTitle: 'CEO of Vela', photo: 'i1' });
  });

  it('a testimonial from no real one is removed, unless the person typed it', () => {
    const [c] = checkTestimonials([scene('Made up by the AI, with no source.', 'Someone')], testimonials);
    expect(c.card).toBeUndefined();
    const [d] = checkTestimonials([scene('I closed the month in one afternoon, the customer said.', 'Bea')], testimonials, ['Testimonial: I closed the month in one afternoon, the customer said.']);
    expect(d.card?.type).toBe('testimonial');
  });
});
