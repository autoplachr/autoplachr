-- 015: restore least privilege after the broad table grants in 010.
-- PostgREST applies column privileges only when no table-level write grant is
-- present for the role. Revoke the broad grants, then re-apply the reviewed
-- column grants from 005/006/010(publish)/012/013. Analytics counters and
-- privileged profile flags are intentionally NOT writable by authenticated users:
-- the trusted SECURITY DEFINER RPCs (log_listing_lead, select_salon_plan, ...)
-- remain the only supported write paths for those columns.

revoke all on public.profiles from authenticated;
revoke all on public.listings from authenticated;
revoke all on public.favorites from authenticated;
revoke all on public.conversations from authenticated;
revoke all on public.messages from authenticated;

-- Profiles: read all own fields, update only seller-editable fields.
grant select on public.profiles to authenticated;
grant update (full_name, company_name, dealership_name, subdomain, phone, city, county,
  postal_code, oib, address, xml_feed_url, whatsapp_phone, working_hours,
  email_notifications, price_alert_emails) on public.profiles to authenticated;

-- Favorites stay owner-scoped by RLS and need full CRUD from the client.
grant select, insert, update, delete on public.favorites to authenticated;

-- Conversations and messages: creation is handled by open_listing_conversation(),
-- sellers only need to send messages and mark received ones as read.
grant select on public.conversations, public.messages to authenticated;
grant insert (conversation_id, sender_id, body) on public.messages to authenticated;
grant update (is_read) on public.messages to authenticated;

-- Listings: the full reviewed column set (005/006/010/012/013), minus counters.
grant select, delete on public.listings to authenticated;
grant insert (id, user_id, owner_id, status, make, model, generation, trim, title, body_style,
  year, month, mileage, fuel, transmission, drivetrain, power_kw, engine_cc, co2, cylinders,
  doors, seats, ownership, registration_until, color, vin, previous_price_eur, price_eur,
  vat_deductible, on_buyer_name, cvh_verified, first_owner, service_book, in_transit,
  warranty_12m, city, county, description, equipment, images, show_price_badge, value_proofs,
  variant, make_equipment, category),
update (id, user_id, owner_id, status, make, model, generation, trim, title, body_style,
  year, month, mileage, fuel, transmission, drivetrain, power_kw, engine_cc, co2, cylinders,
  doors, seats, ownership, registration_until, color, vin, previous_price_eur, price_eur,
  vat_deductible, on_buyer_name, cvh_verified, first_owner, service_book, in_transit,
  warranty_12m, city, county, description, equipment, images, show_price_badge, value_proofs,
  variant, make_equipment, category)
on public.listings to authenticated;

-- Defense in depth: column grants already block these writes, but a future broad
-- grant must not silently re-open privilege escalation or analytics inflation.
-- current_user is the SECURITY DEFINER function owner on RPC paths, so
-- log_listing_lead(), select_salon_plan(), ensure_my_profile() and the auth
-- trigger keep working unchanged.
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
       )) or (tg_op = 'INSERT' and (
         coalesce(new.is_verified, false) is distinct from false
         or coalesce(new.role, 'private') is distinct from 'private'
         or coalesce(new.subscription_tier, 'starter') is distinct from 'starter'
         or new.trial_started_at is not null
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
        -- A sold listing is final for the seller UI; regular draft/pause/publish
        -- transitions remain available so listing/save stays backwards-compatible.
        if old.status = 'sold' and new.status <> 'sold' then
          raise exception 'Prodani oglas nije moguće ponovno objaviti.' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_least_privilege_columns on public.profiles;
create trigger profiles_guard_least_privilege_columns
  before insert or update on public.profiles
  for each row execute function public.guard_least_privilege_columns();

drop trigger if exists listings_guard_least_privilege_columns on public.listings;
create trigger listings_guard_least_privilege_columns
  before insert or update on public.listings
  for each row execute function public.guard_least_privilege_columns();

notify pgrst, 'reload schema';
