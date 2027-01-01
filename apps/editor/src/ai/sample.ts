/** Fake AI: fixed answers so the screen works without a key, network or cost. */
import { KIND_NAMES, chooseKind, readDuration, phraseBeats, variantOf, type Card, type ToolCall, type SceneContent, type BrandColor, type Duration, type VideoKind } from '@speed-motion/ai';
import type { Brand, Plan } from '../video/plan';
import { complete, type Style } from '../video/script';
import { withSiteStyle } from '../video/siteStyle';
import type { Agent, Logo, Question } from './agent';
import { paint } from './apply';
import { defaultQuestions } from './questions';

const symbol = (color: string, point: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path fill="${color}" d="M32 4C16.5 4 4 16.5 4 32s12.5 28 28 28V46c-7.7 0-14-6.3-14-14s6.3-14 14-14z"/><path fill="${point}" d="M46 18a14 14 0 1 1 0 28 14 14 0 0 1 0-28z"/></svg>`;

/** Sample logo, drawn with shapes: symbol + "lumo". */
const logo = (color: string, point: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 64"><path fill="${color}" d="M32 4C16.5 4 4 16.5 4 32s12.5 28 28 28V46c-7.7 0-14-6.3-14-14s6.3-14 14-14z"/><path fill="${point}" d="M46 18a14 14 0 1 1 0 28 14 14 0 0 1 0-28z"/><path fill="${color}" d="M76 8h11v48H76z"/><path fill="${color}" d="M96 22h11v20c0 4 2.500 6 6.500 6s6.500-2 6.500-6V22h11v21c0 9-7 14.500-17.500 14.500S96 52 96 43z"/><path fill="${color}" d="M140 22h11v4c2-3 6-5 10-5 5 0 8.500 2 10 6 2.500-4 6.500-6 11.500-6 8 0 12.500 5 12.500 14v21h-11V37c0-4-2-6-5.500-6s-6 2.500-6 7v18h-11V37c0-4-2-6-5-6s-5.500 2.500-5.500 7v18h-11z"/><path fill="${color}" d="M222 21c11 0 18.500 7.500 18.500 18.200S233 57.500 222 57.500s-18.500-7.600-18.500-18.300S211 21 222 21zm0 10c-4.500 0-7.500 3.300-7.500 8.200s3 8.300 7.500 8.300 7.500-3.400 7.500-8.300-3-8.200-7.500-8.200z"/></svg>`;

export function sampleBrand(name: string, font: string, colors: Record<BrandColor, string>, sentList: Logo[] = []): Brand {
  const from = (usage: Logo['usage']) => sentList.find((l) => l.usage === usage)?.svg;
  const primary = from('light') ?? from('dark') ?? from('symbol');
  const [dark, light, accent, glow] = ['#15121C', '#F8F3EE', '#D9531E', '#FF9B73'];
  const base: Brand = {
    name,
    theme: {
      text: '#171412', softText: '#5F5A55', primary: '#211C33', onPrimary: '#FFFFFF',
      accent, softAccent: '#FCE5DA', softSuccess: '#E2F0E8', surface: '#FFFFFF', border: '#E5E0DA', background: '#F6F3EF',
      title: font, body: font, mono: 'Geist Mono',
    },
    dark,
    glow,
    lightOnDark: light,
    // no logo uploaded: only the sample Lumo has a drawn logo; any other brand appears as its name in letters
    logo: primary
      ? { light: primary, dark: from('dark') ?? primary, symbol: from('symbol') }
      : name === 'Lumo'
        ? { light: logo('#211C33', accent), dark: logo(light, glow), symbol: symbol('#211C33', accent) }
        : { light: WORD, dark: WORD, word: true },
  };
  return (Object.keys(colors) as BrandColor[]).reduce((m, target) => (colors[target] === SAMPLE_COLORS[target] ? m : paint(m, target, colors[target])), base);
}

/** SVG placeholder when the logo is the brand name written by the video (`logo.word`). */
const WORD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>';

export const SAMPLE_COLORS: Record<BrandColor, string> = { primary: '#211C33', highlight: '#D9531E', background: '#F6F3EF' };

/** Backup phrases for the extra beats of longer videos (the real AI writes each one). */
const EXTRAS = ['Less time, more control.', 'Every detail in place.', 'Easy to see, easy to use.', 'Made for your everyday.', 'No surprises at month end.', 'Everything at hand when you need it.', 'You decide the next step.'];

/** Sample text for each kind of video, in the format the AI returns (the structure belongs to the code). */
function sampleContent(type: VideoKind, audience: string, duration: Duration, variant: number): SceneContent[] {
  const opening = /manager|gestor/i.test(audience) ? 'How much is left this month?' : /accountant|contador/i.test(audience) ? 'Where are the entries?' : 'Where did the money go?';
  const list: Card = { type: 'list', items: [{ icon: 'account_balance', name: 'Banks', support: 'Statement every day' }, { icon: 'receipt_long', name: 'Invoices', support: 'Read and sorted' }, { icon: 'event', name: 'Bills', support: 'Reminder before it is due' }] };
  const notification: Card = { type: 'notification', icon: 'notifications_active', title: 'Bill overdue', detail: 'Supplier, $2,480', time: '09:12' };
  const byName: Record<VideoKind, Record<string, SceneContent>> = {
    launch: {
      Opening: { text: opening, highlight: opening.includes('money') ? 'money' : opening.split(' ').pop()! },
      Problem: { text: 'Spreadsheet open, bill overdue.', card: notification },
      'How it works': { text: 'Everything in and out.', card: list },
      Result: { text: 'The month closes itself.', card: { type: 'metric', label: 'Expected balance', value: '$48k', change: '+12%', bars: [30, 42, 38, 55, 61, 74] } },
      'Call to action': { text: 'Start without spreadsheets.' },
    },
    news: {
      Hook: { text: 'Billing went automatic.', highlight: 'automatic.' },
      Before: { text: 'Before: one reminder each.', card: { type: 'tasks', title: 'Charges due today', items: ['Call Lumo', 'Send the bill', 'Check the payment'] } },
      News: { text: 'Now the system bills for you.', card: { type: 'toast', icon: 'check_circle', title: 'Charge sent', detail: 'To 12 clients, today at 9 am', action: 'View' } },
      'How to use it': { text: 'On in one click.', card: { type: 'steps', items: [{ name: 'Pick the clients' }, { name: 'Set the due date' }, { name: 'Done' }] } },
      'Call to action': { text: 'Try it now.' },
    },
    company: {
      Opening: { text: 'Who looks after your money?', highlight: 'money?' },
      Challenge: { text: 'Spreadsheet open, bill overdue.', card: notification },
      'What we do': { text: 'We organize the finances of business owners.', card: list },
      Proof: { text: 'Over a thousand companies close the month with no surprises.', card: { type: 'indicators', items: [{ value: '1,200', label: 'empresas' }, { value: '4.8', label: 'rating' }] } },
      'Call to action': { text: 'Meet Lumo.' },
    },
  };
  let extra = 0;
  return phraseBeats(type, duration, variant).map((m) => byName[type][m.name] ?? { text: EXTRAS[extra++ % EXTRAS.length] });
}

const domain = (site?: string) => site?.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || '';

/** Sample rewrites, so the conversation already looks like what the AI will do. */
const REWRITES: { when: RegExp; phrases: Record<string, string>; answer: string }[] = [
  {
    when: /curt|diret|simples|enxut|short|direct|simpl|trim/i,
    phrases: { Opening: 'Where is the money?', Problem: 'Bill overdue, again.', 'How it works': 'All in one place.', Result: 'Month closed.', 'Call to action': 'Drop the spreadsheet.' },
    answer: 'I trimmed the phrases so the video is more direct.',
  },
  {
    when: /impact|emoc|forte|vida|chamativ|vender|punch|strong|bold|sell/i,
    phrases: { Opening: 'Did your money vanish?', Problem: 'One more forgotten bill.', 'How it works': 'Nothing slips through.', Result: 'Close the month while you sleep.', 'Call to action': 'No more surprises.' },
    answer: 'I made the phrases punchier.',
  },
];

/** a B2B, executive or high income request: the sample suggests the serious tone */
const SERIOUS = /b2b|premium|executive|board|corporate|high income|bank|consulting|legal|company video/i;

export function sampleAgent(wait = 2800): Agent {
  const think = () => new Promise((ok) => setTimeout(ok, wait));
  return {
    async understand(request, attachments) {
      await think();
      const address = domain(attachments.site) || 'lumo.app';
      const withReference = attachments.references.length > 0;
      return {
        attachments,
        summary: request.trim(),
        brand: 'Lumo',
        colors: { ...SAMPLE_COLORS },
        address,
        call: 'Try it free',
        references: withReference
          ? attachments.references.map((origin) => ({ origin, copy: 'Short phrases in sequence, camera moving closer and the card after the text' }))
          : [],
        questions: defaultQuestions({ style: 'brand', pace: withReference ? 'fast' : 'medium', tone: SERIOUS.test(request) ? 'serious' : 'balanced', duration: '30', font: 'Plus Jakarta Sans', audience: ['Business owner', 'Finance manager', 'Accountant'], withReference }),
      };
    },
    async writeScript(e, answers) {
      await think();
      const marked = (id: Question['id']) => answers[id] ?? e.questions.find((p) => p.id === id)!.suggested;
      const type = e.type ?? chooseKind(e.summary);
      const variant = variantOf(`${e.brand} ${e.summary}`);
      return withSiteStyle(complete(type, sampleContent(type, marked('audience'), readDuration(marked('duration')), variant), {
        name: `${e.brand} - ${KIND_NAMES[type].toLowerCase()}`,
        pace: marked('pace') as Plan['pace'],
        tone: marked('tone') as Plan['tone'],
        brand: sampleBrand(e.brand, marked('font'), e.colors, e.attachments.logos),
        style: marked('style') as Style,
        duration: readDuration(marked('duration')),
        variant,
        call: e.call,
        address: e.address,
      }), e.siteStyle);
    },
    async adjust(plan, scene, request) {
      await new Promise((ok) => setTimeout(ok, wait * 0.6));
      const rewrite = REWRITES.find((r) => r.when.test(request));
      if (rewrite) {
        const calls: ToolCall[] = plan.scenes.flatMap((c, i) =>
          c.template === 'phrase' && rewrite.phrases[c.name] && (!scene || scene === i + 1) ? [{ name: 'change_text' as const, scene: i + 1, text: rewrite.phrases[c.name] }] : [],
        );
        if (calls.length) return { calls, answer: rewrite.answer };
      }
      return { calls: [], answer: 'This request needs the real AI, which is not set up yet. For now try: "shorter phrases", "more impact", "blue color", "dark background" or "faster".' };
    },
  };
}
