-- RLS check for the content tables of myve.media (projects, partner_logos,
-- testimonials), run against the real database WITHOUT changing it: everything
-- (the migration included, when it is not applied yet) runs inside one DO block
-- that ends by raising its own report, so Postgres rolls it all back. It only
-- touches its own hidden probe rows, never a real one.
-- Fill the {{...}} placeholders as in project_images_rls.template.sql. Every line
-- after BEFORE must say OK.
do $check$
declare
  r text := '';
  n bigint;
  who record;
  t record;
  phase text;
  target uuid;
  probe text := 'rls-probe-' || gen_random_uuid();
  client_user uuid := '{{CLIENT_USER}}';
  admin_user  uuid := '{{ADMIN_USER}}';
  no_profile  uuid := '{{NO_PROFILE_USER}}';
begin
  foreach phase in array array['BEFORE', 'AFTER'] loop
    if phase = 'AFTER' then
      {{MIGRATION}}
    end if;
    r := r || phase || E'\n';

    for t in
      select * from (values (1, 'projects', 'title', 'title, visible', '%L, false'),
                            (2, 'partner_logos', 'name', 'name, logo_url, visible', '%L, '''', false'),
                            (3, 'testimonials', 'author_name', 'author_name, content, visible', '%L, '''', false'))
        v(ord, tab, label, cols, vals) order by ord
    loop
      for who in
        select * from (values (1, 'client', client_user, false), (2, 'login without profile', no_profile, false),
                              (3, 'admin', admin_user, true)) v(ord, label, uid, allowed) order by ord
      loop
        execute format('insert into public.%I (%s) values (' || t.vals || ') returning id', t.tab, t.cols, probe) into target;

        perform set_config('request.jwt.claims', json_build_object('sub', who.uid, 'role', 'authenticated')::text, true);
        set local role authenticated;

        begin
          execute format('insert into public.%I (%s) values (' || t.vals || ')', t.tab, t.cols, probe);
          n := 1;
        exception when insufficient_privilege then n := 0;
        end;
        r := r || format(E'%s %s, %s: insert %s', case when (n = 1) = who.allowed then 'OK  ' else 'HOLE' end,
          t.tab, who.label, case n when 1 then 'allowed' else 'refused' end);

        execute format('update public.%I set %I = %L where id = %L', t.tab, t.label, probe || '-x', target);
        get diagnostics n = row_count;
        r := r || format(E' | %s update %s', case when (n = 1) = who.allowed then 'OK' else 'HOLE' end, n);

        execute format('delete from public.%I where id = %L', t.tab, target);
        get diagnostics n = row_count;
        r := r || format(E' | %s delete %s\n', case when (n = 1) = who.allowed then 'OK' else 'HOLE' end, n);

        reset role;
        execute format('delete from public.%I where %I like %L', t.tab, t.label, probe || '%');
      end loop;
    end loop;
  end loop;

  -- the portal MCP
  set local role service_role;
  insert into public.projects (title, visible) values (probe, false);
  update public.projects set description = 'x' where title = probe;
  get diagnostics n = row_count;
  delete from public.projects where title = probe;
  reset role;
  r := r || format(E'%s service role writes projects\n', case when n = 1 then 'OK  ' else 'FAIL' end);

  -- visitors of myve.media
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  select (select count(*) from public.projects) + (select count(*) from public.partner_logos) into n;
  r := r || format(E'%s visitor reads projects + logos: %s rows\n', case when n > 0 then 'OK  ' else 'FAIL' end, n);
  begin
    insert into public.projects (title, visible) values (probe, false);
    r := r || E'HOLE visitor insert: allowed\n';
  exception when insufficient_privilege then
    r := r || E'OK   visitor insert: refused\n';
  end;
  reset role;

  raise exception E'SITE_CONTENT_RLS_REPORT\n%', r;
end
$check$;
