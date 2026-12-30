import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  Phone,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { formatINR } from '../utils/formatters.js';
import { EmptyState } from '../components/common/EmptyState.jsx';
import { LoadingState } from '../components/common/LoadingState.jsx';
import { createCustomer, extractApiError } from '../api/client.js';

export function CustomersPage({ customers, loading, onCustomerAdded }) {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [balance, setBalance] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [expandedCustomerIds, setExpandedCustomerIds] = useState({});

  function toggleDetails(id) {
    setExpandedCustomerIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  if (loading) {
    return <LoadingState message="Loading customers…" />;
  }

  const q = search.trim().toLowerCase();
  const filtered = customers.filter((c) => {
    if (!q) return true;
    const aliases = Array.isArray(c.aliases) ? c.aliases.join(' ').toLowerCase() : '';
    return (
      c.name.toLowerCase().includes(q) ||
      (c.city || '').toLowerCase().includes(q) ||
      (c.contact_person || '').toLowerCase().includes(q) ||
      aliases.includes(q)
    );
  });

  async function handleAddCustomer(e) {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Customer name is required.');
      return;
    }

    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmitting(true);
    try {
      await createCustomer({
        name: name.trim(),
        contact_person: contactPerson.trim() || null,
        city: city.trim() || null,
        phone: phone.trim() || null,
        outstanding_balance: balance.trim() ? Number(balance) : null,
        aliases,
      });
      setName('');
      setContactPerson('');
      setCity('');
      setPhone('');
      setBalance('');
      setAliasesText('');
      setShowAdd(false);
      onCustomerAdded();
    } catch (err) {
      setFormError(extractApiError(err, 'Failed to add customer.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="search"
            placeholder="Search customers by name, city or contact..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-slate-500">
            {filtered.length} of {customers.length} customers
          </span>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Customer
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers match your search"
          description="Try searching by surname (e.g., Sharma, Patel, Rao) or city."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <article
              key={c.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{c.name}</h3>
                  {c.contact_person && (
                    <p className="text-xs text-slate-500">{c.contact_person}</p>
                  )}
                </div>
                <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                  {c.follow_up_count || 0} follow-ups
                </span>
              </div>

              <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                {c.city && (
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {c.city}
                  </p>
                )}
                {c.phone && (
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-slate-400" />
                    {c.phone}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[11px] text-slate-500">Outstanding Balance</span>
                <span className="text-sm font-semibold tabular-nums text-slate-900">
                  {formatINR(c.outstanding_balance)}
                </span>
              </div>

              {Array.isArray(c.aliases) && c.aliases.length > 0 && (
                <div className="mt-3 border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() => toggleDetails(c.id)}
                    aria-expanded={Boolean(expandedCustomerIds[c.id])}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700"
                  >
                    {expandedCustomerIds[c.id] ? (
                      <>
                        Hide details <ChevronUp className="h-3 w-3" />
                      </>
                    ) : (
                      <>
                        More details <ChevronDown className="h-3 w-3" />
                      </>
                    )}
                  </button>
                  {expandedCustomerIds[c.id] && (
                    <div className="mt-2">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                        Alternate Names
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.aliases.map((alias) => (
                          <span
                            key={alias}
                            className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                          >
                            {alias}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Add Customer Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-semibold text-slate-900">Add Customer</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleAddCustomer} className="mt-4 space-y-3">
              {formError && (
                <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </p>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700">Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Contact Person</label>
                  <input
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">City</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Phone</label>
                  <input
                    placeholder="+91 00000 00000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Outstanding (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Alternate Names (comma-separated, optional)
                </label>
                <input
                  value={aliasesText}
                  onChange={(e) => setAliasesText(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60"
                >
                  {submitting ? 'Saving…' : 'Add Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
