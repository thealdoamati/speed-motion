/** JSON Schema shortcuts in the format structured outputs accepts (everything required, nothing extra). */
export const text = (description?: string) => ({ type: 'string' as const, ...(description && { description }) });
export const number = (description?: string) => ({ type: 'number' as const, ...(description && { description }) });
export const one = (value: string) => ({ type: 'string' as const, const: value });
export const option = (values: readonly string[]) => ({ type: 'string' as const, enum: [...values] });
export const list = (items: object) => ({ type: 'array' as const, items });
export const object = (properties: Record<string, object>) => ({
  type: 'object' as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
