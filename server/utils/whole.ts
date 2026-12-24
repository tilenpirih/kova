/**
 * A number from an address (?page=, ?offset=): a whole one between `least` and `most`, whatever was typed. A page of
 * 1e99 is an offset that neither SQLite nor git reads as a number.
 */
export const whole = (value: unknown, least = 0, most = 1_000_000) => Math.min(most, Math.max(least, Math.trunc(Number(value)) || least))

/** What a table has under a name from an address (?sort=), or under `otherwise`: `constructor` is in no table, though every object has one. */
export const named = <T>(table: Record<string, T>, name: unknown, otherwise: string) => table[Object.hasOwn(table, String(name)) ? String(name) : otherwise]!
