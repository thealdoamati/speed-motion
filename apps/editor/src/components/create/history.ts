/** Video undo and redo on the Create screen. */
export interface History<T> {
  before: T[];
  now: T;
  after: T[];
}
export const begin = <T>(now: T): History<T> => ({ before: [], now, after: [] });
export const change = <T>(h: History<T>, now: T): History<T> => ({ before: [...h.before, h.now], now, after: [] });
export const undo = <T>(h: History<T>): History<T> =>
  h.before.length ? { before: h.before.slice(0, -1), now: h.before[h.before.length - 1], after: [h.now, ...h.after] } : h;
export const redo = <T>(h: History<T>): History<T> =>
  h.after.length ? { before: [...h.before, h.now], now: h.after[0], after: h.after.slice(1) } : h;
