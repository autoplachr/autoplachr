-- 016: durable per-user quota for AI image analysis (5/minute, 25/day).
-- One row per accepted call; rows older than 24h are pruned by the RPC so the
-- table keeps no personal data beyond the quota window. Clients can only read
-- their own rows: inserts, updates and deletes go through the trusted RPC.

create table if not exists public.vision_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  occurred_at timestamptz not null default now()
);
create index if not exists vision_usage_user_time_idx on public.vision_usage (user_id, occurred_at desc);

alter table public.vision_usage enable row level security;
revoke all on public.vision_usage from public, anon, authenticated;
grant select (occurred_at) on public.vision_usage to authenticated;

drop policy if exists vision_usage_owner_read on public.vision_usage;
create policy vision_usage_owner_read on public.vision_usage
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.record_vision_usage()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  minute_count integer;
  day_count integer;
  retry_seconds integer;
begin
  if actor is null then
    raise exception 'Prijavite se za analizu oglasa.' using errcode = '42501';
  end if;

  delete from public.vision_usage where occurred_at < now() - interval '24 hours';

  select count(*) into minute_count
    from public.vision_usage where user_id = actor and occurred_at > now() - interval '1 minute';
  if minute_count >= 5 then
    select greatest(1, ceil(extract(epoch from (
      min(occurred_at) + interval '1 minute' - now()
    ))))::integer into retry_seconds
      from public.vision_usage
      where user_id = actor and occurred_at > now() - interval '1 minute';
    return jsonb_build_object('allowed', false, 'scope', 'minute', 'retry_after_seconds', retry_seconds);
  end if;

  select count(*) into day_count
    from public.vision_usage where user_id = actor and occurred_at > now() - interval '24 hours';
  if day_count >= 25 then
    select greatest(1, ceil(extract(epoch from (
      min(occurred_at) + interval '24 hours' - now()
    ))))::integer into retry_seconds
      from public.vision_usage
      where user_id = actor and occurred_at > now() - interval '24 hours';
    return jsonb_build_object('allowed', false, 'scope', 'day', 'retry_after_seconds', retry_seconds);
  end if;

  insert into public.vision_usage (user_id) values (actor);
  return jsonb_build_object('allowed', true,
    'remaining_minute', 5 - minute_count - 1,
    'remaining_day', 25 - day_count - 1);
end $$;

revoke all on function public.record_vision_usage() from public, anon;
grant execute on function public.record_vision_usage() to authenticated;

notify pgrst, 'reload schema';
