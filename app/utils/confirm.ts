interface Question {
  title: string
  text?: string
  /** What the button does: "Delete", "Revoke". */
  action: string
  /** error (the default) for what can't be undone. */
  color?: string
}

/** Being asked, by the <confirm-dialog> in app.vue. */
export const question = shallowRef<Question & { answer: (yes: boolean) => void }>()

/**
 * Asks before something that can't be undone, and waits for the answer:
 *   if (await confirmed({ title: t('Delete this comment?'), action: t('Delete') })) …
 */
export function confirmed(ask: Question) {
  // Another one still open (two quick clicks): that one is a no.
  question.value?.answer(false)
  return new Promise<boolean>(resolve => {
    question.value = {
      ...ask,
      answer: yes => {
        question.value = undefined
        resolve(yes)
      },
    }
  })
}
