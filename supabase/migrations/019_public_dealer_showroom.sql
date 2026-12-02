-- 019: public dealer showroom by vanity slug. RLS keeps profiles private; this
-- narrow security-definer RPC exposes only the fields a public showroom needs.
drop function if exists public.public_dealer_by_subdomain(text);
create or replace function public.public_dealer_by_subdomain(p_slug text)
returns table (
  user_id uuid, slug text, name text, city text, address text, phone text, email text,
  description text, logo_url text, banner_url text, verified boolean, working_hours jsonb
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.subdomain,
    coalesce(nullif(btrim(p.dealership_name), ''), nullif(btrim(p.company_name), ''), nullif(btrim(p.full_name), ''), 'Autokuća'),
    p.city, p.address, p.phone, p.email,
    p.dealership_description, p.logo_url, p.banner_url, coalesce(p.is_verified, false), p.working_hours
  from public.profiles p
  where p.account_type = 'dealer' and p.subdomain is not null
    and lower(p.subdomain) = lower(btrim(coalesce(p_slug, '')))
  limit 1;
$$;
revoke all on function public.public_dealer_by_subdomain(text) from public;
grant execute on function public.public_dealer_by_subdomain(text) to anon, authenticated;
