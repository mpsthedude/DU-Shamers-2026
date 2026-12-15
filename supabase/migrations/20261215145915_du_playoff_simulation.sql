create table public.du_play_sim_settings (
 singleton boolean primary key default true check(singleton),
 invite text not null default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
 public_key text not null, private_key text not null
);
alter table public.du_play_sim_settings enable row level security;
revoke all on public.du_play_sim_settings from public,anon,authenticated;
grant select,insert on public.du_play_sim_settings to service_role;

-- Independent of all DU memberships and financial tables.
create table public.du_play_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  publisher boolean not null default false
);
create table public.du_play_board (
  league bigint primary key check (league=290466),
  payload jsonb not null check (payload->>'league'='290466' and payload->>'year'='2026')
);
create table public.du_play_devices (
  endpoint text primary key,
  user_id uuid not null references public.du_play_members(user_id) on delete cascade,
  keys jsonb not null
);
alter table public.du_play_members enable row level security;
alter table public.du_play_board enable row level security;
alter table public.du_play_devices enable row level security;
revoke all on public.du_play_board, public.du_play_devices, public.du_play_members from public, anon, authenticated;
grant all on public.du_play_board, public.du_play_devices, public.du_play_members to service_role;

create table public.du_play_predictions (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 week int not null check(week between 15 and 17),
 name text not null,
 items jsonb not null,
 version timestamptz not null,
 status text not null default 'new' check(status in ('new','reviewed','hidden')),
 unique(week,name,items)
);
alter table public.du_play_predictions enable row level security;
revoke all on public.du_play_predictions from public, anon, authenticated;
grant all on public.du_play_predictions to service_role;

alter table public.du_play_predictions add column ticket jsonb;
