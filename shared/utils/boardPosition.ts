// Where a card is on a board: a number, so moving one changes only its own. New ones come on top.

/** Between a card and the next one: less, and the server makes room (issueChange.ts). */
export const TIGHT_GAP = 0.01

/** For a card dropped between two (undefined: at that end of the column): half-way. */
export function positionBetween(prev?: number, next?: number) {
  if (prev === undefined)
    return next === undefined ? 0 : next - 1
  return next === undefined ? prev + 1 : (prev + next) / 2
}

/** The server moved the cards after it to make room, so their numbers here are old: ask again. */
export const isTight = (prev?: number, next?: number) => prev !== undefined && next !== undefined && next - prev < 2 * TIGHT_GAP
