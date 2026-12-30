import { parseBuffer } from 'music-metadata';

export const MAX_AUDIO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_AUDIO_DURATION_SECONDS = 60;
const DURATION_TOLERANCE_SECONDS = 0.5; // slight container rounding allowance

export const ALLOWED_EXTENSIONS = new Set([
  '.mp3',
  '.aac',
  '.wav',
  '.m4a',
  '.mp4',
  '.ogg',
  '.oga',
  '.webm',
  '.flac',
  '.mpeg',
  '.mpga',
]);

export const ALLOWED_DETECTED_FORMATS = new Set([
  'mp3',
  'aac',
  'mpeg',
  'wav',
  'wave',
  'm4a',
  'mp4',
  'ogg',
  'opus',
  'vorbis',
  'webm',
  'matroska',
  'flac',
]);

function makeAudioError(code, message, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

/**
 * Fallback magic-byte format sniffer to reject spoofed non-audio files
 * even when a parser cannot extract full duration metadata.
 */
export function detectMagicByteFormat(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // WAV: "RIFF"...."WAVE"
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'wav';
  }
  // FLAC: "fLaC"
  if (buffer.subarray(0, 4).toString('ascii') === 'fLaC') {
    return 'flac';
  }
  // OGG: "OggS"
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return 'ogg';
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3
  ) {
    return 'webm';
  }
  // MP4 / M4A: "ftyp" at offset 4
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return 'm4a';
  }
  // AAC ADTS frames begin with a 12-bit sync word.
  if (
    buffer[0] === 0xff &&
    (buffer[1] & 0xf6) === 0xf0
  ) {
    return 'aac';
  }
  // MP3: "ID3" tag OR MPEG frame sync
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return 'mp3';
  }

  return null;
}

function getExtension(filename = '') {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '';
}

/**
 * Validates audio buffer before sending it to a speech recognition provider:
 * 1. Non-empty & <= 10 MB
 * 2. Allowed file extension (when filename present)
 * 3. Actual file format inspection (magic bytes + music-metadata) — rejects spoofed files
 * 4. Duration <= 60 seconds (when container provides duration, or from client-reported value)
 */
export async function validateAudioBuffer({
  buffer,
  filename = 'audio.webm',
  reportedDurationSeconds = null,
}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw makeAudioError('EMPTY_AUDIO', 'Audio file is empty.');
  }

  if (buffer.length > MAX_AUDIO_SIZE_BYTES) {
    throw makeAudioError(
      'AUDIO_TOO_LARGE',
      `Audio file exceeds the maximum allowed size of ${MAX_AUDIO_SIZE_BYTES / (1024 * 1024)} MB.`,
      413
    );
  }

  const ext = getExtension(filename);
  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    throw makeAudioError(
      'UNSUPPORTED_AUDIO_EXTENSION',
      'Unsupported file type. Please upload an mp3, wav, m4a, mp4, ogg, webm, or flac recording.'
    );
  }

  const magicFormat = detectMagicByteFormat(buffer);
  let parsedMeta = null;

  try {
    parsedMeta = await parseBuffer(buffer, { path: filename }, { duration: true });
  } catch {
    // Allow fallback to magic-byte inspection for browser-streamed WebM chunks
    parsedMeta = null;
  }

  const containerRaw = (parsedMeta?.format?.container || '').toLowerCase();
  const codecRaw = (parsedMeta?.format?.codec || '').toLowerCase();
  const detectedByMeta = [...ALLOWED_DETECTED_FORMATS].find(
    (fmt) => containerRaw.includes(fmt) || codecRaw.includes(fmt)
  );

  const detectedFormat = magicFormat || detectedByMeta || null;
  if (!detectedFormat) {
    throw makeAudioError(
      'INVALID_AUDIO_FORMAT',
      'File contents do not match a valid supported audio format. Please upload a real audio recording.'
    );
  }

  const metaDuration =
    typeof parsedMeta?.format?.duration === 'number' &&
    Number.isFinite(parsedMeta.format.duration) &&
    parsedMeta.format.duration > 0
      ? parsedMeta.format.duration
      : null;

  // Never blindly trust client-reported duration.
  // - If container metadata exists, enforce <= 60s immediately.
  // - If container metadata is missing: reject non-WebM files outright as unverifiable.
  //   Allow WebM/Matroska (browser MediaRecorder often omits duration headers) to reach
  //   a provider that enforces a duration limit or returns a verified duration.
  const isStreamableWebm = detectedFormat === 'webm' || detectedFormat === 'matroska';

  if (metaDuration === null && !isStreamableWebm) {
    throw makeAudioError(
      'AUDIO_DURATION_UNVERIFIABLE',
      'Could not independently verify the duration of this audio file. Please upload a standard audio file (<= 60 seconds) with valid duration metadata.'
    );
  }

  if (
    metaDuration !== null &&
    metaDuration > MAX_AUDIO_DURATION_SECONDS + DURATION_TOLERANCE_SECONDS
  ) {
    throw makeAudioError(
      'AUDIO_TOO_LONG',
      `Audio duration (${Math.round(metaDuration)}s) exceeds the 60-second limit.`
    );
  }

  // Clamp tiny rounding slack (e.g. 60.2s -> 60) so DB CHECK (<= 60) stays consistent
  const normalizedDurationSeconds =
    metaDuration !== null
      ? Math.min(MAX_AUDIO_DURATION_SECONDS, Math.max(0, Math.round(metaDuration)))
      : null;

  return {
    valid: true,
    detectedFormat,
    sizeBytes: buffer.length,
    durationSeconds: normalizedDurationSeconds,
    durationSource: metaDuration !== null ? 'container_metadata' : 'pending_whisper_verification',
  };
}
