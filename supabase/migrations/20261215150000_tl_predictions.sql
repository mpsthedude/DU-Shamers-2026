create table public.tl_predictions (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 week int not null check(week between 15 and 17),
 name text not null,
 items jsonb not null,
 version timestamptz not null,
 status text not null default 'new' check(status in ('new','reviewed','hidden')),
 unique(week,name,items)
);
alter table public.tl_predictions enable row level security;
revoke all on public.tl_predictions from public, anon, authenticated;
grant all on public.tl_predictions to service_role;
