/**
 * What someone wrote in Markdown as one line of plain words, for a feed, a chat or a notification: links by their text,
 * no code blocks, quoted answers, pictures or markers. Empty when there's nothing else in it (a suggestion alone).
 * Close enough, not a parser: the words matter, not every nested bracket.
 */
export function excerpt(markdown: string, length = 280) {
  const words: string[] = []
  let fence = ''
  // More than enough to fill `length`, however much was pasted.
  for (const line of markdown.slice(0, 5000).split('\n')) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (fence ? mark?.startsWith(fence) : mark) {
      fence = fence ? '' : mark!
      continue
    }
    if (fence || /^ {0,3}>/.test(line))
      continue
    words.push(line
      .replace(/^\s*(?:#{1,6}|[-*+]|\d+[.)])\s+(?:\[[ x]\]\s+)?/i, '')
      .replace(/!\[[^[\]]*\]\([^()\s]*\)/g, '')
      .replace(/\[([^[\]]+)\]\([^()\s]*\)/g, '$1')
      .replace(/\*\*|__|~~|`/g, ''))
  }
  const text = words.join(' ').replace(/\s+/g, ' ').trim()
  // Not through the middle of an emoji.
  return text.length > length ? `${text.slice(0, length).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}…` : text
}
