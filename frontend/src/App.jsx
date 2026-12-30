import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { Sidebar } from './components/layout/Sidebar.jsx';
import { TopBar } from './components/layout/TopBar.jsx';
import { ErrorBanner } from './components/common/ErrorBanner.jsx';
import { FollowUpDetailModal } from './components/followups/FollowUpDetailModal.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { NewVoiceNotePage } from './pages/NewVoiceNotePage.jsx';
import { FollowUpReviewPage } from './pages/FollowUpReviewPage.jsx';
import { AllFollowUpsPage } from './pages/AllFollowUpsPage.jsx';
import { CustomersPage } from './pages/CustomersPage.jsx';
import {
  analyzeTranscript,
  deleteFollowUp,
  extractApiError,
  fetchCustomers,
  fetchFollowUps,
  updateFollowUp,
} from './api/client.js';
import {
  createDraftId,
  loadDrafts,
  saveDrafts,
} from './utils/draftStore.js';

const EMPTY_SUMMARY = {
  total: 0,
  pending: 0,
  overdue: 0,
  today: 0,
  upcoming: 0,
  noDate: 0,
  completed: 0,
  cancelled: 0,
  totalPromisedPending: 0,
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [followUps, setFollowUps] = useState([]);
  const [summary, setSummary] = useState(EMPTY_SUMMARY);
  const [customers, setCustomers] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [globalError, setGlobalError] = useState('');
  const [toast, setToast] = useState('');

  const [draftLoad] = useState(() => loadDrafts());
  const [drafts, setDrafts] = useState(draftLoad.drafts);
  const [activeDraftId, setActiveDraftId] = useState(draftLoad.drafts[0]?.id || null);
  const [draftPersistenceStatus, setDraftPersistenceStatus] = useState(draftLoad.status);
  const [editingFollowUp, setEditingFollowUp] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [reextractingDraftId, setReextractingDraftId] = useState(null);

  const showToast = useCallback((message) => {
    setToast(message);
    window.setTimeout(() => setToast((cur) => (cur === message ? '' : cur)), 4000);
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    setGlobalError('');
    try {
      const [fuData, custData] = await Promise.all([
        fetchFollowUps(),
        fetchCustomers(),
      ]);
      setFollowUps(fuData.followUps || []);
      setSummary(fuData.summary || EMPTY_SUMMARY);
      setCustomers(custData.customers || []);
    } catch (err) {
      setGlobalError(
        extractApiError(
          err,
          'Could not connect to the backend API at http://127.0.0.1:5000/api.'
        )
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  function persistDraftList(nextDrafts) {
    setDrafts(nextDrafts);
    const result = saveDrafts(nextDrafts);
    setDraftPersistenceStatus(result.status);
    return result;
  }

  function handleAnalysisComplete(draftPayload) {
    const now = new Date().toISOString();
    const draft = {
      ...draftPayload,
      id: createDraftId(),
      createdAt: now,
      modifiedAt: now,
      reviewFields: {
        editedTranscript: draftPayload.transcript || '',
        selectedCustomerId:
          draftPayload.customerMatch?.status === 'ambiguous'
            ? '__UNDECIDED__'
            : draftPayload.customerMatch?.selectedCandidate?.id || '',
        matchStatus:
          draftPayload.customerMatch?.status === 'ambiguous'
            ? 'ambiguous_resolved'
            : draftPayload.customerMatch?.status || 'missing',
        callResult: draftPayload.extraction?.call_result || '',
        promisedAmount:
          draftPayload.extraction?.promised_amount !== null &&
          draftPayload.extraction?.promised_amount !== undefined
            ? String(draftPayload.extraction.promised_amount)
            : '',
        outstandingMentioned:
          draftPayload.extraction?.outstanding_amount_mentioned !== null &&
          draftPayload.extraction?.outstanding_amount_mentioned !== undefined
            ? String(draftPayload.extraction.outstanding_amount_mentioned)
            : '',
        paidMentioned:
          draftPayload.extraction?.paid_amount_mentioned !== null &&
          draftPayload.extraction?.paid_amount_mentioned !== undefined
            ? String(draftPayload.extraction.paid_amount_mentioned)
            : '',
        followUpDate: draftPayload.dateResolution?.resolvedDate || '',
        agreementSummary: draftPayload.extraction?.agreement_summary || '',
        notes: draftPayload.extraction?.notes || '',
        status: 'pending',
      },
    };
    draft.baselineReviewFields = { ...draft.reviewFields };

    const nextDrafts = [draft, ...drafts];
    const result = persistDraftList(nextDrafts);
    setActiveDraftId(draft.id);
    setActivePage('review');
    showToast(
      result.ok
        ? 'Draft ready and saved locally. Review before saving.'
        : 'Draft ready, but browser storage failed. Keep this tab open.'
    );
  }

  async function handleDraftReextract(draftId, editedTranscript) {
    const draft = drafts.find((item) => item.id === draftId);
    if (!draft || reextractingDraftId) return;

    setReextractingDraftId(draftId);
    try {
      const analysis = await analyzeTranscript({
        transcript: editedTranscript,
        originalTranscript: draft.originalTranscript,
        referenceDate: draft.referenceDate,
      });

      const current = draft.reviewFields || {};
      const baseline = draft.baselineReviewFields || current;
      const preserve = (key, nextValue) =>
        current[key] === baseline[key] ? nextValue : current[key];

      const selectedCustomerId = preserve(
        'selectedCustomerId',
        analysis.customerMatch?.status === 'ambiguous'
          ? '__UNDECIDED__'
          : analysis.customerMatch?.selectedCandidate?.id || ''
      );
      const matchStatus = preserve(
        'matchStatus',
        analysis.customerMatch?.status === 'ambiguous'
          ? 'ambiguous_resolved'
          : analysis.customerMatch?.status || 'missing'
      );

      const nextFields = {
        editedTranscript,
        selectedCustomerId,
        matchStatus,
        callResult: preserve('callResult', analysis.extraction?.call_result || ''),
        promisedAmount: preserve('promisedAmount', analysis.extraction?.promised_amount != null ? String(analysis.extraction.promised_amount) : ''),
        outstandingMentioned: preserve('outstandingMentioned', analysis.extraction?.outstanding_amount_mentioned != null ? String(analysis.extraction.outstanding_amount_mentioned) : ''),
        paidMentioned: preserve('paidMentioned', analysis.extraction?.paid_amount_mentioned != null ? String(analysis.extraction.paid_amount_mentioned) : ''),
        followUpDate: preserve('followUpDate', analysis.dateResolution?.resolvedDate || ''),
        agreementSummary: preserve('agreementSummary', analysis.extraction?.agreement_summary || ''),
        notes: preserve('notes', analysis.extraction?.notes || ''),
        status: current.status || 'pending',
      };

      const nextDraft = {
        ...draft,
        transcript: editedTranscript,
        extraction: analysis.extraction,
        evidenceVerification: analysis.evidenceVerification,
        customerMatch: analysis.customerMatch,
        dateResolution: analysis.dateResolution,
        warnings: analysis.warnings,
        reviewFields: nextFields,
        baselineReviewFields: nextFields,
        modifiedAt: new Date().toISOString(),
      };

      persistDraftList(drafts.map((item) => item.id === draftId ? nextDraft : item));
      showToast('Transcript re-extracted. Manual edits were preserved.');
    } catch (err) {
      showToast(extractApiError(err, 'Could not re-extract this transcript.'));
    } finally {
      setReextractingDraftId(null);
    }
  }

  function handleDraftEdit(draftId, patch) {
    const now = new Date().toISOString();
    const nextDrafts = drafts.map((draft) =>
      draft.id === draftId
        ? {
            ...draft,
            ...patch,
            reviewFields:
              patch.reviewFields
                ? { ...draft.reviewFields, ...patch.reviewFields }
                : draft.reviewFields,
            modifiedAt: now,
          }
        : draft
    );
    persistDraftList(nextDrafts);
  }

  async function handleCustomerSelected(draftId, customer) {
    const now = new Date().toISOString();
    const nextDrafts = drafts.map((draft) => draft.id === draftId
      ? {
          ...draft,
          modifiedAt: now,
          customerMatch: {
            ...draft.customerMatch,
            status: 'manual',
            spokenName: draft.customerMatch?.spokenName || customer.name,
            selectedCandidate: customer,
            candidates: [customer],
            requiresSelection: false,
            requiresConfirmation: false,
            message: `Customer selected: ${customer.name}.`,
          },
          warnings: (draft.warnings || []).filter(
            (warning) => warning !== draft.customerMatch?.message
          ),
          reviewFields: {
            ...draft.reviewFields,
            selectedCustomerId: customer.id,
            matchStatus: 'manual',
          },
        }
      : draft
    );
    persistDraftList(nextDrafts);

    setCustomers((current) => {
      if (current.some((item) => item.id === customer.id)) return current;
      return [...current, customer].sort((a, b) => String(a.name).localeCompare(String(b.name)));
    });

    try {
      await loadAllData();
    } catch {
      // Customer state was already updated above; keep the success accurate.
    }
    showToast('Customer created and selected successfully.');
  }

  async function handleDraftSaved(draftId) {
    const nextDrafts = drafts.filter((draft) => draft.id !== draftId);
    const result = persistDraftList(nextDrafts);
    setActiveDraftId(nextDrafts[0]?.id || null);
    await loadAllData();
    setActivePage(result.ok ? 'followups' : 'followups');
    showToast('Follow-up reminder saved.');
  }

  function handleDraftDiscarded(draftId) {
    const nextDrafts = drafts.filter((draft) => draft.id !== draftId);
    persistDraftList(nextDrafts);
    setActiveDraftId(nextDrafts[0]?.id || null);
    setActivePage(nextDrafts[0] ? 'review' : 'new');
    showToast('Draft discarded.');
  }

  async function handleMarkComplete(id) {
    setGlobalError('');
    try {
      await updateFollowUp(id, { status: 'completed' });
      await loadAllData();
      showToast('Follow-up marked as completed.');
    } catch (err) {
      setGlobalError(extractApiError(err, 'Failed to update follow-up status.'));
    }
  }

  async function handleSaveEdit(id, payload) {
    setSavingEdit(true);
    setGlobalError('');
    try {
      await updateFollowUp(id, payload);
      setEditingFollowUp(null);
      await loadAllData();
      showToast('Follow-up updated successfully.');
    } catch (err) {
      setGlobalError(extractApiError(err, 'Failed to save follow-up edits.'));
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteFollowUp(id) {
    setGlobalError('');
    try {
      await deleteFollowUp(id);
      await loadAllData();
      showToast('Follow-up deleted.');
    } catch (err) {
      setGlobalError(extractApiError(err, 'Failed to delete follow-up.'));
    }
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        hasActiveDraft={drafts.length > 0}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activePage={activePage}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onNewVoiceNote={() => setActivePage('new')}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {toast && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                {toast}
              </span>
              <button
                type="button"
                onClick={() => setToast('')}
                aria-label="Dismiss notification"
                className="rounded p-0.5 hover:bg-emerald-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {globalError && (
            <div className="mb-4">
              <ErrorBanner
                title="API Connection Error"
                message={globalError}
                onDismiss={() => setGlobalError('')}
              />
            </div>
          )}

          {activePage === 'dashboard' && (
            <DashboardPage
              followUps={followUps}
              summary={summary}
              loading={loadingData}
              onNewVoiceNote={() => setActivePage('new')}
              onViewAll={() => setActivePage('followups')}
              onSelectFollowUp={(item) => setEditingFollowUp(item)}
            />
          )}

          {activePage === 'new' && (
            <NewVoiceNotePage onAnalysisComplete={handleAnalysisComplete} />
          )}

          {activePage === 'review' && (
            <FollowUpReviewPage
              key={drafts.find((draft) => draft.id === activeDraftId)?.id || 'empty'}
              draft={drafts.find((draft) => draft.id === activeDraftId) || null}
              drafts={drafts}
              customers={customers}
              draftPersistenceStatus={draftPersistenceStatus}
              onSelectDraft={setActiveDraftId}
              onDraftEdit={handleDraftEdit}
              reextracting={reextractingDraftId === activeDraftId}
              onReextract={handleDraftReextract}
              onCustomerSelected={handleCustomerSelected}
              onSaved={handleDraftSaved}
              onDiscard={handleDraftDiscarded}
              onStartNew={() => setActivePage('new')}
            />
          )}

          {activePage === 'followups' && (
            <AllFollowUpsPage
              followUps={followUps}
              loading={loadingData}
              onEdit={(item) => setEditingFollowUp(item)}
              onMarkComplete={handleMarkComplete}
              onDelete={handleDeleteFollowUp}
              onNewVoiceNote={() => setActivePage('new')}
            />
          )}

          {activePage === 'customers' && (
            <CustomersPage
              customers={customers}
              loading={loadingData}
              onCustomerAdded={async () => {
                await loadAllData();
                showToast('Customer added.');
              }}
            />
          )}
        </main>
      </div>

      {editingFollowUp && (
        <FollowUpDetailModal
          followUp={editingFollowUp}
          customers={customers}
          saving={savingEdit}
          onClose={() => setEditingFollowUp(null)}
          onSave={handleSaveEdit}
        />
      )}
    </div>
  );
}
