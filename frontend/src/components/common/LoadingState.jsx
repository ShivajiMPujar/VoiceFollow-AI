import { Loader2 } from 'lucide-react';

export function LoadingState({ message = 'Loading…', detail = '' }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
      <Loader2 className="h-6 w-6 animate-spin text-blue-700" />
      <p className="mt-3 text-sm font-medium text-slate-800">{message}</p>
      {detail && <p className="mt-1 max-w-md text-xs text-slate-500">{detail}</p>}
    </div>
  );
}
