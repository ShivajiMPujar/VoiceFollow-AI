export function formatINR(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return '—';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function formatCalendarDate(dateStr) {
  if (!dateStr) return 'No date set';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr).trim());
  if (!match) return String(dateStr);
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
    return '00:00';
  }
  const total = Math.max(0, Math.floor(Number(seconds)));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export function getTodayISTClient() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export const CALL_RESULT_LABELS = {
  promised_payment: 'Promised Payment',
  partial_payment: 'Partial Payment',
  callback_requested: 'Callback Requested',
  no_answer: 'No Answer',
  disputed: 'Disputed',
  paid_already: 'Paid Already',
  other: 'Other',
};

export const LANGUAGE_LABELS = {
  en: 'English',
  hi: 'Hindi',
  kn: 'Kannada',
  mixed: 'Mixed Language',
  unknown: 'Unknown',
};

export const MATCH_STATUS_LABELS = {
  exact: 'Exact Match',
  suggested: 'Suggested (Unverified)',
  ambiguous_resolved: 'Resolved Manually',
  manual: 'Selected Manually',
  unmatched: 'Unmatched',
  missing: 'No Name Detected',
};
