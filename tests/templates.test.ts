import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPrice, cleanTemplateBody, cleanTemplateHotels, sameTemplateName } from '../lib/templates';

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
  assert.equal(t.hotels[0].imageUrl, 'https://x.test/a.jpg');
  assert.ok(!('sharePhoto' in t.hotels[0]));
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
});

test('prices keep their value', () => {
  assert.equal(cleanPrice('1450'), '1450');
  assert.equal(cleanPrice('1 450'), '1450');
  assert.equal(cleanPrice('1450,5'), '1450.5');
  assert.equal(cleanPrice('1450.50'), '1450.5');
  assert.equal(cleanPrice(980), '980');
  assert.equal(cleanPrice('abc'), '');
});

test('the same name in another case or spacing is the same template', () => {
  assert.ok(sameTemplateName('Antalya 7 gecə', '  antalya   7 GECƏ '));
  assert.ok(!sameTemplateName('Antalya 7 gecə', 'Antalya 10 gecə'));
});

import { matchesTemplate, foldSearch } from '../lib/templates';

test('template search matches country, city, hotel and ignores case and Azerbaijani letters', () => {
  const t = {
    name: 'Antalya 7 gecə (5 ulduz)', destination: 'Antalya, Türkiyə',
    hotels: [{ name: 'Rixos Premium Belek', city: 'Belek', country: 'Türkiyə' }] as never,
  };
  assert.equal(foldSearch('  ŞƏKİ  Gəncə '), 'seki gence');
  assert.equal(matchesTemplate(t, ''), true);
  assert.equal(matchesTemplate(t, 'antalya'), true);
  assert.equal(matchesTemplate(t, 'turkiye'), true);
  assert.equal(matchesTemplate(t, 'TÜRKİYƏ'), true);
  assert.equal(matchesTemplate(t, 'belek rixos'), true);
  assert.equal(matchesTemplate(t, 'dubay'), false);
  assert.equal(matchesTemplate(t, 'antalya dubay'), false);
});

test('a template keeps the child price', () => {
  const [a, b] = cleanTemplateHotels([{ name: 'A', price: '1000', childPrice: '650' }, { name: 'B', price: '1000' }]);
  assert.equal(a.childPrice, '650');
  assert.equal(b.childPrice, '');
});
