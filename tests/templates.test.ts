import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanTemplateBody, cleanTemplateHotels } from '../lib/templates.ts';

test('a template keeps the whole offer without the customer', () => {
  const t = cleanTemplateBody({
    name: '  Antalya 7 gecə ', destination: 'Antalya, Türkiyə', nights: '7', adults: 2, children: 1,
    expiryDays: '7', includes: ['flight', 'hotel', 'bogus'],
    hotels: [{ name: 'Titanic Mardan Palace', stars: 5, mealType: 'UAI', imageUrl: 'https://x.test/a.jpg', price: '1 450', currency: 'EUR', priceType: 'total', note: 'Dəniz mənzərəsi', sharePhoto: true }],
    clientName: 'Leyla', clientPhone: '+994501234567', startDate: '2027-06-14',
  });
  assert.equal(t.name, 'Antalya 7 gecə');
  assert.equal(t.nights, 7);
  assert.equal(t.children, 1);
  assert.equal(t.expiry_days, 7);
  assert.deepEqual(t.includes, ['flight', 'hotel']);
  assert.equal(t.hotels.length, 1);
  assert.equal(t.hotels[0].price, '1450');
  assert.equal(t.hotels[0].currency, 'EUR');
  assert.equal(t.hotels[0].priceType, 'total');
  assert.equal(t.hotels[0].sharePhoto, true);
  assert.ok(!('clientName' in t) && !('clientPhone' in t) && !('startDate' in t));
});

test('hotel rows without a name are dropped and bad values fall back', () => {
  const h = cleanTemplateHotels([
    { name: '' },
    { name: 'Rixos', stars: 9, mealType: 'XX', currency: 'GBP', imageUrl: 'javascript:alert(1)', sharePhoto: true },
    'junk',
  ]);
  assert.equal(h.length, 1);
  assert.equal(h[0].stars, 5);
  assert.equal(h[0].mealType, 'AI');
  assert.equal(h[0].currency, 'AZN');
  assert.equal(h[0].imageUrl, '');
  assert.equal(h[0].sharePhoto, false);
});
