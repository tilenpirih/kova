// The server's t() is wordbake's, auto-imported by Nitro. Utils that tests run with plain node (git.ts, forges.ts) get
// this one instead: the English text, its placeholders filled.
;(globalThis as any).t = (key: string, params: Record<string, unknown> = {}) =>
  key.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
