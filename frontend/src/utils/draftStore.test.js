import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRAFT_STORAGE_KEY,
  loadDrafts,
  saveDrafts,
} from './draftStore.js';

function memoryStorage(initial = null) {
  const values = new Map(initial ? [[DRAFT_STORAGE_KEY, initial]] : []);
  return {
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

test('persists and restores multiple independent drafts', () => {
  const storage = memoryStorage();
  const result = saveDrafts([
    { id: 'draft-a', createdAt: '2026-12-29T10:00:00Z', modifiedAt: '2026-12-29T10:00:00Z', reviewFields: { promisedAmount: '40000' } },
    { id: 'draft-b', createdAt: '2026-12-29T11:00:00Z', modifiedAt: '2026-12-29T11:00:00Z', reviewFields: { agreementSummary: 'Pay Friday' } },
  ], storage);

  assert.equal(result.ok, true);
  const restored = loadDrafts(storage);
  assert.deepEqual(restored.drafts.map((draft) => draft.id), ['draft-b', 'draft-a']);
  assert.equal(restored.drafts[1].reviewFields.promisedAmount, '40000');
});

test('handles corrupted JSON and invalid draft shape gracefully', () => {
  const corrupt = memoryStorage('{bad json');
  assert.deepEqual(loadDrafts(corrupt), { drafts: [], status: 'corrupt' });

  const invalid = memoryStorage(JSON.stringify([{ noId: true }]));
  assert.deepEqual(loadDrafts(invalid), { drafts: [], status: 'saved' });
});
