import type { IssueField } from '../types/issues.ts'

// An issue form's answers (ISSUE_TEMPLATE/*.yml): a text, or the options ticked. Tested in test/templates.test.ts.
export type Answers = Record<string, string | string[]>

const many = (f: IssueField) => f.type === 'checkboxes' || (f.type === 'dropdown' && f.multiple)
export function freshAnswers(fields: IssueField[]): Answers {
  return Object.fromEntries(fields.filter(f => f.type !== 'markdown').map(f => [f.id, many(f) ? (f.type === 'dropdown' && f.value ? [f.value] : []) : f.value]))
}

/** The questions still to answer: a required one that's empty, or a box that has to be ticked. */
export function unanswered(fields: IssueField[], answers: Answers) {
  return fields.filter(f => f.type !== 'markdown' && (
    f.type === 'checkboxes'
      ? f.options.some(o => o.required && !answers[f.id]?.includes(o.label))
      : f.required && !(answers[f.id]?.length && String(answers[f.id]).trim())
  ))
}

/** The issue's text, as GitHub writes it: each question a heading over its answer. */
export function formBody(fields: IssueField[], answers: Answers) {
  return fields.filter(f => f.type !== 'markdown').map(f => {
    const answer = answers[f.id] ?? ''
    const text = (Array.isArray(answer) ? answer.join(', ') : answer).trim()
    // A fence longer than any in the answer.
    const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1)))
    const shown = f.type === 'checkboxes'
      ? f.options.map(o => `- [${answer.includes(o.label) ? 'x' : ' '}] ${o.label}`).join('\n')
      : !text ? '_No response_' : f.render ? `${fence}${f.render}\n${text}\n${fence}` : text // i18n: part of the issue, in GitHub's words
    return `### ${f.label}\n\n${shown}`
  }).join('\n\n')
}
