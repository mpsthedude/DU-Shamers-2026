create table public.tl_sim_settings (
 singleton boolean primary key default true check(singleton),
 invite text not null default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')),
 public_key text not null, private_key text not null
);
alter table public.tl_sim_settings enable row level security;
revoke all on public.tl_sim_settings from public,anon,authenticated;
grant select,insert on public.tl_sim_settings to service_role;
