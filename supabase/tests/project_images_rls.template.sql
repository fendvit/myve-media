-- RLS check for the project-images bucket, run against the real database WITHOUT
-- changing it: everything (the migration included, when it is not applied yet)
-- runs inside one DO block that ends by raising its own report, so Postgres rolls
-- it all back. It only ever touches its own probe rows, never a real image.
-- Fill the {{...}} placeholders (a client's user, the admin user, a login with no
-- portal profile or a random uuid, and the migration's SQL, or an empty string
-- once it is applied) and run it. Every line after BEFORE must say OK.
do $check$
declare
  r text := '';
  n bigint;
  who record;
  phase text;
  probe text := 'rls-probe-' || gen_random_uuid();
  client_user uuid := '{{CLIENT_USER}}';
  admin_user  uuid := '{{ADMIN_USER}}';
  no_profile  uuid := '{{NO_PROFILE_USER}}';
  real_before bigint := (select count(*) from storage.objects where bucket_id = 'project-images');
begin
  -- Supabase blocks SQL deletes on storage tables with a trigger of its own.
  -- Without this (this transaction only) every delete would fail for that reason
  -- and the policy would never be tested.
  perform set_config('storage.allow_delete_query', 'true', true);

  foreach phase in array array['BEFORE', 'AFTER'] loop
    if phase = 'AFTER' then
      {{MIGRATION}}
    end if;
    r := r || phase || E'\n';

    for who in
      select * from (values (1, 'client', client_user, false), (2, 'login without profile', no_profile, false),
                            (3, 'admin', admin_user, true)) v(ord, label, uid, allowed) order by ord
    loop
      -- a row for update/delete to aim at, owned by nobody (like the MCP uploads)
      insert into storage.objects (bucket_id, name) values ('project-images', probe || '-target');

      perform set_config('request.jwt.claims', json_build_object('sub', who.uid, 'role', 'authenticated')::text, true);
      set local role authenticated;

      begin
        insert into storage.objects (bucket_id, name, owner_id)
          values ('project-images', probe || '-new', who.uid::text);
        n := 1;
      exception when insufficient_privilege then n := 0;
      end;
      r := r || format(E'%s %s insert: %s\n', case when (n = 1) = who.allowed then 'OK  ' else 'HOLE' end,
        who.label, case n when 1 then 'allowed' else 'refused' end);

      update storage.objects set metadata = '{"probe": true}'
        where bucket_id = 'project-images' and name = probe || '-target';
      get diagnostics n = row_count;
      r := r || format(E'%s %s update: %s row(s)\n', case when (n = 1) = who.allowed then 'OK  ' else 'HOLE' end, who.label, n);

      select count(*) into n from storage.objects
        where bucket_id = 'project-images' and name = probe || '-target';
      r := r || format(E'%s %s still reads\n', case when n = 1 then 'OK  ' else 'FAIL' end, who.label);

      delete from storage.objects where bucket_id = 'project-images' and name = probe || '-target';
      get diagnostics n = row_count;
      r := r || format(E'%s %s delete: %s row(s)\n', case when (n = 1) = who.allowed then 'OK  ' else 'HOLE' end, who.label, n);

      reset role;
      delete from storage.objects where bucket_id = 'project-images' and name like probe || '%';
    end loop;
  end loop;

  -- the portal MCP
  set local role service_role;
  insert into storage.objects (bucket_id, name) values ('project-images', probe || '-mcp');
  reset role;
  r := r || E'OK   service role insert: allowed\n';

  -- visitors of myve.media
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  select count(*) into n from storage.objects where bucket_id = 'project-images' and name not like probe || '%';
  r := r || format(E'%s public read: %s of %s images\n', case when n = real_before then 'OK  ' else 'FAIL' end, n, real_before);
  begin
    insert into storage.objects (bucket_id, name) values ('project-images', probe || '-anon');
    r := r || E'HOLE visitor insert: allowed\n';
  exception when insufficient_privilege then
    r := r || E'OK   visitor insert: refused\n';
  end;
  reset role;

  raise exception E'PROJECT_IMAGES_RLS_REPORT\n%', r;
end
$check$;
