-- 00001_initial_schema.sql
-- Creates profiles, forms, pdf_extractions tables with enums and triggers
-- NO submissions table (pass-through architecture)

-- Role enum for type safety
CREATE TYPE user_role AS ENUM ('owner', 'prescriber');
CREATE TYPE form_status AS ENUM ('draft', 'active', 'archived');
CREATE TYPE form_source AS ENUM ('manual', 'pdf');
CREATE TYPE extraction_status AS ENUM ('pending', 'processing', 'completed', 'failed');

-- profiles: extends auth.users, one row per user
CREATE TABLE public.profiles (
  id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role         user_role NOT NULL,
  full_name    TEXT,
  email        TEXT,
  npi_number   TEXT,        -- prescribers only
  dea_number   TEXT,        -- prescribers only
  phone        TEXT,
  is_active    BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- forms: owner-created form definitions
CREATE TABLE public.forms (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  description      TEXT,
  status           form_status NOT NULL DEFAULT 'draft',
  source           form_source NOT NULL DEFAULT 'manual',
  pdf_storage_path TEXT,
  schema           JSONB NOT NULL DEFAULT '{"fields": []}',
  version          INTEGER NOT NULL DEFAULT 1,
  published_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- pdf_extractions: tracks Claude PDF extraction jobs
CREATE TABLE public.pdf_extractions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id          UUID NOT NULL REFERENCES public.forms(id) ON DELETE CASCADE,
  storage_path     TEXT NOT NULL,
  status           extraction_status NOT NULL DEFAULT 'pending',
  extracted_schema JSONB,      -- raw Claude output, pre-owner-review
  error_message    TEXT,
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for common RLS-driven queries
CREATE INDEX idx_forms_owner_id ON public.forms(owner_id);
CREATE INDEX idx_forms_status ON public.forms(status);
CREATE INDEX idx_pdf_extractions_form_id ON public.pdf_extractions(form_id);

-- Auto-update updated_at columns
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER forms_updated_at
  BEFORE UPDATE ON public.forms
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- handle_new_user: creates a profiles row on auth.users INSERT
-- Role comes from raw_user_meta_data set at invite time
-- COALESCE handles null role safely (defaults to 'prescriber')
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, role, full_name, email)
  VALUES (
    NEW.id,
    COALESCE((NEW.raw_user_meta_data ->> 'role')::public.user_role, 'prescriber'),
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.email
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
