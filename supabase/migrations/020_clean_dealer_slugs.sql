-- 020: clean dealer showroom slugs/subdomains. Legal-entity forms (d.o.o.,
-- j.d.o.o., obrt, vl.) never belong in a public slug: "Axial grupa d.o.o."
-- must be reachable at axial-grupa.autoplac.hr, not axial-grupa-d-o-o.

-- 1) Trigger: strip slugified legal suffixes from the requested subdomain and
-- from a company-name derived fallback. Mirrors stripLegalForms()/slugifyDealerName().
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  kind text := case when meta->>'account_type' = 'dealer' then 'dealer' else 'private' end;
  company text := case when kind = 'dealer' then nullif(left(btrim(meta->>'company_name'),100),'') end;
  requested_slug text;
  slug text;
begin
  if kind = 'dealer' then
    requested_slug := nullif(left(regexp_replace(
      regexp_replace(
        coalesce(nullif(btrim(meta->>'subdomain'), ''), company),
        '(^|[[:space:],.]+)((d[.]?[[:space:]]*o[.]?[[:space:]]*o[.]?)|(j[.]?[[:space:]]*d[.]?[[:space:]]*o[.]?[[:space:]]*o[.]?)|(obrt[a-zčćšžđ]*)|(vl[.]?))(?=([[:space:],.]|$))',
        ' ', 'gi'),
      '[^a-z0-9-]', '', 'g'), 48), '');
    requested_slug := nullif(regexp_replace(requested_slug, '(-d-o-o|-j-d-o-o|-obrt|-vl)+$', '', 'i'), '');
  end if;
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
    left(coalesce(nullif(btrim(meta->>'full_name'), ''), nullif(btrim(meta->>'name'), ''),,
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

-- 2) Backfill: strip trailing legal suffixes from existing dealer subdomains.
--    Collisions keep the suffix-disambiguated short id, never overwriting another salon.
do $$
declare
  row_v record;
  clean_slug text;
begin
  for row_v in
    select id, subdomain from public.profiles
    where account_type = 'dealer' and subdomain ~ '(-d-o-o|-j-d-o-o|-obrt|-vl)$'
  loop
    clean_slug := regexp_replace(row_v.subdomain, '(-d-o-o|-j-d-o-o|-obrt|-vl)+$', '', 'i');
    if clean_slug is null or clean_slug = '' then
      continue; -- slug was only a legal form; leave it until the salon renames itself
    end if;
    if not exists (select 1 from public.profiles
                    where subdomain = clean_slug and id <> row_v.id) then
      update public.profiles set subdomain = clean_slug where id = row_v.id;
    end if;
  end loop;
end $$;
