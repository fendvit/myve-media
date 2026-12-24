-- projects, partner_logos, testimonials (content of myve.media): only MYVE may write.
--
-- Same cause as project_images_admin_write: these tables are older than the
-- portal and their write policies are `true` for every `authenticated` user.
-- That is every portal client, and anyone who signs up. The project page renders
-- detailed_description as HTML, so a write here could put code on the site.
--
-- Who writes here, checked 2026-12-24: /admin with the portal admin's session,
-- and the portal-mcp function with the service role, which bypasses RLS.
-- The read policies are not touched.

drop policy if exists "Authenticated users can insert projects" on public.projects;
drop policy if exists "Authenticated users can update projects" on public.projects;
drop policy if exists "Authenticated users can delete projects" on public.projects;

create policy projects_admin_insert on public.projects
  for insert to authenticated
  with check (public.portal_is_admin());

create policy projects_admin_update on public.projects
  for update to authenticated
  using (public.portal_is_admin())
  with check (public.portal_is_admin());

create policy projects_admin_delete on public.projects
  for delete to authenticated
  using (public.portal_is_admin());

drop policy if exists "Authenticated users can insert partner logos" on public.partner_logos;
drop policy if exists "Authenticated users can update partner logos" on public.partner_logos;
drop policy if exists "Authenticated users can delete partner logos" on public.partner_logos;

create policy partner_logos_admin_insert on public.partner_logos
  for insert to authenticated
  with check (public.portal_is_admin());

create policy partner_logos_admin_update on public.partner_logos
  for update to authenticated
  using (public.portal_is_admin())
  with check (public.portal_is_admin());

create policy partner_logos_admin_delete on public.partner_logos
  for delete to authenticated
  using (public.portal_is_admin());

drop policy if exists "Authenticated users can insert testimonials" on public.testimonials;
drop policy if exists "Authenticated users can update testimonials" on public.testimonials;
drop policy if exists "Authenticated users can delete testimonials" on public.testimonials;

create policy testimonials_admin_insert on public.testimonials
  for insert to authenticated
  with check (public.portal_is_admin());

create policy testimonials_admin_update on public.testimonials
  for update to authenticated
  using (public.portal_is_admin())
  with check (public.portal_is_admin());

create policy testimonials_admin_delete on public.testimonials
  for delete to authenticated
  using (public.portal_is_admin());
