-- =============================================================================
-- VoiceFollow AI — Database Schema (Supabase PostgreSQL)
-- Run this script in the Supabase SQL Editor for project: VoiceFollow-AI
--
-- Security posture:
--   - Automatic API grants disabled
--   - Row Level Security (RLS) ENABLED on all application tables
--   - All privileges REVOKED from anon and authenticated roles
--   - Explicit SELECT/INSERT/UPDATE/DELETE granted ONLY to service_role
--     (used exclusively by the backend via the new sb_secret_ key format)
-- =============================================================================

-- Ensure pgcrypto/gen_random_uuid is available
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Helper trigger function to maintain updated_at automatically
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Customers table (fictional demo directory with multilingual aliases)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) > 0),
  contact_person text,
  phone text,
  city text,
  aliases text[] NOT NULL DEFAULT '{}'::text[],
  outstanding_balance numeric(14, 2)
    CHECK (outstanding_balance IS NULL OR outstanding_balance >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Supports normalized customer lookup without assuming names are unique
DROP INDEX IF EXISTS public.idx_customers_name_lower;
CREATE INDEX idx_customers_name_lower
  ON public.customers (lower(btrim(name)));

CREATE INDEX IF NOT EXISTS idx_customers_active
  ON public.customers (is_active);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. Follow-ups table (stores ONLY user-confirmed reminders)
--
-- Note on status:
--   Stored status tracks lifecycle ONLY: pending | completed | cancelled.
--   "Overdue" is calculated dynamically at query time from the current
--   Asia/Kolkata (IST) calendar date to prevent stale statuses.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.follow_ups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers (id) ON DELETE SET NULL,
  spoken_customer_name text,
  match_status text NOT NULL DEFAULT 'missing'
    CHECK (match_status IN (
      'exact',
      'suggested',
      'ambiguous_resolved',
      'manual',
      'unmatched',
      'missing'
    )),
  call_result text
    CHECK (call_result IS NULL OR call_result IN (
      'promised_payment',
      'partial_payment',
      'callback_requested',
      'no_answer',
      'disputed',
      'paid_already',
      'other'
    )),
  -- Strictly separate money categories (all nullable — never guessed)
  promised_amount numeric(14, 2)
    CHECK (promised_amount IS NULL OR promised_amount > 0),
  outstanding_amount_mentioned numeric(14, 2)
    CHECK (outstanding_amount_mentioned IS NULL OR outstanding_amount_mentioned >= 0),
  paid_amount_mentioned numeric(14, 2)
    CHECK (paid_amount_mentioned IS NULL OR paid_amount_mentioned >= 0),
  agreement_summary text,
  -- Calendar DATE (not timestamptz) avoids UTC midnight shifting bugs in IST
  reference_date date NOT NULL,
  follow_up_date date,
  original_date_expression text,
  -- Audit trail preserving unmodified Whisper output and user edits
  original_transcript text NOT NULL CHECK (char_length(btrim(original_transcript)) > 0),
  edited_transcript text NOT NULL CHECK (char_length(btrim(edited_transcript)) > 0),
  detected_language text NOT NULL DEFAULT 'unknown'
    CHECK (detected_language IN ('en', 'hi', 'kn', 'mixed', 'unknown')),
  audio_source text NOT NULL
    CHECK (audio_source IN ('recorded', 'uploaded')),
  -- Consistent with application 60-second recording and upload duration limit
  audio_duration_seconds integer
    CHECK (audio_duration_seconds IS NULL OR (audio_duration_seconds >= 0 AND audio_duration_seconds <= 60)),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'cancelled')),
  was_human_corrected boolean NOT NULL DEFAULT false,
  ai_extraction_raw jsonb,
  evidence_quotes jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Primary dashboard query: chronological sort with undated follow-ups last
CREATE INDEX IF NOT EXISTS idx_follow_ups_date
  ON public.follow_ups (follow_up_date ASC NULLS LAST, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_follow_ups_customer_id
  ON public.follow_ups (customer_id);

CREATE INDEX IF NOT EXISTS idx_follow_ups_status
  ON public.follow_ups (status);

DROP TRIGGER IF EXISTS trg_follow_ups_updated_at ON public.follow_ups;
CREATE TRIGGER trg_follow_ups_updated_at
  BEFORE UPDATE ON public.follow_ups
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. Row Level Security & Explicit API Grants
-- -----------------------------------------------------------------------------
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follow_ups ENABLE ROW LEVEL SECURITY;

-- Explicitly revoke all access from anonymous and authenticated browser roles
REVOKE ALL ON TABLE public.customers FROM anon, authenticated;
REVOKE ALL ON TABLE public.follow_ups FROM anon, authenticated;

-- Explicit least-privilege grants ONLY for backend service_role
GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.follow_ups TO service_role;
