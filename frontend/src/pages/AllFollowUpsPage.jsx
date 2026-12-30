import { useState } from 'react';
import {
  CalendarClock,
  Check,
  Edit3,
  Search,
  Trash2,
  Mic,
} from 'lucide-react';
import {
  CALL_RESULT_LABELS,
  formatCalendarDate,
  formatINR,
} from '../utils/formatters.js';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { LoadingState } from '../components/common/LoadingState.jsx';
import { ConfirmDialog } from '../components/common/ConfirmDialog.jsx';

export function AllFollowUpsPage({
  followUps,
  loading,
  onEdit,
  onMarkComplete,
  onDelete,
  onNewVoiceNote,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [bucketFilter, setBucketFilter] = useState('all');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  if (loading) {
    return <LoadingState message="Loading follow-ups…" />;
  }

  const q = search.trim().toLowerCase();
  const filtered = followUps.filter((row) => {
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    if (bucketFilter !== 'all' && row.bucket !== bucketFilter) return false;
    if (!q) return true;
    const customerName = (row.customer?.name || '').toLowerCase();
    const spoken = (row.spoken_customer_name || '').toLowerCase();
    const summary = (row.agreement_summary || '').toLowerCase();
    const transcript = (row.edited_transcript || '').toLowerCase();
    return (
      customerName.includes(q) ||
      spoken.includes(q) ||
      summary.includes(q) ||
      transcript.includes(q)
    );
  });

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            placeholder="Search customer, agreement, or transcript…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          aria-label="Filter by date bucket"
          value={bucketFilter}
          onChange={(e) => setBucketFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="all">All Dates</option>
          <option value="overdue">Overdue</option>
          <option value="today">Due Today</option>
          <option value="upcoming">Upcoming</option>
          <option value="no_date">No Date</option>
        </select>
      </div>

      {followUps.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No follow-ups saved yet"
          description="Only follow-ups you explicitly confirm and save appear in this table."
          action={
            <button
              type="button"
              onClick={onNewVoiceNote}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              <Mic className="h-4 w-4" />
              New Voice Note
            </button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching follow-ups"
          description="Try clearing your search or status filter."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Follow-up Date</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Call Result</th>
                  <th className="px-4 py-3 text-right">Promised Amount</th>
                  <th className="px-4 py-3">Agreement</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {formatCalendarDate(row.follow_up_date)}
                      </p>
                      {row.original_date_expression && (
                        <p className="text-[11px] text-slate-500">
                          From “{row.original_date_expression}”
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {row.customer?.name || row.spoken_customer_name || 'Unknown'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {row.customer?.city || (row.customer ? '' : 'Unmatched customer')}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-700">
                      {CALL_RESULT_LABELS[row.call_result] || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                      <p className="font-semibold text-slate-900">
                        {formatINR(row.promised_amount)}
                      </p>
                      {row.outstanding_amount_mentioned !== null && (
                        <p className="text-[11px] text-slate-500">
                          Due: {formatINR(row.outstanding_amount_mentioned)}
                        </p>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                      <p className="line-clamp-2">
                        {row.agreement_summary || row.edited_transcript}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge bucket={row.bucket} status={row.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {row.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onMarkComplete(row.id)}
                            title="Mark as completed"
                            aria-label="Mark as completed"
                            className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50"
                          >
                            <Check className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEdit(row)}
                          title="View / Edit"
                          aria-label="View or edit follow-up"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(row)}
                          title="Delete"
                          aria-label="Delete follow-up"
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
            Showing {filtered.length} of {followUps.length} follow-ups.
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete follow-up reminder?"
        message={`This will permanently remove the follow-up for ${
          deleteTarget?.customer?.name || deleteTarget?.spoken_customer_name || 'this customer'
        }.`}
        confirmLabel="Delete Follow-up"
        variant="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
