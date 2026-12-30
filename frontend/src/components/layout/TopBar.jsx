import { Menu, CalendarDays, Plus } from 'lucide-react';
import { formatCalendarDate, getTodayISTClient } from '../../utils/formatters.js';

const PAGE_TITLES = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Track overdue, due-today, and upcoming payment follow-ups.',
  },
  new: {
    title: 'New Voice Note',
    subtitle: 'Record up to 60 seconds or upload an existing call recording.',
  },
  review: {
    title: 'Follow-up Review',
    subtitle: 'Review and confirm your follow-up details before saving.',
  },
  followups: {
    title: 'All Follow-ups',
    subtitle: 'View and manage your payment follow-ups.',
  },
  customers: {
    title: 'Customers',
    subtitle: 'Manage customers and their payment follow-ups.',
  },
};

export function TopBar({ activePage, onOpenMobile, onNewVoiceNote }) {
  const info = PAGE_TITLES[activePage] || PAGE_TITLES.dashboard;
  const todayLabel = formatCalendarDate(getTodayISTClient());

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobile}
          aria-label="Open navigation menu"
          className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{info.title}</h1>
          <p className="text-xs text-slate-500">{info.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 sm:inline-flex">
          <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
          IST: {todayLabel}
        </span>
        {activePage !== 'new' && (
          <button
            type="button"
            onClick={onNewVoiceNote}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            <Plus className="h-4 w-4" />
            New Voice Note
          </button>
        )}
      </div>
    </header>
  );
}
