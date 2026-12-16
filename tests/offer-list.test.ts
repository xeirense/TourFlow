import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayGroup, parseOfferPeriod } from '../app/dashboard/offer-status';

// 2026-12-16 12:00 in Baku (UTC+4) = 08:00 UTC
const NOW = Date.UTC(2026, 11, 16, 8, 0);

test('dayGroup uses Baku days', () => {
  assert.equal(dayGroup('2026-12-16T00:30:00Z', NOW), 'Bu gün');
  assert.equal(dayGroup('2026-12-15T20:01:00Z', NOW), 'Bu gün');   // 00:01 on the 16th in Baku
  assert.equal(dayGroup('2026-12-15T19:59:00Z', NOW), 'Dünən');    // 23:59 on the 15th in Baku
  assert.equal(dayGroup('2026-12-15T10:00:00Z', NOW), 'Dünən');
  assert.equal(dayGroup('2026-12-11T10:00:00Z', NOW), 'Son 7 gün');
  assert.equal(dayGroup('2026-11-20T10:00:00Z', NOW), 'Noyabr');
  assert.equal(dayGroup('2025-11-20T10:00:00Z', NOW), 'Noyabr 2025');
});

test('parseOfferPeriod falls back to the last month', () => {
  assert.equal(parseOfferPeriod('7'), '7');
  assert.equal(parseOfferPeriod('all'), 'all');
  assert.equal(parseOfferPeriod(undefined), '30');
  assert.equal(parseOfferPeriod('abc'), '30');
});
