export const SILENCE_DURATION_MS = 2000;
export const SPEECH_RMS_THRESHOLD = 0.01;
export const MIN_SPEECH_FRAMES = 3;

export function createSilenceDetectorState(now = 0) {
  return {
    speechDetected: false,
    silenceStartedAt: null,
    consecutiveSpeechFrames: 0,
    consecutiveSilentFrames: 0,
    lastRms: 0,
    noiseFloor: 0.003,
    startedAt: now,
  };
}

export function updateSilenceDetector(state, rms, now, silenceDurationMs = SILENCE_DURATION_MS) {
  const next = {
    ...state,
    lastRms: rms,
  };
  const adaptiveThreshold = Math.max(
    SPEECH_RMS_THRESHOLD,
    next.noiseFloor * 1.5,
  );

  const isSpeech = rms >= adaptiveThreshold;
  if (isSpeech) {
    next.consecutiveSpeechFrames += 1;
    next.consecutiveSilentFrames = 0;
    if (next.consecutiveSpeechFrames >= MIN_SPEECH_FRAMES) {
      next.speechDetected = true;
      next.silenceStartedAt = null;
    }
  } else {
    next.consecutiveSpeechFrames = 0;
    next.consecutiveSilentFrames += 1;

    if (!next.speechDetected) {
      if (now - next.startedAt < 400) {
        next.noiseFloor = next.noiseFloor * 0.9 + rms * 0.1;
      }
      next.silenceStartedAt = null;
      return { state: next, shouldStop: false };
    }

    if (next.silenceStartedAt === null) {
      next.silenceStartedAt = now;
    }
  }

  const shouldStop = Boolean(
    next.speechDetected &&
    !isSpeech &&
    next.silenceStartedAt !== null &&
    now - next.silenceStartedAt >= silenceDurationMs
  );

  return { state: next, shouldStop };
}
