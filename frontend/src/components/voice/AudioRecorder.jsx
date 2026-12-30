import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  RotateCcw,
  AlertCircle,
  Globe,
  Info,
} from 'lucide-react';
import { formatDuration } from '../../utils/formatters.js';
import {
  SILENCE_DURATION_MS,
  createSilenceDetectorState,
  updateSilenceDetector,
} from '../../utils/silenceDetection.js';
import { createRealtimeTranscriptionUrl } from '../../api/client.js';

const MAX_SECONDS = 60;

const LIVE_LANGUAGE_OPTIONS = [
  { code: 'auto', label: 'Auto (Detect Language)' },
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'kn-IN', label: 'Kannada' },
];

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function joinTranscriptParts(...parts) {
  return parts
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function floatToLinear16(samples, sampleRate) {
  const ratio = sampleRate / 16000;
  const outputLength = Math.floor(samples.length / ratio);
  const output = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const fraction = position - left;
    const first = samples[left] || 0;
    const second = samples[Math.min(left + 1, samples.length - 1)] || 0;
    const value = Math.max(-1, Math.min(1, first + (second - first) * fraction));
    output[i] = value < 0 ? value * 0x8000 : value * 0x7fff;
  }

  return output.buffer;
}

export function AudioRecorder({
  onAudioReady,
  onRecordingComplete,
  liveLanguage = 'auto',
  onLiveLanguageChange,
  disabled,
  autoProcessingLabel = '',
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [audioUrl, setAudioUrl] = useState(null);
  const [silenceStatus, setSilenceStatus] = useState('Waiting for speech...');
  const [error, setError] = useState('');

  // Live Web Speech API preview state
  const [liveLang, setLiveLang] = useState(liveLanguage);
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [liveStatus, setLiveStatus] = useState(() =>
    getSpeechRecognitionCtor() ? 'idle' : 'unsupported'
  );
  const [liveNotice, setLiveNotice] = useState(() =>
    getSpeechRecognitionCtor()
      ? ''
      : 'Live preview is unavailable in this browser. The recording will still be transcribed after you stop.'
  );

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioUrlRef = useRef(null);
  const audioContextRef = useRef(null);
  const realtimeAudioContextRef = useRef(null);
  const realtimeProcessorRef = useRef(null);
  const analyserRef = useRef(null);
  const analyserSourceRef = useRef(null);
  const silenceAnimationFrameRef = useRef(null);
  const recordingStartedAtRef = useRef(null);
  const silenceDetectorRef = useRef(createSilenceDetectorState());
  const stopInProgressRef = useRef(false);
  const stopReasonRef = useRef(null);

  // Speech recognition lifecycle & deduplication refs
  const recognitionRef = useRef(null);
  const sessionIdRef = useRef(0);
  const isRecordingRef = useRef(false);
  const fatalSpeechErrorRef = useRef(false);
  const restartTimeoutRef = useRef(null);
  const committedFinalRef = useRef('');
  const sessionFinalRef = useRef('');
  const liveLangRef = useRef('auto');
  const realtimeSocketRef = useRef(null);
  const realtimeReadyRef = useRef(false);
  const realtimeStoppingRef = useRef(false);
  const realtimeFailureHandledRef = useRef(false);
  const realtimeHasResultsRef = useRef(false);
  const realtimeQueueRef = useRef([]);
  const realtimeFlushTimerRef = useRef(null);
  const realtimeCloseTimerRef = useRef(null);
  const realtimeUtterancesRef = useRef(new Map());
  const realtimeFinalTextRef = useRef('');
  const realtimePartialTextRef = useRef('');

  useEffect(() => {
    liveLangRef.current = liveLang;
  }, [liveLang]);

  useEffect(() => {
    setLiveLang(liveLanguage);
    liveLangRef.current = liveLanguage;
  }, [liveLanguage]);

  useEffect(() => {
    audioUrlRef.current = audioUrl;
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      stopEverything();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearRestartTimer() {
    if (restartTimeoutRef.current) {
      clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
  }

  function stopSpeechRecognition(commitCurrent = true) {
    clearRestartTimer();
    // Increment sessionId so any late callbacks from the dying instance are ignored
    sessionIdRef.current += 1;

    if (commitCurrent && sessionFinalRef.current) {
      committedFinalRef.current = joinTranscriptParts(
        committedFinalRef.current,
        sessionFinalRef.current
      );
      sessionFinalRef.current = '';
      setFinalTranscript(committedFinalRef.current);
    }

    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {
          // Ignore already-stopped recognition instance
        }
      }
    }
    setInterimTranscript('');
  }

  function cleanupRealtimeAudio() {
    if (realtimeFlushTimerRef.current) {
      clearInterval(realtimeFlushTimerRef.current);
      realtimeFlushTimerRef.current = null;
    }
    if (realtimeCloseTimerRef.current) {
      clearTimeout(realtimeCloseTimerRef.current);
      realtimeCloseTimerRef.current = null;
    }
    if (realtimeProcessorRef.current) {
      realtimeProcessorRef.current.onaudioprocess = null;
      try {
        realtimeProcessorRef.current.disconnect();
      } catch {
        // Ignore an already-disconnected processor.
      }
      realtimeProcessorRef.current = null;
    }
    if (realtimeAudioContextRef.current && realtimeAudioContextRef.current.state !== 'closed') {
      void realtimeAudioContextRef.current.close().catch(() => {});
      realtimeAudioContextRef.current = null;
    }
  }

  function flushRealtimeQueue() {
    const socket = realtimeSocketRef.current;
    if (!realtimeReadyRef.current || socket?.readyState !== WebSocket.OPEN) return;
    const frame = realtimeQueueRef.current.shift();
    if (!frame) return;
    try {
      socket.send(frame);
    } catch {
      failRealtimePreview('Sarvam realtime audio could not be sent.');
    }
  }

  function fallbackFromRealtime(message) {
    if (realtimeFailureHandledRef.current || realtimeStoppingRef.current) return;
    realtimeFailureHandledRef.current = true;
    realtimeReadyRef.current = false;
    cleanupRealtimeAudio();
    const socket = realtimeSocketRef.current;
    realtimeSocketRef.current = null;
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close();

    if (!realtimeHasResultsRef.current && isRecordingRef.current) {
      setLiveNotice(`${message} Using the browser's provisional live preview instead.`);
      startSpeechRecognitionInstance();
      return;
    }

    setLiveStatus('error');
    setLiveNotice(
      `${message} The complete recording is preserved and will use the final transcription pipeline.`
    );
  }

  function failRealtimePreview(message) {
    fallbackFromRealtime(message);
  }

  function updateRealtimeTranscript(message) {
    const utteranceIndex = Number.isInteger(message.utterance_idx)
      ? message.utterance_idx
      : 0;
    const text = typeof message.text === 'string' ? message.text.trim() : '';
    if (!text) return;

    realtimeHasResultsRef.current = true;
    realtimeUtterancesRef.current.set(utteranceIndex, {
      text,
      final: message.event === 'transcript.final',
    });

    const entries = [...realtimeUtterancesRef.current.entries()]
      .sort(([left], [right]) => left - right)
      .map(([, utterance]) => utterance);
    realtimeFinalTextRef.current = joinTranscriptParts(
      ...entries.filter((utterance) => utterance.final).map((utterance) => utterance.text)
    );
    realtimePartialTextRef.current = joinTranscriptParts(
      ...entries.filter((utterance) => !utterance.final).map((utterance) => utterance.text)
    );
    setFinalTranscript(realtimeFinalTextRef.current);
    setInterimTranscript(realtimePartialTextRef.current);
  }

  function startRealtimeTranscription(stream) {
    if (typeof WebSocket === 'undefined') {
      fallbackFromRealtime('Realtime streaming is unavailable in this browser.');
      return;
    }

    let socket;
    try {
      socket = new WebSocket(createRealtimeTranscriptionUrl(liveLangRef.current));
      socket.binaryType = 'arraybuffer';
      realtimeSocketRef.current = socket;

      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) {
        fallbackFromRealtime('Realtime audio capture is unavailable in this browser.');
        return;
      }

      const context = new AudioContextCtor();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(4096, 1, 1);
      realtimeAudioContextRef.current = context;
      realtimeProcessorRef.current = processor;
      processor.onaudioprocess = (event) => {
        event.outputBuffer.getChannelData(0).fill(0);
        const frame = floatToLinear16(
          event.inputBuffer.getChannelData(0),
          context.sampleRate
        );
        if (!frame.byteLength || realtimeStoppingRef.current) return;
        if (realtimeQueueRef.current.length >= 24) realtimeQueueRef.current.shift();
        realtimeQueueRef.current.push(frame);
      };
      source.connect(processor);
      processor.connect(context.destination);
      if (context.state === 'suspended') {
        void context.resume().catch(() => {
          fallbackFromRealtime('Realtime audio capture could not start.');
        });
      }

      socket.onopen = () => {
        if (realtimeFailureHandledRef.current || realtimeStoppingRef.current) return;
        realtimeFlushTimerRef.current = setInterval(flushRealtimeQueue, 100);
      };
      socket.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          fallbackFromRealtime('Sarvam sent an invalid realtime response.');
          return;
        }

        if (message.event === 'ready' || message.event === 'session.begin') {
          if (realtimeStoppingRef.current) return;
          realtimeReadyRef.current = true;
          setLiveStatus('listening');
          setLiveNotice(
            'Sarvam realtime preview is connected. Partial words may change; final transcription uses the complete recording.'
          );
        } else if (
          message.event === 'transcript.partial' ||
          message.event === 'transcript.final'
        ) {
          updateRealtimeTranscript(message);
        } else if (message.event === 'error') {
          fallbackFromRealtime(message.message || 'Sarvam realtime transcription failed.');
        } else if (message.event === 'session.end') {
          if (socket.readyState < WebSocket.CLOSING) socket.close();
        }
      };
      socket.onerror = () => {
        fallbackFromRealtime('Could not connect to Sarvam realtime transcription.');
      };
      socket.onclose = () => {
        realtimeReadyRef.current = false;
        cleanupRealtimeAudio();
        if (!realtimeStoppingRef.current && isRecordingRef.current) {
          fallbackFromRealtime('Sarvam realtime transcription disconnected.');
        } else if (realtimeStoppingRef.current) {
          setLiveStatus('stopped');
        }
      };
    } catch {
      fallbackFromRealtime('Could not start realtime audio capture.');
    }
  }

  function stopRealtimeTranscription(sendEnd = true) {
    if (realtimeStoppingRef.current) return;
    realtimeStoppingRef.current = true;
    cleanupRealtimeAudio();

    const socket = realtimeSocketRef.current;
    if (!socket) return;
    realtimeSocketRef.current = null;

    if (sendEnd && realtimeReadyRef.current && socket.readyState === WebSocket.OPEN) {
      for (const frame of realtimeQueueRef.current) {
        try {
          socket.send(frame);
        } catch {
          break;
        }
      }
      realtimeQueueRef.current = [];
      try {
        socket.send(JSON.stringify({ event: 'end' }));
        realtimeCloseTimerRef.current = setTimeout(() => {
          if (socket.readyState < WebSocket.CLOSING) socket.close();
        }, 3500);
        return;
      } catch {
        // Close below if the provider stream has already stopped.
      }
    }

    realtimeQueueRef.current = [];
    if (socket.readyState < WebSocket.CLOSING) socket.close();
  }

  function stopTimersAndStream() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (silenceAnimationFrameRef.current) {
      cancelAnimationFrame(silenceAnimationFrameRef.current);
      silenceAnimationFrameRef.current = null;
    }
    if (analyserSourceRef.current) {
      try {
        analyserSourceRef.current.disconnect();
      } catch {
        // Ignore already-disconnected source
      }
      analyserSourceRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // Ignore already-disconnected analyser
      }
      analyserRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  function startSilenceMonitoring(stream) {
    stopInProgressRef.current = false;
    stopReasonRef.current = null;
    silenceDetectorRef.current = createSilenceDetectorState(performance.now());
    setSilenceStatus('Waiting for speech...');

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) {
      setSilenceStatus('Silence detection unavailable');
      return;
    }

    try {
      const context = new AudioContextCtor();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;
      const source = context.createMediaStreamSource(stream);
      source.connect(analyser);

      audioContextRef.current = context;
      analyserRef.current = analyser;
      analyserSourceRef.current = source;

      if (context.state === 'suspended') {
        void context.resume().catch(() => {
          setSilenceStatus('Silence detection unavailable');
        });
      }

      const samples = new Uint8Array(analyser.fftSize);
      const monitor = () => {
        if (!isRecordingRef.current) return;

        analyser.getByteTimeDomainData(samples);
        let sumSquares = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sumSquares += normalized * normalized;
        }
        const rms = Math.sqrt(sumSquares / samples.length);
        const now = performance.now();
        const result = updateSilenceDetector(silenceDetectorRef.current, rms, now, SILENCE_DURATION_MS);
        silenceDetectorRef.current = result.state;

        if (result.state.speechDetected && result.state.silenceStartedAt !== null) {
          setSilenceStatus('Silence detected — stopping soon...');
        } else if (result.state.speechDetected) {
          setSilenceStatus('Speech detected');
        } else {
          setSilenceStatus('Waiting for speech...');
        }

        if (result.shouldStop) {
          stopReasonRef.current = 'silence';
          stopRecording();
          return;
        }

        silenceAnimationFrameRef.current = requestAnimationFrame(monitor);
      };

      silenceAnimationFrameRef.current = requestAnimationFrame(monitor);
    } catch {
      setSilenceStatus('Silence detection unavailable');
      stopInProgressRef.current = false;
    }
  }

  function stopEverything() {
    isRecordingRef.current = false;
    stopSpeechRecognition(true);
    stopRealtimeTranscription(false);
    stopTimersAndStream();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore recorder stop errors during teardown
      }
    }
  }

  function startSpeechRecognitionInstance() {
    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    if (!SpeechRecognitionCtor) {
      setLiveStatus('unsupported');
      setLiveNotice(
        'Live preview is unavailable in this browser. The recording will still be transcribed after you stop.'
      );
      return;
    }

    // Prevent duplicate recognition sessions
    if (recognitionRef.current) {
      stopSpeechRecognition(true);
    }

    const activeSessionId = sessionIdRef.current + 1;
    sessionIdRef.current = activeSessionId;
    sessionFinalRef.current = '';

    let recognition;
    try {
      recognition = new SpeechRecognitionCtor();
    } catch {
      fatalSpeechErrorRef.current = true;
      setLiveStatus('error');
      setLiveNotice(
        'Live preview could not start. Recording continues normally and will be transcribed after you stop.'
      );
      return;
    }

    // The Web Speech API has no reliable cross-browser language auto-detection.
    // In Auto mode, leave lang unset so the browser uses its configured/default language.
    if (liveLangRef.current !== 'auto') {
      recognition.lang = liveLangRef.current;
    }
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (sessionIdRef.current !== activeSessionId || !isRecordingRef.current) return;
      setLiveStatus('listening');
      setLiveNotice('Browser live preview is provisional. The final transcript uses the configured speech model.');
    };

    recognition.onresult = (event) => {
      // Ignore stale callbacks from ended/replaced sessions
      if (sessionIdRef.current !== activeSessionId || !isRecordingRef.current) return;

      // Rebuild current session's final and interim text from index 0 to avoid duplicate words
      let sessionFinal = '';
      let sessionInterim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const text = result?.[0]?.transcript || '';
        if (result.isFinal) {
          sessionFinal = joinTranscriptParts(sessionFinal, text);
        } else {
          sessionInterim = joinTranscriptParts(sessionInterim, text);
        }
      }

      sessionFinalRef.current = sessionFinal;
      setFinalTranscript(joinTranscriptParts(
        realtimeFinalTextRef.current,
        committedFinalRef.current,
        sessionFinal
      ));
      setInterimTranscript(joinTranscriptParts(
        realtimePartialTextRef.current,
        sessionInterim
      ));
    };

    recognition.onerror = (event) => {
      if (sessionIdRef.current !== activeSessionId) return;

      const code = event?.error;
      // Harmless silence pause — keep listening quietly
      if (code === 'no-speech') {
        return;
      }

      if (code === 'aborted' && !isRecordingRef.current) {
        return;
      }

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        fatalSpeechErrorRef.current = true;
        setLiveStatus('error');
        setLiveNotice(
          'Live preview permission was blocked by the browser. Audio recording continues and will be transcribed when you stop.'
        );
        return;
      }

      if (code === 'network') {
        fatalSpeechErrorRef.current = true;
        setLiveStatus('error');
        setLiveNotice(
          'Live preview lost network connection. Audio recording continues and will be transcribed when you stop.'
        );
        return;
      }

      if (code === 'audio-capture') {
        fatalSpeechErrorRef.current = true;
        setLiveStatus('error');
        setLiveNotice(
          'Live preview could not access the microphone. Check your audio input device.'
        );
        return;
      }

      if (code === 'language-not-supported') {
        fatalSpeechErrorRef.current = true;
        setLiveStatus('error');
        setLiveNotice(
          'The selected live preview language is not supported by this browser. Audio recording continues normally.'
        );
        return;
      }

      // Non-fatal fallback notice
      setLiveNotice(
        'Live preview paused unexpectedly. Audio recording continues normally.'
      );
    };

    recognition.onend = () => {
      if (sessionIdRef.current !== activeSessionId) return;

      // Commit finalized words from this segment once before any restart
      if (sessionFinalRef.current) {
        committedFinalRef.current = joinTranscriptParts(
          committedFinalRef.current,
          sessionFinalRef.current
        );
        sessionFinalRef.current = '';
        setFinalTranscript(joinTranscriptParts(
          realtimeFinalTextRef.current,
          committedFinalRef.current
        ));
      }
      setInterimTranscript(realtimePartialTextRef.current);
      recognitionRef.current = null;

      // Auto-restart safely if recording is still active and no fatal error happened
      if (isRecordingRef.current && !fatalSpeechErrorRef.current) {
        clearRestartTimer();
        restartTimeoutRef.current = setTimeout(() => {
          if (isRecordingRef.current && !fatalSpeechErrorRef.current) {
            startSpeechRecognitionInstance();
          }
        }, 150);
      } else if (!fatalSpeechErrorRef.current && getSpeechRecognitionCtor()) {
        setLiveStatus('stopped');
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      fatalSpeechErrorRef.current = true;
      setLiveStatus('error');
      setLiveNotice(
        'Live preview could not start. Audio recording continues normally.'
      );
    }
  }

  function pickMimeType() {
    const candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    if (typeof MediaRecorder === 'undefined') return '';
    return candidates.find((type) => MediaRecorder.isTypeSupported?.(type)) || '';
  }

  async function startRecording() {
    if (isRecordingRef.current || disabled) return;

    setError('');
    setFinalTranscript('');
    setInterimTranscript('');
    committedFinalRef.current = '';
    sessionFinalRef.current = '';
    fatalSpeechErrorRef.current = false;

    realtimeStoppingRef.current = false;
    realtimeFailureHandledRef.current = false;
    realtimeReadyRef.current = false;
    realtimeHasResultsRef.current = false;
    realtimeQueueRef.current = [];
    realtimeUtterancesRef.current.clear();
    realtimeFinalTextRef.current = '';
    realtimePartialTextRef.current = '';
    setLiveStatus('starting');
    setLiveNotice(
      'Connecting to Sarvam realtime transcription. The complete recording is retained for final transcription.'
    );

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Audio recording is not supported in this browser. Please upload an audio file instead.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        isRecordingRef.current = false;
        stopSpeechRecognition(true);
        stopRealtimeTranscription(true);
        stopTimersAndStream();
        setIsRecording(false);
        if (stopReasonRef.current === 'silence') {
          setSilenceStatus('Recording stopped automatically due to silence.');
        }

        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const ext = finalMime.includes('ogg') ? 'ogg' : finalMime.includes('mp4') ? 'm4a' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });

        if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);

        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: finalMime,
        });

        const finalPreview = joinTranscriptParts(
          realtimeFinalTextRef.current,
          committedFinalRef.current
        );
        onAudioReady(file, 'recorded');
        if (onRecordingComplete) {
          onRecordingComplete(file, {
            liveTranscript: finalPreview,
            liveLanguage: liveLangRef.current,
            reportedDurationSeconds: recordingStartedAtRef.current
              ? Math.min(MAX_SECONDS, (Date.now() - recordingStartedAtRef.current) / 1000)
              : null,
          });
        }
      };

      mediaRecorderRef.current = recorder;
      isRecordingRef.current = true;
      startSilenceMonitoring(stream);
      recorder.start(250);
      recordingStartedAtRef.current = Date.now();
      setIsRecording(true);
      setElapsed(0);
      onAudioReady(null, 'recorded');

      setLiveStatus('starting');
      setLiveNotice(
        'Connecting to Sarvam realtime transcription. The complete recording is retained for final transcription.'
      );
      startRealtimeTranscription(stream);

      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
        if (secs >= MAX_SECONDS) {
          setElapsed(MAX_SECONDS);
          stopReasonRef.current = 'duration';
          stopRecording();
        } else {
          setElapsed(secs);
        }
      }, 250);
    } catch (err) {
      isRecordingRef.current = false;
      stopSpeechRecognition(false);
      stopRealtimeTranscription(false);
      stopTimersAndStream();
      setIsRecording(false);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setError('Microphone permission was denied. Allow microphone access in your browser settings or upload an audio file.');
      } else {
        setError(`Could not start microphone: ${err.message}`);
      }
    }
  }

  function stopRecording() {
    if (stopInProgressRef.current) return;
    if (!stopReasonRef.current) stopReasonRef.current = 'manual';
    stopInProgressRef.current = true;
    isRecordingRef.current = false;
    stopSpeechRecognition(true);
    stopRealtimeTranscription(true);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.requestData();
      } catch {
        // requestData is optional; onstop still finalizes the recording.
      }
      mediaRecorderRef.current.stop();
    } else {
      stopTimersAndStream();
      setIsRecording(false);
    }
  }

  function resetRecording() {
    stopInProgressRef.current = false;
    stopReasonRef.current = null;
    silenceDetectorRef.current = createSilenceDetectorState(performance.now());
    setSilenceStatus('Waiting for speech...');
    isRecordingRef.current = false;
    stopSpeechRecognition(false);
    stopRealtimeTranscription(false);
    stopTimersAndStream();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    setElapsed(0);
    setError('');
    setLiveLang('auto');
    liveLangRef.current = 'auto';
    onLiveLanguageChange?.('auto');
    setFinalTranscript('');
    setInterimTranscript('');
    committedFinalRef.current = '';
    sessionFinalRef.current = '';
    fatalSpeechErrorRef.current = false;
    setLiveStatus(getSpeechRecognitionCtor() ? 'idle' : 'unsupported');
    setLiveNotice(
      getSpeechRecognitionCtor()
        ? ''
        : 'Live preview is unavailable in this browser. The recording will still be transcribed after you stop.'
    );
    onAudioReady(null, 'recorded');
  }

  const progressPct = Math.min(100, Math.round((elapsed / MAX_SECONDS) * 100));
  const hasLiveText = Boolean(finalTranscript || interimTranscript);

  function renderLiveStatusBadge() {
    if (liveStatus === 'listening' && isRecording) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200">
          <span className="h-2 w-2 rounded-full bg-red-600" />
          Listening live
        </span>
      );
    }
    if (liveStatus === 'starting' && isRecording) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200">
          Starting…
        </span>
      );
    }
    if (autoProcessingLabel) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200">
          {autoProcessingLabel}
        </span>
      );
    }
    if (liveStatus === 'unsupported') {
      return (
        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          Unavailable in this browser
        </span>
      );
    }
    if (liveStatus === 'error') {
      return (
        <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
          Live preview paused
        </span>
      );
    }
    if (liveStatus === 'stopped' && hasLiveText) {
      return (
        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
          Preview captured
        </span>
      );
    }
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
        Ready
      </span>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Recording Controls Card */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center">
        {/* Live transcription language selector */}
        <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
          <Globe className="h-3.5 w-3.5 text-slate-500" />
          <label
            htmlFor="live-lang-select"
            className="text-xs font-medium text-slate-600"
          >
            Live transcript language:
          </label>
          <select
            id="live-lang-select"
            value={liveLang}
            onChange={(e) => {
              setLiveLang(e.target.value);
              onLiveLanguageChange?.(e.target.value);
            }}
            disabled={isRecording || disabled}
            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
          >
            {LIVE_LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-white ring-1 ring-slate-200">
          <Mic
            className={`h-6 w-6 ${
              isRecording ? 'text-red-600' : 'text-blue-700'
            }`}
          />
        </div>

        <p className="mt-4 font-mono text-3xl font-semibold tabular-nums text-slate-900">
          {formatDuration(elapsed)}
          <span className="text-base font-normal text-slate-400"> / 01:00</span>
        </p>

        <p className="mt-1 text-xs text-slate-500">
          {isRecording
            ? 'Recording live… realtime preview is provisional. Auto-stops at 60 seconds.'
            : autoProcessingLabel
            ? autoProcessingLabel
            : audioUrl
            ? 'Recording ready for playback.'
            : 'Click Start Recording after finishing your customer call.'}
        </p>
        <p className="mt-2 text-[11px] text-slate-500">
          Recording stops automatically after 2 seconds of silence.
        </p>
        {isRecording && (
          <p className="mt-1 text-[11px] font-medium text-slate-500" aria-live="polite">
            {silenceStatus}
          </p>
        )}
        {!isRecording && silenceStatus === 'Recording stopped automatically due to silence.' && (
          <p className="mt-1 text-[11px] font-medium text-amber-700" aria-live="polite">
            Recording stopped automatically due to silence.
          </p>
        )}

        <div className="mx-auto mt-4 h-1.5 max-w-xs overflow-hidden rounded-full bg-slate-200">
          <div
            className={`h-full transition-all ${
              isRecording ? 'bg-red-600' : 'bg-blue-700'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {!isRecording && !audioUrl && (
            <button
              type="button"
              onClick={startRecording}
              disabled={disabled}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Mic className="h-4 w-4" />
              Start Recording
            </button>
          )}

          {isRecording && (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-red-700"
            >
              <Square className="h-4 w-4 fill-current" />
              Stop Recording
            </button>
          )}

          {!isRecording && audioUrl && (
            <button
              type="button"
              onClick={resetRecording}
              disabled={disabled}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <RotateCcw className="h-4 w-4" />
              Re-record
            </button>
          )}
        </div>

        {audioUrl && (
          <div className="mx-auto mt-5 max-w-md">
            <audio controls src={audioUrl} className="w-full" />
          </div>
        )}
      </div>

      {/* Live Transcript Section */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <h3 className="text-sm font-semibold text-slate-900">
            Live Transcript
          </h3>
          {renderLiveStatusBadge()}
        </div>

        {liveNotice && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span>{liveNotice}</span>
          </div>
        )}

        <div
          aria-live="polite"
          className="mt-3 min-h-[84px] rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-3 text-sm leading-relaxed"
        >
          {hasLiveText ? (
            <p className="whitespace-pre-wrap break-words">
              {finalTranscript && (
                <span className="text-slate-900">{finalTranscript}</span>
              )}
              {finalTranscript && interimTranscript && ' '}
              {interimTranscript && (
                <span className="italic text-slate-500">
                  {interimTranscript}
                </span>
              )}
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              {isRecording
                ? getSpeechRecognitionCtor()
                  ? 'Browser preview is listening. Speak to see provisional words.'
                  : 'Recording… this browser does not support a live speech preview.'
                : 'A provisional browser speech preview appears here when supported.'}
            </p>
          )}
        </div>

        <p className="mt-2 text-[11px] text-slate-500">
          Live text is a provisional browser preview and is not sent to the speech provider. Final transcription runs once after recording stops.
        </p>
      </div>
    </div>
  );
}
