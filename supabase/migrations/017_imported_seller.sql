-- Imported dealer attribution: Njuškalo seller name/phone/city scraped on
-- import, so imported listings render under the source dealership (verified)
-- instead of the importing account. Written via a separate UPDATE from
-- src/lib/supabase/account-bridge.ts, which tolerates 42703 until this runs.
alter table public.listings add column if not exists imported_seller jsonb;

grant insert (imported_seller), update (imported_seller) on public.listings to authenticated;
