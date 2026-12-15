-- Independent of all DU memberships and financial tables.
create table public.tl_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  publisher boolean not null default false
);
create table public.tl_board (
  league bigint primary key check (league=1907081848),
  payload jsonb not null check (payload->>'league'='1907081848' and payload->>'year'='2026')
);
create table public.tl_devices (
  endpoint text primary key,
  user_id uuid not null references public.tl_members(user_id) on delete cascade,
  keys jsonb not null
);
alter table public.tl_members enable row level security;
alter table public.tl_board enable row level security;
alter table public.tl_devices enable row level security;
revoke all on public.tl_board, public.tl_devices, public.tl_members from public, anon, authenticated;
grant all on public.tl_board, public.tl_devices, public.tl_members to service_role;
