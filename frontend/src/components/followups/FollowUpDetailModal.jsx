import { useState } from 'react';
import { X, Save } from 'lucide-react';
import { CALL_RESULT_LABELS, LANGUAGE_LABELS, MATCH_STATUS_LABELS, formatCalendarDate } from '../../utils/formatters.js';
import { StatusBadge } from '../common/StatusBadge.jsx';

export function FollowUpDetailModal({ followUp, customers, onClose, onSave, saving }) {
  const [customerId, setCustomerId] = useState(followUp?.customer_id || '');
  const [callResult, setCallResult] = useState(followUp?.call_result || '');
  const [promisedAmount, setPromisedAmount] = useState(
    followUp?.promised_amount !== null && followUp?.promised_amount !== undefined
      ? String(followUp.promised_amount)
      : ''
  );
  const [outstandingMentioned, setOutstandingMentioned] = useState(
    followUp?.outstanding_amount_mentioned !== null && followUp?.outstanding_amount_mentioned !== undefined
      ? String(followUp.outstanding_amount_mentioned)
      : ''
  );
  const [paidMentioned, setPaidMentioned] = useState(
    followUp?.paid_amount_mentioned !== null && followUp?.paid_amount_mentioned !== undefined
      ? String(followUp.paid_amount_mentioned)
      : ''
  );
  const [followUpDate, setFollowUpDate] = useState(followUp?.follow_up_date || '');
  const [agreementSummary, setAgreementSummary] = useState(followUp?.agreement_summary || '');
  const [notes, setNotes] = useState(followUp?.notes || '');
  const [status, setStatus] = useState(followUp?.status || 'pending');
  const [error, setError] = useState('');

  if (!followUp) return null;

  function parseOptionalNumber(raw, label, allowZero = false) {
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || (allowZero ? num < 0 : num <= 0)) {
      throw new Error(`${label} must be a valid ${allowZero ? 'non-negative' : 'positive'} number.`);
    }
    return num;
  }

  function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        customer_id: customerId || null,
        call_result: callResult || null,
        promised_amount: parseOptionalNumber(promisedAmount, 'Promised amount', false),
        outstanding_amount_mentioned: parseOptionalNumber(outstandingMentioned, 'Outstanding amount', true),
        paid_amount_mentioned: parseOptionalNumber(paidMentioned, 'Already paid amount', true),
        follow_up_date: followUpDate || null,
        agreement_summary: agreementSummary.trim() || null,
        notes: notes.trim() || null,
        status,
        was_human_corrected: true,
      };
      onSave(followUp.id, payload);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Edit follow-up details"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-semibold text-slate-900">
              Follow-up Details &amp; Edit
            </h3>
            <StatusBadge bucket={followUp.bucket} status={followUp.status} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {/* Metadata strip */}
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-3">
            <div>
              <p className="text-slate-400">Reference Call Date</p>
              <p className="font-medium text-slate-800">{formatCalendarDate(followUp.reference_date)}</p>
            </div>
            <div>
              <p className="text-slate-400">Original Date Phrase</p>
              <p className="font-medium text-slate-800">
                {followUp.original_date_expression || 'Not mentioned'}
              </p>
            </div>
            <div>
              <p className="text-slate-400">Language / Match</p>
              <p className="font-medium text-slate-800">
                {LANGUAGE_LABELS[followUp.detected_language] || followUp.detected_language} ·{' '}
                {MATCH_STATUS_LABELS[followUp.match_status] || followUp.match_status}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Customer</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">— Unmatched / Unknown —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.city ? `(${c.city})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Call Result</label>
              <select
                value={callResult}
                onChange={(e) => setCallResult(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">— Not specified —</option>
                {Object.entries(CALL_RESULT_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>{label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Follow-up Date</label>
              <div className="mt-1 flex gap-2">
                <input
                  type="date"
                  value={followUpDate}
                  onChange={(e) => setFollowUpDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                {followUpDate && (
                  <button
                    type="button"
                    onClick={() => setFollowUpDate('')}
                    className="rounded-lg border border-slate-300 px-2.5 text-xs text-slate-600 hover:bg-slate-50"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Promised Amount (₹)</label>
              <input
                type="number"
                min="1"
                step="any"
                placeholder="Blank if not mentioned"
                value={promisedAmount}
                onChange={(e) => setPromisedAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Outstanding Mentioned (₹)</label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Blank if not mentioned"
                value={outstandingMentioned}
                onChange={(e) => setOutstandingMentioned(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Already Paid Mentioned (₹)</label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Blank if not mentioned"
                value={paidMentioned}
                onChange={(e) => setPaidMentioned(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Agreement Summary</label>
            <textarea
              rows={2}
              value={agreementSummary}
              onChange={(e) => setAgreementSummary(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-semibold text-slate-700">Transcript</p>
            <div>
              <span className="text-slate-500">Original transcript: </span>
              <span className="text-slate-800">{followUp.original_transcript}</span>
            </div>
            {followUp.edited_transcript !== followUp.original_transcript && (
              <div>
                <span className="text-slate-500">Edited transcript: </span>
                <span className="text-slate-800">{followUp.edited_transcript}</span>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
