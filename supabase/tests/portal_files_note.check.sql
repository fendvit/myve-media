-- Live check of 20261211163241_portal_files_note_downloads WITHOUT changing the
-- database: the migration and every test run inside one DO block that ends by
-- raising its own report, so Postgres rolls all of it back. Clients: the App
-- Review demo (A) and Martin (B); admin = the MYVE admin user.
do $check$
declare
  r text := '';
  a_client uuid := '8487b9d4-eda7-48b1-a4cf-2ffa27481a88';
  a_user   uuid := '214327ae-d50f-4905-8acd-8b1578747f85';
  b_user   uuid := '56c3a78e-68c0-48e3-9bc4-018efba09d45';
  admin_user uuid := '0cf146df-197b-45e1-b139-a8ce1dc840be';
  f_admin uuid;
  f_client uuid;
  n integer;
  t text;
begin
  {{MIGRATION}}

  -- a file from MYVE (service role, like the MCP) arriving with a fake count and a caption
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  set local role service_role;
  insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role, download_count, note)
    values (a_client, 'files/' || a_client || '/check-admin.mp4', 'check-admin.mp4', 10, 'admin', 99, '  Popisek  ')
    returning id, download_count, note into f_admin, n, t;
  r := r || format(E'%s 1 insert resets the count (%s) and trims the caption (%s)\n',
    case when n = 0 and t = 'Popisek' then 'OK  ' else 'FAIL' end, n, t);
  reset role;

  -- client A uploads its own file
  perform set_config('request.jwt.claims', json_build_object('sub', a_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.portal_files (client_id, storage_key, name, size_bytes, sender_role)
    values (a_client, 'files/' || a_client || '/check-client.pdf', 'check-client.pdf', 10, 'client')
    returning id into f_client;

  n := public.portal_file_downloaded(f_admin);
  n := public.portal_file_downloaded(f_admin);
  r := r || format(E'%s 2 client A downloads twice -> %s\n', case when n = 2 then 'OK  ' else 'FAIL' end, n);

  t := public.portal_file_set_note(f_client, 'Můj popisek');
  r := r || format(E'%s 3 client captions its own upload (%s)\n', case when t = 'Můj popisek' then 'OK  ' else 'FAIL' end, t);

  begin
    perform public.portal_file_set_note(f_admin, 'přepis');
    r := r || E'FAIL 4 client rewrote MYVE''s caption\n';
  exception when others then
    r := r || format(E'OK   4 client cannot rewrite MYVE''s caption (%s)\n', sqlstate);
  end;

  begin
    update public.portal_files set download_count = 1000 where id = f_admin;
    r := r || E'FAIL 5 client updated the table directly\n';
  exception when others then
    r := r || format(E'OK   5 no direct UPDATE for a client (%s)\n', sqlstate);
  end;
  reset role;

  -- client B: neither counts nor captions A's files
  perform set_config('request.jwt.claims', json_build_object('sub', b_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.portal_file_downloaded(f_admin);
    r := r || E'FAIL 6 client B counted a download of A''s file\n';
  exception when others then
    r := r || format(E'OK   6 client B cannot count A''s file (%s)\n', sqlstate);
  end;
  reset role;

  -- MYVE (admin session): downloading counts nothing, captioning works
  perform set_config('request.jwt.claims', json_build_object('sub', admin_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  n := public.portal_file_downloaded(f_admin);
  t := public.portal_file_set_note(f_admin, 'Nový popisek');
  reset role;
  select download_count, first_downloaded_at is not null into n, t from public.portal_files where id = f_admin;
  r := r || format(E'%s 7 MYVE download left the count at %s (first download stamped: %s)\n',
    case when n = 2 then 'OK  ' else 'FAIL' end, n, t);
  select note into t from public.portal_files where id = f_admin;
  r := r || format(E'%s 8 MYVE changed the caption (%s)\n', case when t = 'Nový popisek' then 'OK  ' else 'FAIL' end, t);

  -- the MCP's service role can caption too
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  set local role service_role;
  t := public.portal_file_set_note(f_admin, '');
  reset role;
  r := r || format(E'%s 9 service role clears a caption (%s)\n', case when t is null then 'OK  ' else 'FAIL' end, coalesce(t, 'null'));

  raise exception E'PORTAL_FILES_NOTE_REPORT\n%', r;
end
$check$;
