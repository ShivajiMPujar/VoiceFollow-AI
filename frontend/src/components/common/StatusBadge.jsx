export function StatusBadge({ bucket, status }) {
  const key = bucket || status || 'pending';
  const styles = {
    overdue: 'bg-red-50 text-red-700 ring-red-200',
    today: 'bg-amber-50 text-amber-800 ring-amber-200',
    upcoming: 'bg-blue-50 text-blue-700 ring-blue-200',
    no_date: 'bg-slate-100 text-slate-700 ring-slate-200',
    completed: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    cancelled: 'bg-slate-100 text-slate-500 ring-slate-200',
    pending: 'bg-blue-50 text-blue-700 ring-blue-200',
  };
  const labels = {
    overdue: 'Overdue',
    today: 'Due Today',
    upcoming: 'Upcoming',
    no_date: 'No Date',
    completed: 'Completed',
    cancelled: 'Cancelled',
    pending: 'Pending',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
        styles[key] || styles.pending
      }`}
    >
      {labels[key] || key}
    </span>
  );
}
