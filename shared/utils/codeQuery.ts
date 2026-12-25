/**
 * What a code search asks for: the text as typed, and where, from its `path:` words: `path:server/` is any path with
 * "server/" in it, `path:*.vue` one that ends so (a star makes it the whole path). Several mean any of them. With
 * nothing but `path:` words, they are the text.
 */
export function codeQuery(typed: string) {
  const q = typed.trim().slice(0, 200)
  const paths: string[] = []
  const text = q.replace(/(?:^|\s)path:(\S+)/gi, (_, path: string) => {
    paths.push(path)
    return ''
  }).trim()
  return text ? { text, paths: paths.slice(0, 5) } : { text: q, paths: [] }
}
