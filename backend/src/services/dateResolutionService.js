import * as chrono from 'chrono-node';
import {
  DEFAULT_TIMEZONE,
  addDays,
  formatDateString,
  formatReadableDate,
  getEndOfMonth,
  getNextCalendarWeekDay,
  getNextUpcomingWeekday,
  getStartOfNextMonth,
  getThisWeekWeekday,
  getTodayDateString,
  isValidDateString,
  parseDateString,
} from '../utils/dateHelpers.js';

// Stage 0: Vague phrases that MUST return null (never assign arbitrary dates!)
const VAGUE_PHRASES_RE =
  /\b(next\s+week|this\s+weekend|weekend|soon|sometime|some\s+time|later|after\s+salary|salary\s+ke\s+baad|when\s+(?:they\s+)?get\s+funds?|when\s+funds?\s+arrive|next\s+time|shortly|as\s+soon\s+as\s+possible|asap|agle\s+hafte|is\s+hafte|jaldi|bega|mundina\s+vara|mundina\s+vaara|tbd|not\s+sure|unclear)\b/i;

const VAGUE_NATIVE_PATTERNS = [
  'अगले हफ्ते',
  'जल्दी',
  'सैलरी के बाद',
  'ಮುಂದಿನ ವಾರ',
  'ಬೇಗ',
  'ಸಂಬಳದ ನಂತರ',
];

const WEEKDAY_MAP = new Map([
  // English
  ['sunday', 0], ['sun', 0],
  ['monday', 1], ['mon', 1],
  ['tuesday', 2], ['tue', 2], ['tues', 2],
  ['wednesday', 3], ['wed', 3],
  ['thursday', 4], ['thu', 4], ['thur', 4], ['thurs', 4],
  ['friday', 5], ['fri', 5],
  ['saturday', 6], ['sat', 6],
  // Hindi Romanized
  ['ravivar', 0], ['raviwar', 0], ['itwar', 0],
  ['somvar', 1], ['somwar', 1],
  ['mangalvar', 2], ['mangalwar', 2],
  ['budhvar', 3], ['budhwar', 3],
  ['guruvar', 4], ['guruwar', 4],
  ['shukravar', 5], ['shukrawar', 5],
  ['shanivar', 6], ['shaniwar', 6],
  // Hindi Devanagari
  ['रविवार', 0], ['इतवार', 0],
  ['सोमवार', 1],
  ['मंगलवार', 2],
  ['बुधवार', 3],
  ['गुरुवार', 4], ['वीरवार', 4],
  ['शुक्रवार', 5],
  ['शनिवार', 6],
  // Kannada Romanized
  ['bhanuvara', 0], ['bhanuvaara', 0],
  ['somavara', 1], ['somavaara', 1],
  ['mangalavara', 2], ['mangalavaara', 2],
  ['budhavara', 3], ['budhavaara', 3],
  ['guruvara', 4], ['guruvaara', 4],
  ['shukravara', 5], ['shukravaara', 5],
  ['shanivara', 6], ['shanivaara', 6],
  // Kannada Script
  ['ಭಾನುವಾರ', 0],
  ['ಸೋಮವಾರ', 1],
  ['ಮಂಗಳವಾರ', 2],
  ['ಬುಧವಾರ', 3],
  ['ಗುರುವಾರ', 4],
  ['ಶುಕ್ರವಾರ', 5],
  ['ಶನಿವಾರ', 6],
]);

const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  twenty: 20, thirty: 30,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5,
  ondu: 1, eradu: 2, mooru: 3, naalku: 4, aidu: 5,
};

function parseSmallNumber(token) {
  if (/^\d+$/.test(token)) return Number(token);
  return WORD_NUMBERS[token.toLowerCase()] ?? null;
}

/**
 * Checks directional intent for ambiguous Hindi words `kal`/`कल` and `parso`/`परसों`.
 * Resolves to FUTURE only when future-oriented context is clearly present and not contradicted.
 */
function detectHindiDirection(expr, transcriptContext = '') {
  const combined = `${expr} ${transcriptContext}`.toLowerCase();

  const futureSignals = [
    'will pay', 'will send', 'will transfer', 'promised', 'agreed',
    'call back', 'callback', 'follow up', 'remind',
    'denge', 'denga', 'dungi', 'karenge', 'karega', 'bhejenge', 'bhejega',
    'pay kare', 'transfer kare', 'de denge', 'aa jayega',
    'देंगे', 'देगा', 'दूँगी', 'करेंगे', 'करेगा', 'भेजेंगे', 'भेजेगा', 'भेज देंगे', 'दे देंगे',
  ];

  const pastSignals = [
    'already paid', 'paid yesterday', 'transferred yesterday', 'received',
    'paid kal', 'paid parso', 'kal diya', 'kal bheja', 'kal pay kiya',
    'parso diya', 'parso bheja', 'कल दिया', 'कल भेजा', 'परसों दिया', 'परसों भेजा',
    'कर दिया', 'भेज दिया', 'दे दिया',
  ];

  const hasFuture = futureSignals.some((s) => combined.includes(s));
  const hasPast = pastSignals.some((s) => combined.includes(s));

  if (hasFuture && !hasPast) return 'future';
  if (hasPast && !hasFuture) return 'past';
  return 'ambiguous';
}

function detectDeadlineQualifier(expr) {
  const lower = expr.toLowerCase();
  if (/\b(on or before|before|by|till|until|se pehle|ke pehle|olage)\b/i.test(lower) ||
      expr.includes('से पहले') || expr.includes('ಕೆ ಮುಂಚೆ') || expr.includes('ಒಳಗೆ')) {
    return 'on_or_before';
  }
  return 'on';
}

function buildResult({
  resolvedDate = null,
  originalExpression = null,
  referenceDate,
  resolutionMethod,
  confidence,
  deadlineQualifier = null,
  requiresReview = false,
  warning = null,
}) {
  return {
    resolvedDate,
    readableDate: resolvedDate ? formatReadableDate(resolvedDate) : null,
    originalExpression,
    referenceDate,
    resolutionMethod,
    confidence,
    deadlineQualifier,
    requiresReview,
    warning,
  };
}

function findWeekdayInText(text) {
  // Check longer keys first
  const entries = [...WEEKDAY_MAP.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [token, dow] of entries) {
    const isAscii = /^[a-z]+$/.test(token);
    if (isAscii) {
      const re = new RegExp(`\\b${token}\\b`, 'i');
      if (re.test(text)) return { token, dow };
    } else if (text.includes(token)) {
      return { token, dow };
    }
  }
  return null;
}

/**
 * Resolves relative date expressions deterministically in Asia/Kolkata timezone.
 * Anchored to `referenceDate` (defaults to today IST, or user-provided call date for older recordings).
 * Never assigns arbitrary dates to vague expressions.
 */
export function resolveRelativeDate(
  dateExpression,
  {
    referenceDate = null,
    transcriptContext = '',
    timeZone = DEFAULT_TIMEZONE,
  } = {}
) {
  const effectiveRefDate =
    referenceDate && isValidDateString(referenceDate)
      ? referenceDate.trim()
      : getTodayDateString(timeZone);

  if (!dateExpression || typeof dateExpression !== 'string' || !dateExpression.trim()) {
    return buildResult({
      resolvedDate: null,
      originalExpression: null,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'none',
      confidence: 'missing',
      requiresReview: false,
      warning: null,
    });
  }

  const expr = dateExpression.trim();
  const lower = expr.toLowerCase();

  // ---------------------------------------------------------------------------
  // Stage 0: Vague phrases MUST return null (no arbitrary guessed dates!)
  // ---------------------------------------------------------------------------
  const isVagueAscii = VAGUE_PHRASES_RE.test(lower);
  const isVagueNative = VAGUE_NATIVE_PATTERNS.some((p) => expr.includes(p));
  if (isVagueAscii || isVagueNative) {
    return buildResult({
      resolvedDate: null,
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'vague_guardrail',
      confidence: 'vague',
      requiresReview: true,
      warning: `Date phrase "${expr}" is too vague to calculate automatically. Please select a date manually.`,
    });
  }

  // ---------------------------------------------------------------------------
  // Stage 1: Custom English / Hindi (Devanagari + Romanized) / Kannada rules
  // ---------------------------------------------------------------------------

  // Today / Aaj / आज / Ivattu / ಇವತ್ತು / EOD / Tonight
  if (
    /^(today|eod|end of day|tonight|aaj|ivattu)$/i.test(lower) ||
    expr.includes('आज') ||
    expr.includes('ಇವತ್ತು')
  ) {
    return buildResult({
      resolvedDate: effectiveRefDate,
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule',
      confidence: 'exact',
    });
  }

  // Tomorrow / Day after tomorrow (unambiguous English)
  if (/^(tomorrow|tmrw|tommorow)$/i.test(lower)) {
    return buildResult({
      resolvedDate: addDays(effectiveRefDate, 1),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule',
      confidence: 'exact',
    });
  }
  if (/^day after tomorrow$/i.test(lower)) {
    return buildResult({
      resolvedDate: addDays(effectiveRefDate, 2),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule',
      confidence: 'exact',
    });
  }

  // Kannada unambiguous future terms (nale / ನಾಳೆ = +1, nadiddu / ನಾಡಿದ್ದು = +2)
  if (/^(nale|naale)$/i.test(lower) || expr.includes('ನಾಳೆ')) {
    return buildResult({
      resolvedDate: addDays(effectiveRefDate, 1),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule_kannada',
      confidence: 'exact',
    });
  }
  if (/^(nadiddu|naadiddu)$/i.test(lower) || expr.includes('ನಾಡಿದ್ದು')) {
    return buildResult({
      resolvedDate: addDays(effectiveRefDate, 2),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule_kannada',
      confidence: 'exact',
    });
  }

  // Hindi ambiguous direction words: kal / कल (+1 or -1), parso / परसों (+2 or -2)
  const isKal = /\bkal\b/i.test(lower) || expr.includes('कल');
  const isParso = /\bparso\b/i.test(lower) || expr.includes('परसों');
  if (isKal || isParso) {
    const direction = detectHindiDirection(expr, transcriptContext);
    const offset = isParso ? 2 : 1;
    if (direction === 'future') {
      return buildResult({
        resolvedDate: addDays(effectiveRefDate, offset),
        originalExpression: expr,
        referenceDate: effectiveRefDate,
        resolutionMethod: 'custom_rule_hindi_context',
        confidence: 'context_inferred',
        requiresReview: true,
        warning: `Resolved Hindi phrase "${expr}" as ${offset === 1 ? 'tomorrow (+1 day)' : 'day after tomorrow (+2 days)'} from future payment context. Please verify.`,
      });
    }
    return buildResult({
      resolvedDate: null,
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'hindi_ambiguous_direction',
      confidence: 'ambiguous_direction',
      requiresReview: true,
      warning: `Hindi phrase "${expr}" can mean past or future without clear context. Please select the intended date manually.`,
    });
  }

  // End of month / month end / mahine ke end mein / महीने के अंत में / tingala konege / ತಿಂಗಳ ಕೊನೆಗೆ
  if (
    /\b(end of (?:the |this )?month|month\s*end|mahine ke end|mahine ke aant)\b/i.test(lower) ||
    /\btingala konege\b/i.test(lower) ||
    expr.includes('महीने के अंत') ||
    expr.includes('ತಿಂಗಳ ಕೊನೆ')
  ) {
    return buildResult({
      resolvedDate: getEndOfMonth(effectiveRefDate),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule_month_end',
      confidence: 'exact',
    });
  }

  // Start / 1st of next month
  if (/\b(start of next month|1st of next month|first of next month|next month start)\b/i.test(lower)) {
    return buildResult({
      resolvedDate: getStartOfNextMonth(effectiveRefDate),
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule_next_month_start',
      confidence: 'exact',
    });
  }

  // "in N days" / "after N days" / "N din baad" / "N दिन बाद" / "N dina aadmele" / "N ದಿನ ಆದ್ಮೇಲೆ"
  const enDaysMatch = lower.match(/\b(?:in|after)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty)\s+days?\b/i);
  const hiDaysMatch = lower.match(/\b(\d+|ek|do|teen|char|paanch|panch)\s+din\s*(?:baad|ke\s+baad)?\b/i) || expr.match(/(\d+)\s*दिन\s*बाद/);
  const knDaysMatch = lower.match(/\b(\d+|ondu|eradu|mooru|naalku|aidu)\s+dina\s*(?:aadmele|admele|nantara)?\b/i) || expr.match(/(\d+)\s*ದಿನ(?:ಗಳ)?\s*(?:ಆದ್ಮೇಲೆ|ನಂತರ)/);

  const daysMatch = enDaysMatch || hiDaysMatch || knDaysMatch;
  if (daysMatch) {
    const n = parseSmallNumber(daysMatch[1]);
    if (n !== null && n >= 0 && n <= 365) {
      return buildResult({
        resolvedDate: addDays(effectiveRefDate, n),
        originalExpression: expr,
        referenceDate: effectiveRefDate,
        resolutionMethod: 'custom_rule_offset_days',
        confidence: 'exact',
      });
    }
  }

  // Weekday rules (English, Hindi, Kannada — both native and Romanized)
  const weekdayHit = findWeekdayInText(expr);
  if (weekdayHit) {
    const deadlineQualifier = detectDeadlineQualifier(expr);
    const isNextCalendarWeek =
      /\b(next|agle|agla|mundina)\b/i.test(lower) ||
      expr.includes('अगले') ||
      expr.includes('ಮುಂದಿನ');
    const isThisWeek = /\bthis\b/i.test(lower);

    if (isNextCalendarWeek) {
      const resolved = getNextCalendarWeekDay(effectiveRefDate, weekdayHit.dow);
      const deadlineNote =
        deadlineQualifier === 'on_or_before'
          ? ` Deadline phrase "${expr}" means on or before ${formatReadableDate(resolved)}.`
          : '';
      return buildResult({
        resolvedDate: resolved,
        originalExpression: expr,
        referenceDate: effectiveRefDate,
        resolutionMethod: 'custom_rule_next_weekday',
        confidence: deadlineQualifier === 'on_or_before' ? 'deadline_inferred' : 'exact',
        deadlineQualifier,
        requiresReview: true,
        warning: `Rule applied: "next <weekday>" resolves to that day in the next Mon–Sun calendar week relative to ${effectiveRefDate}.${deadlineNote} Please confirm.`,
      });
    }

    const resolved = isThisWeek
      ? getThisWeekWeekday(effectiveRefDate, weekdayHit.dow)
      : getNextUpcomingWeekday(effectiveRefDate, weekdayHit.dow);

    if (deadlineQualifier === 'on_or_before') {
      return buildResult({
        resolvedDate: resolved,
        originalExpression: expr,
        referenceDate: effectiveRefDate,
        resolutionMethod: 'custom_rule_deadline_weekday',
        confidence: 'deadline_inferred',
        deadlineQualifier,
        requiresReview: true,
        warning: `Deadline phrase "${expr}" means on or before ${formatReadableDate(resolved)} (not necessarily that exact day). Please verify or pick an earlier follow-up date.`,
      });
    }

    return buildResult({
      resolvedDate: resolved,
      originalExpression: expr,
      referenceDate: effectiveRefDate,
      resolutionMethod: 'custom_rule_upcoming_weekday',
      confidence: 'exact',
      deadlineQualifier,
    });
  }

  // ---------------------------------------------------------------------------
  // Stage 2: Chrono-node fallback for explicit/complex English dates
  // ---------------------------------------------------------------------------
  const refDateObj = parseDateString(effectiveRefDate);
  const parsed = chrono.parse(expr, refDateObj, { forwardDate: true });

  if (parsed.length > 0) {
    const best = parsed[0];
    const start = best.start;
    const year = start.get('year');
    const month = start.get('month');
    const day = start.get('day');
    if (year && month && day) {
      const resolvedDate = formatDateString(
        new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
      );
      return buildResult({
        resolvedDate,
        originalExpression: expr,
        referenceDate: effectiveRefDate,
        resolutionMethod: 'chrono_node',
        confidence: 'parsed',
        requiresReview: true,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Stage 3: Unparsed fallback (never guess)
  // ---------------------------------------------------------------------------
  return buildResult({
    resolvedDate: null,
    originalExpression: expr,
    referenceDate: effectiveRefDate,
    resolutionMethod: 'unparsed',
    confidence: 'unparsed',
    requiresReview: true,
    warning: `Could not automatically parse date phrase "${expr}". Please pick a date manually.`,
  });
}
