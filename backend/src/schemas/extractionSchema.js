import { z } from 'zod';

export const CALL_RESULTS = [
  'promised_payment',
  'partial_payment',
  'callback_requested',
  'no_answer',
  'disputed',
  'paid_already',
  'other',
];

export const DETECTED_LANGUAGES = ['en', 'hi', 'kn', 'mixed', 'unknown'];

const nullableText = z
  .string()
  .trim()
  .transform((val) => (val.length === 0 ? null : val))
  .nullable()
  .optional()
  .transform((val) => val ?? null);

export const EvidenceSchema = z
  .object({
    customer_name: nullableText,
    call_result: nullableText,
    promised_amount: nullableText,
    outstanding_amount_mentioned: nullableText,
    paid_amount_mentioned: nullableText,
    date_expression: nullableText,
  })
  .strict();

/**
 * Zod v4 structural schema for AI extraction output.
 * IMPORTANT: Zod validates SHAPE and TYPES ONLY — it does NOT prove factual accuracy.
 * Factual safety additionally requires evidence-quote grounding checks, deterministic
 * customer/date matching, and mandatory human review before saving.
 */
export const ExtractionSchema = z
  .object({
    customer_name: nullableText,
    call_result: z.enum(CALL_RESULTS).nullable().default(null),
    promised_amount: z.number().positive().finite().nullable().default(null),
    outstanding_amount_mentioned: z
      .number()
      .nonnegative()
      .finite()
      .nullable()
      .default(null),
    paid_amount_mentioned: z
      .number()
      .nonnegative()
      .finite()
      .nullable()
      .default(null),
    date_expression: nullableText,
    agreement_summary: nullableText,
    detected_language: z.enum(DETECTED_LANGUAGES).default('unknown'),
    notes: nullableText,
    evidence: EvidenceSchema.default({
      customer_name: null,
      call_result: null,
      promised_amount: null,
      outstanding_amount_mentioned: null,
      paid_amount_mentioned: null,
      date_expression: null,
    }),
  })
  .strict();
