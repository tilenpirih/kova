import assert from 'node:assert/strict'
import { it } from 'node:test'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc.js'
import { wallToUtc, zoneOffset } from '../shared/utils/zoneOffset.ts'

dayjs.extend(utc)

it('zoneOffset: the wall clock Intl shows, daylight saving and half hours included, whatever this machine\'s zone', () => {
  const zones = ['UTC', 'Europe/Ljubljana', 'America/New_York', 'America/St_Johns', 'Asia/Kolkata', 'Asia/Kathmandu', 'Australia/Sydney', 'Pacific/Chatham', 'America/Sao_Paulo']
  // Every 6 hours through 2026, and the minutes around Europe's and the US's switches.
  const instants = Array.from({ length: 4 * 365 }, (_, i) => Date.UTC(2026, 0, 1) + i * 6 * 3600_000 + 7 * 60_000 + 13_000)
  for (const switchAt of [Date.UTC(2026, 2, 29, 1), Date.UTC(2026, 9, 25, 1), Date.UTC(2026, 2, 8, 7), Date.UTC(2026, 10, 1, 6)])
    instants.push(switchAt - 60_000, switchAt - 1000, switchAt, switchAt + 1000, switchAt + 60_000)
  for (const zone of zones) {
    // sv-SE writes 2026-03-29 02:07:13.
    const intl = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    for (const ms of instants) {
      // As stores/dates.ts's local(): the instant moved by the offset, read as UTC.
      const ours = dayjs.utc(ms + zoneOffset(ms, zone) * 60_000).format('YYYY-MM-DD HH:mm:ss')
      assert.equal(ours, intl.format(ms), `${zone} at ${new Date(ms).toISOString()}`)
    }
  }
})

it('zoneOffset: a zone Intl doesn\'t know is UTC', () => {
  assert.equal(zoneOffset(Date.UTC(2026, 5, 1), 'Mars/Olympus_Mons'), 0)
  assert.equal(zoneOffset(Date.UTC(2026, 6, 1), 'Europe/Ljubljana'), 120)
  assert.equal(zoneOffset(Date.UTC(2026, 0, 1), 'Asia/Kathmandu'), 345)
})

it('wallToUtc: a wall clock there as the instant, back and forth, around the clock changes too', () => {
  assert.equal(new Date(wallToUtc('2026-07-01', '14:30', 'Europe/Ljubljana')).toISOString(), '2026-07-01T12:30:00.000Z')
  assert.equal(new Date(wallToUtc('2026-01-01', '00:00', 'America/New_York')).toISOString(), '2026-01-01T05:00:00.000Z')
  assert.equal(new Date(wallToUtc('2026-03-29', '03:30', 'Europe/Ljubljana')).toISOString(), '2026-03-29T01:30:00.000Z', 'just after the spring change')
  assert.equal(new Date(wallToUtc('2026-03-29', '01:30', 'Europe/Ljubljana')).toISOString(), '2026-03-29T00:30:00.000Z', 'just before it')
  assert.equal(new Date(wallToUtc('2026-03-30', '00:00', 'Europe/Ljubljana')).getTime() - wallToUtc('2026-03-29', '00:00', 'Europe/Ljubljana'), 23 * 3600_000, 'that day is 23 hours')
  for (const zone of ['Asia/Kathmandu', 'America/St_Johns', 'Australia/Sydney', 'UTC']) {
    for (let day = 1; day <= 365; day += 7) {
      const at = new Date(Date.UTC(2026, 0, day, 9, 15))
      const date = at.toISOString().slice(0, 10)
      const ms = wallToUtc(date, '09:15', zone)
      assert.equal(dayjs.utc(ms + zoneOffset(ms, zone) * 60_000).format('YYYY-MM-DD HH:mm'), `${date} 09:15`, `${zone} ${date}`)
    }
  }
})
