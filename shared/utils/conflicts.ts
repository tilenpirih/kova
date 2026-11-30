/** A line git's conflict markers start: <<<<<<< ours, =======, >>>>>>> theirs. */
export const CONFLICT_MARKER = /^(?:<{7}|>{7})(?: |$)|^={7}$/m
