/**
 * The agent the screen uses: the adjustment chat goes to `apps/api` (real AI, the key stays there);
 * understanding the request and writing the script are still the sample ones.
 */
import { chooseKind, readDuration, variantOf, summarizePlan, type ToolCall, type SceneContent, type AiUnderstanding } from '@speed-motion/ai';
import type { Agent } from './agent';
import { checkTestimonials } from './testimonials';
import { complete, type Style } from '../video/script';
import { withSiteStyle, type SiteStyle } from '../video/siteStyle';
import { SAMPLE_COLORS, sampleAgent } from './sample';
import { siteFonts, mergeQuestions, defaultQuestions } from './questions';
import { findGoogleFont } from '../services/fontsService';
import { describeImage, measureImage } from '../components/create/images';
import type { PlanImage } from '../video/image';
import { MAX_IMAGES, descriptionOf } from '../video/image';

const NO_SERVER = 'Could not reach the AI server. Check that it is running (pnpm dev:api).';

export function serverAgent(base: Agent = sampleAgent()): Agent {
  return {
    ...base,
    /** Reads the site (on the server, by code) and the AI returns brand, colors and suggestions; without a server, the sample applies. */
    async understand(request, attachments) {
      let answer: Response;
      try {
        answer = await fetch('/api/ai/understand', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ request, site: attachments.site, references: attachments.references, logos: (attachments.logos ?? []).map((l) => l.name) }),
        });
      } catch {
        return base.understand(request, attachments);
      }
      const body = (await answer.json().catch(() => null)) as { understanding?: AiUnderstanding; site?: { fonts?: string[]; logoWarning?: string; weights?: SiteStyle['weights']; gradient?: boolean; testimonials?: { phrase: string; name: string; jobTitle?: string }[] }; siteLogo?: string; siteImages?: { name: string; url: string }[]; siteWarning?: string; error?: string } | null;
      if (!body?.understanding) {
        if (body?.error) throw new Error(body.error);
        return base.understand(request, attachments);
      }
      const d = body.understanding;
      const warnings: string[] = [];
      // site logo, only if the person did not send theirs
      const logos = attachments.logos?.length || !body.siteLogo ? attachments.logos : [{ name: 'Site logo', svg: body.siteLogo, usage: 'light' as const }];
      // only what went wrong becomes a warning; what worked already shows on screen (logo, font)
      if (!attachments.logos?.length && !body.siteLogo) warnings.push(body.site?.logoWarning ?? (attachments.site ? 'I did not find the logo on the site. Send the SVG file if you like.' : ''));
      // site photos: they enter the person's list, who removes unwanted ones (size checked on screen)
      const fromSiteWithSize = await Promise.all((body.siteImages ?? []).map(async (im) => ({ ...im, ...(await measureImage(im.url).catch(() => ({ width: 0, height: 0 }))) })));
      const kept = [...(attachments.images ?? []), ...fromSiteWithSize.filter((im) => im.width > 0)].slice(0, MAX_IMAGES);
      // site photos also get the short sentence (only the ones kept, one small call each)
      const images = await Promise.all(
        kept.map(async (im: PlanImage) => {
          if (im.description) return im;
          const description = await describeImage(im.url);
          return description ? { ...im, description } : im;
        }),
      );
      // the site's manner the video copies: font weight and, without CSS gradients, flat backgrounds
      const fromSite: SiteStyle = { ...(body.site?.weights && { weights: body.site.weights }), ...(body.site?.gradient === false && { noGradient: true }) };
      const siteStyle = Object.keys(fromSite).length ? fromSite : undefined;
      // site font, only if it exists on Google Fonts (checked now): the most used one there wins, and what was missing becomes a warning
      const candidates = siteFonts(body.site?.fonts ?? []);
      let siteFont: string | undefined;
      for (const f of candidates) if ((siteFont = await findGoogleFont(f))) break;
      const mostUsed = candidates[0];
      if (mostUsed && !siteFont) warnings.push(`The site font (${mostUsed}) is not on Google Fonts, so it cannot be used.`);
      else if (mostUsed && siteFont && siteFont.toLowerCase() !== mostUsed.toLowerCase())
        warnings.push(`The main font of the site (${mostUsed}) is not on Google Fonts. I used ${siteFont}, which the site also uses.`);
      return {
        attachments: { ...attachments, ...(logos && { logos }), ...(images.length && { images }) },
        warnings: warnings.filter(Boolean),
        ...(siteStyle && { siteStyle }),
        summary: d.summary,
        brand: d.brand || 'Your brand',
        colors: { ...SAMPLE_COLORS, ...d.colors },
        address: d.address,
        call: d.call || 'Try it free',
        type: d.type,
        facts: d.facts,
        ...(body.site?.testimonials?.length && { testimonials: body.site.testimonials }),
        ...(body.siteWarning && { notification: body.siteWarning }),
        references: d.references,
        questions: mergeQuestions(
          defaultQuestions({ style: d.style, pace: d.pace, tone: d.tone ?? 'balanced', duration: String(d.duration) as '15', font: d.font ?? 'Plus Jakarta Sans', siteFont, audience: d.audience, withReference: attachments.references.length > 0 }),
          d.questions ?? [],
          {
            // the request already states the time
            duration: /\b(15|30|45|60)[\s-]*(s|sec|secs|seconds?)\b|\b(1|one|a)[\s-]*minute\b/i.test(request),
          },
        ),
      };
    },
    /**
     * The AI writes only the text; the code fills in the rest (structure, backgrounds, brand). Server
     * off: the sample script applies, so the screen works without key or network.
     * Server on and refusing (no key, no credit): the reason is shown to the person.
     */
    async writeScript(e, answers) {
      const example = await base.writeScript(e, answers);
      const type = e.type ?? chooseKind(e.summary);
      const variant = variantOf(`${e.brand} ${e.summary}`);
      // ids are the same the screen gives photos in the plan (i1, i2...): the AI picks by them
      const planPhotos = (e.attachments.images ?? []).slice(0, MAX_IMAGES).map((im, i) => [`i${i + 1}`, im] as const);
      let answer: Response;
      try {
        answer = await fetch('/api/ai/script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type,
            duration: readDuration(answers.duration ?? e.questions.find((p) => p.id === 'duration')?.suggested),
            variant,
            facts: [...(e.facts ?? []), ...e.questions.flatMap((p) => (p.free && answers[p.id] && !/^without this data$/i.test(answers[p.id]) ? [`${p.title} ${answers[p.id]}`] : []))],
            summary: e.summary,
            brand: e.brand,
            call: e.call,
            answers: e.questions.flatMap((p) => (answers[p.id] ? [{ question: p.title, answer: p.options.find((o) => o.id === answers[p.id])?.name ?? answers[p.id] }] : [])),
            references: e.references.map((r) => r.copy),
            testimonials: e.testimonials ?? [],
            images: planPhotos.map(([id, im]) => ({ id, description: descriptionOf(im), ...(im.transparent && { cropped: true }) })),
          }),
        });
      } catch {
        return example;
      }
      const body = (await answer.json().catch(() => null)) as { scenes?: SceneContent[]; name?: string; error?: string } | null;
      if (!body?.scenes) {
        if (body?.error) throw new Error(body.error);
        return example;
      }
      return withSiteStyle(complete(type, checkTestimonials(body.scenes, e.testimonials, e.facts), {
        name: body.name || example.name,
        pace: example.pace,
        tone: example.tone,
        brand: example.brand,
        duration: readDuration(answers.duration ?? e.questions.find((p) => p.id === 'duration')?.suggested),
        variant,
        style: (answers.style ?? e.questions.find((p) => p.id === 'style')?.suggested ?? 'brand') as Style,
        call: e.call,
        address: e.address,
        ...(planPhotos.length && { images: Object.fromEntries(planPhotos) }),
      }), e.siteStyle);
    },
    async adjust(plan, scene, request, conversation) {
      let answer: Response;
      try {
        answer = await fetch('/api/ai/adjust', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ video: summarizePlan(plan), scene, conversation: conversation.slice(-8), request }),
        });
      } catch {
        throw new Error(NO_SERVER);
      }
      const body = (await answer.json().catch(() => null)) as { calls?: ToolCall[]; answer?: string; error?: string } | null;
      if (!answer.ok || !body?.calls) throw new Error(body?.error ?? NO_SERVER);
      return { calls: body.calls, answer: body.answer ?? 'Done.' };
    },
  };
}
