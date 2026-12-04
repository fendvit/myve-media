-- Client modules + the content board (Plánovač obsahu).
--
-- Each client can get small tools of their own on top of the base portal
-- (Vít, 2026-12-04: "každý ten klient by tam měl svoji vlastní věc"). A tool is
-- switched on by its key in portal_clients.modules; the first one is "planner",
-- a kanban of posts from idea to published. A client may also have its own
-- subdomain (tupy.myve.media) that opens the portal straight on that tool.

alter table public.portal_clients
  add column if not exists modules text[] not null default '{}',
  add column if not exists subdomain text unique
    check (subdomain is null or subdomain ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$');

create table public.portal_board_cards (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.portal_clients(id) on delete cascade,
  stage        text not null default 'napady'
               check (stage in ('napady', 'zabery', 'vyroba', 'schvaleni', 'naplanovano', 'zverejneno')),
  position     double precision not null default 0,
  title        text not null check (char_length(btrim(title)) between 1 and 200),
  kind         text not null default 'video'
               check (kind in ('video', 'carousel', 'story', 'linkedin', 'jine')),
  note         text check (note is null or char_length(note) <= 2000),
  due_date     date,
  link         text check (link is null or (char_length(link) <= 500 and link ~ '^https://')),
  stats        jsonb not null default '{}'::jsonb,
  approved_at  timestamptz,
  created_by   uuid default auth.uid(),
  created_role text not null default 'admin' check (created_role in ('admin', 'client')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index portal_board_cards_client_idx
  on public.portal_board_cards (client_id, stage, position);

-- Explicit grants: Supabase no longer grants Data API access to new tables.
grant select, insert, update, delete on public.portal_board_cards to authenticated, service_role;

alter table public.portal_board_cards enable row level security;

create policy portal_board_cards_select on public.portal_board_cards
  for select to authenticated
  using (public.portal_is_admin() or client_id = public.portal_my_client_id());

-- The client adds ideas and filmed material for their own board, as their own
-- cards, without stats or an approval — those are MYVE's.
create policy portal_board_cards_client_insert on public.portal_board_cards
  for insert to authenticated
  with check (
    client_id = public.portal_my_client_id()
    and stage in ('napady', 'zabery')
    and created_role = 'client'
    and created_by = auth.uid()
    and approved_at is null
    and stats = '{}'::jsonb
  );

-- ...and may edit or delete only those cards while they are still theirs to
-- shape (idea / waiting for footage). Everything later is MYVE's work.
create policy portal_board_cards_client_update on public.portal_board_cards
  for update to authenticated
  using (
    client_id = public.portal_my_client_id()
    and created_by = auth.uid()
    and stage in ('napady', 'zabery')
  )
  with check (
    client_id = public.portal_my_client_id()
    and created_by = auth.uid()
    and created_role = 'client'
    and stage in ('napady', 'zabery')
    and approved_at is null
    and stats = '{}'::jsonb
  );

create policy portal_board_cards_client_delete on public.portal_board_cards
  for delete to authenticated
  using (
    client_id = public.portal_my_client_id()
    and created_by = auth.uid()
    and stage in ('napady', 'zabery')
  );

create policy portal_board_cards_admin_write on public.portal_board_cards
  for all to authenticated
  using (public.portal_is_admin())
  with check (public.portal_is_admin());

create trigger portal_board_cards_touch_updated_at
  before update on public.portal_board_cards
  for each row execute function public.portal_touch_updated_at();

alter table public.portal_board_cards replica identity full;
alter publication supabase_realtime add table public.portal_board_cards;

-- The client's one write on MYVE's cards: approving a post that waits for it.
-- Moves it to "Naplánováno" and stamps the approval; nothing else changes.
create or replace function public.portal_board_approve(p_card uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.portal_board_cards
     set stage = 'naplanovano', approved_at = now()
   where id = p_card
     and stage = 'schvaleni'
     and client_id = public.portal_my_client_id();
  if not found then
    raise exception 'card_not_waiting' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function public.portal_board_approve(uuid) from public, anon;
grant execute on function public.portal_board_approve(uuid) to authenticated;
