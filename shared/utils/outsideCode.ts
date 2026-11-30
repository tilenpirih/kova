/**
 * `fn` applied to the markdown outside code (``` and ~~~ fences, `inline` spans), so #12 and @name written in code (a
 * suggestion's `@click`, say) stay as typed.
 */
// ponytail: fences closed by the same kind of line, indented code blocks count as text; a markdown parser's tokens if that bites.
export function outsideCode(text: string, fn: (prose: string) => string) {
  return text.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$|`[^`\n]+`)/m).map((part, i) => i % 2 ? part : fn(part)).join('')
}
