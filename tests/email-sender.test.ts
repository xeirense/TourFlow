import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSender } from '../lib/email';

test('sender always on the verified domain', () => {
  assert.equal(pickSender(undefined), 'TourFlow <noreply@thetourflow.com>');
  assert.equal(pickSender(''), 'TourFlow <noreply@thetourflow.com>');
  assert.equal(pickSender('TourFlow <onboarding@resend.dev>'), 'TourFlow <noreply@thetourflow.com>');
  assert.equal(pickSender('kheyransahuseynli@gmail.com'), 'TourFlow <noreply@thetourflow.com>');
  assert.equal(pickSender('TourFlow <info@thetourflow.com>'), 'TourFlow <info@thetourflow.com>');
  assert.equal(pickSender('hello@TheTourFlow.com'), 'hello@TheTourFlow.com');
});
