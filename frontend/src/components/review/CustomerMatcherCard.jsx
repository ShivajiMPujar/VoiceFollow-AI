import { CheckCircle2, AlertTriangle, HelpCircle, Users } from 'lucide-react';
import { formatINR } from '../../utils/formatters.js';

export function CustomerMatcherCard({
  matchResult,
  customers,
  selectedCustomerId,
  matchStatusOverride,
  onSelectCustomer,
}) {
  const status = matchResult?.status || 'missing';
  const candidates = matchResult?.candidates || [];

  const showAmbiguousCards = status === 'ambiguous' && candidates.length > 0;
  const unresolvedAmbiguous =
    status === 'ambiguous' &&
    selectedCustomerId === '__UNDECIDED__';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            Customer Identification
          </h3>
        </div>

        {status === 'exact' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Exact Match
          </span>
        )}
        {status === 'ambiguous' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
            <AlertTriangle className="h-3.5 w-3.5" />
            Action Required: Ambiguous
          </span>
        )}
        {status === 'suggested' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-200">
            <HelpCircle className="h-3.5 w-3.5" />
            Suggested (Unverified)
          </span>
        )}
        {(status === 'unmatched' || status === 'missing') && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200">
            <HelpCircle className="h-3.5 w-3.5" />
            {status === 'missing' ? 'No Name Mentioned' : 'Unmatched'}
          </span>
        )}
      </div>

      {matchResult?.message && (
        <p
          className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
            status === 'ambiguous'
              ? 'border border-amber-200 bg-amber-50 text-amber-900'
              : status === 'exact'
              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          {matchResult.message}
        </p>
      )}

      {/* Radio selector for ambiguous matches */}
      {showAmbiguousCards && (
        <fieldset className="mt-4 space-y-2">
          <legend className="mb-2 text-xs font-medium text-slate-700">
            Choose the correct customer (required before saving):
          </legend>
          {candidates.map((cand) => {
            const checked = selectedCustomerId === cand.id;
            return (
              <label
                key={cand.id}
                className={`flex cursor-pointer items-start justify-between gap-3 rounded-lg border p-3 transition ${
                  checked
                    ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="ambiguous-customer"
                    checked={checked}
                    onChange={() => onSelectCustomer(cand.id, 'ambiguous_resolved')}
                    className="mt-1 h-4 w-4 accent-blue-700"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {cand.name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {[cand.contact_person, cand.city].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium tabular-nums text-slate-800">
                    {formatINR(cand.outstanding_balance)}
                  </p>
                  <p className="text-[11px] text-slate-400">Outstanding</p>
                </div>
              </label>
            );
          })}

          <label
            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-xs ${
              selectedCustomerId === ''
                ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <input
              type="radio"
              name="ambiguous-customer"
              checked={selectedCustomerId === ''}
              onChange={() => onSelectCustomer('', 'unmatched')}
              className="h-4 w-4 accent-blue-700"
            />
            <span className="font-medium text-slate-700">
              None of these — keep unmatched (save spoken name only)
            </span>
          </label>
        </fieldset>
      )}

      {/* Full dropdown override always available */}
      <div className="mt-4">
        <label
          htmlFor="customer-select"
          className="block text-xs font-medium text-slate-700"
        >
          {showAmbiguousCards ? 'Or choose any customer manually:' : 'Selected Customer'}
        </label>
        <select
          id="customer-select"
          value={selectedCustomerId === '__UNDECIDED__' ? '' : selectedCustomerId}
          onChange={(e) => {
            const val = e.target.value;
            const nextStatus = val
              ? status === 'ambiguous'
                ? 'ambiguous_resolved'
                : val === matchResult?.selectedCandidate?.id
                ? matchStatusOverride
                : 'manual'
              : 'unmatched';
            onSelectCustomer(val, nextStatus);
          }}
          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
        >
          <option value="">
            — Unmatched / Unknown Customer —
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} {c.city ? `(${c.city})` : ''}
            </option>
          ))}
        </select>

        {unresolvedAmbiguous && (
          <p className="mt-1.5 text-xs font-medium text-amber-800">
            Please select a customer radio card above or explicitly choose "None of these" before saving.
          </p>
        )}
      </div>
    </div>
  );
}
