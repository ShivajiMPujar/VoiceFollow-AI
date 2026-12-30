import Fuse from 'fuse.js';
import {
  extractCoreName,
  matchingNameVariants,
  normalizeText,
  stripHonorifics,
  transliterateIndicName,
} from '../utils/textNormalize.js';

const FUZZY_SUGGEST_THRESHOLD = 0.42;
const FUZZY_AMBIGUOUS_GAP = 0.15;

export function findExactCustomerNameInTranscript(transcript, customers = []) {
  if (typeof transcript !== 'string' || !transcript.trim() || !Array.isArray(customers)) {
    return null;
  }

  const normalizedTranscript = normalizeText(transcript);
  const transliteratedTranscript = transliterateIndicName(normalizedTranscript);
  const hits = [];

  for (const customer of customers) {
    const aliases = Array.isArray(customer.aliases) ? customer.aliases : [];

    const contactPerson = customer.contact_person?.trim();
    if (contactPerson) {
      const contactVariants = matchingNameVariants(contactPerson);
      if (contactVariants.some((variant) =>
        normalizedTranscript.includes(variant) || transliteratedTranscript.includes(variant)
      )) {
        hits.push({ customer, spokenName: contactPerson, kind: 'contact_person' });
        continue;
      }
    }

    const companyNames = [customer.name, ...aliases].filter(Boolean);
    for (const companyName of companyNames) {
      const companyVariants = matchingNameVariants(companyName);
      if (companyVariants.some((variant) =>
        normalizedTranscript.includes(variant) || transliteratedTranscript.includes(variant)
      )) {
        hits.push({ customer, spokenName: companyName, kind: 'company_or_alias' });
        break;
      }
    }
  }

  if (hits.length !== 1) return null;
  return hits[0];
}

function toPublicCandidate(customer, matchType, score = null, matchReason = null) {
  return {
    id: customer.id,
    name: customer.name,
    contact_person: customer.contact_person ?? null,
    phone: customer.phone ?? null,
    city: customer.city ?? null,
    outstanding_balance: customer.outstanding_balance ?? null,
    matchReason,
    matchType,
    score: score !== null ? Number(score.toFixed(4)) : null,
  };
}

/**
 * Matches a spoken customer name against active customer records with strict priority:
 *   1. missing    -> no customer name extracted
 *   2. exact      -> a unique normalized full-name or full-alias match (takes priority over fuzzy)
 *   3. ambiguous  -> shared surname / incomplete name matching >= 2 customers, OR close fuzzy scores
 *                    (NEVER auto-assigns a customer!)
 *   4. suggested  -> single fuzzy match (clearly flagged as unverified suggestion)
 *   5. unmatched  -> no plausible match
 */
export function matchCustomer(spokenName, customers = []) {
  if (!spokenName || typeof spokenName !== 'string' || !spokenName.trim()) {
    return {
      status: 'missing',
      spokenName: null,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: [],
      message: 'No customer name was detected. Please select a customer manually.',
    };
  }

  const cleanSpoken = spokenName.trim();
  const normSpoken = stripHonorifics(cleanSpoken);
  const coreSpoken = extractCoreName(cleanSpoken);

  if (!normSpoken || customers.length === 0) {
    return {
      status: 'unmatched',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: [],
      message: `No matching customer found for "${cleanSpoken}".`,
    };
  }

  // Enrich customer list once with Unicode-safe normalized fields
  const spokenVariants = new Set([
    ...matchingNameVariants(cleanSpoken),
    stripHonorifics(cleanSpoken),
    normalizeText(cleanSpoken),
  ].filter(Boolean));

  const enriched = customers.map((customer) => {
    const aliases = Array.isArray(customer.aliases) ? customer.aliases : [];
    const normName = stripHonorifics(customer.name);
    const normAliases = aliases.map((a) => stripHonorifics(a)).filter(Boolean);
    const coreName = extractCoreName(customer.name);
    return {
      customer,
      name: customer.name,
      normName,
      aliases,
      normAliases,
      coreName,
      contact_person: customer.contact_person || '',
      normContactPerson: stripHonorifics(customer.contact_person || ''),
      normContactPerson: stripHonorifics(customer.contact_person || ''),
      contactVariants: new Set([
        ...matchingNameVariants(customer.contact_person || ''),
        stripHonorifics(customer.contact_person || ''),
      ].filter(Boolean)),
      city: customer.city || '',
    };
  });

  // ---------------------------------------------------------------------------
  // Priority 1: UNIQUE normalized full-name or cross-script contact-person match
  // ---------------------------------------------------------------------------
  const contactMatches = enriched.filter((item) =>
    [...spokenVariants].some((spokenVariant) => item.contactVariants.has(spokenVariant))
  );

  if (contactMatches.length === 1) {
    const match = contactMatches[0];
    return {
      status: 'exact',
      spokenName: cleanSpoken,
      requiresSelection: false,
      requiresConfirmation: false,
      selectedCandidate: toPublicCandidate(match.customer, 'contact_person_exact', 0, `Matched registered contact person ${match.contact_person}`),
      candidates: [toPublicCandidate(match.customer, 'contact_person_exact', 0, `Matched registered contact person ${match.contact_person}`)],
      message: `Exact contact-person match: ${match.contact_person} (${match.customer.name}).`,
    };
  }

  if (contactMatches.length > 1) {
    return {
      status: 'ambiguous',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: contactMatches.map((m) =>
        toPublicCandidate(m.customer, 'contact_person_exact_conflict', 0)
      ),
      message: `Multiple customers have contact-person name "${cleanSpoken}". Please select the correct customer.`,
    };
  }

  // ---------------------------------------------------------------------------
  // Priority 2: UNIQUE normalized FULL-NAME or FULL-ALIAS exact match
  // ---------------------------------------------------------------------------
  const exactMatches = enriched.filter(
    (item) =>
      item.normName === normSpoken ||
      item.normAliases.includes(normSpoken)
  );

  if (exactMatches.length === 1) {
    return {
      status: 'exact',
      spokenName: cleanSpoken,
      requiresSelection: false,
      requiresConfirmation: false,
      selectedCandidate: toPublicCandidate(exactMatches[0].customer, 'exact', 0),
      candidates: [toPublicCandidate(exactMatches[0].customer, 'exact', 0)],
      message: `Exact match found: ${exactMatches[0].customer.name}.`,
    };
  }

  if (exactMatches.length > 1) {
    return {
      status: 'ambiguous',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: exactMatches.map((m) => toPublicCandidate(m.customer, 'exact_conflict', 0)),
      message: `Multiple customers matched "${cleanSpoken}". Please select the correct customer.`,
    };
  }

  // ---------------------------------------------------------------------------
  // Priority 2: Shared surname / incomplete prefix match across >= 2 customers
  // Example: "Sharma" -> Sharma Traders & Sharma Hardware
  //          "Sri Lakshmi" -> Sri Lakshmi Stores & Sri Lakshmi Agencies
  //          "Patel" -> Patel Enterprises & Patel Building Materials
  // ---------------------------------------------------------------------------
  const spokenCoreTokens = (coreSpoken || normSpoken).split(' ').filter(Boolean);
  const partialMatches = enriched.filter((item) => {
    const core = item.coreName || item.normName;
    if (!core) return false;
    // Direct core equality (e.g. "sharma" == "sharma")
    if (coreSpoken && core === coreSpoken) return true;
    // Prefix match on normalized full name (e.g. "sri lakshmi" starts both Sri Lakshmi customers)
    if (item.normName.startsWith(`${normSpoken} `) || core.startsWith(`${coreSpoken} `)) {
      return true;
    }
    // Single-token shared surname check inside core tokens (e.g. "patel", "rao", "sharma")
    if (spokenCoreTokens.length === 1 && spokenCoreTokens[0].length >= 3) {
      const coreTokens = core.split(' ');
      if (coreTokens.includes(spokenCoreTokens[0])) return true;
    }
    return false;
  });

  if (partialMatches.length >= 2) {
    return {
      status: 'ambiguous',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: partialMatches.map((m) =>
        toPublicCandidate(m.customer, 'partial_ambiguous', 0.1)
      ),
      message: `"${cleanSpoken}" matches ${partialMatches.length} customers. Please select the correct one.`,
    };
  }

  // ---------------------------------------------------------------------------
  // Priority 3: Fuzzy matching via Fuse.js (suggestions or fuzzy ambiguity)
  // ---------------------------------------------------------------------------
  const fuse = new Fuse(enriched, {
    keys: [
      { name: 'normName', weight: 0.55 },
      { name: 'normAliases', weight: 0.3 },
      { name: 'normContactPerson', weight: 0.15 },
      { name: 'contact_person', weight: 0.1 },
      { name: 'coreName', weight: 0.05 },
    ],
    includeScore: true,
    threshold: 0.45,
    ignoreLocation: true,
  });

  const fuseResults = fuse
    .search(normSpoken || normalizeText(cleanSpoken))
    .filter((r) => typeof r.score === 'number' && r.score <= FUZZY_SUGGEST_THRESHOLD)
    .slice(0, 5);

  if (fuseResults.length === 0) {
    // If exactly 1 partial match existed (e.g. "Cauvery"), offer as UNVERIFIED suggestion
    if (partialMatches.length === 1) {
      const candidate = toPublicCandidate(partialMatches[0].customer, 'partial_suggestion', 0.25);
      return {
        status: 'suggested',
        spokenName: cleanSpoken,
        requiresSelection: false,
        requiresConfirmation: true,
        selectedCandidate: candidate,
        candidates: [candidate],
        message: `Possible match (not verified): ${candidate.name}. Please confirm.`,
      };
    }

    return {
      status: 'unmatched',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: [],
      message: `No close customer match found for "${cleanSpoken}". Please select manually or keep unmatched.`,
    };
  }

  // Ambiguous if >= 2 fuzzy matches are close together in score
  if (
    fuseResults.length >= 2 &&
    fuseResults[1].score - fuseResults[0].score < FUZZY_AMBIGUOUS_GAP
  ) {
    return {
      status: 'ambiguous',
      spokenName: cleanSpoken,
      requiresSelection: true,
      requiresConfirmation: true,
      selectedCandidate: null,
      candidates: fuseResults.map((r) =>
        toPublicCandidate(r.item.customer, 'fuzzy_ambiguous', r.score)
      ),
      message: `Multiple similar customers match "${cleanSpoken}". Please choose the right customer.`,
    };
  }

  // Single clear fuzzy winner -> clearly presented as SUGGESTION, not verified identity
  const best = fuseResults[0];
  const suggested = toPublicCandidate(best.item.customer, 'fuzzy_suggestion', best.score);
  const alternates = fuseResults
    .slice(1)
    .map((r) => toPublicCandidate(r.item.customer, 'fuzzy_alternate', r.score));

  return {
    status: 'suggested',
    spokenName: cleanSpoken,
    requiresSelection: false,
    requiresConfirmation: true,
    selectedCandidate: suggested,
    candidates: [suggested, ...alternates],
    message: `Suggested match (please verify): ${suggested.name}.`,
  };
}
