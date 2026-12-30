import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Mic,
  ArrowRight,
} from 'lucide-react';
import {
  CALL_RESULT_LABELS,
  formatCalendarDate,
  formatINR,
} from '../utils/formatters.js';
import { StatusBadge } from '../components/common/StatusBadge.jsx';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { LoadingState } from '../components/common/LoadingState.jsx';

function KpiCard({ label, value, hint, icon: Icon, tone = 'slate' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    blue: 'bg-blue-50 text-blue-700',
    red: 'bg-red-50 text-red-700',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-800',
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          {label}
        </p>
        <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-slate-900">
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function DashboardPage({
  followUps,
  summary,
  loading,
  onNewVoiceNote,
  onViewAll,
  onSelectFollowUp,
}) {
  if (loading) {
    return <LoadingState message="Loading dashboard…" />;
  }

  const urgentItems = followUps
    .filter((f) => f.bucket === 'overdue' || f.bucket === 'today')
    .slice(0, 6);

  const recentItems = [...followUps]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 5);

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          label="Total Follow-ups"
          value={summary.total}
          hint={`${summary.pending} pending · ${summary.noDate} undated`}
          icon={ClipboardList}
          tone="slate"
        />
        <KpiCard
          label="Upcoming"
          value={summary.upcoming}
          hint={`${summary.today} due today`}
          icon={CalendarClock}
          tone="blue"
        />
        <KpiCard
          label="Overdue"
          value={summary.overdue}
          hint="Needs immediate attention"
          icon={AlertTriangle}
          tone="red"
        />
        <KpiCard
          label="Completed"
          value={summary.completed}
          hint="Marked as complete"
          icon={CheckCircle2}
          tone="emerald"
        />
        <KpiCard
          label="Pending Promised Payments"
          value={formatINR(summary.totalPromisedPending)}
          hint="From pending follow-ups"
          icon={IndianRupee}
          tone="amber"
        />
      </div>

      {/* Quick Action Bar */}
      <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-900 p-6 text-white sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-semibold">
            Capture a call follow-up in under 60 seconds
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            Record or upload a voice note in English, Hindi, Kannada, or mixed language. Every detail is reviewed by you before saving.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewVoiceNote}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Mic className="h-4 w-4" />
          New Voice Note
        </button>
      </div>

      {followUps.length === 0 ? (
        <EmptyState
          icon={Mic}
          title="No saved follow-ups yet"
          description="Record or upload a voice note, review the details, and confirm to save your first payment follow-up."
          action={
            <button
              type="button"
              onClick={onNewVoiceNote}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              <Mic className="h-4 w-4" />
              Create First Voice Note
            </button>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Overdue & Due Today */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Overdue &amp; Due Today
              </h3>
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            {urgentItems.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No overdue or due-today follow-ups. You are all caught up.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {urgentItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectFollowUp(item)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">
                        {item.customer?.name || item.spoken_customer_name || 'Unknown Customer'}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {formatCalendarDate(item.follow_up_date)} ·{' '}
                        {CALL_RESULT_LABELS[item.call_result] || 'Unclassified'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <StatusBadge bucket={item.bucket} status={item.status} />
                      <span className="text-xs font-medium tabular-nums text-slate-700">
                        {formatINR(item.promised_amount)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent Follow-ups */}
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Follow-ups
              </h3>
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                View all
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {recentItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectFollowUp(item)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.customer?.name || item.spoken_customer_name || 'Unknown Customer'}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {item.agreement_summary || item.edited_transcript}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <StatusBadge bucket={item.bucket} status={item.status} />
                    <span className="text-xs font-medium tabular-nums text-slate-700">
                      {formatINR(item.promised_amount)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
