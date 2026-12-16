create table public.hb_sim_settings (
 singleton boolean primary key default true check(singleton),
 invite text not null default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
 public_key text not null, private_key text not null
);
alter table public.hb_sim_settings enable row level security;
revoke all on public.hb_sim_settings from public,anon,authenticated;
grant select,insert on public.hb_sim_settings to service_role;

-- Independent of all DU memberships and financial tables.
create table public.hb_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  publisher boolean not null default false
);
create table public.hb_board (
  league bigint primary key check (league=320168),
  payload jsonb not null check (payload->>'league'='320168' and payload->>'year'='2026')
);
create table public.hb_devices (
  endpoint text primary key,
  user_id uuid not null references public.hb_members(user_id) on delete cascade,
  keys jsonb not null
);
alter table public.hb_members enable row level security;
alter table public.hb_board enable row level security;
alter table public.hb_devices enable row level security;
revoke all on public.hb_board, public.hb_devices, public.hb_members from public, anon, authenticated;
grant all on public.hb_board, public.hb_devices, public.hb_members to service_role;

create table public.hb_predictions (
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 week int not null check(week between 15 and 17),
 name text not null,
 items jsonb not null,
 version timestamptz not null,
 status text not null default 'new' check(status in ('new','reviewed','hidden')),
 unique(week,name,items)
);
alter table public.hb_predictions enable row level security;
revoke all on public.hb_predictions from public, anon, authenticated;
grant all on public.hb_predictions to service_role;

alter table public.hb_predictions add column ticket jsonb;

insert into public.hb_members select user_id,true from public.tl_members where publisher;
alter table public.playoff_refresh_runs drop constraint playoff_refresh_runs_league_check,
add constraint playoff_refresh_runs_league_check check(league in (290466,1907081848,320168));
create or replace function playoff_admin.dispatch(test_only boolean default false, retry boolean default false)
returns integer language plpgsql security invoker set search_path='' as $$
declare lid bigint; token uuid; dispatched integer:=0;
begin
 foreach lid in array array[290466,1907081848,320168] loop
   if retry and exists(select 1 from public.playoff_refresh_runs where league=lid and not preview and created_at>now()-interval '30 minutes' and state in ('locked','published')) then continue; end if;
   insert into public.playoff_refresh_runs(league,preview) values(lid,test_only) returning nonce into token;
   perform net.http_post(url:='https://xvnkwtiydyrksucgiphi.supabase.co/functions/v1/refresh-playoff-odds',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('nonce', token),timeout_milliseconds:=60000);
   dispatched:=dispatched+1;
 end loop;
 return dispatched;
end $$;
revoke all on function playoff_admin.dispatch(boolean,boolean) from public,anon,authenticated;
