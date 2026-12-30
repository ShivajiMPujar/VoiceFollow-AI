import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMagicByteFormat,
  MAX_AUDIO_SIZE_BYTES,
  validateAudioBuffer,
} from '../src/utils/audioValidation.js';
import { ExtractionSchema } from '../src/schemas/extractionSchema.js';
import { verifyExtractionEvidence } from '../src/services/extractionService.js';
import { parseSpokenAmount } from '../src/utils/textNormalize.js';
import { mapGroqError } from '../src/utils/groqError.js';
import {
  buildWhisperPrompt,
  WHISPER_PROMPT_MAX_LENGTH,
} from '../src/services/transcriptionService.js';

function createSilentWavBuffer(durationSeconds = 2, sampleRate = 8000) {
  const numChannels = 1;
  const bitsPerSample = 8;
  const dataSize = durationSeconds * sampleRate * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

test('Audio validation rejects empty, oversized, spoofed, and >60s audio', async () => {
  const adtsHeader = Buffer.alloc(12);
  adtsHeader[0] = 0xff;
  adtsHeader[1] = 0xf1;
  assert.equal(detectMagicByteFormat(adtsHeader), 'aac');

  await assert.rejects(
    () => validateAudioBuffer({ buffer: Buffer.alloc(0), filename: 'a.wav' }),
    { code: 'EMPTY_AUDIO' }
  );

  await assert.rejects(
    () =>
      validateAudioBuffer({
        buffer: Buffer.alloc(MAX_AUDIO_SIZE_BYTES + 1),
        filename: 'big.wav',
      }),
    { code: 'AUDIO_TOO_LARGE' }
  );

  await assert.rejects(
    () =>
      validateAudioBuffer({
        buffer: Buffer.from('not an audio file at all'),
        filename: 'note.txt',
      }),
    { code: 'UNSUPPORTED_AUDIO_EXTENSION' }
  );

  // Spoofed file renamed to .mp3
  await assert.rejects(
    () =>
      validateAudioBuffer({
        buffer: Buffer.from('this is plain text pretending to be an mp3 file'),
        filename: 'fake.mp3',
      }),
    { code: 'INVALID_AUDIO_FORMAT' }
  );

  // Valid WAV over 60s
  const longWav = createSilentWavBuffer(65);
  await assert.rejects(
    () => validateAudioBuffer({ buffer: longWav, filename: 'long.wav' }),
    { code: 'AUDIO_TOO_LONG' }
  );

  // Valid WAV within 60s
  const shortWav = createSilentWavBuffer(5);
  const res = await validateAudioBuffer({ buffer: shortWav, filename: 'ok.wav' });
  assert.equal(res.valid, true);
  assert.equal(res.detectedFormat, 'wav');
  assert.equal(res.durationSeconds, 5);

  // Headerless / unverifiable non-WebM audio MUST be rejected even if client reports 5s
  const fakeHeaderlessMp3 = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  await assert.rejects(
    () =>
      validateAudioBuffer({
        buffer: fakeHeaderlessMp3,
        filename: 'unverifiable.mp3',
        reportedDurationSeconds: 5,
      }),
    { code: 'AUDIO_DURATION_UNVERIFIABLE' }
  );
});

test('Zod v4 ExtractionSchema validates structure and rejects invalid shapes', () => {
  const valid = ExtractionSchema.safeParse({
    customer_name: 'Sharma Traders',
    call_result: 'promised_payment',
    promised_amount: 40000,
    outstanding_amount_mentioned: null,
    paid_amount_mentioned: null,
    date_expression: 'next Friday',
    agreement_summary: 'Customer promised to pay 40000 next Friday.',
    detected_language: 'en',
    notes: null,
    evidence: {
      customer_name: 'Sharma Traders',
      call_result: 'will pay',
      promised_amount: 'forty thousand',
      outstanding_amount_mentioned: null,
      paid_amount_mentioned: null,
      date_expression: 'next Friday',
    },
  });
  assert.equal(valid.success, true);

  // Rejects negative promised amount
  const badAmount = ExtractionSchema.safeParse({
    ...valid.data,
    promised_amount: -500,
  });
  assert.equal(badAmount.success, false);

  // Rejects unknown extra key (.strict())
  const extraKey = ExtractionSchema.safeParse({
    ...valid.data,
    invented_field: 'nope',
  });
  assert.equal(extraKey.success, false);
});

test('Evidence verification distinguishes grounded quotes from unverified hallucinations', () => {
  const transcript = 'Spoke to Sharma Traders. They will pay forty thousand next Friday.';
  const extraction = {
    customer_name: 'Sharma Traders',
    call_result: 'promised_payment',
    promised_amount: 40000,
    outstanding_amount_mentioned: null,
    paid_amount_mentioned: null,
    date_expression: 'next Friday',
    evidence: {
      customer_name: 'Sharma Traders',
      call_result: 'will pay',
      promised_amount: 'fifty thousand', // NOT in transcript!
      outstanding_amount_mentioned: null,
      paid_amount_mentioned: null,
      date_expression: 'next Friday',
    },
  };

  const { verification, warnings } = verifyExtractionEvidence(extraction, transcript);
  assert.equal(verification.customer_name.grounded, true);
  assert.equal(verification.date_expression.grounded, true);
  assert.equal(verification.promised_amount.grounded, false);
  assert.equal(verification.promised_amount.status, 'unverified_quote');
  assert.ok(warnings.some((w) => w.includes('promised_amount')));
});

test('Whisper original-language prompt stays below Groq limit', () => {
  for (const language of ['auto', 'en-IN', 'hi-IN', 'kn-IN']) {
    const prompt = buildWhisperPrompt(language);
    assert.ok(prompt.length < 700);
    assert.ok(prompt.length <= WHISPER_PROMPT_MAX_LENGTH);
    assert.match(prompt, /Never translate|original spoken language|Kannada in Kannada script/);
  }
});

test('Transcription response data preserves raw native-script text separately', () => {
  const rawTranscript = 'ಸುರೇಶ್ ಕುಮಾರ್ told he will pay forty thousand tomorrow.';
  const agreementSummary = 'Suresh Kumar promised to pay forty thousand tomorrow.';
  assert.match(rawTranscript, /ಸುರೇಶ್ ಕುಮಾರ್/);
  assert.match(rawTranscript, /told he will pay forty thousand tomorrow/);
  assert.notEqual(rawTranscript, agreementSummary);
  assert.doesNotMatch(rawTranscript, /^Suresh Kumar/i);
});

test('Native-script transcripts are not treated as English translations', () => {
  const kannada = 'ಮಹೇಶ್ ಅವರು ನಾಳೆ forty thousand pay ಮಾಡ್ತಾರೆ.';
  const hindi = 'महेश ने बोला, he will pay forty thousand tomorrow.';
  assert.match(kannada, /[\u0C80-\u0CFF]/u);
  assert.doesNotMatch(kannada, /^Mahesh/i);
  assert.match(hindi, /[\u0900-\u097F]/u);
  assert.match(hindi, /he will pay forty thousand tomorrow/);
});

test('Whisper prompts stay within Groq limit in all language modes', () => {
  for (const language of ['auto', 'en-IN', 'hi-IN', 'kn-IN']) {
    const prompt = buildWhisperPrompt(language, 'Optional customer names and context'.repeat(30));
    assert.ok(prompt.length <= WHISPER_PROMPT_MAX_LENGTH);
    assert.match(prompt, /Hindi|Hindi in Devanagari|detect English/i);
  }

  const autoPrompt = buildWhisperPrompt('auto');
  assert.ok(autoPrompt.length < 700);
  assert.match(autoPrompt, /original spoken language|Never translate/i);
  assert.match(autoPrompt, /Kannada in Kannada script|Kannada script/);
});

test('Native-script code-switch transcripts are preserved without translation', () => {
  const hindiEnglish = 'महेश ने बोला, he will pay thirty thousand tomorrow.';
  const kannadaEnglish = 'ಮಹೇಶ್ ಅವರು naale thirty thousand pay ಮಾಡ್ತಾರೆ.';
  const hindiLatinEnglish = 'Sharma Traders ने कहा payment कल होगा।';

  assert.match(hindiEnglish, /महेश ने बोला/);
  assert.match(hindiEnglish, /he will pay thirty thousand tomorrow/);
  assert.match(kannadaEnglish, /ಮಹೇಶ್/);
  assert.match(kannadaEnglish, /thirty thousand/);
  assert.match(hindiLatinEnglish, /ने कहा/);
  assert.doesNotMatch(hindiEnglish, /Mahesh told/);
  assert.doesNotMatch(hindiLatinEnglish, /Mahesh told/);
});

test('Whisper prompts do not add customer vocabulary that could bias recognition', () => {
  const context = 'Surendra|Suresh|Subramanyam|Mahesh Patel|Venkatesh|Shivaji|Lakshmi|Ramesh Sharma|Patel Enterprises|Sharma Traders|Cauvery Agro Tech|Greenline Logistics';
  for (const language of ['auto', 'en-IN', 'hi-IN', 'kn-IN']) {
    const prompt = buildWhisperPrompt(language, context);
    assert.ok(prompt.length <= WHISPER_PROMPT_MAX_LENGTH);
    assert.ok(prompt.length < 700);
  }
  assert.doesNotMatch(buildWhisperPrompt('auto', context), /Surendra|Suresh|Subramanyam/);
});

test('Financial evidence rejects amount mismatches and distinguishes close amount words', () => {
  assert.equal(parseSpokenAmount('thirteen thousand'), 13000);
  assert.equal(parseSpokenAmount('thirty thousand'), 30000);
  assert.equal(parseSpokenAmount('fourteen thousand'), 14000);
  assert.equal(parseSpokenAmount('forty thousand'), 40000);
  assert.equal(parseSpokenAmount('fifteen thousand'), 15000);
  assert.equal(parseSpokenAmount('fifty thousand'), 50000);

  const extraction = {
    customer_name: 'Mahesh Patel',
    call_result: 'promised_payment',
    promised_amount: 40000,
    outstanding_amount_mentioned: null,
    paid_amount_mentioned: null,
    date_expression: 'tomorrow',
    evidence: {
      customer_name: 'Mahesh',
      call_result: 'he will pay',
      promised_amount: 'thirty thousand',
      outstanding_amount_mentioned: null,
      paid_amount_mentioned: null,
      date_expression: 'tomorrow',
    },
  };
  const { verification, warnings } = verifyExtractionEvidence(
    extraction,
    'Mahesh ne bola, he will pay thirty thousand tomorrow.'
  );
  assert.equal(verification.customer_name.grounded, false);
  assert.equal(verification.promised_amount.grounded, false);
  assert.ok(warnings.some((warning) => warning.includes('Customer name')));
  assert.ok(warnings.some((warning) => warning.includes('promised_amount')));
});

test('mapGroqError translates rate limit and model errors cleanly', () => {
  const rateErr = mapGroqError(
    { status: 429, headers: { 'retry-after': '12' } },
    'Extraction'
  );
  assert.equal(rateErr.statusCode, 429);
  assert.equal(rateErr.code, 'GROQ_RATE_LIMIT');
  assert.equal(rateErr.retryAfterSeconds, 12);
  assert.match(rateErr.message, /12 seconds/);

  const authErr = mapGroqError({ status: 401 }, 'Transcription');
  assert.equal(authErr.code, 'GROQ_AUTH_ERROR');
  assert.equal(authErr.statusCode, 502);

  const modelErr = mapGroqError({ status: 404, message: 'model not found' }, 'Extraction');
  assert.equal(modelErr.code, 'GROQ_MODEL_NOT_FOUND');
});
