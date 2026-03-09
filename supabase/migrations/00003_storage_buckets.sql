-- 00003_storage_buckets.sql
-- PDF storage bucket with owner-only access via path-based isolation

-- Create the pdf-uploads bucket (private — public = false)
INSERT INTO storage.buckets (id, name, public)
VALUES ('pdf-uploads', 'pdf-uploads', false);

-- Owners can upload to their own folder: pdf-uploads/{userId}/...
CREATE POLICY "storage_insert_owner"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Owners can read from their own folder
CREATE POLICY "storage_select_owner"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Owners can delete from their own folder
CREATE POLICY "storage_delete_owner"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'pdf-uploads'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
    AND (SELECT public.current_user_role()) = 'owner'
  );

-- Unauthenticated users have NO access (no anon policy = deny)
-- Prescribers have NO access (current_user_role() = 'owner' check blocks them)
