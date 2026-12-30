import Groq from 'groq-sdk';
import { env } from './env.js';

let groqInstance = null;

export const GROQ_MODELS = {
  stt: env.GROQ_STT_MODEL,
  llm: env.GROQ_LLM_MODEL,
};

/**
 * Returns a server-only Groq SDK client.
 * API keys remain strictly on the backend and are never logged or sent to the browser.
 */
export function getGroqClient() {
  if (groqInstance) {
    return groqInstance;
  }

  if (!env.GROQ_API_KEY) {
    const err = new Error(
      'Groq API is not configured. Set GROQ_API_KEY in backend/.env.'
    );
    err.statusCode = 503;
    err.code = 'GROQ_NOT_CONFIGURED';
    throw err;
  }

  groqInstance = new Groq({ apiKey: env.GROQ_API_KEY, maxRetries: 0 });
  return groqInstance;
}
