/**
 * The text with the task on `line` (0-based, as renderMarkdown's `data-line` gives it) ticked or not; undefined when
 * that line holds no task, as when the text changed since it was shown.
 */
export function toggleTask(source: string, line: number, checked: boolean) {
  // markdown-it counts lines after turning \r\n into \n; split keeps a line's \r, so the numbers agree.
  const lines = source.split('\n')
  if (!/\[[ x]\]/i.test(lines[line] ?? ''))
    return
  lines[line] = lines[line]!.replace(/\[[ x]\]/i, checked ? '[x]' : '[ ]')
  return lines.join('\n')
}

/** Rendered text whose task checkboxes can be clicked: for whoever may edit it. */
export const tickable = (html: string) => html.replace(/(<input type="checkbox" data-line="\d+") disabled/g, '$1')
