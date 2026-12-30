import dotenv from 'dotenv';
import { z } from 'zod';

// During local development, let backend/.env take priority over pre-existing OS env vars
dotenv.config({ override: process.env.NODE_ENV !== 'production' });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  APP_TIMEZONE: z.string().trim().min(1).default('Asia/Kolkata'),
  FRONTEND_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  GROQ_API_KEY: z.string().trim().optional().default(''),
  GROQ_STT_MODEL: z.string().trim().min(1).default('whisper-large-v3'),
  GROQ_LLM_MODEL: z.string().trim().min(1).default('openai/gpt-oss-120b'),
  SARVAM_API_KEY: z.string().trim().optional().default(''),
  SARVAM_STT_MODEL: z.string().trim().min(1).default('saaras:v4'),
  STT_PROVIDER: z.enum(['sarvam', 'groq']).default('sarvam'),
  STT_FALLBACK_PROVIDER: z.enum(['groq']).default('groq'),
  SUPABASE_URL: z.string().trim().optional().default(''),
  SUPABASE_SECRET_KEY: z.string().trim().optional().default(''),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;

export function getConfigStatus() {
  const groqConfigured = env.GROQ_API_KEY.length > 0;
  const supabaseUrlValid = /^https?:\/\/.+/.test(env.SUPABASE_URL);
  const supabaseSecretFormatOk = env.SUPABASE_SECRET_KEY.startsWith('sb_secret_');
  const supabaseConfigured = supabaseUrlValid && env.SUPABASE_SECRET_KEY.length > 0;

  return {
    groqConfigured,
    sarvamConfigured: env.SARVAM_API_KEY.length > 0,
    supabaseConfigured,
    supabaseSecretFormatOk: supabaseConfigured ? supabaseSecretFormatOk : null,
    sttProvider: env.STT_PROVIDER,
    sttModel: env.STT_PROVIDER === 'sarvam' ? env.SARVAM_STT_MODEL : env.GROQ_STT_MODEL,
    llmModel: env.GROQ_LLM_MODEL,
  };
}
