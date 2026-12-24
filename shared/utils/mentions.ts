/**
 * An @name in prose: not part of an address (me@acme.com), a path or package (@types/node), or a link's text
 * (`[@ann](…)`, how migrated text names people on another server). A full stop or dash after it isn't in it.
 */
export const MENTION = /(?<![\w@/.[-])@([\w-](?:[\w.-]*[\w-])?)(?![\w/@]|[.-]\w)/g

/** The names @mentioned in prose, each once. */
export const mentionsIn = (prose: string) => [...new Set([...prose.matchAll(MENTION)].map(m => m[1]!))]
