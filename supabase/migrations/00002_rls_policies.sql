-- 00002_rls_policies.sql
-- Row-Level Security policies for all tables
-- Uses current_user_role() SECURITY DEFINER function that queries profiles table
-- (NOT raw_user_meta_data which users can self-modify)

-- Helper function: get the authenticated user's role from profiles table
-- SECURITY DEFINER so it runs as postgres and bypasses profiles RLS
-- Wrapped in (SELECT ...) in policies to use PostgreSQL initPlan caching
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE plpgsql
STABLE
SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role public.user_role;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE id = auth.uid();
  RETURN v_role;
END;
$$;

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_extractions ENABLE ROW LEVEL SECURITY;

-- ==============================
-- profiles policies
-- ==============================

-- Everyone can read their own profile
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = id);

-- Owners can read all profiles (for prescriber management dashboard)
CREATE POLICY "profiles_select_owner"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner');

-- Users can update their own profile (non-role fields)
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- ==============================
-- forms policies
-- ==============================

-- Owners can do full CRUD on their own forms
CREATE POLICY "forms_select_owner"
  ON public.forms
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_insert_owner"
  ON public.forms
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_update_owner"
  ON public.forms
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

CREATE POLICY "forms_delete_owner"
  ON public.forms
  FOR DELETE
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'owner' AND (SELECT auth.uid()) = owner_id);

-- Prescribers can only SELECT active (published) forms — no drafts, no archived
CREATE POLICY "forms_select_prescriber"
  ON public.forms
  FOR SELECT
  TO authenticated
  USING ((SELECT public.current_user_role()) = 'prescriber' AND status = 'active');

-- ==============================
-- pdf_extractions policies
-- ==============================

-- Owners can SELECT extractions for their own forms
CREATE POLICY "pdf_extractions_select_owner"
  ON public.pdf_extractions
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Owners can INSERT extractions for their own forms
CREATE POLICY "pdf_extractions_insert_owner"
  ON public.pdf_extractions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Owners can UPDATE extractions for their own forms
CREATE POLICY "pdf_extractions_update_owner"
  ON public.pdf_extractions
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.current_user_role()) = 'owner'
    AND form_id IN (
      SELECT id FROM public.forms WHERE owner_id = (SELECT auth.uid())
    )
  );

-- Prescribers have NO access to pdf_extractions (intentional — no policy = deny)
