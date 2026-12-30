import { SarvamAIClient } from 'sarvamai';
import { env } from './env.js';

let sarvamInstance = null;

export function getSarvamClient() {
  if (sarvamInstance) return sarvamInstance;
  if (!env.SARVAM_API_KEY) {
    const error = new Error('Sarvam AI is not configured.');
    error.statusCode = 503;
    error.code = 'SARVAM_NOT_CONFIGURED';
    throw error;
  }

  sarvamInstance = new SarvamAIClient({
    apiSubscriptionKey: env.SARVAM_API_KEY,
    maxRetries: 0,
  });
  return sarvamInstance;
}
