import { z } from 'zod';
import { env } from '../config/env.js';
import { getSupabaseClient } from '../config/supabase.js';
import { AnalyzeTranscriptSchema } from '../schemas/followUpSchema.js';
import { transcribeAudio } from '../services/transcriptionService.js';
import { extractFollowUpDetails } from '../services/extractionService.js';
import { findExactCustomerNameInTranscript, matchCustomer } from '../services/customerMatchService.js';
import { resolveRelativeDate } from '../services/dateResolutionService.js';
import { getTodayDateString } from '../utils/dateHelpers.js';

export async function transcribeVoiceNote(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: {
          code: 'MISSING_AUDIO_FILE',
          message: 'Please record or upload an audio file under the "audio" field.',
        },
      });
    }

    const source = req.body?.source === 'uploaded' ? 'uploaded' : 'recorded';
    const language = ['auto', 'en-IN', 'hi-IN', 'kn-IN'].includes(req.body?.language)
      ? req.body.language
      : 'auto';

    const result = await transcribeAudio({
      buffer: req.file.buffer,
      filename: req.file.originalname || 'voice-note.webm',
      mimeType: req.file.mimetype || 'audio/webm',
      source,
      language,
      liveTranscript: typeof req.body?.liveTranscript === 'string' ? req.body.liveTranscript : '',
      previewMode: req.body?.preview === 'true',
      reportedDurationSeconds: Number.isFinite(Number(req.body?.reportedDurationSeconds))
        ? Number(req.body.reportedDurationSeconds)
        : null,
    });

    res.status(200).json({
      ...result,
      referenceDateDefault: getTodayDateString(env.APP_TIMEZONE),
    });
  } catch (err) {
    next(err);
  }
}

export async function analyzeVoiceNoteTranscript(req, res, next) {
  try {
    const parsed = AnalyzeTranscriptSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please provide a valid transcript (and optional YYYY-MM-DD reference date).',
          details: z.flattenError(parsed.error).fieldErrors,
        },
      });
    }

    const { transcript, originalTranscript, referenceDate } = parsed.data;
    const effectiveReferenceDate = referenceDate || getTodayDateString(env.APP_TIMEZONE);

    // Fetch active customers from real Supabase database
    const supabase = getSupabaseClient();
    const { data: customers, error: dbError } = await supabase
      .from('customers')
      .select('*')
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (dbError) throw dbError;

    // 1. Real Groq LLM structured extraction + Zod v4 validation + evidence grounding
    const extractionResult = await extractFollowUpDetails(transcript);

    // 2. Deterministic customer matching (exact -> ambiguous -> suggested -> unmatched)
    let extractedCustomerName = extractionResult.extraction.customer_name;
    if (!extractedCustomerName) {
      const exactTranscriptMatch = findExactCustomerNameInTranscript(transcript, customers || []);
      if (exactTranscriptMatch) {
        extractedCustomerName = exactTranscriptMatch.spokenName;
        extractionResult.extraction.customer_name = exactTranscriptMatch.spokenName;
      }
    }

    const customerMatch = matchCustomer(
      extractedCustomerName,
      customers || []
    );

    // 3. Deterministic relative date resolution anchored to effectiveReferenceDate (IST)
    const dateResolution = resolveRelativeDate(
      extractionResult.extraction.date_expression,
      {
        referenceDate: effectiveReferenceDate,
        transcriptContext: transcript,
        timeZone: env.APP_TIMEZONE,
      }
    );

    const warnings = [...extractionResult.warnings];
    if (customerMatch.status === 'ambiguous') {
      warnings.push(customerMatch.message);
    } else if (customerMatch.status === 'suggested') {
      warnings.push(customerMatch.message);
    } else if (customerMatch.status === 'unmatched') {
      warnings.push(customerMatch.message);
    }

    if (dateResolution.warning) {
      warnings.push(dateResolution.warning);
    }

    // IMPORTANT: Nothing is saved to PostgreSQL here.
    // Returns draft for mandatory human review & explicit confirmation.
    res.status(200).json({
      transcript,
      originalTranscript: originalTranscript || transcript,
      referenceDate: effectiveReferenceDate,
      extraction: extractionResult.extraction,
      evidenceVerification: extractionResult.evidenceVerification,
      customerMatch,
      dateResolution,
      warnings,
      modelUsed: extractionResult.modelUsed,
    });
  } catch (err) {
    next(err);
  }
}
