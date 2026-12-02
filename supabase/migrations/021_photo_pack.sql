-- 021: one-time 5 € photo pack for private sellers (24 photos per listing +
-- one free boost). Server-owned flag; clients can only set it through the
-- authenticated salon/photo-pack endpoint, never via profile PATCH.
alter table public.profiles add column if not exists photo_pack boolean not null default false;
