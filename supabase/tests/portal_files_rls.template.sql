-- RLS check for portal_files, run against the real database WITHOUT changing it:
-- everything (the migration included, when it is not applied yet) runs inside one
-- DO block that ends by raising its own report, so Postgres rolls it all back.
-- Fill the {{...}} placeholders (two clients that have a login, the admin user
-- and, while the migration is not applied yet, its SQL; once it is, an empty
-- string) and run it. Every line of the report must say OK.
do $check$
declare
  r text := '';
  n bigint;
  a_client uuid := '{{A_CLIENT}}';
  a_user   uuid := '{{A_USER}}';
  b_client uuid := '{{B_CLIENT}}';
  b_user   uuid := '{{B_USER}}';
  admin_user uuid := '{{ADMIN_USER}}';
  b_project uuid := (select id from public.portal_projects where client_id = '{{B_CLIENT}}' limit 1);
  row_role text;
  row_by uuid;

begin
  {{MIGRATION}}

  -- 1. client A adds a file to its own folder
  perform set_config('request.jwt.claims', json_build_object('sub', a_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role, uploaded_by)
    values (a_client, 'files/' || a_client || '/a.pdf', 'a.pdf', 10, 'admin', admin_user)
    returning sender_role, uploaded_by into row_role, row_by;
  r := r || format(E'%s 1 client inserts own file; role forced to client (%s), uploader = caller\n',
    case when row_role = 'client' and row_by = a_user then 'OK  ' else 'FAIL' end, row_role);

  -- 2. client A cannot add a row to client B
  begin
    insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role)
      values (b_client, 'files/' || b_client || '/x.pdf', 'x.pdf', 1, 'client');
    r := r || E'FAIL 2 client inserted into another client\n';
  exception when others then
    r := r || format(E'OK   2 client cannot insert into another client (%s)\n', sqlstate);
  end;

  -- 3. client A cannot point its row at client B's folder
  begin
    insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role)
      values (a_client, 'files/' || b_client || '/x.pdf', 'x.pdf', 1, 'client');
    r := r || E'FAIL 3 row points into another client''s folder\n';
  exception when others then
    r := r || format(E'OK   3 key must be in the client''s own folder (%s)\n', sqlstate);
  end;

  -- 4. client A cannot hang its file on client B's project
  if b_project is not null then
    begin
      insert into public.portal_files (client_id, project_id, storage_key, name, size_bytes, sender_role)
        values (a_client, b_project, 'files/' || a_client || '/p.pdf', 'p.pdf', 1, 'client');
      r := r || E'FAIL 4 file attached to another client''s project\n';
    exception when others then
      r := r || format(E'OK   4 project must be the client''s own (%s)\n', sqlstate);
    end;
  end if;

  reset role;

  -- 5. MYVE (admin) shares a file with client B
  perform set_config('request.jwt.claims', json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role)
    values (b_client, 'files/' || b_client || '/smlouva.pdf', 'smlouva.pdf', 20, 'client')
    returning sender_role into row_role;
  r := r || format(E'%s 5 admin shares a file with client B (role %s)\n',
    case when row_role = 'admin' then 'OK  ' else 'FAIL' end, row_role);
  select count(*) into n from public.portal_files where client_id in (a_client, b_client);
  r := r || format(E'%s 6 admin sees files of every client (%s)\n', case when n = 2 then 'OK  ' else 'FAIL' end, n);
  reset role;

  -- 7. client A sees only its own file
  perform set_config('request.jwt.claims', json_build_object('sub', a_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.portal_files where client_id = b_client;
  r := r || format(E'%s 7 client A sees none of client B''s files (%s)\n', case when n = 0 then 'OK  ' else 'FAIL' end, n);
  select count(*) into n from public.portal_files;
  r := r || format(E'%s 8 client A sees exactly its own file (%s)\n', case when n = 1 then 'OK  ' else 'FAIL' end, n);
  reset role;

  -- 9. client B: the file from MYVE is there and counts as new; B cannot delete it
  perform set_config('request.jwt.claims', json_build_object('sub', b_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select unread_files into n from public.portal_unread_summary() where client_id = b_client;
  r := r || format(E'%s 9 the shared file is unread for client B (%s)\n', case when n = 1 then 'OK  ' else 'FAIL' end, n);
  with gone as (delete from public.portal_files where client_id = b_client returning 1)
    select count(*) into n from gone;
  r := r || format(E'%s 10 client B cannot delete a file MYVE sent (%s deleted)\n', case when n = 0 then 'OK  ' else 'FAIL' end, n);
  reset role;

  -- 11. client A: own upload is not "new" to itself; it can delete it
  perform set_config('request.jwt.claims', json_build_object('sub', a_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select unread_files into n from public.portal_unread_summary() where client_id = a_client;
  r := r || format(E'%s 11 own upload is not unread for the uploader (%s)\n', case when n = 0 then 'OK  ' else 'FAIL' end, n);
  with gone as (delete from public.portal_files where client_id = a_client returning 1)
    select count(*) into n from gone;
  r := r || format(E'%s 12 client deletes its own upload (%s)\n', case when n = 1 then 'OK  ' else 'FAIL' end, n);
  begin
    update public.portal_files set name = 'x';
    r := r || E'FAIL 13 update allowed\n';
  exception when others then
    r := r || format(E'OK   13 nobody rewrites a file row (%s)\n', sqlstate);
  end;
  reset role;

  -- 14. anonymous visitors get nothing
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    select count(*) into n from public.portal_files;
    r := r || format(E'FAIL 14 anon read the table (%s rows)\n', n);
  exception when others then
    r := r || format(E'OK   14 anon has no access (%s)\n', sqlstate);
  end;
  reset role;

  raise exception E'PORTAL_FILES_RLS_REPORT\n%', r;
end
$check$;
