-- =============================================================================
-- VoiceFollow AI — Idempotent Customer Seed Data (14 Fictional Customers)
-- Run AFTER supabase/schema.sql in the Supabase SQL Editor.
--
-- Notes:
--   - All names, contacts, balances, and +91 00000 XXXXX phone numbers are
--     strictly fictional placeholders.
--   - Safe to run multiple times (skips names already seeded).
--   - Intentionally inserts NO fabricated follow_ups records so that saved
--     follow-ups come strictly from real reviewed voice notes.
-- =============================================================================

WITH seed(name, contact_person, phone, city, aliases, outstanding_balance, is_active) AS (
  VALUES
  -- Cluster A: Sharma (similar names to test ambiguity detection)
  (
    'Sharma Traders',
    'Rajesh Sharma',
    '+91 00000 11001',
    'Bengaluru',
    ARRAY['Sharma Traders Bengaluru', 'शर्मा ट्रेडर्स', 'ಶರ್ಮಾ ಟ್ರೇಡರ್ಸ್'],
    85000.00,
    true
  ),
  (
    'Sharma Hardware',
    'Suresh Sharma',
    '+91 00000 11002',
    'Mysuru',
    ARRAY['Sharma Hardware Mysuru', 'शर्मा हार्डवेयर', 'ಶರ್ಮಾ ಹಾರ್ಡ್‌ವೇರ್'],
    42500.00,
    true
  ),

  -- Cluster B: Patel (similar names to test ambiguity detection)
  (
    'Patel Enterprises',
    'Mahesh Patel',
    '+91 00000 22001',
    'Ahmedabad',
    ARRAY['Patel Enterprises Ahmedabad', 'पटेल एंटरप्राइजेज', 'ಪಟೇಲ್ ಎಂಟರ್‌ಪ್ರೈಸಸ್'],
    120000.00,
    true
  ),
  (
    'Patel Building Materials',
    'Ramesh Patel',
    '+91 00000 22002',
    'Hubballi',
    ARRAY['Patel Building', 'Patel Materials', 'पटेल बिल्डिंग मैटेरियल्स', 'ಪಟೇಲ್ ಬಿಲ್ಡಿಂಗ್ ಮೆಟೀರಿಯಲ್ಸ್'],
    64000.00,
    true
  ),

  -- Cluster C: Rao (similar names to test ambiguity detection)
  (
    'Rao Electricals',
    'Venkatesh Rao',
    '+91 00000 33001',
    'Bengaluru',
    ARRAY['Rao Electrical', 'राव इलेक्ट्रिकल्स', 'ರಾವ್ ಎಲೆಕ್ಟ್ರಿಕಲ್ಸ್'],
    55000.00,
    true
  ),
  (
    'Rao Electronics',
    'Srinivas Rao',
    '+91 00000 33002',
    'Mangaluru',
    ARRAY['Rao Electronic', 'राव इलेक्ट्रॉनिक्स', 'ರಾವ್ ಎಲೆಕ್ಟ್ರಾನಿಕ್ಸ್'],
    38000.00,
    true
  ),

  -- Cluster D: Sri Lakshmi (similar prefix to test ambiguity detection)
  (
    'Sri Lakshmi Stores',
    'Lakshmi Narayanan',
    '+91 00000 44001',
    'Tumakuru',
    ARRAY['Shree Lakshmi Stores', 'श्री लक्ष्मी स्टोर्स', 'ಶ್ರೀ ಲಕ್ಷ್ಮಿ ಸ್ಟೋರ್ಸ್'],
    29000.00,
    true
  ),
  (
    'Sri Lakshmi Agencies',
    'Karthik Shetty',
    '+91 00000 44002',
    'Bengaluru',
    ARRAY['Shree Lakshmi Agencies', 'श्री लक्ष्मी एजेंसीज', 'ಶ್ರೀ ಲಕ್ಷ್ಮಿ ಏಜೆನ್ಸೀಸ್'],
    76000.00,
    true
  ),

  -- Cluster E: Verma / Varma (phonetically similar surnames)
  (
    'Verma Medicals',
    'Anil Verma',
    '+91 00000 55001',
    'Pune',
    ARRAY['Verma Medical', 'वर्मा मेडिकल्स', 'ವರ್ಮಾ ಮೆಡಿಕಲ್ಸ್'],
    31500.00,
    true
  ),
  (
    'Varma Distributors',
    'Deepak Varma',
    '+91 00000 55002',
    'Hyderabad',
    ARRAY['Varma Distributor', 'वर्मा डिस्ट्रीब्यूटर्स', 'ವರ್ಮಾ ಡಿಸ್ಟ್ರಿಬ್ಯೂಟರ್ಸ್'],
    95000.00,
    true
  ),

  -- Unique Customers
  (
    'Mehta Textiles',
    'Kiran Mehta',
    '+91 00000 66001',
    'Surat',
    ARRAY['Mehta Textile', 'मेहता टेक्सटाइल्स', 'ಮೆಹ್ತಾ ಟೆಕ್ಸ್‌ಟೈಲ್ಸ್'],
    110000.00,
    true
  ),
  (
    'Kumar Auto Parts',
    'Ravi Kumar',
    '+91 00000 77001',
    'Chennai',
    ARRAY['Kumar Auto', 'कुमार ऑटो पार्ट्स', 'ಕುಮಾರ್ ಆಟೋ ಪಾರ್ಟ್ಸ್'],
    47000.00,
    true
  ),
  (
    'Greenline Logistics',
    'Arun Nair',
    '+91 00000 88001',
    'Kochi',
    ARRAY['Green Line Logistics', 'ग्रीनलाइन लॉजिस्टिक्स', 'ಗ್ರೀನ್‌ಲೈನ್ ಲಾಜಿಸ್ಟಿಕ್ಸ್'],
    68000.00,
    true
  ),
  (
    'Cauvery Agro Tech',
    'Manjunath Gowda',
    '+91 00000 99001',
    'Mandya',
    ARRAY['Kaveri Agro Tech', 'कावेरी एग्रो टेक', 'ಕಾವೇರಿ ಅಗ್ರೋ ಟೆಕ್'],
    52000.00,
    true
  )
)
INSERT INTO public.customers (
  name,
  contact_person,
  phone,
  city,
  aliases,
  outstanding_balance,
  is_active
)
SELECT
  seed.name,
  seed.contact_person,
  seed.phone,
  seed.city,
  seed.aliases,
  seed.outstanding_balance,
  seed.is_active
FROM seed
WHERE NOT EXISTS (
  SELECT 1
  FROM public.customers existing
  WHERE lower(btrim(existing.name)) = lower(btrim(seed.name))
);
