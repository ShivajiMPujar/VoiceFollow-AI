export const DRAFT_STORAGE_KEY = 'voicefollow-ai.follow-up-drafts.v1';

function getStorage(storage) {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function normalizeDraft(draft) {
  if (!draft || typeof draft !== 'object') return null;
  if (!draft.id || typeof draft.id !== 'string') return null;

  const now = new Date().toISOString();
  return {
    ...draft,
    reviewFields: draft.reviewFields && typeof draft.reviewFields === 'object'
      ? draft.reviewFields
      : {},
    createdAt: draft.createdAt || now,
    modifiedAt: draft.modifiedAt || draft.createdAt || now,
  };
}

export function loadDrafts(storage) {
  const target = getStorage(storage);
  if (!target) return { drafts: [], status: 'unavailable' };

  try {
    const raw = target.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return { drafts: [], status: 'saved' };

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Invalid draft list');

    const drafts = parsed
      .map(normalizeDraft)
      .filter(Boolean)
      .sort((a, b) => String(b.modifiedAt).localeCompare(String(a.modifiedAt)));

    return { drafts, status: 'saved' };
  } catch (error) {
    if (error instanceof SyntaxError || error?.message === 'Invalid draft list') {
      return { drafts: [], status: 'corrupt' };
    }
    return { drafts: [], status: 'unavailable' };
  }
}

export function saveDrafts(drafts, storage) {
  const target = getStorage(storage);
  if (!target) return { ok: false, status: 'unavailable' };

  try {
    const normalized = drafts
      .map(normalizeDraft)
      .filter(Boolean);
    target.setItem(DRAFT_STORAGE_KEY, JSON.stringify(normalized));
    return { ok: true, status: 'saved' };
  } catch {
    return { ok: false, status: 'quota' };
  }
}

export function createDraftId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
