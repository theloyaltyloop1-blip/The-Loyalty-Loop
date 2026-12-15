const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const code = ts.transpileModule(fs.readFileSync(`${__dirname}/discover-lists.ts`, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
const helper = { exports: {} }
new Function('module', 'exports', code)(helper, helper.exports)
const { discoverCategory, categoryTiles, newShops, openNowShops } = helper.exports
const shop = (id, category, created_at) => ({ id, category, created_at })

test('categories map onto the website seven, unknown and empty count as Other', () => {
  assert.equal(discoverCategory(shop('a', 'Café')), 'Café')
  assert.equal(discoverCategory(shop('b', ' cafe ')), 'Café')
  assert.equal(discoverCategory(shop('c', 'restaurant')), 'Restaurant')
  assert.equal(discoverCategory(shop('d', 'Florist')), 'Other')
  assert.equal(discoverCategory(shop('e', null)), 'Other')
})

test('tiles keep the website order and skip empty categories', () => {
  const tiles = categoryTiles([shop('a', 'Restaurant'), shop('b', 'Café'), shop('c', 'Florist'), shop('d', 'Café')])
  assert.deepEqual(tiles.map(t => [t.category, t.shops.length]), [['Café', 2], ['Restaurant', 1], ['Other', 1]])
  assert.deepEqual(categoryTiles([]), [])
})

test('new shops: last 30 days, newest first, undated left out', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')
  const list = newShops([shop('old', 'Café', '2026-10-01T00:00:00Z'), shop('a', 'Café', '2026-12-01T00:00:00Z'), shop('b', 'Café', '2026-12-10T00:00:00Z'), shop('x', 'Café', null)], now)
  assert.deepEqual(list.map(s => s.id), ['b', 'a'])
})

test('open now uses the given check and the limit', () => {
  const shops = [shop('a'), shop('b'), shop('c')]
  assert.deepEqual(openNowShops(shops, s => s.id !== 'b').map(s => s.id), ['a', 'c'])
  assert.equal(openNowShops(shops, () => true, 2).length, 2)
})
