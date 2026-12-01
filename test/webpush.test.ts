import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createPublicKey, verify } from 'node:crypto'
import { it } from 'node:test'
import { encryptPush, vapidAuth, vapidKeys } from '../server/utils/webpush.ts'

it('encrypts a push message as RFC 8291\'s example does, byte for byte', () => {
  const body = encryptPush('When I grow up, I want to be a watermelon', {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  }, {
    asPrivate: Buffer.from('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'base64url'),
    salt: Buffer.from('DGv6ra1nlYgDCS1FRnbzlw', 'base64url'),
  })
  assert.equal(body.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

it('signs a VAPID token the push service can check with our public key', () => {
  const vapid = vapidKeys()
  const header = vapidAuth('https://fcm.googleapis.com/fcm/send/abc', vapid, 'https://kova.example', Date.parse('2026-12-01T00:00:00Z'))
  const [, token, k] = /^vapid t=([^,]+), k=(\S+)$/.exec(header)!
  assert.equal(k, vapid.publicKey)
  const [head, claims, signature] = token!.split('.')
  assert.deepEqual(JSON.parse(Buffer.from(claims!, 'base64url').toString()), { aud: 'https://fcm.googleapis.com', exp: Date.parse('2026-12-01T12:00:00Z') / 1000, sub: 'https://kova.example' })
  const raw = Buffer.from(k!, 'base64url')
  const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') }, format: 'jwk' })
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature!, 'base64url')))
})
