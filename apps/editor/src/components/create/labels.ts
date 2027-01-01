import type { PlanCard } from '../../video/plan';

/** Card texts, one field per line, to edit without a special form. */
export function cardFields(card: PlanCard): { label: string; value: string; swap: (v: string) => PlanCard }[] {
  const LABELS: Record<string, string> = { phrase: 'Phrase', jobTitle: 'Job title', month: 'Month', caption: 'Caption', total: 'Total', plan: 'Plan', period: 'Period', button: 'Button', typed: 'Typed', beforeTitle: 'Before title', afterTitle: 'After title', column1: 'Column 1', column2: 'Column 2', before: 'Before', after: 'After', items: 'Item', lines: 'Line', points: 'Points', bars: 'Bars', days: 'Days', captions: 'Captions', from: 'From', title: 'Title', detail: 'Detail', time: 'Time', label: 'Caption', value: 'Number', change: 'Change', status: 'Status', name: 'Name', support: 'Description', text: 'Text' };
  const fields: ReturnType<typeof cardFields> = [];
  const loose = card as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(loose)) {
    if (key === 'type' || key === 'icon') continue;
    if (typeof value === 'string') fields.push({ label: card.type === 'button' ? 'On the button' : (LABELS[key] ?? key), value, swap: (v) => ({ ...loose, [key]: v }) as unknown as PlanCard });
    if (!Array.isArray(value)) continue;
    // numbers stay together in one field: "30, 42, 38"
    if (typeof value[0] === 'number') {
      const numbers = (v: string) => v.split(/[;,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0);
      fields.push({ label: LABELS[key] ?? key, value: value.join(', '), swap: (v) => ({ ...loose, [key]: numbers(v) }) as unknown as PlanCard });
      continue;
    }
    value.forEach((item, i) => {
      const by = (next: unknown) => ({ ...loose, [key]: value.map((x, n) => (n === i ? next : x)) }) as unknown as PlanCard;
      if (typeof item === 'string') fields.push({ label: `${card.type === 'names' ? 'Name' : (LABELS[key] ?? key)} ${i + 1}`, value: item, swap: by });
      else if (item && typeof item === 'object')
        for (const [k, v] of Object.entries(item)) {
          if (k !== 'icon' && k !== 'from' && typeof v === 'string') fields.push({ label: `${LABELS[k] ?? k} ${i + 1}`, value: v, swap: (t) => by({ ...item, [k]: t }) });
          if (typeof v === 'number') fields.push({ label: `${LABELS[k] ?? k} ${i + 1}`, value: String(v), swap: (t) => by({ ...item, [k]: Number(t.replace(',', '.')) || 0 }) });
        }
    });
  }
  return fields;
}
