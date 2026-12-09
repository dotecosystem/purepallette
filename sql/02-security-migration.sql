-- =====================================================================
--  PURE PALETTE — 02 SECURITY MIGRATION   (idempotent, non-destructive)
--  Works for a FRESH install (after 01-base-schema.sql) and for an UPGRADE
--  of an existing install. No table is dropped, no row is deleted
--  (except security-log rows older than 90 days, which this file creates).
--
--  BEFORE RUNNING ON A LIVE PROJECT: take a backup (see docs/BACKUP_AND_RECOVERY.md).
--  Nothing here runs by itself. You paste it into Supabase -> SQL Editor.
-- =====================================================================

-- ---------- 0. A private schema the public API cannot reach ----------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------- 1. Security event log -------------------------------------
create table if not exists public.security_events (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  kind   text not null check (char_length(kind) <= 40),
  actor  uuid,
  detail text check (detail is null or char_length(detail) <= 300)
);
create index if not exists security_events_at_idx on public.security_events (at desc);
alter table public.security_events enable row level security;
drop policy if exists security_events_owner_read on public.security_events;
create policy security_events_owner_read on public.security_events
  for select to authenticated using (public.is_owner());

-- Writes happen ONLY through this function. Same kind+actor within 1 minute is skipped (log-flood protection).
-- NEVER pass passwords, tokens or keys in p_detail.
create or replace function private.log_event(p_kind text, p_detail text default null)
returns void language plpgsql security definer
set search_path = public
as $$
declare a uuid := auth.uid();
begin
  if exists (select 1 from public.security_events
              where kind = left(p_kind, 40) and actor is not distinct from a and at > now() - interval '1 minute') then
    return;
  end if;
  insert into public.security_events (kind, actor, detail) values (left(p_kind, 40), a, left(p_detail, 300));
  delete from public.security_events where at < now() - interval '90 days';
end $$;
revoke all on function private.log_event(text, text) from public, anon, authenticated;

-- ---------- 2. Owner provisioning & recovery (SQL Editor only) --------
-- These live in the private schema: the website / REST API cannot call them.
create or replace function private.provision_owner(p_email text)
returns text language plpgsql security definer
set search_path = public
as $$
declare uid uuid; cur_owner uuid;
begin
  select id into uid from auth.users
   where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if uid is null then
    raise exception 'No CONFIRMED account with that email. Create it first: Supabase -> Authentication -> Users -> Add user (tick "Auto Confirm User").';
  end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  select user_id into cur_owner from public.admins where role = 'owner';
  if cur_owner = uid then return 'already the owner'; end if;
  if cur_owner is not null then
    raise exception 'An owner already exists. To change owner use: select private.transfer_owner(''new@email'');';
  end if;
  if exists (select 1 from public.admins where user_id = uid) then
    update public.admins set role = 'owner' where user_id = uid;
  else
    insert into public.admins (user_id, email) values (uid, (select email from auth.users where id = uid)); -- trigger: first admin = owner
  end if;
  delete from public.admin_requests where user_id = uid;
  insert into public.security_events (kind, actor, detail) values ('owner_provisioned', uid, 'via SQL editor');
  return 'owner set';
end $$;

-- Recovery / hand-over: make another person the owner (old owner becomes a normal admin).
create or replace function private.transfer_owner(p_email text)
returns text language plpgsql security definer
set search_path = public
as $$
declare uid uuid;
begin
  select id into uid from auth.users
   where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
  if uid is null then raise exception 'No CONFIRMED account with that email.'; end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if not exists (select 1 from public.admins where user_id = uid) then
    if (select count(*) from public.admins) >= public.max_admins() then
      raise exception 'All % admin seats are taken. Remove an admin first.', public.max_admins();
    end if;
    insert into public.admins (user_id, email) values (uid, (select email from auth.users where id = uid));
  end if;
  update public.admins set role = 'admin' where role = 'owner' and user_id <> uid;   -- step 1: demote old owner
  update public.admins set role = 'owner' where user_id = uid;                       -- step 2: promote new owner
  delete from public.admin_requests where user_id = uid;
  insert into public.security_events (kind, actor, detail) values ('owner_transferred', uid, 'via SQL editor');
  return 'owner transferred';
end $$;
revoke all on function private.provision_owner(text) from public, anon, authenticated;
revoke all on function private.transfer_owner(text)  from public, anon, authenticated;

-- ---------- 3. Admin management: owner-only, returns a status ----------
-- (return type changes from void to text, so the old versions are replaced; no data is touched)
drop function if exists public.approve_admin(uuid);
drop function if exists public.reject_admin(uuid);
drop function if exists public.remove_admin(uuid);

create or replace function public.request_admin()
returns text language plpgsql security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); mail text; confirmed timestamptz; n int; had boolean;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if exists (select 1 from public.admins where user_id = uid) then return 'admin'; end if;
  select email, email_confirmed_at into mail, confirmed from auth.users where id = uid;
  if confirmed is null then return 'unconfirmed'; end if;
  if not exists (select 1 from public.admins where role = 'owner') then
    perform private.log_event('request_no_owner', mail);
    return 'no_owner';                       -- nobody can claim ownership through the API
  end if;
  select count(*) into n from public.admins;
  if n >= public.max_admins() then
    delete from public.admin_requests where user_id = uid;
    perform private.log_event('request_when_full', mail);
    return 'full';
  end if;
  had := exists (select 1 from public.admin_requests where user_id = uid);
  if not had and (select count(*) from public.admin_requests) >= 5 then
    perform private.log_event('request_queue_full', mail);
    return 'full';                           -- waiting list capped (stops spam)
  end if;
  insert into public.admin_requests (user_id, email) values (uid, mail) on conflict (user_id) do nothing;
  if not had then perform private.log_event('admin_requested', mail); end if;
  return 'pending';
end $$;

create or replace function public.approve_admin(p_user_id uuid)
returns text language plpgsql security definer
set search_path = public
as $$
declare mail text;
begin
  if not public.is_owner() then
    perform private.log_event('denied_approve_admin', 'caller is not the owner');
    return 'denied';
  end if;
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  if (select count(*) from public.admins) >= public.max_admins() then return 'full'; end if;
  select email into mail from public.admin_requests where user_id = p_user_id;
  if not found then return 'not_found'; end if;
  insert into public.admins (user_id, email)
    select id, email from auth.users where id = p_user_id and email_confirmed_at is not null
  on conflict (user_id) do nothing;
  delete from public.admin_requests where user_id = p_user_id;
  perform private.log_event('admin_approved', mail);
  return 'ok';
end $$;

create or replace function public.reject_admin(p_user_id uuid)
returns text language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_owner() then
    perform private.log_event('denied_reject_admin', 'caller is not the owner');
    return 'denied';
  end if;
  delete from public.admin_requests where user_id = p_user_id;
  perform private.log_event('admin_request_rejected', p_user_id::text);
  return 'ok';
end $$;

create or replace function public.remove_admin(p_user_id uuid)
returns text language plpgsql security definer
set search_path = public
as $$
declare mail text;
begin
  if not public.is_owner() then
    perform private.log_event('denied_remove_admin', 'caller is not the owner');
    return 'denied';
  end if;
  if p_user_id = auth.uid() then return 'owner_protected'; end if;      -- owner cannot remove / demote self
  perform pg_advisory_xact_lock(hashtext('pure_palette_admins'));
  select email into mail from public.admins where user_id = p_user_id and role <> 'owner';
  if not found then return 'not_found'; end if;
  delete from public.admins where user_id = p_user_id and role <> 'owner';
  perform private.log_event('admin_removed', mail);
  return 'ok';
end $$;

-- Only the owner (not every admin) may see who is waiting.
drop policy if exists admin_requests_read on public.admin_requests;
create policy admin_requests_read on public.admin_requests
  for select to authenticated using (user_id = auth.uid() or public.is_owner());

-- ---------- 4. Data integrity ---------------------------------------------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'site_content_key_check' and conrelid = 'public.site_content'::regclass) then
    alter table public.site_content add constraint site_content_key_check check (key = 'site') not valid;
  end if;
end $$;

-- Admins may change only the status and the private notes of an enquiry (never the visitor's own words).
revoke update on public.enquiries from authenticated;
grant update (status, admin_notes) on public.enquiries to authenticated;
revoke insert, update, delete, truncate on public.security_events from anon, authenticated;
revoke all on public.security_events from anon;
grant select on public.security_events to authenticated;

-- ---------- 5. Storage: admin-only, safe file names, no overwrite -------
-- File names must look like 1733650000000-my-photo.jpg  (no folders, no dots/slashes tricks, no SVG/HTML).
drop policy if exists pp_images_admin_insert on storage.objects;
create policy pp_images_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-images' and public.is_admin()
              and name ~ '^[0-9]{10,16}-[a-z0-9-]{1,60}\.(jpg|png|webp|gif)$');

-- No UPDATE policy = existing files can never be overwritten (a replacement is a new upload).
drop policy if exists pp_images_admin_update on storage.objects;

update storage.buckets
   set public = true, file_size_limit = 5242880,
       allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
 where id = 'site-images';

-- ---------- 6. Function privileges ----------------------------------------
revoke all on function public.request_admin()      from public, anon, authenticated;
revoke all on function public.approve_admin(uuid)  from public, anon, authenticated;
revoke all on function public.reject_admin(uuid)   from public, anon, authenticated;
revoke all on function public.remove_admin(uuid)   from public, anon, authenticated;
grant execute on function public.request_admin()      to authenticated;
grant execute on function public.approve_admin(uuid)  to authenticated;
grant execute on function public.reject_admin(uuid)   to authenticated;
grant execute on function public.remove_admin(uuid)   to authenticated;

select 'Security migration applied.' as result;
