DROP INDEX IF EXISTS public.idx_customers_name_lower;

CREATE INDEX idx_customers_name_lower
  ON public.customers (lower(btrim(name)));
