// GitHub's expressions, `${{ github.workflow }}-${{ github.ref }}`: those a workflow's `concurrency` and `run-name` are
// written in, which the server has to work out before any runner has the job. What's in the jobs is the runner's (act).
// Plain node: test/expressions.test.ts. ponytail: no hashFiles, success() and the like, which only a runner can answer.

type Contexts = Record<string, unknown>
type Eval = () => unknown

/** `a.*`: each thing in it; a name after that is asked of every one. */
class Each {
  of: unknown[]
  constructor(of: unknown[]) {
    this.of = of
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const plain = (v: unknown) => v instanceof Each ? v.of : v
const truthy = (v: unknown) => !(v === null || v === false || v === '' || v === 0 || Number.isNaN(v))
const toNumber = (v: unknown) => v === null ? 0 : typeof v === 'boolean' ? Number(v) : typeof v === 'string' ? Number(v.trim() || 0) : typeof v === 'number' ? v : Number.NaN
const toText = (v: unknown) => v === null || v === undefined ? '' : Array.isArray(v) ? 'Array' : isObject(v) ? 'Object' : String(v)
const lower = (v: unknown) => toText(v).toLowerCase()

/** GitHub's `==`: texts whatever their case, unlike kinds as numbers. */
function same(a: unknown, b: unknown) {
  if (typeof a === 'string' && typeof b === 'string')
    return lower(a) === lower(b)
  return typeof a === typeof b && a !== null && b !== null ? a === b : toNumber(a) === toNumber(b)
}

/** A thing's own property, whatever its case, as GitHub finds them. */
function property(of: unknown, name: unknown): unknown {
  if (of instanceof Each)
    return new Each(of.of.map(o => property(o, name)).filter(v => v !== null))
  if (Array.isArray(of))
    return of[toNumber(name)] ?? null
  if (!isObject(of))
    return null
  const key = toText(name)
  const own = Object.hasOwn(of, key) ? key : Object.keys(of).find(k => k.toLowerCase() === key.toLowerCase())
  return own === undefined ? null : of[own] ?? null
}

const each = (of: unknown): Each => new Each(of instanceof Each ? of.of.flatMap(o => each(o).of) : Array.isArray(of) ? of : isObject(of) ? Object.values(of) : [])

const FUNCTIONS: Record<string, (...args: unknown[]) => unknown> = {
  contains: (all, item) => Array.isArray(all) ? all.some(a => same(a, item)) : lower(all).includes(lower(item)),
  startswith: (text, start) => lower(text).startsWith(lower(start)),
  endswith: (text, end) => lower(text).endsWith(lower(end)),
  format: (text, ...args) => toText(text).replace(/\{\{|\}\}|\{(\d+)\}/g, (all: string, n?: string) => n === undefined ? all.charAt(0) : toText(args[Number(n)])),
  join: (all, by = ',') => (Array.isArray(all) ? all : [all]).map(toText).join(toText(by)),
  tojson: value => JSON.stringify(value, null, 2),
  fromjson: text => JSON.parse(toText(text)),
}

const TOKEN = /\s*(?:('(?:[^']|'')*')|(0x[\da-f]+|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)|([a-z_][\w-]*)|(&&|\|\||[=!<>]=|[()[\].,!<>*]))/iy
interface Token { kind: 'text' | 'number' | 'name' | 'sign' | 'end', value: string }

function tokens(source: string) {
  const list: Token[] = []
  TOKEN.lastIndex = 0
  const end = source.trimEnd().length
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex
    const m = TOKEN.exec(source)
    if (!m)
      throw new Error(`Not an expression at "${source.slice(at, at + 20)}"`)
    const [, text, number, name, sign] = m
    list.push(text !== undefined ? { kind: 'text', value: text.slice(1, -1).replaceAll('\'\'', '\'') } : number !== undefined ? { kind: 'number', value: number } : name !== undefined ? { kind: 'name', value: name } : { kind: 'sign', value: sign! })
  }
  return list
}

/** What an expression (without its `${{ }}`) comes to. Throws for one it can't work out. */
export function evaluate(source: string, contexts: Contexts): unknown {
  const list = tokens(source)
  let at = 0
  const peek = () => list[at] ?? { kind: 'end', value: '' }
  const take = (sign: string) => peek().kind === 'sign' && peek().value === sign && !!++at
  const need = (sign: string) => {
    if (!take(sign))
      throw new Error(`"${sign}" missing in ${source}`)
  }

  // As functions, so what && and || leave out isn't worked out.
  function or(): Eval {
    let left = and()
    while (take('||')) {
      const [a, b] = [left, and()]
      left = () => {
        const value = a()
        return truthy(value) ? value : b()
      }
    }
    return left
  }
  function and(): Eval {
    let left = equal()
    while (take('&&')) {
      const [a, b] = [left, equal()]
      left = () => {
        const value = a()
        return truthy(value) ? b() : value
      }
    }
    return left
  }
  function equal(): Eval {
    let left = compare()
    for (;;) {
      const not = take('!=')
      if (!not && !take('=='))
        return left
      const [a, b] = [left, compare()]
      left = () => same(a(), b()) !== not
    }
  }
  function compare(): Eval {
    let left = unary()
    for (;;) {
      const sign = ['<=', '>=', '<', '>'].find(take)
      if (!sign)
        return left
      const [a, b] = [left, unary()]
      left = () => {
        const [x, y] = [a(), b()]
        const [p, q] = typeof x === 'string' && typeof y === 'string' ? [lower(x), lower(y)] : [toNumber(x), toNumber(y)]
        return sign === '<' ? p < q : sign === '>' ? p > q : sign === '<=' ? p <= q : p >= q
      }
    }
  }
  function unary(): Eval {
    if (!take('!'))
      return path()
    const of = unary()
    return () => !truthy(of())
  }
  function path(): Eval {
    let of = value()
    for (;;) {
      const from = of
      if (take('.')) {
        if (take('*')) {
          of = () => each(from())
          continue
        }
        const { kind, value: name } = peek()
        if (kind !== 'name')
          throw new Error(`A name missing after "." in ${source}`)
        at++
        of = () => property(from(), name)
      }
      else if (take('[')) {
        if (take('*')) {
          of = () => each(from())
        }
        else {
          const name = or()
          of = () => property(from(), name())
        }
        need(']')
      }
      else {
        return of
      }
    }
  }
  function value(): Eval {
    if (take('(')) {
      const inside = or()
      need(')')
      return inside
    }
    const { kind, value } = peek()
    at++
    if (kind === 'text')
      return () => value
    if (kind === 'number')
      return () => Number(value)
    if (kind !== 'name')
      throw new Error(`Something missing in ${source}`) // i18n: for the server's log
    if (take('(')) {
      const call = Object.hasOwn(FUNCTIONS, value.toLowerCase()) ? FUNCTIONS[value.toLowerCase()]! : undefined
      if (!call)
        throw new Error(`${value}() isn't known here`)
      const args: Eval[] = []
      while (!take(')')) {
        if (args.length)
          need(',')
        args.push(or())
      }
      return () => call(...args.map(a => plain(a())))
    }
    if (['true', 'false', 'null'].includes(value))
      return () => value === 'null' ? null : value === 'true'
    if (!Object.hasOwn(contexts, value.toLowerCase()))
      throw new Error(`${value} isn't known here`)
    return () => property(contexts, value)
  }

  const all = or()
  if (peek().kind !== 'end')
    throw new Error(`"${peek().value}" where nothing was expected in ${source}`)
  return plain(all())
}

/** A text with its `${{ }}` worked out. Throws if one can't be. */
export function fill(text: string, contexts: Contexts) {
  if (text.length > 5000)
    throw new Error('Too long') // i18n: for the server's log
  // A quote in it may hold braces.
  return text.replace(/\$\{\{((?:[^'}]|'[^']*'|\}(?!\}))*)\}\}/g, (_, source) => toText(evaluate(source, contexts)))
}

/** A yes or no that may be an expression: `true`, or `${{ github.ref != 'refs/heads/main' }}`. */
export function isTrue(value: unknown, contexts: Contexts) {
  return value === true || (typeof value === 'string' && fill(value, contexts).trim().toLowerCase() === 'true')
}
