/**
 * What Enter at the end of `line` starts the next one with: another item of its list ("- ", "3. ", "- [ ] ", "> ").
 * An empty string: the item is empty, so the list ends there. undefined: the line is in no list.
 */
export function nextItem(line: string) {
  const [, indent = '', marker = '', gap = '', task = '', rest] = /^(\s*)([-*+>]|\d{1,9}[.)])(\s+)(\[[ x]\]\s+)?(\S.*)?$/i.exec(line) ?? []
  if (!marker)
    return
  if (!rest)
    return ''
  const number = /^(\d+)([.)])$/.exec(marker)
  return `${indent}${number ? `${Number(number[1]) + 1}${number[2]}` : marker}${gap}${task ? '[ ] ' : ''}`
}
