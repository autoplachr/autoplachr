-- 018: launch readiness — dealer identity (logo, banner, description), trial at
-- signup, clean salon slugs, staff flag for moderation and annual-plan offer
-- requests (R1 quote via INO-TEH d.o.o., no Stripe).

-- 1) Salon identity columns on profiles.
alter table public.profiles
  add column if not exists logo_url text,
  add column if not exists banner_url text,
  add column if not exists dealership_description text;

-- 015 revoked the broad table grant, so the new identity columns are writable
-- only through this explicit owner grant.
grant update (logo_url, banner_url, dealership_description) on public.profiles to authenticated;

-- 2) Staff flag: lets platform staff review plan requests and DSA moderation in
-- /racun. Never client-writable — the least-privilege guard below protects it.
alter table public.profiles add column if not exists staff boolean not null default false;

-- 3) New dealers start the 30-day trial at registration and get a clean public
-- showroom slug: autoplac.hr/autokuce/<slug>. The bare name is kept whenever it
-- is still free; only a collision gets a short id suffix (no random numbers).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  kind text := case when meta->>'account_type' = 'dealer' then 'dealer' else 'private' end;
  company text := case when kind = 'dealer' then nullif(left(btrim(meta->>'company_name'),100),'') end;
  requested_slug text := case when kind = 'dealer' then nullif(left(regexp_replace(lower(meta->>'subdomain'),'[^a-z0-9-]','','g'),48),'') end;
  slug text;
begin
  slug := requested_slug;
  if requested_slug is not null
     and exists (select 1 from public.profiles where subdomain = requested_slug) then
    slug := requested_slug || '-' || left(new.id::text, 4);
  end if;
  insert into public.profiles (
    id, email, full_name, avatar_url, role, account_type, dealership_name, company_name,
    oib, phone, city, county, address, working_hours, subdomain, price_alert_emails,
    trial_started_at
  ) values (
    new.id, new.email,
    left(coalesce(nullif(btrim(meta->>'full_name'), ''), nullif(btrim(meta->>'name'), ''),
      split_part(coalesce(new.email,''),'@',1)),100),
    left(meta->>'avatar_url',500), kind, kind, company, company,
    case when kind = 'dealer' and meta->>'oib' ~ '^[0-9]{11}$' then meta->>'oib' end,
    left(meta->>'phone',40), left(meta->>'city',100), left(meta->>'county',100),
    case when kind = 'dealer' then left(meta->>'address',240) end,
    case when kind = 'dealer' then meta->'working_hours' end,
    slug,
    coalesce(meta->'price_alert_emails' <> 'false'::jsonb, true),
    case when kind = 'dealer' then now() end
  ) on conflict (id) do nothing;
  return new;
end $$;

-- 4) Public showroom identity flows through the existing seller RPC.
-- The return type gains three columns; CREATE OR REPLACE is rejected with 42P13.
drop function if exists public.public_listing_sellers(uuid[]);
create or replace function public.public_listing_sellers(listing_ids uuid[]) returns table (
  listing_id uuid, full_name text, company_name text, account_type text, address text,
  working_hours jsonb, is_verified boolean, contact_available boolean,
  logo_url text, banner_url text, dealership_description text
) language sql stable security definer set search_path = '' as $$
  select l.id, case when p.account_type = 'dealer' then p.full_name else split_part(p.full_name, ' ', 1) end,
    case when p.account_type = 'dealer' then coalesce(p.dealership_name, p.company_name) end, p.account_type,
    case when p.account_type = 'dealer' then p.address end,
    case when p.account_type = 'dealer' then p.working_hours end,
    p.is_verified, nullif(p.phone,'') is not null or nullif(p.whatsapp_phone,'') is not null,
    case when p.account_type = 'dealer' then p.logo_url end,
    case when p.account_type = 'dealer' then p.banner_url end,
    case when p.account_type = 'dealer' then p.dealership_description end
  from public.listings l join public.profiles p on p.id = l.user_id
  where l.status = 'active' and l.id = any(listing_ids);
$$;
revoke all on function public.public_listing_sellers(uuid[]) from public;
grant execute on function public.public_listing_sellers(uuid[]) to anon, authenticated;

-- 5) Annual-plan offer requests: a dealer asks for an R1 quote from INO-TEH d.o.o.;
-- platform staff review the queue in /racun (DSA/moderation tab).
create table if not exists public.plan_requests (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.profiles(id) on delete cascade,
  tier text not null check (tier in ('starter', 'pro', 'ai_partner')),
  note text,
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  created_at timestamptz not null default now()
);
alter table public.plan_requests enable row level security;

drop policy if exists "Dealers manage own plan requests" on public.plan_requests;
create policy "Dealers manage own plan requests" on public.plan_requests
  for all using (auth.uid() = dealer_id) with check (auth.uid() = dealer_id);

drop policy if exists "Staff review all plan requests" on public.plan_requests;
create policy "Staff review all plan requests" on public.plan_requests
  for select using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.staff)
  );

grant select, insert on public.plan_requests to authenticated;

create or replace function public.request_salon_offer(tier text, note text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare dealer uuid := auth.uid(); request uuid;
begin
  if dealer is null then
    raise exception 'Prijavite se kako biste nastavili.' using errcode = '42501';
  end if;
  if tier is null or tier not in ('starter', 'pro', 'ai_partner') then
    raise exception 'Odaberite valjan paket.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = dealer and account_type = 'dealer') then
    raise exception 'Zahtjev za ponudu dostupan je autokućama.' using errcode = '42501';
  end if;
  -- One open request per tier keeps the admin queue clean.
  select id into request from public.plan_requests
    where dealer_id = dealer and tier = request_salon_offer.tier and status = 'new'
    limit 1;
  if request is not null then return request; end if;
  insert into public.plan_requests (dealer_id, tier, note)
    values (dealer, tier, left(nullif(btrim(coalesce(note, '')), ''), 500))
    returning id into request;
  return request;
end $$;
revoke all on function public.request_salon_offer(text, text) from public, anon;
grant execute on function public.request_salon_offer(text, text) to authenticated;

-- 6) Extend the least-privilege guard from 015 with the staff flag (clients must
-- never be able to promote themselves or each other).
create or replace function public.guard_least_privilege_columns()
returns trigger language plpgsql set search_path = '' as $$
declare
  actor uuid := (select auth.uid());
  owner uuid;
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_table_name = 'profiles' then
    if (tg_op = 'UPDATE' and (
         new.is_verified is distinct from old.is_verified
         or new.role is distinct from old.role
         or new.subscription_tier is distinct from old.subscription_tier
         or new.trial_started_at is distinct from old.trial_started_at
         or new.staff is distinct from old.staff
       )) or (tg_op = 'INSERT' and (
         coalesce(new.is_verified, false) is distinct from false
         or coalesce(new.role, 'private') is distinct from 'private'
         or coalesce(new.subscription_tier, 'starter') is distinct from 'starter'
         or new.trial_started_at is not null
         or coalesce(new.staff, false) is distinct from false
       )) then
      raise exception 'Verifikacija, uloga i paket mijenjaju se samo ovlaštenim putem.'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'listings' then
    if tg_op = 'INSERT' then
      if coalesce(new.views_count, 0) <> 0 or coalesce(new.phone_clicks, 0) <> 0
         or coalesce(new.whatsapp_clicks, 0) <> 0 or coalesce(new.messages_count, 0) <> 0 then
        raise exception 'Brojači oglasa nije moguće postaviti ručno.' using errcode = '42501';
      end if;
      if new.status is null or new.status not in ('active', 'paused', 'sold', 'draft') then
        raise exception 'Status oglasa nije valjan.' using errcode = '22023';
      end if;
    else
      if new.views_count is distinct from old.views_count
         or new.phone_clicks is distinct from old.phone_clicks
         or new.whatsapp_clicks is distinct from old.whatsapp_clicks
         or new.messages_count is distinct from old.messages_count then
        raise exception 'Brojače oglasa ažurira sustav.' using errcode = '42501';
      end if;
      if new.status is distinct from old.status then
        if actor is null then
          raise exception 'Status oglasa nije moguće izmijeniti.' using errcode = '42501';
        end if;
        owner := coalesce(old.user_id, old.owner_id);
        if owner is distinct from actor or coalesce(new.user_id, new.owner_id) is distinct from actor then
          raise exception 'Status tuđeg oglasa nije moguće izmijeniti.' using errcode = '42501';
        end if;
        if old.status = 'sold' and new.status <> 'sold' then
          raise exception 'Prodani oglas nije moguće ponovno objaviti.' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';
