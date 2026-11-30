// Frozen clock for preservation fixtures. The market valuation (price-engine age factor),
// boost ranking and the "danas" collection read the current date, so fixtures recorded on F
// are only comparable when observations run at the same instant.
export const FIXED_NOW = Date.parse("2026-11-30T12:00:00.000Z");

const RealDate = Date;

/** Replaces the global Date so `new Date()` and `Date.now()` return `now`. Returns a restore function. */
export function freezeDate(now = FIXED_NOW) {
  class FrozenDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(now);
      else super(...(args as [string | number | Date]));
    }
    static now() { return now; }
  }
  globalThis.Date = FrozenDate as DateConstructor;
  return () => { globalThis.Date = RealDate; };
}
