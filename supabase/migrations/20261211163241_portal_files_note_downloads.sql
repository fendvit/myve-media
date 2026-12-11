-- Soubory: a caption to every file + how many times the client downloaded it.
--
-- Vít, 2026-12-11: „abych k tomu mohl připsat nějakej text, že nahraju soubor
-- a můžu k němu připsat text … on si ho mohl stáhnout a já bych mu k němu mohl
-- napsat popisek. A zároveň … indikátor, jestli už si klient stáhnul to video
-- poprvé, nebo podruhé, nebo kolikrát si ho stáhnul.“
--
-- `note`: whoever shared the file may write it (MYVE on any file, a client on
-- their own uploads), through portal_file_set_note — there is still no UPDATE
-- grant on the table, so nothing else about a shared file can be rewritten.
-- `download_count`: only the CLIENT's downloads count (MYVE checking a file
-- must not look like the client got it), raised by portal_file_downloaded,
-- which the portal calls when the client taps download.

alter table public.portal_files
  add column note                text
             check (note is null or char_length(note) between 1 and 4000),
  add column download_count      integer not null default 0 check (download_count >= 0),
  add column first_downloaded_at timestamptz,
  add column last_downloaded_at  timestamptz;

-- Same stamp as before, plus: a new row never arrives with downloads already counted.
create or replace function public.portal_files_stamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.created_at := now();
  new.stored_at  := null;
  new.download_count      := 0;
  new.first_downloaded_at := null;
  new.last_downloaded_at  := null;
  new.note := nullif(btrim(new.note), '');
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

-- Write or clear the caption. MYVE (admin or the MCP's service role): any file.
-- A client: only a file they uploaded themselves. Returns the stored note.
create or replace function public.portal_file_set_note(p_file uuid, p_note text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_done uuid;
begin
  if v_note is not null and char_length(v_note) > 4000 then
    raise exception 'note too long' using errcode = '22001';
  end if;

  update public.portal_files f
     set note = v_note
   where f.id = p_file
     and (
       coalesce(auth.role(), '') = 'service_role'
       or public.portal_is_admin()
       or (f.client_id = public.portal_my_client_id() and f.sender_role = 'client')
     )
  returning f.id into v_done;

  if v_done is null then
    raise exception 'file not found or not yours' using errcode = '42501';
  end if;
  return v_note;
end;
$$;

revoke execute on function public.portal_file_set_note(uuid, text) from public, anon;
grant execute on function public.portal_file_set_note(uuid, text) to authenticated, service_role;

-- One client download. MYVE's own downloads change nothing (returns the count
-- as it is); a client counts only on a file in their own folder.
create or replace function public.portal_file_downloaded(p_file uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if public.portal_is_admin() then
    select download_count into v_count from public.portal_files where id = p_file;
    return coalesce(v_count, 0);
  end if;

  update public.portal_files f
     set download_count      = f.download_count + 1,
         first_downloaded_at = coalesce(f.first_downloaded_at, now()),
         last_downloaded_at  = now()
   where f.id = p_file
     and f.client_id = public.portal_my_client_id()
  returning f.download_count into v_count;

  if v_count is null then
    raise exception 'file not found or not yours' using errcode = '42501';
  end if;
  return v_count;
end;
$$;

revoke execute on function public.portal_file_downloaded(uuid) from public, anon;
grant execute on function public.portal_file_downloaded(uuid) to authenticated;
