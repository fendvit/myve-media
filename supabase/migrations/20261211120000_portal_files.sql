-- Soubory: files shared between MYVE and a client, both ways, for every client.
--
-- Vít, 2026-12-11: „v myve portálu přidej nahrávání souborů a automatické
-- stahování úplně pro všechny klienty.“ Documents, photos and videos; a file
-- either side shares shows up for the other one on its own (realtime + unread
-- badge + push) and downloads from the portal in one tap.
--
-- The bytes live in Cloudflare R2 (bucket myve-client-uploads, prefix
-- files/<client_id>/), uploaded through the existing Worker workers/upload —
-- the portal's Supabase is on the free plan (50 MB per file, 1 GB in total),
-- which a single phone video already breaks. This table is the index: who may
-- see a file is decided here, by RLS, and the Worker asks Supabase with the
-- caller's own token before it hands out a download link. The Worker never
-- holds a Supabase secret.

create table public.portal_files (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.portal_clients(id) on delete cascade,
  project_id   uuid references public.portal_projects(id) on delete set null,
  -- R2 object key. Always under this client's own folder, so a row can never
  -- point at another client's file (checked again below, against client_id).
  storage_key  text not null unique
               check (storage_key ~ '^files/[0-9a-f-]{36}/[^/]{1,200}$'),
  name         text not null check (char_length(name) between 1 and 300),
  content_type text not null default 'application/octet-stream'
               check (char_length(content_type) <= 100),
  size_bytes   bigint not null check (size_bytes >= 0),
  -- Set by the trigger from the caller, never trusted from the request.
  sender_role  text not null check (sender_role in ('admin', 'client')),
  uploaded_by  uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  -- A client's upload is pulled to our PC, verified and deleted from R2 (Vít,
  -- 2026-12-11: „pc dowloand it automatically and we can delete it from the r2
  -- so we can stay free“). Set only by the service role (portal MCP
  -- mark_file_stored); from then on the portal shows „Uloženo u MYVE“.
  stored_at    timestamptz,
  constraint portal_files_key_matches_client
    check (split_part(storage_key, '/', 2) = client_id::text)
);

create index portal_files_client_created_idx
  on public.portal_files (client_id, created_at desc);

-- Who uploaded it is the caller, full stop: a client cannot post a file "as
-- MYVE" and nobody can attribute a file to someone else. The project, when
-- given, has to be one of this client's own.
create or replace function public.portal_files_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_at := now();
  new.stored_at  := null;
  -- The portal MCP (service role, no user) shares files as MYVE; anyone else
  -- is whoever the session says.
  if coalesce(auth.role(), '') = 'service_role' then
    new.sender_role := 'admin';
    new.uploaded_by := null;
  else
    new.uploaded_by := auth.uid();
    new.sender_role := case when public.portal_is_admin() then 'admin' else 'client' end;
  end if;

  if new.project_id is not null and not exists (
    select 1 from public.portal_projects p
    where p.id = new.project_id and p.client_id = new.client_id
  ) then
    raise exception 'project does not belong to this client' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke execute on function public.portal_files_stamp() from public, anon, authenticated;

create trigger portal_files_stamp
  before insert on public.portal_files
  for each row execute function public.portal_files_stamp();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.portal_files enable row level security;

-- This project's default privileges still hand every new table to anon and
-- authenticated with ALL (seen 2026-12-11 on portal_board_cards). RLS would
-- filter those to nothing, but a visitor should not reach the table at all and
-- nobody gets UPDATE: take everything away first, then grant exactly this.
revoke all on public.portal_files from anon, authenticated;
grant select, insert, delete on public.portal_files to authenticated;
grant select, insert, update, delete on public.portal_files to service_role;

-- Both sides see the client's files; nobody sees another client's.
create policy portal_files_select on public.portal_files
  for select to authenticated
  using (public.portal_is_admin() or client_id = public.portal_my_client_id());

-- Either side may add a file to the client's folder (the Worker inserts the
-- row with the uploader's own token once R2 has the whole file).
create policy portal_files_insert on public.portal_files
  for insert to authenticated
  with check (public.portal_is_admin() or client_id = public.portal_my_client_id());

-- MYVE may remove any file; a client only the ones they uploaded themselves —
-- a file we sent them stays theirs to download.
create policy portal_files_delete on public.portal_files
  for delete to authenticated
  using (
    public.portal_is_admin()
    or (client_id = public.portal_my_client_id() and sender_role = 'client')
  );

-- No update policy: a shared file is never rewritten in place.

-- New files appear on the other side without a reload.
alter publication supabase_realtime add table public.portal_files;

-- ---------------------------------------------------------------------------
-- Unread badge for files (same watermark model as messages and updates)
-- ---------------------------------------------------------------------------

alter table public.portal_read_state
  add column if not exists files_seen_at timestamptz not null default 'epoch';

-- The return type grows a column, which CREATE OR REPLACE cannot do.
drop function if exists public.portal_unread_summary();

create function public.portal_unread_summary()
returns table (
  client_id       uuid,
  unread_messages bigint,
  unread_updates  bigint,
  unread_files    bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    c.id,
    (
      select count(*)
      from public.portal_messages m
      where m.client_id = c.id
        and m.sender_role <> (case when public.portal_is_admin() then 'admin' else 'client' end)
        and m.created_at > coalesce(rs.messages_seen_at, 'epoch'::timestamptz)
    ),
    (
      select count(*)
      from public.portal_updates u
      join public.portal_projects p on p.id = u.project_id
      where p.client_id = c.id
        and not public.portal_is_admin()
        and u.created_at > coalesce(rs.updates_seen_at, 'epoch'::timestamptz)
    ),
    (
      select count(*)
      from public.portal_files f
      where f.client_id = c.id
        -- Files you shared yourself are never new to you.
        and f.sender_role <> (case when public.portal_is_admin() then 'admin' else 'client' end)
        and f.created_at > coalesce(rs.files_seen_at, 'epoch'::timestamptz)
    )
  from public.portal_clients c
  left join public.portal_read_state rs
    on rs.client_id = c.id and rs.user_id = auth.uid()
  where c.archived = false;
$$;

revoke execute on function public.portal_unread_summary() from public, anon;
grant execute on function public.portal_unread_summary() to authenticated;
