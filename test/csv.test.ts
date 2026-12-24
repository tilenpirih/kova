import assert from 'node:assert/strict'
import { it } from 'node:test'
import { csvTable, parseCsv } from '../server/utils/csv.ts'

it('CSV: quotes, the separator, quotes and line breaks in them, and every kind of line end', () => {
  assert.deepEqual(parseCsv('a,b\r\n1,2\n"x, y","say ""hi""\nthere"\n'), [['a', 'b'], ['1', '2'], ['x, y', 'say "hi"\nthere']])
  assert.deepEqual(parseCsv('\uFEFFime;cena\nČaj;1,80\n'), [['ime', 'cena'], ['Čaj', '1,80']])
  assert.deepEqual(parseCsv('a\tb\n\t2\n'), [['a', 'b'], ['', '2']])
  assert.deepEqual(parseCsv('a,b,\n\n1,,'), [['a', 'b', ''], ['1', '', '']])
  assert.deepEqual(parseCsv('a,"never closed\n1,2'), [['a', 'never closed\n1,2']])
  assert.deepEqual(parseCsv('"a"x,b'), [['ax', 'b']])
  assert.deepEqual(parseCsv(''), [])
  assert.equal(parseCsv('a,b\n'.repeat(50), ',', 3).length, 3)
})

it('CSV as a table: escaped, numbers to the right, cut at the rows asked for; one column is no table', () => {
  const escape = (text: string) => text.replace(/</g, '&lt;')
  assert.deepEqual(csvTable('name,price\n<b>,2.5\n', escape), { cut: undefined, html: '<table><thead><tr><th>name</th><th>price</th></tr></thead><tbody><tr><td>&lt;b></td><td align="right">2.5</td></tr></tbody></table>' })
  const long = csvTable(`a,b\n${'1,2\n'.repeat(5)}`, escape, 3)!
  assert.deepEqual([long.cut, long.html.split('<tr>').length - 1], [3, 4])
  assert.equal(csvTable('just\nwords\n', escape), undefined)
  assert.equal(csvTable(`${'a,'.repeat(300)}\n`, escape), undefined)
  assert.equal(csvTable(`${'a,'.repeat(99)}a\n`.repeat(1000), escape)!.cut, 500)
})

it('CSV: quotes without end don\'t take the square of their number', () => {
  const start = performance.now()
  parseCsv('"'.repeat(1_000_001))
  parseCsv('"a'.repeat(500_000))
  parseCsv('","'.repeat(300_000))
  assert.ok(performance.now() - start < 2000)
})
