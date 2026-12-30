import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertGroqAvailable,
  getGroqCooldownSeconds,
  setGroqCooldown,
} from '../src/utils/groqCooldown.js';

test('Groq cooldown honors Retry-After and does not shorten an active pause', () => {
  const now = 1_000_000;
  setGroqCooldown('864', now);
  setGroqCooldown('12', now + 1000);

  assert.equal(getGroqCooldownSeconds(now), 864);
  assert.equal(getGroqCooldownSeconds(now + 12_000), 852);
  assert.throws(
    () => assertGroqAvailable(now + 12_000),
    { code: 'GROQ_RATE_LIMIT', retryAfterSeconds: 852 }
  );
  assert.equal(getGroqCooldownSeconds(now + 865_000), 0);
});

test('Groq cooldown accepts an HTTP-date Retry-After value', () => {
  const now = Date.now();
  const retryAt = new Date(now + 5000).toUTCString();
  const seconds = setGroqCooldown(retryAt, now);

  assert.ok(seconds >= 4 && seconds <= 5);
});
