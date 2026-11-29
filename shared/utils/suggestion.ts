/**
 * The lines a review comment's ```suggestion block proposes for its line: [] deletes the line. undefined: it has
 * no such block.
 */
export function suggestionOf(text: string): string[] | undefined {
  const match = /^```suggestion[^\n]*\n([\s\S]*?)^```[ \t]*$/m.exec(text.replace(/\r\n/g, '\n'))
  if (!match)
    return
  const body = match[1]!
  return body === '' ? [] : body.replace(/\n$/, '').split('\n')
}
