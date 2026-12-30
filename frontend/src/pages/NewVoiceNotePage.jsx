import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  UploadCloud,
  Sparkles,
  Loader2,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Calendar,
  Globe,
} from 'lucide-react';
import { AudioRecorder } from '../components/voice/AudioRecorder.jsx';
import { AudioUploader } from '../components/voice/AudioUploader.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import {
  analyzeTranscript,
  extractApiError,
  transcribeAudioFile,
} from '../api/client.js';
import {
  LANGUAGE_LABELS,
  formatDuration,
  getTodayISTClient,
} from '../utils/formatters.js';
import { SAMPLE_SCRIPTS } from '../utils/sampleScripts.js';

function getRetryAfterSeconds(error) {
  const seconds = Number(error?.response?.data?.error?.retryAfterSeconds);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 0;
}

export function NewVoiceNotePage({ onAnalysisComplete }) {
  const [mode, setMode] = useState('record');
  const [audioFile, setAudioFile] = useState(null);
  const [audioSource, setAudioSource] = useState('recorded');
  const [referenceDate, setReferenceDate] = useState(getTodayISTClient());
  const [transcriptionLanguage, setTranscriptionLanguage] = useState('auto');

  const [transcribing, setTranscribing] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');

  const [transcriptionResult, setTranscriptionResult] = useState(null);
  const [editedTranscript, setEditedTranscript] = useState('');
  const [showScripts, setShowScripts] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState(null);
  const [autoProcessingStage, setAutoProcessingStage] = useState('');
  const [retryAfterSeconds, setRetryAfterSeconds] = useState(0);
  const [retryAction, setRetryAction] = useState('transcribe');
  const [retryPending, setRetryPending] = useState(false);

  // Ref guard prevents duplicate auto-processing API calls on rapid stop/re-render
  const processingLockRef = useRef(false);

  useEffect(() => {
    if (retryAfterSeconds <= 0) return undefined;
    const timer = setTimeout(() => {
      setRetryAfterSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [retryAfterSeconds]);

  function handleAudioReady(file, source) {
    setAudioFile(file);
    setAudioSource(source);
    setError('');
  }

  async function handleUseSampleAudio(sample) {
    if (!sample.audioUrl) return;
    setError('');
    setLoadingSampleId(sample.id);
    try {
      const response = await fetch(sample.audioUrl);
      if (!response.ok) {
        throw new Error('Sample audio file is unavailable.');
      }
      const blob = await response.blob();
      const filename = sample.fileName || `sample-${sample.id}.wav`;
      const file = new File([blob], filename, { type: blob.type || 'audio/wav' });
      setMode('upload');
      setAudioFile(file);
      setAudioSource('uploaded');
      setTranscriptionResult(null);
      setEditedTranscript('');
    } catch (err) {
      setError(err.message || 'Could not load sample audio file.');
    } finally {
      setLoadingSampleId(null);
    }
  }

  async function handleTranscribe() {
    if (retryAfterSeconds > 0) return;
    if (!audioFile || processingLockRef.current) {
      if (!audioFile) setError('Please record or upload an audio file first.');
      return;
    }

    processingLockRef.current = true;
    setRetryAfterSeconds(0);
    setRetryPending(false);
    setError('');
    setTranscribing(true);
    try {
      const data = await transcribeAudioFile({
        file: audioFile,
        source: audioSource,
        language: transcriptionLanguage,
      });
      setTranscriptionResult(data);
      setEditedTranscript(data.transcript);
      if (data.referenceDateDefault && !referenceDate) {
        setReferenceDate(data.referenceDateDefault);
      }
    } catch (err) {
      setError(extractApiError(err, 'Audio transcription failed.'));
      const retrySeconds = getRetryAfterSeconds(err);
      setRetryAfterSeconds(retrySeconds);
      setRetryPending(retrySeconds > 0);
      setRetryAction('transcribe');
    } finally {
      setTranscribing(false);
      processingLockRef.current = false;
    }
  }

  /**
   * Hybrid live workflow: after recording stops, automatically run the authoritative
   * backend transcription + structured extraction pipeline and open Follow-up Review.
   * Never auto-saves extracted details to the database.
   */
  async function handleRecordingComplete(recordedFile, recordingMeta = {}) {
    if (!recordedFile || processingLockRef.current) return;
    if (retryAfterSeconds > 0) {
      setRetryPending(true);
      setRetryAction('transcribe');
      setError('Your recording is saved. Wait for the Groq cooldown to expire before retrying transcription.');
      return;
    }

    processingLockRef.current = true;
    setRetryAfterSeconds(0);
    setRetryPending(false);
    setError('');
    setTranscribing(true);
    setAutoProcessingStage('Finalizing transcript…');

    let finalTranscription = null;
    try {
      finalTranscription = await transcribeAudioFile({
        file: recordedFile,
        source: 'recorded',
        language: recordingMeta.liveLanguage || transcriptionLanguage,
        liveTranscript: recordingMeta.liveTranscript || '',
        reportedDurationSeconds: recordingMeta.reportedDurationSeconds,
      });
      setTranscriptionResult(finalTranscription);
      setEditedTranscript(finalTranscription.transcript);
      if (finalTranscription.referenceDateDefault && !referenceDate) {
        setReferenceDate(finalTranscription.referenceDateDefault);
      }
    } catch (err) {
      const retrySeconds = getRetryAfterSeconds(err);
      setRetryAfterSeconds(retrySeconds);
      setRetryPending(retrySeconds > 0);
      setRetryAction('transcribe');
      setError(
        extractApiError(
          err,
          'Could not finalize transcript automatically. Your recording is saved below — click Process Audio to retry.'
        )
      );
      setTranscribing(false);
      setAutoProcessingStage('');
      processingLockRef.current = false;
      return;
    }

    setTranscribing(false);
    setAnalyzing(true);
    setAutoProcessingStage('Extracting follow-up details…');

    try {
      const cleanTranscript = finalTranscription.transcript.trim();
      const analysis = await analyzeTranscript({
        transcript: cleanTranscript,
        originalTranscript: cleanTranscript,
        referenceDate: referenceDate || finalTranscription.referenceDateDefault || getTodayISTClient(),
      });

      onAnalysisComplete({
        ...analysis,
        audioSource: 'recorded',
        audioDurationSeconds: finalTranscription.durationSeconds ?? null,
        whisperLanguage: finalTranscription.detectedLanguage || null,
        rawTranscript: finalTranscription.rawTranscript || finalTranscription.transcript,
        transcriptionWarnings: finalTranscription.transcriptionWarnings || [],
        transcriptionUncertainty: finalTranscription.uncertainty || null,
      });
    } catch (err) {
      const retrySeconds = getRetryAfterSeconds(err);
      setRetryAfterSeconds(retrySeconds);
      setRetryPending(retrySeconds > 0);
      setRetryAction('analyze');
      // Keep the authoritative editable transcript on screen so user can retry extraction
      setError(
        extractApiError(
          err,
          'Final transcript is ready below, but automatic detail extraction failed. Review it and click Extract Follow-up Details to retry.'
        )
      );
    } finally {
      setAnalyzing(false);
      setAutoProcessingStage('');
      processingLockRef.current = false;
    }
  }

  async function handleAnalyze() {
    const clean = editedTranscript.trim();
    if (retryAfterSeconds > 0) return;
    if (!clean || processingLockRef.current) {
      if (!clean) setError('Transcript cannot be empty.');
      return;
    }

    processingLockRef.current = true;
    setRetryPending(false);
    setRetryAfterSeconds(0);
    setError('');
    setAnalyzing(true);
    try {
      const analysis = await analyzeTranscript({
        transcript: clean,
        originalTranscript: transcriptionResult?.transcript || clean,
        referenceDate: referenceDate || getTodayISTClient(),
      });

      onAnalysisComplete({
        ...analysis,
        audioSource: transcriptionResult?.source || audioSource,
        audioDurationSeconds: transcriptionResult?.durationSeconds ?? null,
        whisperLanguage: transcriptionResult?.detectedLanguage || null,
        rawTranscript: transcriptionResult?.rawTranscript || transcriptionResult?.transcript || clean,
        transcriptionWarnings: transcriptionResult?.transcriptionWarnings || [],
        transcriptionUncertainty: transcriptionResult?.uncertainty || null,
      });
    } catch (err) {
      const retrySeconds = getRetryAfterSeconds(err);
      setRetryAfterSeconds(retrySeconds);
      setRetryPending(retrySeconds > 0);
      setRetryAction('analyze');
      setError(extractApiError(err, 'Failed to extract follow-up details.'));
    } finally {
      setAnalyzing(false);
      processingLockRef.current = false;
    }
  }

  const busy = transcribing || analyzing;

  return (
    <div className="space-y-6">
      {error && (
        <ErrorBanner
          title="Voice note processing error"
          message={error}
          onDismiss={() => setError('')}
        />
      )}
      {retryPending && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <span>
            {retryAfterSeconds > 0
              ? `Groq is cooling down. Your recording is saved; retry is available in ${Math.floor(retryAfterSeconds / 60)}:${String(retryAfterSeconds % 60).padStart(2, '0')}.`
              : 'Groq cooldown ended. Your recording is saved and ready for a manual retry.'}
          </span>
          <button
            type="button"
            onClick={retryAction === 'analyze' ? handleAnalyze : handleTranscribe}
            disabled={retryAfterSeconds > 0 || transcribing || analyzing || !audioFile}
            className="rounded-md border border-amber-400 px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {retryAction === 'analyze' ? 'Retry extraction' : 'Retry transcription'}
          </button>
        </div>
      )}

      {/* Step Indicator */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
        <span className="rounded-full bg-blue-700 px-3 py-1 text-white">
          1. Record / Upload Audio
        </span>
        <span>→</span>
        <span
          className={`rounded-full px-3 py-1 ${
            transcriptionResult
              ? 'bg-blue-700 text-white'
              : 'bg-slate-200 text-slate-600'
          }`}
        >
          2. Verify Transcript
        </span>
        <span>→</span>
        <span className="rounded-full bg-slate-200 px-3 py-1 text-slate-600">
          3. Review &amp; Confirm Save
        </span>
      </div>

      {/* Audio Input Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('record');
                setAudioFile(null);
              }}
              disabled={busy}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                mode === 'record'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="h-4 w-4" />
              Record Audio
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                setAudioFile(null);
              }}
              disabled={busy}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                mode === 'upload'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UploadCloud className="h-4 w-4" />
              Upload File
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            <label
              htmlFor="reference-date"
              className="text-xs font-medium text-slate-600"
            >
              Call Date (IST):
            </label>
            <input
              id="reference-date"
              type="date"
              value={referenceDate}
              disabled={busy}
              onChange={(e) => setReferenceDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-800"
            />
          </div>
        </div>

        <div className="mt-5">
          {mode === 'record' ? (
            <AudioRecorder
              onAudioReady={handleAudioReady}
              onRecordingComplete={handleRecordingComplete}
              liveLanguage={transcriptionLanguage}
              onLiveLanguageChange={setTranscriptionLanguage}
              disabled={busy}
              autoProcessingLabel={autoProcessingStage}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-slate-500" />
                <label htmlFor="upload-language" className="text-xs font-medium text-slate-600">
                  Transcription language:
                </label>
                <select
                  id="upload-language"
                  value={transcriptionLanguage}
                  onChange={(e) => setTranscriptionLanguage(e.target.value)}
                  disabled={busy}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <option value="auto">Auto (Detect Language)</option>
                  <option value="en-IN">English (India)</option>
                  <option value="hi-IN">Hindi</option>
                  <option value="kn-IN">Kannada</option>
                </select>
              </div>
              <AudioUploader onAudioReady={handleAudioReady} disabled={busy} />
            </div>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">
            Supports English, Hindi, Kannada and mixed-language recordings.
          </p>
          <button
            type="button"
            onClick={handleTranscribe}
            disabled={!audioFile || busy || retryAfterSeconds > 0}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {transcribing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Finalizing Transcript…
              </>
            ) : analyzing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Extracting Details…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Process Audio
              </>
            )}
          </button>
        </div>
      </section>

      {/* Editable Transcript Card (appears after final speech transcription) */}
      {transcriptionResult && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Editable Transcript
              </h3>
              <p className="text-xs text-slate-500">
                Fix any misheard customer names or numbers before running AI extraction.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                Language: {LANGUAGE_LABELS[transcriptionResult.detectedLanguage] || transcriptionResult.rawWhisperLanguage || 'Auto'}
              </span>
              {transcriptionResult.durationSeconds !== null && (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium tabular-nums text-slate-700">
                  {formatDuration(transcriptionResult.durationSeconds)}
                </span>
              )}
            </div>
          </div>

          <textarea
            rows={4}
            value={editedTranscript}
            onChange={(e) => setEditedTranscript(e.target.value)}
            disabled={analyzing}
            aria-label="Editable voice note transcript"
            className="mt-4 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Your original transcript is preserved for reference. Nothing is saved until you confirm.
            </p>
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!editedTranscript.trim() || analyzing}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting Details…
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Extract Follow-up Details
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Collapsible Sample Voice Notes */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setShowScripts((s) => !s)}
          aria-expanded={showScripts}
          className="flex w-full items-center justify-between px-5 py-4 text-left"
        >
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-blue-700" />
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Sample Voice Notes
              </p>
              <p className="text-xs text-slate-500">
                Reference text scripts for practicing or recording sample calls.
              </p>
            </div>
          </div>
          {showScripts ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {showScripts && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 px-5 pb-4">
            {SAMPLE_SCRIPTS.map((script) => (
              <div key={script.id} className="py-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-800">
                      #{script.id} · {script.scenario}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                      {script.language}
                    </span>
                    {!script.audioUrl && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                        Text script
                      </span>
                    )}
                  </div>
                  {script.audioUrl && (
                    <button
                      type="button"
                      onClick={() => handleUseSampleAudio(script)}
                      disabled={busy || loadingSampleId === script.id}
                      className="rounded-md bg-blue-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                    >
                      {loadingSampleId === script.id ? 'Loading…' : 'Use sample'}
                    </button>
                  )}
                </div>
                <p className="mt-1.5 rounded bg-slate-50 px-3 py-2 text-sm text-slate-900">
                  “{script.text}”
                </p>
                {script.audioUrl && (
                  <audio controls src={script.audioUrl} className="mt-2 h-8 w-full max-w-md" />
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
