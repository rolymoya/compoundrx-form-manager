-- 00004_pharmacy_columns.sql
-- Add pharmacy info columns for prescriber registration

ALTER TABLE public.profiles
  ADD COLUMN pharmacy_name TEXT,
  ADD COLUMN pharmacy_address TEXT;

-- Index for role-based queries (middleware, RLS lookups)
CREATE INDEX idx_profiles_role ON public.profiles(role);
