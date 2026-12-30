import { Router } from 'express';
import { env, getConfigStatus } from '../config/env.js';

const router = Router();

/**
 * GET /api/health
 * Returns server readiness, current IST timestamp, and boolean config flags.
 * Never returns API keys, URLs, or sensitive credentials.
 */
router.get('/', (_req, res) => {
  const now = new Date();
  let timestampLocal;

  try {
    timestampLocal = new Intl.DateTimeFormat('en-CA', {
      timeZone: env.APP_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now);
  } catch {
    timestampLocal = now.toISOString();
  }

  res.status(200).json({
    status: 'ok',
    service: 'VoiceFollow AI API',
    phase: 'Complete Application (All Phases)',
    timezone: env.APP_TIMEZONE,
    timestampLocal,
    config: getConfigStatus(),
  });
});

export default router;
