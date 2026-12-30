const GENERIC_BUSINESS_WORDS = new Set([
  'traders',
  'trader',
  'enterprises',
  'enterprise',
  'store',
  'stores',
  'agencies',
  'agency',
  'medicals',
  'medical',
  'distributors',
  'distributor',
  'hardware',
  'electricals',
  'electrical',
  'electronics',
  'electronic',
  'textiles',
  'textile',
  'auto',
  'parts',
  'logistics',
  'agro',
  'tech',
  'building',
  'materials',
  'company',
  'co',
  'pvt',
  'ltd',
  'private',
  'limited',
  'llp',
  'm/s',
  'ms',
  'and',
]);

const HONORIFICS = new Set([
  'sir',
  'madam',
  'ji',
  'garu',
  'avaru',
  'avro',
  'bhai',
  'anna',
  'mr',
  'mrs',
  'ms',
  'shri',
]);

/**
 * Unicode-safe normalization preserving Latin, Hindi (Devanagari), Kannada letters,
 * combining vowel marks (\p{M}), and digits.
 */
export function normalizeText(input) {
  if (typeof input !== 'string') return '';
  return input
    .normalize('NFC')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes trailing honorifics for exact-match comparison (e.g. "Rao avaru" -> "rao").
 * Preserves distinguishing business words like "electricals" vs "electronics".
 */
export function stripHonorifics(input) {
  const normalized = normalizeText(input);
  if (!normalized) return '';
  const tokens = normalized.split(' ').filter((tok) => !HONORIFICS.has(tok));
  return tokens.join(' ').trim();
}

/**
 * Extracts the core distinguishing name tokens by removing generic business suffixes
 * and honorifics. Used ONLY to detect shared surnames / incomplete names (ambiguity).
 * Example: "Sharma Traders" -> "sharma", "Sharma Hardware" -> "sharma".
 */
export function transliterateIndicName(input) {
  if (typeof input !== 'string') return '';
  const base = normalizeText(input);
  const map = {
    'महेश': 'mahesh', 'महेश पटेल': 'mahesh patel', 'पटेल': 'patel', 'पाटील': 'patil',
    'शर्मा': 'sharma', 'शर्मा ट्रेडर्स': 'sharma traders', 'वर्मा': 'verma', 'वरमा': 'varma',
    'राव': 'rao', 'राव इलेक्ट्रिकल्स': 'rao electricals', 'राव इलेक्ट्रॉनिक्स': 'rao electronics',
    'कुमार': 'kumar', 'मेहता': 'mehta', 'किरण': 'kiran', 'रवि': 'ravi', 'अरुण': 'arun',
    'लक्ष्मी': 'lakshmi', 'मंजुनाथ': 'manjunath', 'गौड़ा': 'gowda',
    'ಮಹೇಶ್': 'mahesh', 'ಮಹೇಶ್ ಪಟೇಲ್': 'mahesh patel', 'ಪಟೇಲ್': 'patel', 'ಪಾಟೀಲ': 'patil',
    'ಶರ್ಮಾ': 'sharma', 'ಶರ್ಮಾ ಟ್ರೇಡರ್ಸ್': 'sharma traders', 'ವರ್ಮಾ': 'verma', 'ವರ್ಮಾ': 'varma',
    'ರವ': 'rao', 'ರಾವ್': 'rao', 'ಕುಮಾರ್': 'kumar', 'ಮೆಹತಾ': 'mehta', 'ಕಿರಣ': 'kiran', 'ರವಿ': 'ravi',
    'ಅರುನ್': 'arun', 'ಲಕ್ಷ್ಮಿ': 'lakshmi', 'ಮಂಜುನಾಥ': 'manjunath', 'ಗೌಡ': 'gowda',
  };

  if (map[base]) return map[base];
  let result = base;
  for (const [scriptName, latinName] of Object.entries(map)) {
    if (scriptName.includes(' ')) {
      result = result.split(scriptName).join(latinName);
    }
  }
  for (const [scriptName, latinName] of Object.entries(map)) {
    if (!scriptName.includes(' ')) {
      result = result.split(scriptName).join(latinName);
    }
  }
  return normalizeText(result);
}

export function matchingNameVariants(input) {
  const normalized = stripHonorifics(input);
  const transliterated = transliterateIndicName(normalized);
  return [...new Set([normalized, transliterated].filter(Boolean))];
}

export function extractCoreName(input) {
  const stripped = stripHonorifics(input);
  if (!stripped) return '';
  const coreTokens = stripped
    .split(' ')
    .filter((tok) => !GENERIC_BUSINESS_WORDS.has(tok));
  return coreTokens.join(' ').trim();
}

/**
 * Checks if a quote returned by the LLM is actually grounded in the transcript.
 * Uses Unicode-safe normalized substring matching (ignoring punctuation/case differences).
 */
const ENGLISH_NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50,
};

export function parseSpokenAmount(text) {
  if (typeof text !== 'string') return null;
  const normalized = normalizeText(text)
    .replace(/[०-९]/g, (char) => String('०१२३४५६७८९'.indexOf(char)))
    .replace(/[೦-೯]/g, (char) => String('೦೧೨೩೪೫೬೭೮೯'.indexOf(char)));

  const digitMatch = normalized.match(/\b(?:rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lakh|lakhs|million)?\b/i);
  if (digitMatch) {
    const base = Number(digitMatch[1]);
    return Number.isFinite(base) ? base * (digitMatch[2] ? 100000 : 1) : null;
  }

  const words = normalized.match(/[a-z]+/g) || [];
  let base = null;
  let thousands = false;
  let lakhs = false;

  for (const word of words) {
    if (ENGLISH_NUMBER_WORDS[word] !== undefined) base = ENGLISH_NUMBER_WORDS[word];
    if (word === 'thousand' || word === 'hazaar' || word === 'saavira') thousands = true;
    if (word === 'lakh' || word === 'lakhs') lakhs = true;
  }

  if (lakhs && base !== null) return base * 100000;
  if (thousands && base !== null) return base * 1000;
  return null;
}

export function checkEvidenceGrounded(quote, transcript) {
  if (quote === null || quote === undefined) return { grounded: true, reason: 'not_applicable' };
  if (typeof quote !== 'string' || !quote.trim()) {
    return { grounded: false, reason: 'empty_quote' };
  }
  const normQuote = normalizeText(quote);
  const normTranscript = normalizeText(transcript);
  if (!normQuote || !normTranscript) {
    return { grounded: false, reason: 'empty_normalized_text' };
  }
  if (normTranscript.includes(normQuote)) {
    return { grounded: true, reason: 'exact_substring' };
  }
  return { grounded: false, reason: 'not_found_in_transcript' };
}
