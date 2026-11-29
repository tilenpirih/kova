// Shorthands for templates, in the user's time zone and formats (stores/dates.ts). Call them while rendering.

/** "3 days ago". */
export const timeAgo = (iso: string) => useDates().ago(iso)

/** "29.11.2026 14:30", for a title next to timeAgo. */
export const fullDate = (iso: string) => useDates().datetime(iso)

/** "November 29, 2026". */
export const authorDay = (iso: string) => useDates().long(iso)
