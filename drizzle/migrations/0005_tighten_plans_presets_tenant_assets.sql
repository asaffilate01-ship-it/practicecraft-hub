DROP POLICY IF EXISTS "Plans readable by authenticated" ON public.subscription_plans;
CREATE POLICY "Active plans readable by authenticated" ON public.subscription_plans
  FOR SELECT TO authenticated USING (is_active = true);

DROP POLICY IF EXISTS "Authenticated users can view presets" ON public.permission_presets;
CREATE POLICY "Practice admins can view presets" ON public.permission_presets
  FOR SELECT TO authenticated USING (
    public.has_role(auth.uid(), 'firm_owner') OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager')
  );

DROP POLICY IF EXISTS "Authenticated users can upload tenant assets" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can update tenant assets" ON storage.objects;
CREATE POLICY "Practice admins can upload own tenant assets" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'tenant-assets'
    AND (storage.foldername(name))[1] = public.get_user_tenant_id(auth.uid())::text
    AND (public.has_role(auth.uid(), 'firm_owner') OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'))
  );
CREATE POLICY "Practice admins can update own tenant assets" ON storage.objects
  FOR UPDATE TO authenticated USING (
    bucket_id = 'tenant-assets'
    AND (storage.foldername(name))[1] = public.get_user_tenant_id(auth.uid())::text
    AND (public.has_role(auth.uid(), 'firm_owner') OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'manager'))
  ) WITH CHECK (
    bucket_id = 'tenant-assets'
    AND (storage.foldername(name))[1] = public.get_user_tenant_id(auth.uid())::text
  );