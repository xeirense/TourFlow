/**
 * Small, exact statistics for agency-sized data (tens to a few thousand offers).
 *
 * - Wilson score interval: range for a rate that stays sensible at small n
 *   (the plain ±1.96·√(p(1-p)/n) interval breaks down below ~30 cases).
 * - Fisher's exact test: 2×2 comparison of two rates with an exact p-value
 *   (no normal approximation, so it is safe with 3–20 offers per group).
 * - Exact binomial test: one count against an expected share.
 * - Bonferroni: when we pick "the best of k groups" after looking at the data,
 *   the significance level is divided by k so a lucky group is not crowned.
 */

const LOG_FACT: number[] = [0];
function logFactorial(n: number): number {
  for (let i = LOG_FACT.length; i <= n; i++) LOG_FACT[i] = LOG_FACT[i - 1] + Math.log(i);
  return LOG_FACT[n];
}
function logChoose(n: number, k: number): number {
  return logFactorial(n) - logFactorial(k) - logFactorial(n - k);
}

/** 95% Wilson score interval for k successes out of n, as fractions [low, high]. */
export function wilson(k: number, n: number, z = 1.959964): [number, number] {
  if (n <= 0) return [0, 1];
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/**
 * Two-sided Fisher's exact test for the 2×2 table
 *   [ a  b ]   a = successes in group 1, b = failures in group 1
 *   [ c  d ]   c = successes in group 2, d = failures in group 2
 * p = sum of the probabilities of all tables with the same margins that are
 * no more likely than the observed one.
 */
export function fisherExact(a: number, b: number, c: number, d: number): number {
  const r1 = a + b, r2 = c + d, c1 = a + c, n = r1 + r2;
  if (r1 === 0 || r2 === 0 || c1 === 0 || c1 === n) return 1;
  const logDenom = logChoose(n, c1);
  const prob = (x: number) => Math.exp(logChoose(r1, x) + logChoose(r2, c1 - x) - logDenom);
  const observed = prob(a);
  const lo = Math.max(0, c1 - r2), hi = Math.min(r1, c1);
  let p = 0;
  for (let x = lo; x <= hi; x++) {
    const px = prob(x);
    if (px <= observed * (1 + 1e-7)) p += px;
  }
  return Math.min(1, p);
}

/** P(X ≥ k) for X ~ Binomial(n, p) — exact upper tail. */
export function binomUpper(k: number, n: number, p: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  let s = 0;
  for (let x = k; x <= n; x++) s += Math.exp(logChoose(n, x) + x * Math.log(p) + (n - x) * Math.log(1 - p));
  return Math.min(1, s);
}

/** Two-sided exact binomial test (sum of outcomes no more likely than k). */
export function binomTwoSided(k: number, n: number, p: number): number {
  if (n === 0) return 1;
  const prob = (x: number) => Math.exp(logChoose(n, x) + x * Math.log(p) + (n - x) * Math.log(1 - p));
  const observed = prob(k);
  let s = 0;
  for (let x = 0; x <= n; x++) { const px = prob(x); if (px <= observed * (1 + 1e-7)) s += px; }
  return Math.min(1, s);
}

/** How much we may say about a difference. */
export type Confidence = 'reliable' | 'trend' | 'none';

export const RULES = {
  alpha: 0.05,          // reliable: p < 0.05 after Bonferroni
  trendAlpha: 0.20,     // early sign: p < 0.20 (stated with a caveat, never as a fact)
  minPerGroup: 5,       // a group needs ≥5 offers before it can be "reliably" better or worse
  minPerGroupTrend: 3,  // and ≥3 to be mentioned as an early sign
};

/**
 * Compare a group's rate (k1/n1) with everyone else (k2/n2) when that group was
 * chosen as the extreme of `groups` candidates.
 */
export function compareRates(k1: number, n1: number, k2: number, n2: number, groups = 1): { p: number; confidence: Confidence } {
  if (n1 === 0 || n2 === 0) return { p: 1, confidence: 'none' };
  const p = fisherExact(k1, n1 - k1, k2, n2 - k2);
  const m = Math.max(1, groups);
  if (p < RULES.alpha / m && n1 >= RULES.minPerGroup && n2 >= RULES.minPerGroup) return { p, confidence: 'reliable' };
  if (p < RULES.trendAlpha && n1 >= RULES.minPerGroupTrend && n2 >= RULES.minPerGroupTrend) return { p, confidence: 'trend' };
  return { p, confidence: 'none' };
}

/**
 * Period-over-period change of a count (offers sent, sales): with equal-length
 * periods, cur given cur+prev is Binomial(cur+prev, ½) when nothing changed.
 */
export function countChangeSignificant(cur: number, prev: number): boolean {
  const n = cur + prev;
  if (n < 8) return false;
  return binomTwoSided(cur, n, 0.5) < RULES.alpha;
}

/** Period-over-period change of a rate (k/n now vs before). */
export function rateChangeSignificant(k1: number, n1: number, k0: number, n0: number): boolean {
  if (n1 < RULES.minPerGroup || n0 < RULES.minPerGroup) return false;
  return fisherExact(k1, n1 - k1, k0, n0 - k0) < RULES.alpha;
}

export const pctRange = (k: number, n: number): string => {
  const [lo, hi] = wilson(k, n);
  return `${Math.round(lo * 100)}–${Math.round(hi * 100)}%`;
};
