export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Returns today's calendar date as YYYY-MM-DD in the given IANA timezone.
 * Using Intl.DateTimeFormat avoids UTC midnight off-by-one bugs on cloud servers.
 */
export function getTodayDateString(timeZone = DEFAULT_TIMEZONE, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Checks whether a string is a valid real calendar date (YYYY-MM-DD).
 */
export function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const match = DATE_RE.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Anchors a YYYY-MM-DD date string at UTC noon so arithmetic never shifts days across timezones.
 */
export function parseDateString(dateStr) {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid date string (expected YYYY-MM-DD): ${dateStr}`);
  }
  const [year, month, day] = dateStr.trim().split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function formatDateString(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr, days) {
  const dt = parseDateString(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateString(dt);
}

/**
 * Returns JS day of week: 0 = Sunday, 1 = Monday, ..., 6 = Saturday.
 */
export function getDayOfWeek(dateStr) {
  return parseDateString(dateStr).getUTCDay();
}

export function getEndOfMonth(dateStr) {
  const dt = parseDateString(dateStr);
  const lastDay = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0, 12, 0, 0)
  );
  return formatDateString(lastDay);
}

export function getStartOfNextMonth(dateStr) {
  const dt = parseDateString(dateStr);
  const firstNext = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1, 12, 0, 0)
  );
  return formatDateString(firstNext);
}

/**
 * Documented rule for "next <weekday>" (Monday-Sunday calendar weeks):
 * Always resolves to targetWeekday inside the NEXT calendar week relative to referenceDate.
 * Example:
 *   ref = Tue 29 Dec 2026 -> "next Friday" = Fri 08 Jan 2027 (not Fri 01 Jan 2027)
 *   ref = Sat 02 Jan 2027 -> "next Friday" = Fri 08 Jan 2027
 */
export function getNextCalendarWeekDay(referenceDateStr, targetDayOfWeek) {
  const refDow = getDayOfWeek(referenceDateStr);
  // Convert JS Sun=0..Sat=6 to ISO Mon=0..Sun=6
  const refIso = (refDow + 6) % 7;
  const targetIso = (targetDayOfWeek + 6) % 7;
  const daysToNextMonday = 7 - refIso;
  return addDays(referenceDateStr, daysToNextMonday + targetIso);
}

/**
 * Resolves to the next strictly upcoming occurrence after referenceDate.
 * Used for bare "Friday", "this Friday", or "coming Friday".
 */
export function getNextUpcomingWeekday(referenceDateStr, targetDayOfWeek) {
  const refDow = getDayOfWeek(referenceDateStr);
  let delta = (targetDayOfWeek - refDow + 7) % 7;
  if (delta === 0) delta = 7;
  return addDays(referenceDateStr, delta);
}

/**
 * Resolves weekday inside the CURRENT Monday-Sunday calendar week if still upcoming/today;
 * otherwise advances 7 days to the upcoming occurrence.
 */
export function getThisWeekWeekday(referenceDateStr, targetDayOfWeek) {
  const refDow = getDayOfWeek(referenceDateStr);
  const refIso = (refDow + 6) % 7;
  const targetIso = (targetDayOfWeek + 6) % 7;
  const delta = targetIso - refIso;
  if (delta >= 0) {
    return addDays(referenceDateStr, delta);
  }
  return getNextUpcomingWeekday(referenceDateStr, targetDayOfWeek);
}

export function formatReadableDate(dateStr) {
  if (!dateStr || !isValidDateString(dateStr)) return null;
  const dt = parseDateString(dateStr);
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

/**
 * Dynamically calculates follow-up display bucket against current IST date.
 * Overdue is NEVER stored as a stale status in PostgreSQL.
 */
export function computeFollowUpBucket(
  followUpDate,
  status = 'pending',
  todayIST = getTodayDateString()
) {
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (!followUpDate) return 'no_date';
  if (followUpDate < todayIST) return 'overdue';
  if (followUpDate === todayIST) return 'today';
  return 'upcoming';
}
