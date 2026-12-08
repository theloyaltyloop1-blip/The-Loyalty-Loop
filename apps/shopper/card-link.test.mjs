import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardSlugFromUrl } from './src/card-link.ts';

test('opens a shop from its join link', () => {
  assert.equal(cardSlugFromUrl('https://www.the-loyalty-loop.com/card/milk-balham-ab12'), 'milk-balham-ab12');
  assert.equal(cardSlugFromUrl('https://www.the-loyalty-loop.com/card/Milk-Balham?src=web'), 'milk-balham');
  assert.equal(cardSlugFromUrl('https://the-loyalty-loop.com/card/farm-1/'), 'farm-1');
  assert.equal(cardSlugFromUrl('loyaltyloop://card/farm-1'), 'farm-1');
});

test('ignores everything else', () => {
  for (const url of [
    null, undefined, '', 'loyaltyloop://widget/qr', 'https://www.the-loyalty-loop.com/dashboard/shop/x',
    'https://evil.com/card/x', 'https://www.the-loyalty-loop.com.evil.com/card/x', 'http://www.the-loyalty-loop.com/card/x',
    'https://www.the-loyalty-loop.com/card/', 'https://www.the-loyalty-loop.com/card/a/b', 'https://www.the-loyalty-loop.com/card/a b',
    'https://www.the-loyalty-loop.com/card/' + 'a'.repeat(101),
  ]) assert.equal(cardSlugFromUrl(url), null, String(url));
});
