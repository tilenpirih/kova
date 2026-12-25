// Letters of their own, that no accent comes off of.
const LETTERS: Record<string, string> = { đ: 'd', Đ: 'D', ð: 'd', Ð: 'D', ł: 'l', Ł: 'L', ø: 'o', Ø: 'O', ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', þ: 'th', Þ: 'Th', ı: 'i' }

/** Text in plain letters where it has them ("Žagar" → "Zagar"), for a name that takes only those. */
export const unaccented = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[đðłøßæœþı]/gi, c => LETTERS[c]!)
