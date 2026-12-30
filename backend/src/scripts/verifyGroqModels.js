import { getGroqClient, GROQ_MODELS } from '../config/groq.js';

/**
 * Utility script to verify active model IDs available on YOUR Groq account.
 * Run after setting GROQ_API_KEY in backend/.env:
 *   npm run verify-models
 */
async function main() {
  try {
    const groq = getGroqClient();
    const response = await groq.models.list();
    const models = (response.data || []).map((m) => m.id).sort();

    console.log(`Found ${models.length} active models on your Groq account.\n`);

    const sttModels = models.filter((id) => id.toLowerCase().includes('whisper'));
    console.log('Audio / Whisper models:');
    sttModels.forEach((id) => console.log(`  - ${id}`));

    console.log('\nConfigured environment models:');
    console.log(
      `  GROQ_STT_MODEL (${GROQ_MODELS.stt}): ${
        models.includes(GROQ_MODELS.stt) ? 'AVAILABLE' : 'NOT FOUND — update backend/.env'
      }`
    );
    console.log(
      `  GROQ_LLM_MODEL (${GROQ_MODELS.llm}): ${
        models.includes(GROQ_MODELS.llm) ? 'AVAILABLE' : 'NOT FOUND — update backend/.env'
      }`
    );

    console.log('\nAll non-whisper models:');
    models
      .filter((id) => !id.toLowerCase().includes('whisper'))
      .forEach((id) => console.log(`  - ${id}`));
  } catch (err) {
    if (err.status === 429) {
      console.error('Groq rate limit hit (429). Please wait and try again.');
    } else {
      console.error('Model verification failed:', err.message);
    }
    process.exit(1);
  }
}

main();
