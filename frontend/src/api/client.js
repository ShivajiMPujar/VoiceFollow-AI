import axios from 'axios';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:5000/api';

export function createRealtimeTranscriptionUrl(languageCode = 'auto') {
  const url = new URL(API_BASE_URL);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = url.pathname.replace(/\/api\/?$/, '') + '/ws/sarvam';
  url.search = new URLSearchParams({ language_code: languageCode }).toString();
  return url.toString();
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000, // Whisper + LLM can take a few seconds on 60s clips
});

export function extractApiError(err, fallback = 'Something went wrong. Please try again.') {
  return (
    err?.response?.data?.error?.message ||
    err?.message ||
    fallback
  );
}

// Health
export async function fetchHealthStatus() {
  const { data } = await apiClient.get('/health');
  return data;
}

// Customers
export async function fetchCustomers(search = '') {
  const { data } = await apiClient.get('/customers', {
    params: search ? { search } : undefined,
  });
  return data;
}

export async function createCustomer(payload) {
  const { data } = await apiClient.post('/customers', payload);
  return data;
}

// Voice Notes (Two-step Human-in-the-Loop AI Pipeline)
export async function transcribeAudioFile({
  file,
  source,
  language = 'auto',
  liveTranscript = '',
  preview = false,
  reportedDurationSeconds = null,
}) {
  const formData = new FormData();
  formData.append('audio', file);
  formData.append('source', source);
  formData.append('language', language);
  formData.append('preview', preview ? 'true' : 'false');
  if (Number.isFinite(reportedDurationSeconds)) {
    formData.append('reportedDurationSeconds', String(reportedDurationSeconds));
  }
  if (liveTranscript) formData.append('liveTranscript', liveTranscript);

  const { data } = await apiClient.post('/voice-notes/transcribe', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function analyzeTranscript({ transcript, originalTranscript, referenceDate }) {
  const { data } = await apiClient.post('/voice-notes/analyze', {
    transcript,
    originalTranscript,
    referenceDate: referenceDate || null,
  });
  return data;
}

// Follow-ups (Persistent Supabase CRUD)
export async function fetchFollowUps(params = {}) {
  const { data } = await apiClient.get('/follow-ups', { params });
  return data;
}

export async function createFollowUp(payload) {
  const { data } = await apiClient.post('/follow-ups', payload);
  return data;
}

export async function updateFollowUp(id, payload) {
  const { data } = await apiClient.patch(`/follow-ups/${id}`, payload);
  return data;
}

export async function deleteFollowUp(id) {
  const { data } = await apiClient.delete(`/follow-ups/${id}`);
  return data;
}
