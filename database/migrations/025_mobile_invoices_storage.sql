-- 025: private Storage bucket for original True invoice PDFs. Run in the Supabase SQL Editor.
-- Only an active app Admin (users.role = 'admin', matched by the JWT e-mail) can read or write.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('mobile-invoices', 'mobile-invoices', false, 26214400, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = false, file_size_limit = 26214400, allowed_mime_types = ARRAY['application/pdf'];

CREATE OR REPLACE FUNCTION public.is_app_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE lower(email) = lower(auth.jwt() ->> 'email') AND role = 'admin' AND is_active
  );
$$;
REVOKE ALL ON FUNCTION public.is_app_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_app_admin() TO authenticated;

DROP POLICY IF EXISTS mobile_invoices_admin_read ON storage.objects;
CREATE POLICY mobile_invoices_admin_read ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'mobile-invoices' AND public.is_app_admin());

DROP POLICY IF EXISTS mobile_invoices_admin_insert ON storage.objects;
CREATE POLICY mobile_invoices_admin_insert ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'mobile-invoices' AND public.is_app_admin());
-- No update/delete policies: original invoice files are kept as evidence.
