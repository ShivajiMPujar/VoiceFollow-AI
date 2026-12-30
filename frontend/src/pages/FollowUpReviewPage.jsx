import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  RefreshCw,
  UserPlus,
  X,
  Mic,
  Save,
  Trash2,
} from 'lucide-react';
import { CustomerMatcherCard } from '../components/review/CustomerMatcherCard.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { ErrorBanner } from '../components/common/ErrorBanner.jsx';
import { createCustomer, createFollowUp, extractApiError } from '../api/client.js';
import { isLikelyCompanyName, suggestLatinTransliteration, uniqueAliases } from '../utils/transliteration.js';
import {
  CALL_RESULT_LABELS,
  LANGUAGE_LABELS,
  formatCalendarDate,
} from '../utils/formatters.js';

export function FollowUpReviewPage({
  draft,
  drafts = [],
  customers,
  draftPersistenceStatus = 'saved',
  onSelectDraft,
  onDraftEdit,
  reextracting = false,
  onReextract,
  onCustomerSelected,
  onSaved,
  onDiscard,
  onStartNew,
}) {
  const isAmbiguous = draft?.customerMatch?.status === 'ambiguous';

  const initialFields = draft?.reviewFields || {};
  const [editedTranscript, setEditedTranscript] = useState(initialFields.editedTranscript ?? draft?.transcript ?? '');
  const [selectedCustomerId, setSelectedCustomerId] = useState(() => {
    if (!draft) return '';
    if (initialFields.selectedCustomerId !== undefined) return initialFields.selectedCustomerId;
    if (isAmbiguous) return '__UNDECIDED__';
    return draft.customerMatch?.selectedCandidate?.id || '';
  });
  const [matchStatus, setMatchStatus] = useState(() => {
    if (!draft) return 'missing';
    if (initialFields.matchStatus !== undefined) return initialFields.matchStatus;
    if (isAmbiguous) return 'ambiguous_resolved';
    return draft.customerMatch?.status || 'missing';
  });

  const [callResult, setCallResult] = useState(initialFields.callResult ?? draft?.extraction?.call_result ?? '');
  const [promisedAmount, setPromisedAmount] = useState(
    initialFields.promisedAmount !== undefined
      ? initialFields.promisedAmount
      : draft?.extraction?.promised_amount !== null && draft?.extraction?.promised_amount !== undefined
        ? String(draft.extraction.promised_amount)
        : ''
  );
  const [outstandingMentioned, setOutstandingMentioned] = useState(
    initialFields.outstandingMentioned !== undefined
      ? initialFields.outstandingMentioned
      : draft?.extraction?.outstanding_amount_mentioned !== null && draft?.extraction?.outstanding_amount_mentioned !== undefined
        ? String(draft.extraction.outstanding_amount_mentioned)
        : ''
  );
  const [paidMentioned, setPaidMentioned] = useState(
    initialFields.paidMentioned !== undefined
      ? initialFields.paidMentioned
      : draft?.extraction?.paid_amount_mentioned !== null && draft?.extraction?.paid_amount_mentioned !== undefined
        ? String(draft.extraction.paid_amount_mentioned)
        : ''
  );
  const [followUpDate, setFollowUpDate] = useState(
    initialFields.followUpDate ?? draft?.dateResolution?.resolvedDate ?? ''
  );
  const [agreementSummary, setAgreementSummary] = useState(
    initialFields.agreementSummary ?? draft?.extraction?.agreement_summary ?? ''
  );
  const [notes, setNotes] = useState(initialFields.notes ?? draft?.extraction?.notes ?? '');
  const [status, setStatus] = useState(initialFields.status ?? 'pending');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [keepUnmatched, setKeepUnmatched] = useState(false);
  const [customerName, setCustomerName] = useState(draft?.extraction?.customer_name || draft?.customerMatch?.spokenName || '');
  const [contactPerson, setContactPerson] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState('');
  const [customerAliases, setCustomerAliases] = useState(draft?.extraction?.customer_name || '');
  const [customerSubmitting, setCustomerSubmitting] = useState(false);
  const [customerError, setCustomerError] = useState('');
  const [duplicateCandidates, setDuplicateCandidates] = useState([]);
  const customerSubmitLockRef = useRef(false);

  useEffect(() => {
    if (!draft || !onDraftEdit) return;
    onDraftEdit(draft.id, {
      reviewFields: {
        editedTranscript,
        selectedCustomerId,
        matchStatus,
        callResult,
        promisedAmount,
        outstandingMentioned,
        paidMentioned,
        followUpDate,
        agreementSummary,
        notes,
        status,
      },
    });
  }, [
    draft?.id,
    editedTranscript,
    selectedCustomerId,
    matchStatus,
    callResult,
    promisedAmount,
    outstandingMentioned,
    paidMentioned,
    followUpDate,
    agreementSummary,
    notes,
    status,
  ]);

  const showNewCustomerCard =
    Boolean(draft) &&
    (draft.customerMatch?.status === 'unmatched' || draft.customerMatch?.status === 'missing') &&
    !keepUnmatched;

  function findLocalDuplicates(name, contact) {
    const normalize = (value) => String(value || '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const nameKey = normalize(name);
    const contactKey = normalize(contact);

    return customers.filter((customer) => {
      const aliases = Array.isArray(customer.aliases) ? customer.aliases : [];
      const candidates = [customer.name, customer.contact_person, ...aliases]
        .map(normalize)
        .filter(Boolean);
      return candidates.some((candidate) =>
        (nameKey && candidate === nameKey) ||
        (contactKey && candidate === contactKey) ||
        (nameKey && candidate.includes(nameKey) && nameKey.length >= 4) ||
        (contactKey && candidate.includes(contactKey) && contactKey.length >= 4)
      );
    });
  }

  async function handleCreateCustomer(e) {
    e?.preventDefault();
    e?.stopPropagation();
    if (customerSubmitLockRef.current || customerSubmitting) return;

    setCustomerError('');
    if (!customerName.trim()) {
      setCustomerError('Customer or company name is required.');
      return;
    }

    const duplicates = findLocalDuplicates(customerName, contactPerson);
    if (duplicates.length > 0 && duplicateCandidates.length === 0) {
      setDuplicateCandidates(duplicates);
      setCustomerError('Possible duplicate customer found. Select an existing customer, or explicitly confirm creating this new customer below.');
      return;
    }

    customerSubmitLockRef.current = true;
    setCustomerSubmitting(true);
    try {
      const aliases = customerAliases
        .split(',')
        .map((alias) => alias.trim())
        .filter(Boolean);
      const { customer } = await createCustomer({
        name: customerName.trim(),
        contact_person: contactPerson.trim() || null,
        phone: customerPhone.trim() || null,
        city: customerCity.trim() || null,
        aliases,
        outstanding_balance: null,
      });

      setDuplicateCandidates([]);
      setKeepUnmatched(false);
      setSelectedCustomerId(customer.id);
      setMatchStatus('manual');
      await onCustomerSelected?.(draft.id, customer);
      setShowNewCustomer(false);
    } catch (err) {
      setCustomerError(extractApiError(err, 'Failed to create customer. The draft has been preserved.'));
    } finally {
      customerSubmitLockRef.current = false;
      setCustomerSubmitting(false);
    }
  }

  function handleUseDuplicate(customer) {
    setShowNewCustomer(false);
    setDuplicateCandidates([]);
    setKeepUnmatched(false);
    setSelectedCustomerId(customer.id);
    setMatchStatus('manual');
    onCustomerSelected?.(draft.id, customer);
  }

  if (!draft) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="No follow-up draft to review"
        description="Record or upload a voice note first. Extracted details appear here for review before anything is saved."
        action={
          <button
            type="button"
            onClick={onStartNew}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            <Mic className="h-4 w-4" />
            New Voice Note
          </button>
        }
      />
    );
  }

  function parseOptionalNumber(raw, label, allowZero = false) {
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || (allowZero ? num < 0 : num <= 0)) {
      throw new Error(
        `${label} must be a valid ${allowZero ? 'non-negative' : 'positive'} number, or left blank.`
      );
    }
    return num;
  }

  function computeWasHumanCorrected() {
    const ext = draft.extraction || {};
    if (editedTranscript.trim() !== (draft.originalTranscript || '').trim()) return true;
    if ((callResult || null) !== (ext.call_result ?? null)) return true;
    if ((promisedAmount.trim() ? Number(promisedAmount) : null) !== (ext.promised_amount ?? null)) return true;
    if ((followUpDate || null) !== (draft.dateResolution?.resolvedDate ?? null)) return true;
    if ((selectedCustomerId || null) !== (draft.customerMatch?.selectedCandidate?.id ?? null)) return true;
    return false;
  }

  async function handleConfirmSave(e) {
    e.preventDefault();
    setError('');

    if (selectedCustomerId === '__UNDECIDED__') {
      setError('Please resolve the ambiguous customer match (select one radio option or "None of these") before saving.');
      return;
    }

    if (!editedTranscript.trim()) {
      setError('Transcript cannot be empty.');
      return;
    }

    let payload;
    try {
      payload = {
        customer_id: selectedCustomerId || null,
        spoken_customer_name: draft.extraction?.customer_name || null,
        match_status: selectedCustomerId ? matchStatus : (draft.customerMatch?.status === 'missing' ? 'missing' : 'unmatched'),
        call_result: callResult || null,
        promised_amount: parseOptionalNumber(promisedAmount, 'Promised payment amount', false),
        outstanding_amount_mentioned: parseOptionalNumber(
          outstandingMentioned,
          'Outstanding balance mentioned',
          true
        ),
        paid_amount_mentioned: parseOptionalNumber(
          paidMentioned,
          'Already paid amount mentioned',
          true
        ),
        agreement_summary: agreementSummary.trim() || null,
        reference_date: draft.referenceDate,
        follow_up_date: followUpDate || null,
        original_date_expression: draft.dateResolution?.originalExpression || null,
        original_transcript: draft.originalTranscript,
        edited_transcript: editedTranscript.trim(),
        detected_language: draft.extraction?.detected_language || 'unknown',
        audio_source: draft.audioSource || 'uploaded',
        audio_duration_seconds:
          typeof draft.audioDurationSeconds === 'number'
            ? Math.min(60, Math.max(0, Math.round(draft.audioDurationSeconds)))
            : null,
        status,
        was_human_corrected: computeWasHumanCorrected(),
        ai_extraction_raw: draft.extraction || null,
        evidence_quotes: draft.evidenceVerification || null,
        notes: notes.trim() || null,
      };
    } catch (err) {
      setError(err.message);
      return;
    }

    setSaving(true);
    try {
      const { followUp } = await createFollowUp(payload);
      onSaved(draft.id, followUp);
    } catch (err) {
      setError(extractApiError(err, 'Failed to save follow-up reminder.'));
    } finally {
      setSaving(false);
    }
  }

  const evidenceEntries = Object.entries(draft.evidenceVerification || {}).filter(
    ([, info]) => info && info.status !== 'not_extracted'
  );

  return (
    <>
    <form onSubmit={handleConfirmSave} className="space-y-6">
      {drafts.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
          <span className="text-xs font-medium text-slate-600">Saved drafts:</span>
          {drafts.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectDraft?.(item.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                item.id === draft.id
                  ? 'bg-blue-700 text-white'
                  : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.extraction?.customer_name || 'Unnamed customer'}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-end text-xs">
        {draftPersistenceStatus === 'saved' ? (
          <span className="text-emerald-700">Saved locally on this browser</span>
        ) : draftPersistenceStatus === 'corrupt' ? (
          <span className="text-amber-700">Stored draft data was unreadable; new edits will be kept in this tab</span>
        ) : (
          <span className="text-red-700">Local draft autosave failed; keep this tab open</span>
        )}
      </div>
      {error && (
        <ErrorBanner
          title="Cannot save follow-up yet"
          message={error}
          onDismiss={() => setError('')}
        />
      )}

      {/* Warnings Banner */}
      {[...(draft.transcriptionWarnings || []), ...(draft.warnings || [])].length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            Please Review Before Saving ({[...(draft.transcriptionWarnings || []), ...(draft.warnings || [])].length})
          </div>
          <ul className="mt-2 list-inside list-disc space-y-1 text-xs text-amber-900">
            {[...(draft.transcriptionWarnings || []), ...(draft.warnings || [])].map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Transcript + Evidence */}
        <div className="space-y-5 lg:col-span-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Voice Note Transcript
              </h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {/[\u0C80-\u0CFF]/u.test(editedTranscript)
                  ? 'Kannada'
                  : /[\u0900-\u097F]/u.test(editedTranscript)
                    ? 'Hindi'
                    : (LANGUAGE_LABELS[draft.extraction?.detected_language] || 'English')}
              </span>
            </div>

            <label
              htmlFor="review-transcript"
              className="mt-3 block text-xs font-medium text-slate-600"
            >
              AI Transcript (editable)
            </label>
            <textarea
              id="review-transcript"
              rows={4}
              value={editedTranscript}
              onChange={(e) => setEditedTranscript(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />

            {editedTranscript.trim() !== (draft.originalTranscript || '').trim() && (
              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <p className="font-medium text-slate-600">Original Transcript:</p>
                <p className="mt-1 text-slate-800">{draft.originalTranscript}</p>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setShowEvidence((prev) => !prev)}
              aria-expanded={showEvidence}
              className="flex w-full items-center justify-between px-5 py-4 text-left"
            >
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Supporting Evidence ({evidenceEntries.length})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  View the exact phrases from the transcript that support each detail.
                </p>
              </div>
              {showEvidence ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
              )}
            </button>
            {showEvidence && (
              <div className="border-t border-slate-100 px-5 pb-5 pt-3">
                {evidenceEntries.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No supporting quotes available.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {evidenceEntries.map(([field, info]) => (
                      <div
                        key={field}
                        className={`rounded-lg border px-3 py-2 text-xs ${
                          info.grounded
                            ? 'border-emerald-200 bg-emerald-50/70'
                            : 'border-amber-200 bg-amber-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium capitalize text-slate-800">
                            {field.replace(/_/g, ' ')}
                          </span>
                          {info.grounded ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Matched in transcript
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-800">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Verify manually
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-slate-700">
                          {info.quote ? `“${info.quote}”` : 'No matching phrase found'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {showNewCustomerCard && (
            <section className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-full bg-blue-100 p-2 text-blue-700">
                  <UserPlus className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-slate-900">New Customer Detected</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    This customer could not be matched with an existing customer record. Would you like to register this customer?
                  </p>
                  <p className="mt-2 text-sm font-medium text-slate-900">
                    {draft.extraction?.customer_name || draft.customerMatch?.spokenName || 'Unknown Customer'}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerError('');
                        setDuplicateCandidates([]);
                        const detectedName = draft.extraction?.customer_name || draft.customerMatch?.spokenName || '';
                        const transliteration = suggestLatinTransliteration(detectedName);
                        setCustomerName(transliteration || detectedName);
                        setContactPerson(isLikelyCompanyName(detectedName) ? '' : (transliteration || ''));
                        setCustomerAliases(uniqueAliases(detectedName, transliteration).join(', '));
                        setShowNewCustomer(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add New Customer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setKeepUnmatched(true);
                        setSelectedCustomerId('');
                        setMatchStatus('unmatched');
                        setShowNewCustomer(false);
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Keep Unmatched
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Customer Matcher + Editable Follow-up Fields */}
        <div className="space-y-5 lg:col-span-7">
          <CustomerMatcherCard
            matchResult={draft.customerMatch}
            customers={customers}
            selectedCustomerId={selectedCustomerId}
            matchStatusOverride={matchStatus}
            onSelectCustomer={(id, nextStatus) => {
              setSelectedCustomerId(id);
              setMatchStatus(nextStatus);
            }}
          />

          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Follow-up Details
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Leave any field blank if it was not mentioned during the call.
            </p>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="review-call-result"
                  className="block text-xs font-medium text-slate-700"
                >
                  Call Result
                </label>
                <select
                  id="review-call-result"
                  value={callResult}
                  onChange={(e) => setCallResult(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">— Blank / Not mentioned —</option>
                  {Object.entries(CALL_RESULT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="review-status"
                  className="block text-xs font-medium text-slate-700"
                >
                  Status
                </label>
                <select
                  id="review-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="review-promised"
                  className="block text-xs font-medium text-slate-700"
                >
                  Promised Payment Amount (₹)
                </label>
                <input
                  id="review-promised"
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
                <label
                  htmlFor="review-date"
                  className="block text-xs font-medium text-slate-700"
                >
                  Follow-up Date
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="review-date"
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
                <p className="mt-1 text-[11px] text-slate-500">
                  Ref: {formatCalendarDate(draft.referenceDate)} · Phrase:{' '}
                  <span className="font-medium text-slate-700">
                    {draft.dateResolution?.originalExpression
                      ? `“${draft.dateResolution.originalExpression}”`
                      : 'Not mentioned'}
                  </span>
                  {draft.dateResolution?.deadlineQualifier === 'on_or_before' && (
                    <span className="ml-1 font-medium text-amber-700">
                      (on or before)
                    </span>
                  )}
                </p>
              </div>

              <div>
                <label
                  htmlFor="review-outstanding"
                  className="block text-xs font-medium text-slate-700"
                >
                  Outstanding Balance Mentioned (₹)
                </label>
                <input
                  id="review-outstanding"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Separate from promised amount"
                  value={outstandingMentioned}
                  onChange={(e) => setOutstandingMentioned(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="review-paid"
                  className="block text-xs font-medium text-slate-700"
                >
                  Already Paid Mentioned (₹)
                </label>
                <input
                  id="review-paid"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Separate from promised amount"
                  value={paidMentioned}
                  onChange={(e) => setPaidMentioned(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="review-agreement"
                className="block text-xs font-medium text-slate-700"
              >
                Agreement Summary
              </label>
              <textarea
                id="review-agreement"
                rows={2}
                placeholder="What was agreed during the call"
                value={agreementSummary}
                onChange={(e) => setAgreementSummary(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-4">
              <label
                htmlFor="review-notes"
                className="block text-xs font-medium text-slate-700"
              >
                Additional Notes (optional)
              </label>
              <textarea
                id="review-notes"
                rows={2}
                placeholder="Any extra context"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setConfirmDiscard(true)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <Trash2 className="h-4 w-4" />
                Discard Draft
              </button>

              {onReextract && (
                <button
                  type="button"
                  onClick={() => onReextract(draft.id, editedTranscript)}
                  disabled={saving || reextracting}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${reextracting ? 'animate-spin' : ''}`} />
                  {reextracting ? 'Re-extracting…' : 'Re-extract Transcript'}
                </button>
              )}

              <button
                type="submit"
                disabled={saving || selectedCustomerId === '__UNDECIDED__'}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? 'Saving…' : 'Confirm & Save Follow-up'}
              </button>
            </div>
          </section>
        </div>
      </div>
    </form>

      {showNewCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Register New Customer</h3>
                <p className="mt-1 text-xs text-slate-500">Create and select this customer without saving the follow-up yet.</p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setShowNewCustomer(false)} disabled={customerSubmitting} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {customerError && <div className="mt-3"><ErrorBanner title="Customer registration" message={customerError} onDismiss={() => setCustomerError('')} /></div>}

            {duplicateCandidates.length > 0 && (
              <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-medium text-amber-900">Possible existing matches</p>
                {duplicateCandidates.map((customer) => (
                  <button
                    key={customer.id}
                    type="button"
                    onClick={() => handleUseDuplicate(customer)}
                    disabled={customerSubmitting}
                    className="flex w-full items-center justify-between rounded-lg border border-amber-200 bg-white px-3 py-2 text-left text-xs hover:border-amber-400"
                  >
                    <span><strong>{customer.name}</strong>{customer.contact_person ? ` · ${customer.contact_person}` : ''}{customer.city ? ` · ${customer.city}` : ''}</span>
                    <span className="font-medium text-blue-700">Select</span>
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCreateCustomer} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                Customer or company name
                <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} disabled={customerSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Contact person
                <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} disabled={customerSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Phone number
                <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} disabled={customerSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                Location
                <input value={customerCity} onChange={(e) => setCustomerCity(e.target.value)} disabled={customerSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-700 sm:col-span-2">
                Aliases (comma separated)
                <span className="mt-1 block text-[11px] font-normal text-slate-500">Suggested English spelling. Please verify before creating the customer.</span>
                <input value={customerAliases} onChange={(e) => setCustomerAliases(e.target.value)} disabled={customerSubmitting} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setShowNewCustomer(false)} disabled={customerSubmitting} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
                <button type="submit" disabled={customerSubmitting} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{customerSubmitting ? 'Creating…' : duplicateCandidates.length > 0 ? 'Create Anyway & Select' : 'Create & Select Customer'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard this draft?"
        message="This draft has not been saved yet. Discarding it will clear this review screen."
        confirmLabel="Discard Draft"
        variant="danger"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setConfirmDiscard(false);
          onDiscard(draft.id);
        }}
      />
    </>
  );
}
