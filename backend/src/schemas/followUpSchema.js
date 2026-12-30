import { z } from 'zod';
import { CALL_RESULTS, DETECTED_LANGUAGES } from './extractionSchema.js';
import { isValidDateString } from '../utils/dateHelpers.js';

export const MATCH_STATUSES = [
  'exact',
  'suggested',
  'ambiguous_resolved',
  'manual',
  'unmatched',
  'missing',
];

export const FOLLOW_UP_STATUSES = ['pending', 'completed', 'cancelled'];
export const AUDIO_SOURCES = ['recorded', 'uploaded'];

const nullableString = z
  .string()
  .trim()
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const nullableDate = z
  .string()
  .trim()
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || isValidDateString(v), {
    message: 'Date must be a valid YYYY-MM-DD calendar date.',
  });

const nullableUuid = z
  .string()
  .trim()
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null)
  .refine((v) => v === null || z.string().uuid().safeParse(v).success, {
    message: 'Customer ID must be a valid UUID.',
  });

export const AnalyzeTranscriptSchema = z.object({
  transcript: z.string().trim().min(1, 'Transcript cannot be empty.').max(5000),
  originalTranscript: z.string().trim().max(5000).optional(),
  referenceDate: nullableDate,
});

export const CreateFollowUpSchema = z.object({
  customer_id: nullableUuid,
  spoken_customer_name: nullableString,
  match_status: z.enum(MATCH_STATUSES).default('manual'),
  call_result: z.enum(CALL_RESULTS).nullable().optional().default(null),
  promised_amount: z.number().positive('Promised amount must be greater than 0.').finite().nullable().optional().default(null),
  outstanding_amount_mentioned: z.number().nonnegative().finite().nullable().optional().default(null),
  paid_amount_mentioned: z.number().nonnegative().finite().nullable().optional().default(null),
  agreement_summary: nullableString,
  reference_date: z
    .string()
    .trim()
    .refine(isValidDateString, { message: 'reference_date must be a valid YYYY-MM-DD date.' }),
  follow_up_date: nullableDate,
  original_date_expression: nullableString,
  original_transcript: z.string().trim().min(1, 'Original transcript is required.').max(5000),
  edited_transcript: z.string().trim().min(1, 'Edited transcript is required.').max(5000),
  detected_language: z.enum(DETECTED_LANGUAGES).default('unknown'),
  audio_source: z.enum(AUDIO_SOURCES),
  audio_duration_seconds: z
    .number()
    .int()
    .min(0)
    .max(60, 'Audio duration cannot exceed 60 seconds.')
    .nullable()
    .optional()
    .default(null),
  status: z.enum(FOLLOW_UP_STATUSES).default('pending'),
  was_human_corrected: z.boolean().optional().default(false),
  ai_extraction_raw: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  evidence_quotes: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  notes: nullableString,
});

export const UpdateFollowUpSchema = z
  .object({
    customer_id: nullableUuid.optional(),
    match_status: z.enum(MATCH_STATUSES).optional(),
    call_result: z.enum(CALL_RESULTS).nullable().optional(),
    promised_amount: z.number().positive().finite().nullable().optional(),
    outstanding_amount_mentioned: z.number().nonnegative().finite().nullable().optional(),
    paid_amount_mentioned: z.number().nonnegative().finite().nullable().optional(),
    agreement_summary: nullableString.optional(),
    follow_up_date: nullableDate.optional(),
    original_date_expression: nullableString.optional(),
    edited_transcript: z.string().trim().min(1).max(5000).optional(),
    status: z.enum(FOLLOW_UP_STATUSES).optional(),
    notes: nullableString.optional(),
    was_human_corrected: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update.',
  });

export const UuidParamSchema = z.string().uuid('Invalid record ID.');
