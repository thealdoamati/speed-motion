/** A testimonial is never invented: with testimonials read from the site, the AI's testimonial card becomes the real one (by name) or is removed. */
import type { SceneContent, Testimonial } from '@speed-motion/ai';

const without = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export function checkTestimonials(scenes: SceneContent[], testimonials: Testimonial[] | undefined, facts: string[] = []): SceneContent[] {
  if (!testimonials?.length) return scenes;
  const informed = without(facts.join(' '));
  return scenes.map((c) => {
    if (c.card?.type !== 'testimonial') return c;
    const real = testimonials.find((r) => without(r.name) === without(c.card!.type === 'testimonial' ? c.card.name : ''));
    if (real) return { ...c, card: { type: 'testimonial', phrase: real.phrase, name: real.name, ...(real.jobTitle && { jobTitle: real.jobTitle }), ...(c.card.photo && { photo: c.card.photo }) } };
    // the person may have typed the testimonial in the request: then it counts
    if (informed.includes(without(c.card.phrase).slice(0, 40))) return c;
    const { card: _, ...rest } = c;
    return rest;
  });
}
