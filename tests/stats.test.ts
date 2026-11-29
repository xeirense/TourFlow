/**
 * The statistics behind the analytics findings, checked against published
 * reference values (R: fisher.test, binom.test; Wilson 1927 / Newcombe 1998).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wilson, fisherExact, binomUpper, binomTwoSided, compareRates, countChangeSignificant, rateChangeSignificant } from '../lib/stats';

const close = (a: number, b: number, tol = 1e-4) => assert.ok(Math.abs(a - b) < tol, `${a} ≉ ${b}`);

test('Wilson interval matches reference values', () => {
  const [lo1, hi1] = wilson(5, 10);   close(lo1, 0.2366); close(hi1, 0.7634);
  const [lo2, hi2] = wilson(0, 10);   close(lo2, 0);      close(hi2, 0.2775);
  const [lo3, hi3] = wilson(10, 10);  close(lo3, 0.7225); close(hi3, 1);
  const [lo4, hi4] = wilson(81, 263); close(lo4, 0.2553, 1e-3); close(hi4, 0.3662, 1e-3); // Newcombe 1998 example
  assert.deepEqual(wilson(0, 0), [0, 1], 'no data = no information');
});

test("Fisher's exact test matches R fisher.test", () => {
  close(fisherExact(3, 1, 1, 3), 0.4857143);   // Fisher's tea-tasting table
  close(fisherExact(1, 9, 11, 3), 0.002759, 1e-5);
  close(fisherExact(10, 0, 0, 10), 1.083e-5, 1e-7);
  close(fisherExact(5, 5, 5, 5), 1);
  assert.equal(fisherExact(0, 0, 3, 4), 1, 'empty group → no evidence');
});

test('binomial tests match R binom.test', () => {
  close(binomUpper(8, 10, 0.5), 0.0546875);
  close(binomTwoSided(8, 10, 0.5), 0.109375);
  close(binomTwoSided(5, 10, 0.5), 1);
  close(binomUpper(0, 10, 0.25), 1);
  close(binomUpper(11, 10, 0.25), 0);
});

test('small groups never produce a reliable winner', () => {
  // 2 of 3 vs 6 of 20 looks like 67% vs 30% but is well within chance
  assert.notEqual(compareRates(2, 3, 6, 20, 3).confidence, 'reliable');
  // 3 of 3 vs 0 of 3: big gap, still too little data for a firm claim
  assert.notEqual(compareRates(3, 3, 0, 3, 2).confidence, 'reliable');
});

test('clear differences with enough data are reliable', () => {
  // 30/60 (50%) vs 10/80 (12.5%)
  assert.equal(compareRates(30, 60, 10, 80, 4).confidence, 'reliable');
});

test('Bonferroni: picking the best of many groups needs stronger evidence', () => {
  // p ≈ 0.02: reliable for one planned comparison, not when it is the best of 6
  const one = compareRates(12, 20, 5, 25, 1);
  const six = compareRates(12, 20, 5, 25, 6);
  assert.ok(one.p < 0.05);
  assert.equal(one.confidence, 'reliable');
  assert.notEqual(six.confidence, 'reliable');
});

test('period-over-period changes', () => {
  assert.equal(countChangeSignificant(12, 10), false, '12 vs 10 offers is normal variation');
  assert.equal(countChangeSignificant(40, 15), true, '40 vs 15 is a real change');
  assert.equal(countChangeSignificant(3, 0), false, 'tiny numbers are never significant');
  assert.equal(rateChangeSignificant(4, 10, 3, 10), false);
  assert.equal(rateChangeSignificant(30, 50, 10, 50), true);
});
