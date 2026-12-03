-- AI kontrola webu (myve.media/ai-kontrola-webu): visitors who asked for their result by e-mail.
-- Written only by api/ai-check.ts with the service role key; nobody reads it through the public API.
create table if not exists public.ai_check_leads (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null,
  name text,
  url text not null,
  score smallint not null check (score between 0 and 100),
  result jsonb
);

alter table public.ai_check_leads enable row level security;
-- no policies: anon / authenticated get nothing; only service_role (bypasses RLS)
revoke all on public.ai_check_leads from anon, authenticated;
grant select, insert, update, delete on public.ai_check_leads to service_role;

create index if not exists ai_check_leads_created_at_idx on public.ai_check_leads (created_at desc);
