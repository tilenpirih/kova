import { MENTION } from './mentions.ts'

/**
 * `fn` applied to the markdown outside code (``` and ~~~ fences, `inline` spans), so #12 and @name written in code (a
 * suggestion's `@click`, say) stay as typed.
 */
// ponytail: fences closed by the same kind of line, indented code blocks count as text; a markdown parser's tokens if that bites.
export function outsideCode(text: string, fn: (prose: string) => string) {
  return text.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$|`[^`\n]+`)/m).map((part, i) => i % 2 ? part : fn(part)).join('')
}

/**
 * @names outside code as links to those people on another server (`base`, its address): text migrated from there,
 * whose names aren't the people here who may share them. A link isn't a mention here, so no one is notified either.
 */
export function linkMentions(text: string, base: string) {
  return outsideCode(text, prose => prose.replace(MENTION, `[@$1](${base}/$1)`))
}
