/**
 * A colour of its own for a name, the same everywhere: its hue from a hash of the name (FNV-1a), saturation and
 * lightness fixed so white initials read on it (≥ 4.5:1) in light and dark. People on one issue look apart.
 */
export function nameColor(name: string) {
  let hash = 0x811C9DC5
  for (const char of name.toLowerCase())
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
  // 50% / 32%: the yellows, the lightest hue, still give 4.5:1 with white.
  return `hsl(${(hash >>> 0) % 360} 50% 32%)`
}

/** "carol" → "C", "dave-kovac" or "Dave Kovač" → "DK". */
export function initials(name: string) {
  const parts = name.split(/[\s._-]+/).filter(Boolean)
  // Whole characters: an emoji's first half draws a box.
  const first = (part = '') => String.fromCodePoint(part.codePointAt(0)!)
  return (parts.length ? first(parts[0]) + (parts.length > 1 ? first(parts.at(-1)) : '') : '').toUpperCase() || '?'
}
