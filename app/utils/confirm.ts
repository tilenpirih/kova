interface Question {
  title: string
  text?: string
  /** What the button does: "Delete", "Revoke". */
  action: string
  /** error (the default) for what can't be undone. */
  color?: string
  /** Asks for their password too, and does this with it; what it throws is said, and it's asked again. */
  password?: (typed: string) => Promise<unknown>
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

/**
 * Does what changes how someone signs in, which the server lets them only within an hour of giving their password
 * (requireConfirmed): asks for it, if it's been longer. undefined: they thought better of it.
 */
export async function withPassword<T>(act: () => Promise<T>) {
  try {
    return await act()
  }
  catch (e) {
    if (!(e as { data?: { data?: { confirm?: boolean } } }).data?.data?.confirm)
      throw e
  }
  const given = await confirmed({
    title: t('Is it still you?'),
    text: t('This changes how your account is signed in to. Your password first; then not again for an hour.'),
    action: t('Continue'),
    color: 'primary',
    password: password => $fetch('/api/me/confirm', { method: 'POST', body: { password } }),
  })
  return given ? act() : undefined
}
