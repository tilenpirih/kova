import assert from 'node:assert/strict'
import { it } from 'node:test'
import { brandColor, KOVA_BLUE, siteTheme, THEMES } from '../shared/themes.ts'

it('a site has its picked theme, else its own colour if it set one before themes, else Kova', () => {
  assert.equal(siteTheme({ theme: 'nord', color: '' }), 'nord')
  assert.equal(siteTheme({ theme: 'custom', color: '#123456' }), 'custom')
  assert.equal(siteTheme({ theme: '', color: '#123456' }), 'custom')
  assert.equal(siteTheme({ theme: '', color: '' }), 'kova')
  assert.equal(siteTheme({ theme: 'gone', color: '' }), 'kova')
})

it('the logo is drawn in the theme\'s light accent, or the site\'s own colour', () => {
  assert.equal(brandColor({ theme: '', color: '' }), KOVA_BLUE)
  assert.equal(brandColor({ theme: 'nord', color: '' }), THEMES.nord.light.accent)
  assert.equal(brandColor({ theme: 'custom', color: '#123456' }), '#123456')
  assert.equal(brandColor({ theme: 'custom', color: '' }), KOVA_BLUE)
})

it('every theme names its colours as #rrggbb', () => {
  for (const [name, t] of Object.entries(THEMES)) {
    for (const v of [t.light, t.dark]) {
      for (const color of [v.accent, 'surface' in v ? v.surface : undefined, ...Object.values('colors' in v ? v.colors : {})].filter(Boolean))
        assert.match(color!, /^#[0-9a-f]{6}$/, `${name}: ${color}`)
    }
  }
})
