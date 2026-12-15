create table public.playoff_refresh_runs (
 nonce uuid primary key default gen_random_uuid(),
 league bigint not null check(league in (290466,1907081848)),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 preview boolean not null default false,
 state text not null default 'queued',
 details jsonb
);
alter table public.playoff_refresh_runs enable row level security;
revoke all on public.playoff_refresh_runs from public,anon,authenticated;
grant select,update on public.playoff_refresh_runs to service_role;

create schema if not exists playoff_admin;
revoke all on schema playoff_admin from public,anon,authenticated;
create function playoff_admin.dispatch(test_only boolean default false, retry boolean default false)
returns integer language plpgsql security invoker set search_path='' as $$
declare lid bigint; token uuid; dispatched integer:=0;
begin
 foreach lid in array array[290466,1907081848] loop
   if retry and exists(select 1 from public.playoff_refresh_runs where league=lid and not preview and created_at>now()-interval '30 minutes' and state in ('locked','published')) then continue; end if;
   insert into public.playoff_refresh_runs(league,preview) values(lid,test_only) returning nonce into token;
   perform net.http_post(url:='https://xvnkwtiydyrksucgiphi.supabase.co/functions/v1/refresh-playoff-odds',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('nonce', token),timeout_milliseconds:=60000);
   dispatched:=dispatched+1;
 end loop;
 return dispatched;
end $$;
revoke all on function playoff_admin.dispatch(boolean,boolean) from public,anon,authenticated;

-- Supabase cron runs UTC. All 2026 postseason mornings are in CST.
select cron.schedule('2026-playoff-optimal-lineups','0,15 13 * * *',$job$
do $daily$
declare local_time timestamp := now() at time zone 'America/Chicago';
begin
 if local_time::date > date '2027-01-04' then
   perform cron.unschedule('2026-playoff-optimal-lineups');
 elsif extract(hour from local_time)=7 then
   perform playoff_admin.dispatch(false,extract(minute from local_time)>=15);
 end if;
end $daily$;
$job$);
