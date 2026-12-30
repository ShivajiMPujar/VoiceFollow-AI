import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFollowUpBucket,
  getTodayDateString,
} from '../src/utils/dateHelpers.js';
import { resolveRelativeDate } from '../src/services/dateResolutionService.js';

test('IST timezone handles UTC evening/midnight boundary accurately', () => {
  // 2026-12-28 20:00 UTC == 2026-12-29 01:30 IST
  const utcEvening = new Date('2026-12-28T20:00:00.000Z');
  assert.equal(getTodayDateString('Asia/Kolkata', utcEvening), '2026-12-29');
});

test('Vague expressions ALWAYS return null date with warning', () => {
  const vagueList = [
    'next week',
    'weekend',
    'this weekend',
    'soon',
    'sometime',
    'after salary',
    'salary ke baad',
    'agle hafte',
    'mundina vara',
    'अगले हफ्ते',
    'ಮುಂದಿನ ವಾರ',
    'ಬೇಗ',
  ];

  for (const phrase of vagueList) {
    const res = resolveRelativeDate(phrase, { referenceDate: '2026-12-29' });
    assert.equal(res.resolvedDate, null, `Expected null for vague phrase "${phrase}"`);
    assert.equal(res.confidence, 'vague');
    assert.equal(res.requiresReview, true);
    assert.ok(res.warning && res.warning.length > 0);
  }
});

test('Documented "next Friday" Mon-Sun calendar-week rule is consistent', () => {
  // Tuesday 29 Dec 2026 -> this week's Fri is 01 Jan 2027, next calendar week's Fri is 08 Jan 2027
  const nextFriFromTue = resolveRelativeDate('next Friday', {
    referenceDate: '2026-12-29',
  });
  assert.equal(nextFriFromTue.resolvedDate, '2027-01-08');
  assert.equal(nextFriFromTue.referenceDate, '2026-12-29');
  assert.equal(nextFriFromTue.originalExpression, 'next Friday');

  const thisFriFromTue = resolveRelativeDate('this Friday', {
    referenceDate: '2026-12-29',
  });
  assert.equal(thisFriFromTue.resolvedDate, '2027-01-01');

  const bareFriFromTue = resolveRelativeDate('Friday', {
    referenceDate: '2026-12-29',
  });
  assert.equal(bareFriFromTue.resolvedDate, '2027-01-01');

  const beforeFri = resolveRelativeDate('before Friday', {
    referenceDate: '2026-12-29',
  });
  assert.equal(beforeFri.resolvedDate, '2027-01-01');
  assert.equal(beforeFri.deadlineQualifier, 'on_or_before');
  assert.equal(beforeFri.requiresReview, true);
  assert.match(beforeFri.warning, /on or before/i);

  // Saturday 02 Jan 2027 -> next calendar week's Fri is 08 Jan 2027
  const nextFriFromSat = resolveRelativeDate('next Friday', {
    referenceDate: '2027-01-02',
  });
  assert.equal(nextFriFromSat.resolvedDate, '2027-01-08');
});

test('English relative phrases and older recording referenceDate work', () => {
  assert.equal(
    resolveRelativeDate('tomorrow', { referenceDate: '2026-12-20' }).resolvedDate,
    '2026-12-21'
  );
  assert.equal(
    resolveRelativeDate('in three days', { referenceDate: '2026-12-20' }).resolvedDate,
    '2026-12-23'
  );
  assert.equal(
    resolveRelativeDate('month end', { referenceDate: '2026-12-10' }).resolvedDate,
    '2026-12-31'
  );
  assert.equal(
    resolveRelativeDate('start of next month', { referenceDate: '2026-12-10' }).resolvedDate,
    '2027-01-01'
  );
  assert.equal(
    resolveRelativeDate('5th January', { referenceDate: '2026-12-29' }).resolvedDate,
    '2027-01-05'
  );
});

test('Hindi Devanagari & Romanized rules respect context for kal/parso', () => {
  // Future context -> resolves with review flag
  const parsoFuture = resolveRelativeDate('परसों', {
    referenceDate: '2026-12-29',
    transcriptContext: 'वे पंद्रह हजार रुपये परसों भेज देंगे',
  });
  assert.equal(parsoFuture.resolvedDate, '2026-12-31');
  assert.equal(parsoFuture.confidence, 'context_inferred');
  assert.equal(parsoFuture.requiresReview, true);

  // Ambiguous direction (no future context) -> MUST return null
  const kalAmbiguous = resolveRelativeDate('kal', {
    referenceDate: '2026-12-29',
    transcriptContext: 'Sharma Traders kal',
  });
  assert.equal(kalAmbiguous.resolvedDate, null);
  assert.equal(kalAmbiguous.confidence, 'ambiguous_direction');

  // Past context -> MUST return null (do not treat past payment as future reminder)
  const kalPast = resolveRelativeDate('kal', {
    referenceDate: '2026-12-29',
    transcriptContext: 'They already paid kal diya',
  });
  assert.equal(kalPast.resolvedDate, null);

  // Unambiguous Hindi weekday & month end
  assert.equal(
    resolveRelativeDate('agle somwar', { referenceDate: '2026-12-29' }).resolvedDate,
    '2027-01-04'
  );
  assert.equal(
    resolveRelativeDate('अगले सोमवार', { referenceDate: '2026-12-29' }).resolvedDate,
    '2027-01-04'
  );
  assert.equal(
    resolveRelativeDate('महीने के अंत में', { referenceDate: '2026-12-29' }).resolvedDate,
    '2026-12-31'
  );
});

test('Kannada script & Romanized rules resolve accurately', () => {
  assert.equal(
    resolveRelativeDate('ನಾಳೆ', { referenceDate: '2026-12-29' }).resolvedDate,
    '2026-12-30'
  );
  assert.equal(
    resolveRelativeDate('nale', { referenceDate: '2026-12-29' }).resolvedDate,
    '2026-12-30'
  );
  assert.equal(
    resolveRelativeDate('ನಾಡಿದ್ದು', { referenceDate: '2026-12-29' }).resolvedDate,
    '2026-12-31'
  );
  assert.equal(
    resolveRelativeDate('ತಿಂಗಳ ಕೊನೆಗೆ', { referenceDate: '2026-12-29' }).resolvedDate,
    '2026-12-31'
  );
  assert.equal(
    resolveRelativeDate('ಮುಂದಿನ ಸೋಮವಾರ', { referenceDate: '2026-12-29' }).resolvedDate,
    '2027-01-04'
  );
});

test('Missing & unparsed dates remain null', () => {
  const missing = resolveRelativeDate(null, { referenceDate: '2026-12-29' });
  assert.equal(missing.resolvedDate, null);
  assert.equal(missing.confidence, 'missing');

  const gibberish = resolveRelativeDate('xyzqwert blurp', { referenceDate: '2026-12-29' });
  assert.equal(gibberish.resolvedDate, null);
  assert.equal(gibberish.confidence, 'unparsed');
});

test('Dynamic overdue bucket calculation uses current IST date', () => {
  assert.equal(computeFollowUpBucket('2026-12-28', 'pending', '2026-12-29'), 'overdue');
  assert.equal(computeFollowUpBucket('2026-12-29', 'pending', '2026-12-29'), 'today');
  assert.equal(computeFollowUpBucket('2026-12-30', 'pending', '2026-12-29'), 'upcoming');
  assert.equal(computeFollowUpBucket(null, 'pending', '2026-12-29'), 'no_date');
  assert.equal(computeFollowUpBucket('2026-12-20', 'completed', '2026-12-29'), 'completed');
  assert.equal(computeFollowUpBucket('2026-12-20', 'cancelled', '2026-12-29'), 'cancelled');
});
