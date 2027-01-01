/**
 * Card catalog: what each one is, what it holds and an example. From here come the type, the
 * plan validation, what the AI reads in the prompt and the ready card of manual adjustment.
 * The drawing lives in `apps/editor/src/video/` (`components.ts` and `cards.ts`).
 * New card: one line here + the drawing (TypeScript points out what is missing).
 */

export type Card =
  | { type: 'notification'; icon: string; title: string; detail: string; time?: string }
  | { type: 'notifications'; items: { icon: string; title: string; detail: string }[] }
  | { type: 'list'; items: { icon: string; name: string; support: string }[] }
  | { type: 'activity'; title: string; status?: string; items: { time: string; text: string }[] }
  | { type: 'metric'; label: string; value: string; change?: string; bars?: number[] }
  | { type: 'lines'; label: string; value: string; change?: string; points: number[]; captions?: string[] }
  | { type: 'columns'; label: string; items: { name: string; value: number }[] }
  | { type: 'donut'; label: string; total: string; items: { name: string; value: number }[] }
  | { type: 'progress'; title?: string; items: { name: string; value: number }[] }
  | { type: 'indicators'; items: { value: string; label: string }[] }
  | { type: 'steps'; items: { name: string; support?: string }[] }
  | { type: 'tasks'; title: string; items: string[] }
  | { type: 'toggles'; title?: string; items: { name: string; support?: string }[] }
  | { type: 'conversation'; messages: { from: 'customer' | 'brand'; text: string }[] }
  | { type: 'search'; typed: string; results: { icon: string; name: string; support?: string }[] }
  | { type: 'form'; title: string; fields: { label: string; value: string }[]; button: string }
  | { type: 'comparison'; beforeTitle: string; before: string[]; afterTitle: string; after: string[] }
  | { type: 'table'; column1: string; column2: string; lines: { name: string; has1: boolean; has2: boolean }[] }
  | { type: 'price'; plan: string; value: string; period?: string; items: string[]; button: string }
  | { type: 'testimonial'; phrase: string; name: string; jobTitle?: string; /** id of a video image (the person's photo or company logo); without it, the initials */ photo?: string }
  | { type: 'calendar'; month: string; days: number[]; caption?: string }
  | { type: 'board'; columns: { name: string; items: string[] }[] }
  | { type: 'file'; name: string; detail: string; status: string }
  | { type: 'terminal'; lines: string[] }
  | { type: 'button'; label: string; icon?: string }
  | { type: 'names'; names: string[] }
  | { type: 'toast'; icon: string; title: string; detail: string; action: string }
  | { type: 'profile'; name: string; role: string; state: string; button: string }
  | { type: 'team'; title: string; names: string[]; more?: string }
  | { type: 'payment'; bank?: string; final: string; name: string; expiry: string }
  | { type: 'receipt'; title: string; items: { name: string; value: string }[]; total: string }
  | { type: 'active_plan'; plan: string; status: string; renewal: string; label: string; usage: number }
  | { type: 'tabs'; items: string[]; active: number; content: string }
  | { type: 'command'; typed: string; results: { icon: string; name: string; shortcut: string }[] }
  | { type: 'code'; file: string; lines: string[]; highlight: number }
  | { type: 'timeline'; title: string; items: { data: string; text: string }[] }
  | { type: 'rating'; score: number; summary: string; phrase: string }
  | { type: 'meta'; label: string; value: string; meta: string; progress: number }
  | { type: 'funnel'; title: string; stages: { name: string; value: string; pct: number }[] }
  | { type: 'heatmap'; title: string; values: number[] }
  | { type: 'status'; summary: string; items: { name: string; state: string }[] }
  | { type: 'date_range'; month: string; startsOn: number; start: number; end: number }
  /** photo of the person or from their site, never invented: `file` is the id in `plan.images`; zoom in %, x and y from 0 to 100 */
  | { type: 'image'; file: string; caption?: string; description?: string; shape: 'cover' | 'contain'; zoom: number; x: number; y: number; corner: 'square' | 'soft' | 'round'; frame?: Frame; position?: PhonePosition; device?: DeviceColor; style?: CardStyle; screen?: string; screenUntil?: string; entrance?: CardEntrance; pace?: EntrancePace };

export const FRAMES = ['plain', 'top', 'side', 'browser', 'phone', 'full'] as const;
export type Frame = (typeof FRAMES)[number];
/** where the phone sits in the scene: beside the text, leaving through the bottom of the screen or whole in the center */
export const PHONE_POSITIONS = ['side', 'down', 'center'] as const;
export type PhonePosition = (typeof PHONE_POSITIONS)[number];
export const DEVICE_COLORS = ['orange', 'blue', 'silver'] as const;
export type DeviceColor = (typeof DEVICE_COLORS)[number];
/** Surface finish of the image card: flat white (default) or frosted glass. */
export const CARD_STYLES = ['solid', 'glass'] as const;
export type CardStyle = (typeof CARD_STYLES)[number];
/** How the image card enters, and the entrance speed. */
export const CARD_ENTRANCES = ['slide_up', 'slide', 'grow'] as const;
export type CardEntrance = (typeof CARD_ENTRANCES)[number];
export const ENTRANCE_PACES = ['fast', 'normal', 'slow'] as const;
export type EntrancePace = (typeof ENTRANCE_PACES)[number];

export type CardKind = Card['type'];

/** Icons the AI may use (Material Icons Outlined). Anything else becomes the first. */
export const ICONS = [
  'check_circle', 'notifications_active', 'mail', 'chat', 'call', 'event', 'schedule', 'receipt_long', 'account_balance', 'payments',
  'credit_card', 'savings', 'trending_up', 'trending_down', 'bar_chart', 'pie_chart', 'dns', 'cloud', 'terminal', 'code', 'bug_report',
  'security', 'lock', 'key', 'person', 'group', 'support_agent', 'store', 'shopping_cart', 'local_shipping', 'inventory_2', 'description',
  'folder', 'upload_file', 'download', 'search', 'settings', 'bolt', 'rocket_launch', 'star', 'favorite', 'location_on', 'link',
  'sync', 'warning', 'error', 'info', 'edit', 'send', 'arrow_forward', 'play_arrow', 'phone_iphone', 'calculate', 'work', 'school',
  'restaurant', 'medical_services', 'home', 'directions_car', 'flight', 'pets', 'fitness_center', 'spa', 'content_cut',
];

type Field =
  | 'text'
  | 'text?'
  | 'icon'
  | 'icon?'
  | 'number'
  /** `#rrggbb` color; anything else leaves the field out */
  | 'color?'
  | 'yes'
  | readonly ['one', ...string[]]
  /** a choice that may be missing: old plans stay valid */
  | readonly ['one?', ...string[]]
  | { texts: [number, number]; optional?: boolean }
  | { numbers: [number, number]; optional?: boolean }
  | { list: Record<string, Field>; from: [number, number] };

interface Definition {
  name: string;
  /** when to use it, for the AI to choose */
  use: string;
  fields: Record<string, Field>;
  example: Record<string, unknown>;
  /** only the person picks it (the AI cannot know which images exist): left out of what the AI sees and uses */
  personOnly?: boolean;
}

export const CATALOG: Record<CardKind, Definition> = {
  notification: {
    name: 'Notice', use: 'a notification arriving',
    fields: { icon: 'icon', title: 'text', detail: 'text', time: 'text?' },
    example: { icon: 'notifications_active', title: 'Bill overdue', detail: 'Supplier, $2,480', time: '09:12' },
  },
  notifications: {
    name: 'Notification stack', use: 'several notifications piling up',
    fields: { items: { list: { icon: 'icon', title: 'text', detail: 'text' }, from: [2, 3] } },
    example: { items: [{ icon: 'mail', title: 'New order', detail: '2 minutes ago' }, { icon: 'payments', title: 'Payment received', detail: '$1,200' }, { icon: 'event', title: 'Meeting booked', detail: 'Tomorrow, 10 am' }] },
  },
  list: {
    name: 'List', use: 'items or features with an icon',
    fields: { items: { list: { icon: 'icon', name: 'text', support: 'text' }, from: [2, 4] } },
    example: { items: [{ icon: 'account_balance', name: 'Banks', support: 'Statement every day' }, { icon: 'receipt_long', name: 'Invoices', support: 'Read and sorted' }, { icon: 'event', name: 'Bills', support: 'Reminder before it is due' }] },
  },
  activity: {
    name: 'History', use: 'what happened, hour by hour',
    fields: { title: 'text', status: 'text?', items: { list: { time: 'text', text: 'text' }, from: [2, 4] } },
    example: { title: 'Order 1042', status: 'Delivered', items: [{ time: '09:02', text: 'Order placed' }, { time: '09:15', text: 'Payment approved' }, { time: '14:30', text: 'Delivered' }] },
  },
  metric: {
    name: 'Number', use: 'one big number with small bars',
    fields: { label: 'text', value: 'text', change: 'text?', bars: { numbers: [3, 8], optional: true } },
    example: { label: 'Expected balance', value: '$48k', change: '+12%', bars: [30, 42, 38, 55, 61, 74] },
  },
  lines: {
    name: 'Line chart', use: 'evolution or growth over time',
    fields: { label: 'text', value: 'text', change: 'text?', points: { numbers: [3, 8] }, captions: { texts: [2, 8], optional: true } },
    example: { label: 'Revenue', value: '$82k', change: '+24% this quarter', points: [22, 30, 28, 45, 52, 70], captions: ['Jan', 'Mar', 'Jun'] },
  },
  columns: {
    name: 'Bar chart', use: 'comparing values between groups',
    fields: { label: 'text', items: { list: { name: 'text', value: 'number' }, from: [2, 6] } },
    example: { label: 'Sales by channel', items: [{ name: 'Store', value: 48 }, { name: 'Site', value: 72 }, { name: 'App', value: 96 }] },
  },
  donut: {
    name: 'Donut chart', use: 'how a total is split',
    fields: { label: 'text', total: 'text', items: { list: { name: 'text', value: 'number' }, from: [2, 4] } },
    example: { label: 'Monthly expenses', total: '$32k', items: [{ name: 'Team', value: 55 }, { name: 'Rent', value: 25 }, { name: 'Other', value: 20 }] },
  },
  progress: {
    name: 'Progress bars', use: 'goals as percentages (0 to 100)',
    fields: { title: 'text?', items: { list: { name: 'text', value: 'number' }, from: [1, 4] } },
    example: { title: 'Monthly goals', items: [{ name: 'Sales', value: 82 }, { name: 'New customers', value: 64 }, { name: 'Renewals', value: 91 }] },
  },
  indicators: {
    name: 'Numbers side by side', use: 'two or three results side by side',
    fields: { items: { list: { value: 'text', label: 'text' }, from: [2, 3] } },
    example: { items: [{ value: '3x', label: 'faster' }, { value: '98%', label: 'on time' }, { value: '12h', label: 'free per week' }] },
  },
  steps: {
    name: 'Step by step', use: 'how it works, in stages',
    fields: { items: { list: { name: 'text', support: 'text?' }, from: [2, 4] } },
    example: { items: [{ name: 'Connect', support: 'Your bank' }, { name: 'Review', support: 'What matters' }, { name: 'Done', support: 'Month closed' }] },
  },
  tasks: {
    name: 'Task list', use: 'things being completed one by one',
    fields: { title: 'text', items: { texts: [2, 5] } },
    example: { title: 'Month end close', items: ['Check statements', 'Sort invoices', 'Send to the accountant'] },
  },
  toggles: {
    name: 'Toggles', use: 'automations or options being switched on',
    fields: { title: 'text?', items: { list: { name: 'text', support: 'text?' }, from: [2, 4] } },
    example: { title: 'Automations', items: [{ name: 'Billing', support: 'Reminds the client' }, { name: 'Reconciliation', support: 'Every day at 7 am' }, { name: 'Report', support: 'Every Monday' }] },
  },
  conversation: {
    name: 'Chat', use: 'messages exchanged, support or chat',
    fields: { messages: { list: { from: ['one', 'customer', 'brand'], text: 'text' }, from: [2, 4] } },
    example: { messages: [{ from: 'customer', text: 'Any time tomorrow?' }, { from: 'brand', text: 'Yes, at 10 am or 3 pm.' }, { from: 'customer', text: '3 pm works!' }] },
  },
  search: {
    name: 'Search', use: 'someone typing and results showing up',
    fields: { typed: 'text', results: { list: { icon: 'icon', name: 'text', support: 'text?' }, from: [1, 3] } },
    example: { typed: 'supplier invoice', results: [{ icon: 'receipt_long', name: 'Invoice 2210', support: 'Stationery, $480' }, { icon: 'description', name: 'Annual contract', support: 'Signed in March' }] },
  },
  form: {
    name: 'Form', use: 'a sign-up being filled in',
    fields: { title: 'text', fields: { list: { label: 'text', value: 'text' }, from: [1, 3] }, button: 'text' },
    example: { title: 'Create account', fields: [{ label: 'Name', value: 'Marina Costa' }, { label: 'E-mail', value: 'marina@company.com' }], button: 'Start' },
  },
  comparison: {
    name: 'Before and after', use: 'the old way against the new one',
    fields: { beforeTitle: 'text', before: { texts: [2, 4] }, afterTitle: 'text', after: { texts: [2, 4] } },
    example: { beforeTitle: 'Before', before: ['Manual spreadsheet', 'Bill overdue', 'Weekend lost'], afterTitle: 'After', after: ['All automatic', 'Heads up first', 'Month closed on Friday'] },
  },
  table: {
    name: 'Comparison table', use: 'what the brand has and the alternative does not',
    fields: { column1: 'text', column2: 'text', lines: { list: { name: 'text', has1: 'yes', has2: 'yes' }, from: [2, 5] } },
    example: { column1: 'Lumo', column2: 'Spreadsheet', lines: [{ name: 'Automatic statement', has1: true, has2: false }, { name: 'Due date reminder', has1: true, has2: false }, { name: 'Reports', has1: true, has2: true }] },
  },
  price: {
    name: 'Price', use: 'a plan with its price and what it includes',
    fields: { plan: 'text', value: 'text', period: 'text?', items: { texts: [2, 4] }, button: 'text' },
    example: { plan: 'Professional', value: '$49', period: 'per month', items: ['Unlimited users', 'Reports', 'Support'], button: 'Subscribe' },
  },
  testimonial: {
    name: 'Testimonial', use: 'a customer quote (never invented); `photo` only with the id of an image the person sent (face or company logo)',
    fields: { phrase: 'text', name: 'text', jobTitle: 'text?', photo: 'text?' },
    example: { phrase: 'I closed the month in one afternoon.', name: 'Sample client', jobTitle: 'Bakery owner' },
  },
  calendar: {
    name: 'Calendar', use: 'dates marked in the month (days 1 to 31)',
    fields: { month: 'text', days: { numbers: [1, 8] }, caption: 'text?' },
    example: { month: 'March', days: [5, 12, 19, 26], caption: 'Charges sent' },
  },
  board: {
    name: 'Task board', use: 'stages of a flow, in columns',
    fields: { columns: { list: { name: 'text', items: { texts: [1, 3] } }, from: [2, 3] } },
    example: { columns: [{ name: 'To do', items: ['Proposal', 'Contract'] }, { name: 'Doing', items: ['Visit'] }, { name: 'Done', items: ['Quote'] }] },
  },
  file: {
    name: 'File upload', use: 'a document being uploaded and processed',
    fields: { name: 'text', detail: 'text', status: 'text' },
    example: { name: 'extrato-marco.pdf', detail: '2,4 MB', status: 'Read and checked' },
  },
  terminal: {
    name: 'Terminal', use: 'commands of a technical product',
    fields: { lines: { texts: [2, 5] } },
    example: { lines: ['$ lumo connect bank', 'Connected', '$ lumo close march', 'Month closed'] },
  },
  button: {
    name: 'Button', use: 'the call to action, with the cursor clicking',
    fields: { label: 'text', icon: 'icon?' },
    example: { label: 'Try it free', icon: 'arrow_forward' },
  },
  names: {
    name: 'Rotating names', use: 'who it integrates with or who it serves',
    fields: { names: { texts: [2, 5] } },
    example: { names: ['Banks', 'Invoices', 'Accountant'] },
  },
  toast: {
    name: 'Notification with action', use: 'a quick confirmation with a button, such as "Undo"',
    fields: { icon: 'icon', title: 'text', detail: 'text', action: 'text' },
    example: { icon: 'check_circle', title: 'Invoice sent', detail: 'To Lumo Ltd, today at 14:20', action: 'Undo' },
  },
  profile: {
    name: 'Profile', use: 'a person or customer, with initials instead of a photo',
    fields: { name: 'text', role: 'text', state: 'text', button: 'text' },
    example: { name: 'Marina Costa', role: 'Finance director', state: 'Available now', button: 'Send message' },
  },
  team: {
    name: 'Team', use: 'who works together, as circles with initials',
    fields: { title: 'text', names: { texts: [2, 5] }, more: 'text?' },
    example: { title: 'Finance team', names: ['Marina Costa', 'Rafael Lima', 'Ana Souza', 'Caio Alves'], more: '+3' },
  },
  payment: {
    name: 'Payment card', use: 'the credit card that pays or receives',
    fields: { bank: 'text?', final: 'text', name: 'text', expiry: 'text' },
    example: { bank: 'Lumo Card', final: '4242', name: 'Marina Costa', expiry: '08/29' },
  },
  receipt: {
    name: 'Receipt', use: 'what was paid, item by item, with the total',
    fields: { title: 'text', items: { list: { name: 'text', value: 'text' }, from: [2, 5] }, total: 'text' },
    example: { title: 'Receipt 1042', items: [{ name: 'Pro plan', value: '$189.00' }, { name: 'Extra users (3)', value: '$57.00' }, { name: 'Taxes', value: '$12.30' }], total: '$258.30' },
  },
  active_plan: {
    name: 'Active plan', use: 'someone\'s subscription, with the renewal and how much was used',
    fields: { plan: 'text', status: 'text', renewal: 'text', label: 'text', usage: 'number' },
    example: { plan: 'Pro plan', status: 'Active', renewal: 'Renews on March 12', label: 'Invoices issued', usage: 72 },
  },
  tabs: {
    name: 'Tabs', use: 'switching views inside the product, with the chosen tab sliding',
    fields: { items: { texts: [2, 4] }, active: 'number', content: 'text' },
    example: { items: ['Summary', 'Entrances', 'Exits'], active: 1, content: '$48,200 received this month' },
  },
  command: {
    name: 'Command bar', use: 'the Ctrl K shortcut of the product, finding anything by typing',
    fields: { typed: 'text', results: { list: { icon: 'icon', name: 'text', shortcut: 'text' }, from: [2, 5] } },
    example: { typed: 'new inv', results: [{ icon: 'receipt_long', name: 'New invoice', shortcut: 'N' }, { icon: 'group', name: 'New client', shortcut: 'C' }, { icon: 'upload_file', name: 'Import invoices', shortcut: 'I' }] },
  },
  code: {
    name: 'Code snippet', use: 'a piece of code or configuration, with one highlighted line (highlight = line number, 0 for none)',
    fields: { file: 'text', lines: { texts: [2, 6] }, highlight: 'number' },
    example: { file: 'cobrar.ts', lines: ['const invoice = await create({', '  client: "lumo",', '  amount: 258.3,', '});', 'await send(invoice);'], highlight: 5 },
  },
  timeline: {
    name: 'Timeline', use: 'what happened and when, in order',
    fields: { title: 'text', items: { list: { data: 'text', text: 'text' }, from: [3, 5] } },
    example: { title: 'Order 1042', items: [{ data: '09:12', text: 'Order received' }, { data: '09:40', text: 'Payment approved' }, { data: '14:05', text: 'Out for delivery' }, { data: '16:30', text: 'Delivered' }] },
  },
  rating: {
    name: 'Rating', use: 'the customer score, in stars, with a phrase',
    fields: { score: 'number', summary: 'text', phrase: 'text' },
    example: { score: 4.8, summary: '1,240 reviews', phrase: 'I stopped wasting time on spreadsheets.' },
  },
  meta: {
    name: 'Goal gauge', use: 'how much of the goal was reached, on an arc gauge',
    fields: { label: 'text', value: 'text', meta: 'text', progress: 'number' },
    example: { label: 'Sales this month', value: '$82k', meta: 'Goal: $100k', progress: 82 },
  },
  funnel: {
    name: 'Funnel', use: 'how many move on at each stage, start to end (pct 0 to 100)',
    fields: { title: 'text', stages: { list: { name: 'text', value: 'text', pct: 'number' }, from: [3, 5] } },
    example: { title: 'From click to purchase', stages: [{ name: 'Visits', value: '12,400', pct: 100 }, { name: 'Sign-ups', value: '3,100', pct: 62 }, { name: 'Trials', value: '1,240', pct: 38 }, { name: 'Clients', value: '410', pct: 18 }] },
  },
  heatmap: {
    name: 'Heat map', use: 'when something happens most, day by day (values 0 to 100, 7 per week)',
    fields: { title: 'text', values: { numbers: [14, 35] } },
    example: { title: 'Activity in recent weeks', values: [10, 35, 60, 80, 55, 20, 5, 15, 45, 70, 95, 65, 25, 10, 20, 40, 85, 100, 75, 30, 8, 12, 50, 65, 90, 60, 18, 6] },
  },
  status: {
    name: 'System status', use: 'everything working, service by service',
    fields: { summary: 'text', items: { list: { name: 'text', state: 'text' }, from: [3, 5] } },
    example: { summary: 'All systems operational', items: [{ name: 'App', state: 'Operational' }, { name: 'Charges', state: 'Operational' }, { name: 'Invoices', state: 'Operational' }, { name: 'Bank integration', state: 'Operational' }] },
  },
  date_range: {
    name: 'Date picker', use: 'picking a period in the calendar (startsOn = weekday the month starts on, 0 Sunday)',
    fields: { month: 'text', startsOn: 'number', start: 'number', end: 'number' },
    example: { month: 'March 2026', startsOn: 0, start: 9, end: 16 },
  },
  image: {
    name: 'Image', use: 'a picture or screenshot the person sent or that came from their site',
    fields: { file: 'text', caption: 'text?', description: 'text?', shape: ['one', 'cover', 'contain'], zoom: 'number', x: 'number', y: 'number', corner: ['one', 'square', 'soft', 'round'], frame: ['one?', ...FRAMES], position: ['one?', ...PHONE_POSITIONS], device: ['one?', ...DEVICE_COLORS], style: ['one?', ...CARD_STYLES], screen: 'color?', screenUntil: 'color?', entrance: ['one?', ...CARD_ENTRANCES], pace: ['one?', ...ENTRANCE_PACES] },
    example: { file: 'i1', caption: 'Product name', description: 'One line that explains what it does.', shape: 'contain', zoom: 100, x: 50, y: 50, corner: 'soft' },
    personOnly: true,
  },
};

/** At most this many image cards per video, so it does not turn into a photo album (applies to the AI and the code). */
export const MAX_IMAGE_CARDS = 3;

export const CARDS = Object.keys(CATALOG) as CardKind[];
/** What the AI can choose: without the cards only the person builds (image). */
export const AI_CARDS = CARDS.filter((t) => !CATALOG[t].personOnly);
/** How the gallery groups the cards. A new card needs a group: TypeScript enforces it. */
export const CARD_GROUPS = ['Data', 'Flow', 'Product', 'Sale'] as const;
export const CARD_GROUP: Record<CardKind, (typeof CARD_GROUPS)[number]> = {
  metric: 'Data', lines: 'Data', columns: 'Data', donut: 'Data', progress: 'Data', indicators: 'Data', activity: 'Data', calendar: 'Data',
  steps: 'Flow', tasks: 'Flow', board: 'Flow', file: 'Flow', toggles: 'Flow',
  notification: 'Product', notifications: 'Product', list: 'Product', button: 'Product', conversation: 'Product', search: 'Product', form: 'Product', terminal: 'Product',
  comparison: 'Sale', table: 'Sale', price: 'Sale', testimonial: 'Sale', names: 'Sale',
  code: 'Product', timeline: 'Flow', rating: 'Sale', meta: 'Data', funnel: 'Data', heatmap: 'Data', status: 'Product', date_range: 'Product',
  image: 'Product', toast: 'Product', profile: 'Product', team: 'Product', payment: 'Sale', receipt: 'Sale', active_plan: 'Sale', tabs: 'Product', command: 'Product',
};

export const CARD_NAMES = Object.fromEntries(CARDS.map((t) => [t, CATALOG[t].name])) as Record<CardKind, string>;

const MAX_LETTERS = 120;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const full = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const between = (v: unknown, [min, max]: [number, number]): v is unknown[] => Array.isArray(v) && v.length >= min && v.length <= max;

function readFields(type: string, fields: Record<string, Field>, raw: Record<string, unknown>, errors: string[]) {
  const result: Record<string, unknown> = {};
  const needs = (name: string) => errors.push(`the card "${type}" needs "${name}".`);
  for (const [name, field] of Object.entries(fields)) {
    const v = raw[name];
    // the text arrives inside JSON: an invisible character hidden as an escape is removed here
    const text = (x: unknown) => (x as string).replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, MAX_LETTERS);
    if (field === 'text' || field === 'text?') {
      if (full(v)) result[name] = text(v);
      else if (field === 'text') needs(name);
    } else if (field === 'icon' || field === 'icon?') {
      if (full(v)) result[name] = ICONS.includes(v) ? v : ICONS[0];
      else if (field === 'icon') needs(name);
    } else if (field === 'color?') {
      // the color goes into an SVG drawing: only `#rrggbb`, nothing else
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) result[name] = v.toLowerCase();
    } else if (field === 'number') {
      if (number(v)) result[name] = v;
      else needs(name);
    } else if (field === 'yes') result[name] = v === true;
    else if (Array.isArray(field)) {
      if (field.slice(1).includes(v as string)) result[name] = v;
      else if (field[0] !== 'one?') needs(name);
    } else if ('list' in field) {
      const { list, from } = field as Extract<Field, { list: unknown }>;
      if (!between(v, from)) errors.push(`the card "${type}" takes from ${from[0]} a ${from[1]} in "${name}".`);
      else result[name] = v.map((item) => readFields(type, list, object(item) ? item : {}, errors));
    } else {
      const texts = 'texts' in field;
      const limits = texts ? (field as { texts: [number, number] }).texts : (field as { numbers: [number, number] }).numbers;
      if (between(v, limits) && v.every(texts ? full : number)) result[name] = texts ? v.map(text) : v;
      // an empty or broken optional is just left out: the card works without it
      else if (!(field as { optional?: boolean }).optional) errors.push(`the card "${type}" takes from ${limits[0]} a ${limits[1]} in "${name}".`);
    }
  }
  return result;
}

/** Rebuilds the card with only the known fields. An error comes as a sentence, for whoever wrote the plan. */
export function readCard(raw: unknown): { card: Card; errors: [] } | { card?: undefined; errors: string[] } {
  if (!object(raw) || !(CARDS as readonly unknown[]).includes(raw.type))
    return { errors: [`card "${object(raw) ? raw.type : raw}" does not exist. Use ${CARDS.join(', ')}.`] };
  const type = raw.type as CardKind;
  const errors: string[] = [];
  const fields = readFields(type, CATALOG[type].fields, raw, errors);
  return errors.length ? { errors } : { card: { type, ...fields } as unknown as Card, errors: [] };
}

/** Card from what the AI sends: the type and the content as JSON. */
export function cardOf(type: unknown, content: unknown): Card | undefined {
  if (typeof content !== 'string' || content.length > 2000) return undefined;
  try {
    const data: unknown = JSON.parse(content);
    return object(data) ? readCard({ ...data, type }).card : undefined;
  } catch {
    return undefined;
  }
}

/** Card coming from the AI: what only the person picks (image) does not count, even if it sends it. */
export function aiCard(type: unknown, content: unknown): Card | undefined {
  const card = cardOf(type, content);
  return card && !CATALOG[card.type].personOnly ? card : undefined;
}

/** One line per card for the prompt: name, when to use and a content example. */
export const catalogAsText = () => AI_CARDS.map((t) => `- ${t} (${CATALOG[t].use}): ${JSON.stringify(CATALOG[t].example)}`).join('\n');
