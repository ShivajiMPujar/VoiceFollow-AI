import { setGroqCooldown } from './groqCooldown.js';

/**
 * Translates Groq SDK / HTTP errors into clean, user-friendly API errors
 * without exposing API keys, headers, or internal stack traces.
 */
export function mapGroqError(err, context = 'AI service') {
  // Preserve already-normalized application errors
  if (err?.code && Number.isInteger(err?.statusCode)) {
    return err;
  }

  const status = err?.status || err?.response?.status || null;
  const retryAfter =
    err?.headers?.get?.('retry-after') ||
    err?.headers?.['retry-after'] ||
    err?.response?.headers?.get?.('retry-after') ||
    err?.response?.headers?.['retry-after'] ||
    null;

  const mapped = new Error();

  if (status === 429) {
    mapped.statusCode = 429;
    mapped.code = 'GROQ_RATE_LIMIT';
    mapped.retryAfterSeconds = setGroqCooldown(retryAfter);
    mapped.message = `${context} rate limit reached. Retry in ${mapped.retryAfterSeconds} seconds.`;
    return mapped;
  }

  if (status === 401 || status === 403) {
    mapped.statusCode = 502;
    mapped.code = 'GROQ_AUTH_ERROR';
    mapped.message = `${context} authentication failed. Verify GROQ_API_KEY in backend/.env.`;
    return mapped;
  }

  if (status === 404 || /model.*not.*found/i.test(err?.message || '')) {
    mapped.statusCode = 502;
    mapped.code = 'GROQ_MODEL_NOT_FOUND';
    mapped.message = `${context} model is unavailable on this Groq account. Run npm run verify-models and update backend/.env.`;
    return mapped;
  }

  if (err?.name === 'APIConnectionTimeoutError' || /timeout/i.test(err?.message || '')) {
    mapped.statusCode = 504;
    mapped.code = 'GROQ_TIMEOUT';
    mapped.message = `${context} timed out. Please try again.`;
    return mapped;
  }

  if (status && status >= 500) {
    mapped.statusCode = 502;
    mapped.code = 'GROQ_UPSTREAM_ERROR';
    mapped.message = `${context} is temporarily unavailable. Please try again shortly.`;
    return mapped;
  }

  mapped.statusCode = 502;
  mapped.code = 'GROQ_REQUEST_FAILED';
  mapped.message = err?.message
    ? `${context} failed: ${err.message}`
    : `${context} request failed.`;
  return mapped;
}
