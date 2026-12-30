let cooldownUntil = 0;

export function getGroqCooldownSeconds(now = Date.now()) {
  return Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
}

export function setGroqCooldown(retryAfter, now = Date.now()) {
  const parsedSeconds = Number(retryAfter);
  const retryAt = Number.isFinite(parsedSeconds)
    ? now + Math.max(0, parsedSeconds) * 1000
    : Date.parse(retryAfter);
  const fallbackUntil = now + 60_000;

  const requestedUntil = Number.isFinite(retryAt) && retryAt > now
    ? retryAt
    : fallbackUntil;
  cooldownUntil = Math.max(cooldownUntil, requestedUntil);
  return getGroqCooldownSeconds(now);
}

export function assertGroqAvailable(now = Date.now()) {
  const retryAfterSeconds = getGroqCooldownSeconds(now);
  if (retryAfterSeconds === 0) return;

  const error = new Error(
    `Groq rate limit cooldown is active. Retry in ${retryAfterSeconds} seconds.`
  );
  error.statusCode = 429;
  error.code = 'GROQ_RATE_LIMIT';
  error.retryAfterSeconds = retryAfterSeconds;
  throw error;
}
