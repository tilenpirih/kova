/**
 * A number from an address (?page=, ?offset=): a whole one between `least` and `most`, whatever was typed. A page of
 * 1e99 is an offset that neither SQLite nor git reads as a number.
 */
export const whole = (value: unknown, least = 0, most = 1_000_000) => Math.min(most, Math.max(least, Math.trunc(Number(value)) || least))
