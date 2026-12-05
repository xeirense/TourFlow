import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validOfferId, esc } from '../lib/safe-text';

test('offer ids: wildcards and junk are rejected', () => {
  assert.equal(validOfferId('a3f9c1b2e4d8'), true);
  assert.equal(validOfferId('%'), false);        // would match every reminder in LIKE
  assert.equal(validOfferId('ab%cd_ef12'), false);
  assert.equal(validOfferId(''), false);
  assert.equal(validOfferId(undefined), false);
  assert.equal(validOfferId('x'.repeat(65)), false);
});

test('customer text is escaped in e-mails', () => {
  assert.equal(esc('<a href="x">Əli</a>'), '&lt;a href=&quot;x&quot;&gt;Əli&lt;/a&gt;');
  assert.equal(esc(null), '');
});
