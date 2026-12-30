import { toFile } from 'groq-sdk';
import { getGroqClient, GROQ_MODELS } from '../config/groq.js';
import { getSarvamClient } from '../config/sarvam.js';
import { env } from '../config/env.js';
import {
  MAX_AUDIO_DURATION_SECONDS,
  validateAudioBuffer,
} from '../utils/audioValidation.js';
import { mapGroqError } from '../utils/groqError.js';
import { assertGroqAvailable } from '../utils/groqCooldown.js';
import { parseSpokenAmount } from '../utils/textNormalize.js';

export const WHISPER_PROMPT_MAX_LENGTH = 896;

const ESSENTIAL_MULTILINGUAL_PROMPT =
  'Transcribe verbatim in the original spoken language. Never translate. ' +
  'Preserve Kannada in Kannada script, Hindi in Devanagari and English in Latin script. ' +
  'Preserve mixed-language speech, every intelligible spoken word, names, amounts and dates.';

export function buildWhisperPrompt(language = 'auto', optionalContext = '') {
  const languageHint = language === 'hi-IN'
    ? 'Language hint: Hindi with Devanagari; preserve English words in Latin script.'
    : language === 'kn-IN'
      ? 'Language hint: Kannada; preserve English words in Latin script.'
      : language === 'en-IN'
        ? 'Language hint: English in Latin script.'
        : 'Language hint: detect English, Hindi or Kannada and preserve code-switching.';

  const essential = `${ESSENTIAL_MULTILINGUAL_PROMPT} ${languageHint}`.trim();
  const context = '';
  let prompt = context ? `${essential} ${context}` : essential;

  if (prompt.length > WHISPER_PROMPT_MAX_LENGTH) {
    prompt = `${ESSENTIAL_MULTILINGUAL_PROMPT} ${languageHint}`.trim();
  }
  if (prompt.length > WHISPER_PROMPT_MAX_LENGTH) {
    prompt = prompt.slice(0, WHISPER_PROMPT_MAX_LENGTH).trimEnd();
  }

  return prompt;
}

function normalizeWhisperLanguage(rawLanguage) {
  if (!rawLanguage) return 'unknown';
  const lang = String(rawLanguage).toLowerCase().trim();
  if (lang === 'en' || lang.startsWith('en-') || lang.startsWith('english')) return 'en';
  if (lang === 'hi' || lang.startsWith('hi-') || lang.startsWith('hindi')) return 'hi';
  if (lang === 'kn' || lang.startsWith('kn-') || lang.startsWith('kannada')) return 'kn';
  return 'unknown';
}

function getLanguageCode(language) {
  return ['en-IN', 'hi-IN', 'kn-IN'].includes(language) ? language : 'unknown';
}

async function requestSarvamTranscription({ buffer, filename, mimeType, language }) {
  const client = getSarvamClient();
  return client.speechToText.transcribe({
    file: new File([buffer], filename, { type: mimeType }),
    model: env.SARVAM_STT_MODEL,
    mode: 'codemix',
    language_code: getLanguageCode(language),
  });
}

async function requestGroqTranscription({ buffer, filename, mimeType, language }) {
  assertGroqAvailable();
  const groq = getGroqClient();
  const uploadableFile = await toFile(buffer, filename, { type: mimeType });
  const whisperLanguage = language === 'en-IN'
    ? 'en'
    : language === 'hi-IN'
      ? 'hi'
      : language === 'kn-IN'
        ? 'kn'
        : undefined;

  return groq.audio.transcriptions.create({
    file: uploadableFile,
    model: GROQ_MODELS.stt,
    response_format: 'verbose_json',
    temperature: 0,
    prompt: buildWhisperPrompt(language),
    ...(whisperLanguage ? { language: whisperLanguage } : {}),
  });
}

/**
 * Uses Saaras v4 for REST-sized clips and Groq Whisper as fallback. Groq remains
 * the path for clips over Saaras REST's documented 30-second limit.
 */
export async function transcribeAudio({
  buffer,
  filename = 'voice-note.webm',
  mimeType = 'audio/webm',
  source = 'recorded',
  reportedDurationSeconds = null,
  language = 'auto',
  liveTranscript = '',
  previewMode = false,
  optionalContext = '',
}) {
  const validation = await validateAudioBuffer({
    buffer,
    filename,
    reportedDurationSeconds,
  });

  let provider = 'sarvam';
  let response;
  let providerFallbackReason = null;
  try {
    const sarvamCanTranscribe =
      env.STT_PROVIDER === 'sarvam' &&
      env.SARVAM_API_KEY &&
      (validation.durationSeconds === null || validation.durationSeconds <= 30);
    if (!sarvamCanTranscribe) {
      provider = env.STT_FALLBACK_PROVIDER;
      if (env.STT_PROVIDER === 'sarvam') {
        providerFallbackReason = validation.durationSeconds > 30
          ? "Recording is over Saaras REST's 30-second limit; Groq Whisper handled the complete audio."
          : 'Sarvam is not configured; Groq Whisper handled the complete audio.';
      }
    } else {
      response = await requestSarvamTranscription({
        buffer,
        filename,
        mimeType,
        language,
      });
      if (typeof response?.transcript !== 'string' || !response.transcript.trim()) {
        throw new Error('Saaras returned an empty transcript.');
      }
    }
  } catch (err) {
    provider = env.STT_FALLBACK_PROVIDER;
    providerFallbackReason =
      'Saaras v4 could not transcribe this recording; Groq Whisper fallback was used.';
  }

  if (provider === 'groq') {
    try {
      response = await requestGroqTranscription({
        buffer,
        filename,
        mimeType,
        language,
      });
    } catch (err) {
      throw mapGroqError(err, 'Speech-to-text transcription');
    }
  }

  const rawTranscript = provider === 'sarvam' ? response.transcript : response?.text;
  const transcript = typeof rawTranscript === 'string' ? rawTranscript.trim() : '';
  if (!transcript) {
    const err = new Error(
      'No clear speech could be transcribed from this audio. Please record again in a quieter environment.'
    );
    err.code = 'EMPTY_TRANSCRIPT';
    err.statusCode = 422;
    throw err;
  }

  const providerDuration =
    typeof response?.duration === 'number' &&
    Number.isFinite(response.duration) &&
    response.duration > 0
      ? response.duration
      : null;
  const verifiedDuration = validation.durationSeconds ?? providerDuration;

  if (provider === 'groq' && verifiedDuration === null) {
    const err = new Error(
      'Audio duration could not be independently verified on the backend. Please re-record or upload a shorter standard audio file (<= 60s).'
    );
    err.code = 'AUDIO_DURATION_UNVERIFIABLE';
    err.statusCode = 400;
    throw err;
  }

  if (
    (providerDuration !== null && providerDuration > MAX_AUDIO_DURATION_SECONDS + 0.5) ||
    (verifiedDuration !== null && verifiedDuration > MAX_AUDIO_DURATION_SECONDS + 0.5)
  ) {
    const err = new Error(
      `Audio duration (${Math.round(providerDuration ?? verifiedDuration)}s) exceeds the 60-second limit.`
    );
    err.code = 'AUDIO_TOO_LONG';
    err.statusCode = 400;
    throw err;
  }

  const durationForDisplay = verifiedDuration ??
    (provider === 'sarvam' &&
    Number.isFinite(reportedDurationSeconds) &&
    reportedDurationSeconds >= 0 &&
    reportedDurationSeconds <= 30
      ? reportedDurationSeconds
      : null);
  const durationSeconds = durationForDisplay === null
    ? null
    : Math.min(MAX_AUDIO_DURATION_SECONDS, Math.max(0, Math.round(durationForDisplay)));
  const transcriptionWarnings = [];
  if (providerFallbackReason) transcriptionWarnings.push(providerFallbackReason);
  if (/[\u0600-\u06FF]/u.test(transcript)) {
    transcriptionWarnings.push('The transcript contains Arabic-script characters. Hindi text should normally use Devanagari; verify names and numbers manually.');
  }

  if (liveTranscript && transcript) {
    const liveAmount = parseSpokenAmount(liveTranscript);
    const finalAmount = parseSpokenAmount(transcript);
    if (liveAmount !== null && finalAmount !== null && liveAmount !== finalAmount) {
      transcriptionWarnings.push(`Live and final transcription disagree on a spoken amount (${liveAmount} vs ${finalAmount}). Verify the final transcript manually.`);
    }
    const liveNormalized = liveTranscript.normalize('NFC').replace(/\s+/g, ' ').trim();
    const finalNormalized = transcript.normalize('NFC').replace(/\s+/g, ' ').trim();
    if (liveNormalized && finalNormalized && liveNormalized !== finalNormalized) {
      transcriptionWarnings.push('Live preview and final transcription differ. The final provider transcript is authoritative; verify critical names, amounts and dates.');
    }
  }

  const containsKannada = /[\u0C80-\u0CFF]/u.test(transcript);
  const containsDevanagari = /[\u0900-\u097F]/u.test(transcript);
  const providerLanguage = provider === 'sarvam' ? response?.language_code : response?.language;
  const transcriptionProvider = provider;
  const modelUsed = provider === 'sarvam' ? env.SARVAM_STT_MODEL : GROQ_MODELS.stt;
  const uncertainty = {
    scriptMismatch: (
      (containsKannada && normalizeWhisperLanguage(providerLanguage) === 'hi') ||
      (containsDevanagari && normalizeWhisperLanguage(providerLanguage) === 'kn')
    ),
    arabicScript: /[\u0600-\u06FF]/u.test(transcript),
    liveFinalTranscriptDifference: transcriptionWarnings.some((warning) => warning.includes('Live preview') || warning.includes('Live and final')),
    liveFinalAmountDifference: transcriptionWarnings.some((warning) => warning.includes('spoken amount')),
  };

  return {
    transcript,
    rawTranscript,
    transcriptionWarnings,
    uncertainty,
    provisional: previewMode,
    detectedLanguage: normalizeWhisperLanguage(providerLanguage),
    rawProviderLanguage: providerLanguage || null,
    rawWhisperLanguage: providerLanguage || null,
    durationSeconds,
    detectedFormat: validation.detectedFormat,
    sizeBytes: validation.sizeBytes,
    source,
    transcriptionProvider,
    modelUsed,
  };
}
