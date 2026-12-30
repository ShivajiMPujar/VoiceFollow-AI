import { useEffect, useRef, useState } from 'react';
import { UploadCloud, FileAudio, X, AlertCircle } from 'lucide-react';
import { formatDuration } from '../../utils/formatters.js';

const MAX_MB = 10;
const MAX_DURATION_SEC = 60;
const ACCEPT_ATTR = '.mp3,.wav,.m4a,.mp4,.ogg,.oga,.webm,.flac,.mpeg,.mpga,audio/*';

export function AudioUploader({ onAudioReady, disabled }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [previewDuration, setPreviewDuration] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setPreviewDuration(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
    onAudioReady(null, 'uploaded');
  }

  function handleFile(file) {
    setError('');
    if (!file) return;

    if (file.size === 0) {
      setError('The selected file is empty.');
      return;
    }

    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`File is too large. Maximum allowed size is ${MAX_MB} MB.`);
      return;
    }

    const allowedExt = /\.(mp3|wav|m4a|mp4|ogg|oga|webm|flac|mpeg|mpga)$/i;
    if (!allowedExt.test(file.name) && !file.type.startsWith('audio/')) {
      setError('Unsupported file format. Please choose an MP3, WAV, M4A, OGG, WebM, or FLAC file.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);

    // Quick client-side duration hint (backend independently verifies duration & file format!)
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      const dur = Number.isFinite(probe.duration) ? probe.duration : null;
      if (dur !== null && dur > MAX_DURATION_SEC + 0.5) {
        URL.revokeObjectURL(url);
        setSelectedFile(null);
        setPreviewUrl(null);
        setPreviewDuration(null);
        onAudioReady(null, 'uploaded');
        setError(`Audio duration (${Math.round(dur)}s) exceeds the 60-second limit.`);
        return;
      }
      setPreviewDuration(dur);
      setSelectedFile(file);
      setPreviewUrl(url);
      onAudioReady(file, 'uploaded');
    };
    probe.onerror = () => {
      // Allow server to perform strict magic-byte & metadata validation
      setPreviewDuration(null);
      setSelectedFile(file);
      setPreviewUrl(url);
      onAudioReady(file, 'uploaded');
    };
    probe.src = url;
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  }

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!selectedFile ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => !disabled && inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
              inputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragging
              ? 'border-blue-600 bg-blue-50'
              : 'border-slate-300 bg-slate-50 hover:border-blue-500 hover:bg-slate-100/70'
          }`}
        >
          <UploadCloud className="h-8 w-8 text-blue-700" />
          <p className="mt-3 text-sm font-medium text-slate-800">
            Drag and drop an audio recording, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-500">
            MP3, WAV, M4A, OGG, WebM, or FLAC · Max 60 seconds · Max {MAX_MB} MB
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPT_ATTR}
            disabled={disabled}
            onChange={(e) => handleFile(e.target.files?.[0])}
            className="hidden"
          />
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <FileAudio className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-900">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                  {previewDuration !== null
                    ? ` · ${formatDuration(previewDuration)}`
                    : ' · Duration verified on upload'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearFile}
              disabled={disabled}
              aria-label="Remove audio file"
              className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {previewUrl && (
            <div className="mt-4">
              <audio controls src={previewUrl} className="w-full" />
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-500">
        Audio format and the 60-second duration limit are verified automatically before processing.
      </p>
    </div>
  );
}
