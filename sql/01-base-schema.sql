-- =====================================================================
--  PURE PALETTE — Supabase setup  (v3.1 · hardened · max 3 admins)
--  Supabase Dashboard → SQL Editor → New query → paste ALL of this → Run
--  Safe to run more than once, and safe on top of an older install.
--
--  ADMIN RULES (enforced here in the database, not just in the app):
--    * The OWNER is provisioned only from the SQL Editor (nobody can claim it through the website).
--    * Everyone else must be approved by the OWNER before they can do anything.
--    * There can NEVER be more than 3 admins (owner included).
--    * Once 3 admins exist, new sign-ups are refused completely.
--    * Only the owner can approve / reject / remove admins; the owner cannot be removed.
--  To change the limit, edit the number in max_admins() below.
-- =====================================================================

-- ---------- 0. Settings ---------------------------------------------
create or replace function public.max_admins()
returns int language sql immutable
as $$ select 3 $$;

-- ---------- 1. Admins -------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.admins add column if not exists role text not null default 'admin';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'admins_role_check' and conrelid = 'public.admins'::regclass) then
    alter table public.admins add constraint admins_role_check check (role in ('owner','admin'));
  end if;
end $$;
alter table public.admins enable row level security;

-- Upgrading from an older install: the oldest admin becomes the owner.
update public.admins set role = 'owner'
 where user_id = (select user_id from public.admins order by created_at asc, user_id asc limit 1)
   and not exists (select 1 from public.admins where role = 'owner');
-- Exactly one owner, ever.
create unique index if not exists admins_one_owner on public.admins ((true)) where role = 'owner';

create or replace function public.is_admin()
returns boolean language sql stable security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;

create or replace function public.is_owner()
returns boolean language sql stable security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid() and role = 'owner') $$;

drop policy if exists admins_read_self on public.admins;
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- (No insert/update/delete policies on purpose: admins change only through the functions below.)

-- Hard limit + role assignment, no matter HOW a row gets inserted (even by raw SQL).
create or replace function public.admins_guard()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if (select count(*) from public.admins) >= public.max_admins() then
    raise exception 'Admin limit reached: only % admins are allowed.', public.max_admins();
  end if;
  new.role := case when exists (select 1 from public.admins) then 'admin' else 'owner' end;
  return new;
end $$;
drop trigger if exists admins_guard_trg on public.admins;
create trigger admins_guard_trg before insert on public.admins
  for each row execute function public.admins_guard();

-- If the owner's account is ever deleted, the oldest remaining admin becomes owner.
create or replace function public.admins_keep_owner()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if old.role = 'owner' and not exists (select 1 from public.admins where role = 'owner') then
    update public.admins set role = 'owner'
     where user_id = (select user_id from public.admins order by created_at asc, user_id asc limit 1);
  end if;
  return old;
end $$;
drop trigger if exists admins_keep_owner_trg on public.admins;
create trigger admins_keep_owner_trg after delete on public.admins
  for each row execute function public.admins_keep_owner();

-- People who created an account and are waiting for the owner to approve them
create table if not exists public.admin_requests (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.admin_requests enable row level security;
drop policy if exists admin_requests_read on public.admin_requests;
create policy admin_requests_read on public.admin_requests
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Called by the admin app right after someone signs in. Returns:
--   'admin'   → you are an admin (the very first account becomes the owner here)
--   'pending' → waiting for the owner to approve
--   'full'    → all admin seats are taken (or the waiting list is full)
create or replace function public.request_admin()
returns text language plpgsql security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); mail text; n int;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if exists (select 1 from public.admins where user_id = uid) then return 'admin'; end if;
  select email into mail from auth.users where id = uid;
  select count(*) into n from public.admins;
  if n = 0 then
    return 'no_owner';          -- the owner is provisioned from the SQL Editor only (see 03-provision-owner.sql)
  end if;
  if n >= public.max_admins() then
    delete from public.admin_requests where user_id = uid;
    return 'full';
  end if;
  if not exists (select 1 from public.admin_requests where user_id = uid)
     and (select count(*) from public.admin_requests) >= 5 then
    return 'full';                                                      -- waiting list capped (stops spam)
  end if;
  insert into public.admin_requests (user_id, email) values (uid, mail) on conflict (user_id) do nothing;
  return 'pending';
end $$;

create or replace function public.approve_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can approve admins'; end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if (select count(*) from public.admins) >= public.max_admins() then
    raise exception 'Admin limit reached: only % admins are allowed. Remove one first.', public.max_admins();
  end if;
  if not exists (select 1 from public.admin_requests where user_id = p_user_id) then
    raise exception 'That account is not on the waiting list';
  end if;
  insert into public.admins (user_id, email)
    select id, email from auth.users where id = p_user_id
  on conflict (user_id) do nothing;
  delete from public.admin_requests where user_id = p_user_id;
end $$;

create or replace function public.reject_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can reject requests'; end if;
  delete from public.admin_requests where user_id = p_user_id;
end $$;

create or replace function public.remove_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_owner() then raise exception 'Only the owner can remove admins'; end if;
  if p_user_id = auth.uid() then raise exception 'The owner cannot be removed'; end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  delete from public.admins where user_id = p_user_id and role <> 'owner';
end $$;

-- Close registration for good once all admin seats are filled.
-- (If an admin is removed later, registration re-opens by itself.)
create or replace function public.pp_signup_guard()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from public.admins) >= public.max_admins() then
    raise exception 'Registration closed: all % admin seats are taken.', public.max_admins();
  end if;
  return new;
end $$;
drop trigger if exists pp_signup_guard_trg on auth.users;
create trigger pp_signup_guard_trg before insert on auth.users
  for each row execute function public.pp_signup_guard();

-- ---------- 2. Website content (one JSON document, key = 'site') ----
create table if not exists public.site_content (
  key        text primary key,
  data       jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 300000),
  updated_at timestamptz not null default now()
);
alter table public.site_content enable row level security;

drop policy if exists site_content_public_read on public.site_content;
create policy site_content_public_read on public.site_content
  for select to anon, authenticated using (true);

drop policy if exists site_content_admin_insert on public.site_content;
create policy site_content_admin_insert on public.site_content
  for insert to authenticated with check (public.is_admin());

drop policy if exists site_content_admin_update on public.site_content;
create policy site_content_admin_update on public.site_content
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.touch_updated_at()
returns trigger language plpgsql
set search_path = public
as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists site_content_touch on public.site_content;
create trigger site_content_touch before update on public.site_content
  for each row execute function public.touch_updated_at();

-- Version history: every save keeps the previous version (last 30) so a bad edit can be undone.
create table if not exists public.site_content_history (
  id       bigint generated always as identity primary key,
  key      text not null,
  data     jsonb not null,
  saved_at timestamptz not null default now()
);
alter table public.site_content_history enable row level security;

drop policy if exists site_content_history_admin_read on public.site_content_history;
create policy site_content_history_admin_read on public.site_content_history
  for select to authenticated using (public.is_admin());

create or replace function public.site_content_keep_history()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if old.data is distinct from new.data then
    insert into public.site_content_history (key, data) values (old.key, old.data);
    delete from public.site_content_history
     where key = old.key
       and id not in (select id from public.site_content_history where key = old.key order by id desc limit 30);
  end if;
  return new;
end $$;

drop trigger if exists site_content_history_trg on public.site_content;
create trigger site_content_history_trg after update on public.site_content
  for each row execute function public.site_content_keep_history();

insert into public.site_content (key, data) values ('site', '{}'::jsonb)
on conflict (key) do nothing;     -- empty = site shows its built-in default text until you save from the admin app

-- ---------- 3. Enquiries (contact form submissions) -----------------
create table if not exists public.enquiries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 2 and 80),
  phone       text not null check (phone ~ '^\+?[0-9 ()-]{7,20}$'),
  email       text check (email is null or (char_length(email) <= 120 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$')),
  service     text check (service  is null or char_length(service)  <= 120),
  location    text check (location is null or char_length(location) <= 80),
  message     text check (message  is null or char_length(message)  <= 1000),
  source      text not null default 'website' check (char_length(source) <= 30),
  status      text not null default 'new' check (status in ('new','contacted','done','spam')),
  admin_notes text check (admin_notes is null or char_length(admin_notes) <= 2000)
);
create index if not exists enquiries_created_idx on public.enquiries (created_at desc);
alter table public.enquiries enable row level security;

-- Anyone visiting the site may SUBMIT an enquiry (but only as a plain new one) ...
drop policy if exists enquiries_public_insert on public.enquiries;
create policy enquiries_public_insert on public.enquiries
  for insert to anon, authenticated
  with check (status = 'new' and admin_notes is null and source = 'website');

-- ... only admins may read / update / delete them.
drop policy if exists enquiries_admin_select on public.enquiries;
create policy enquiries_admin_select on public.enquiries
  for select to authenticated using (public.is_admin());

drop policy if exists enquiries_admin_update on public.enquiries;
create policy enquiries_admin_update on public.enquiries
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists enquiries_admin_delete on public.enquiries;
create policy enquiries_admin_delete on public.enquiries
  for delete to authenticated using (public.is_admin());

-- Simple flood guard: refuse if 15+ enquiries arrived in the last minute (stops a bot filling your database).
create or replace function public.enquiries_flood_guard()
returns trigger language plpgsql security definer
set search_path = public
as $$
begin
  if (select count(*) from public.enquiries where created_at > now() - interval '1 minute') >= 15 then
    raise exception 'Too many enquiries right now. Please try again in a minute.';
  end if;
  return new;
end $$;

drop trigger if exists enquiries_flood_guard_trg on public.enquiries;
create trigger enquiries_flood_guard_trg before insert on public.enquiries
  for each row execute function public.enquiries_flood_guard();

-- ---------- 4. Image storage (public bucket, only admins can upload) ----
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-images', 'site-images', true, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- (Files in a public bucket are viewable by URL without any policy.)
drop policy if exists pp_images_admin_select on storage.objects;
create policy pp_images_admin_select on storage.objects
  for select to authenticated using (bucket_id = 'site-images' and public.is_admin());

drop policy if exists pp_images_admin_insert on storage.objects;
create policy pp_images_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'site-images' and public.is_admin());

drop policy if exists pp_images_admin_update on storage.objects;
create policy pp_images_admin_update on storage.objects
  for update to authenticated using (bucket_id = 'site-images' and public.is_admin())
  with check (bucket_id = 'site-images' and public.is_admin());

drop policy if exists pp_images_admin_delete on storage.objects;
create policy pp_images_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'site-images' and public.is_admin());

-- ---------- 5. Lock down permissions (least privilege) ---------------
-- Start from zero, then give back only what the site and admin app need.
revoke all on public.admins, public.admin_requests, public.site_content,
              public.site_content_history, public.enquiries from anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select                 on public.site_content         to anon, authenticated;
grant insert, update         on public.site_content         to authenticated;
grant select                 on public.site_content_history to authenticated;
grant insert                 on public.enquiries            to anon, authenticated;
grant select, update, delete on public.enquiries            to authenticated;
grant select                 on public.admins               to authenticated;
grant select                 on public.admin_requests       to authenticated;

-- Functions: nobody by default; only signed-in users may call the ones the app needs.
revoke all on function public.max_admins()             from public, anon, authenticated;
revoke all on function public.is_admin()               from public, anon, authenticated;
revoke all on function public.is_owner()               from public, anon, authenticated;
revoke all on function public.request_admin()          from public, anon, authenticated;
revoke all on function public.approve_admin(uuid)      from public, anon, authenticated;
revoke all on function public.reject_admin(uuid)       from public, anon, authenticated;
revoke all on function public.remove_admin(uuid)       from public, anon, authenticated;
revoke all on function public.admins_guard()           from public, anon, authenticated;
revoke all on function public.admins_keep_owner()      from public, anon, authenticated;
revoke all on function public.pp_signup_guard()        from public, anon, authenticated;
revoke all on function public.touch_updated_at()       from public, anon, authenticated;
revoke all on function public.site_content_keep_history() from public, anon, authenticated;
revoke all on function public.enquiries_flood_guard()  from public, anon, authenticated;

grant execute on function public.is_admin()            to authenticated;
grant execute on function public.is_owner()            to authenticated;
grant execute on function public.request_admin()       to authenticated;
grant execute on function public.approve_admin(uuid)   to authenticated;
grant execute on function public.reject_admin(uuid)    to authenticated;
grant execute on function public.remove_admin(uuid)    to authenticated;

select 'Pure Palette setup complete. Open /admin/ and use "Create account" - the first account becomes the owner (max ' || public.max_admins() || ' admins).' as result;
