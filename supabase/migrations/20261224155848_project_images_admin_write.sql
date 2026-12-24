-- project-images (portfolio images on myve.media): only MYVE may write.
--
-- The bucket is older than the portal. Its three write policies let in every
-- `authenticated` user, which was the same as "the admin" until the portal gave
-- each client a login in this same project. Since then any client could upload,
-- overwrite or delete the images shown on the public site.
--
-- Who writes here, checked 2026-12-24: /admin (ImageUpload.tsx) with the portal
-- admin's session, and the portal-mcp function with the service role, which
-- bypasses RLS. Neither loses anything.
--
-- The policies have different names in production (made by hand) and in
-- 20260305073841, so both sets are dropped: policies are OR-ed, one forgotten
-- name would keep the hole open. The public read policy is not touched.

drop policy if exists "Authenticated upload to project-images" on storage.objects;
drop policy if exists "Authenticated update project-images" on storage.objects;
drop policy if exists "Authenticated delete project-images" on storage.objects;

drop policy if exists "Authenticated users can upload project images" on storage.objects;
drop policy if exists "Authenticated users can update project images" on storage.objects;
drop policy if exists "Authenticated users can delete project images" on storage.objects;

create policy project_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'project-images' and public.portal_is_admin());

create policy project_images_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'project-images' and public.portal_is_admin())
  with check (bucket_id = 'project-images' and public.portal_is_admin());

create policy project_images_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'project-images' and public.portal_is_admin());
