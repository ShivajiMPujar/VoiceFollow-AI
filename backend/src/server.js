import app from './app.js';
import { env, getConfigStatus } from './config/env.js';
import { attachRealtimeTranscription } from './services/realtimeTranscriptionService.js';

const server = app.listen(env.PORT, env.HOST, () => {
  const status = getConfigStatus();
  console.log(`VoiceFollow AI backend listening on http://${env.HOST}:${env.PORT}`);
  console.log(`Timezone: ${env.APP_TIMEZONE}`);
  console.log(`Groq configured: ${status.groqConfigured}`);
  console.log(`Supabase configured: ${status.supabaseConfigured}`);
  if (status.supabaseConfigured && status.supabaseSecretFormatOk === false) {
    console.warn(
      'Warning: SUPABASE_SECRET_KEY does not start with "sb_secret_". Use the new Supabase secret key format.'
    );
  }
});

attachRealtimeTranscription(server);

server.on('error', (err) => {
  console.error('Failed to start backend server:', err.message);
  process.exit(1);
});
