-- =====================================================================
--  PURE PALETTE — Supabase setup
--  Supabase Dashboard → SQL Editor → New query → paste ALL of this → Run
--  Safe to run more than once (re-run it to upgrade an older install).
-- =====================================================================

-- ---------- 1. Admins (who may log in to the admin app) -------------
create table if not exists public.admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;

create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

drop policy if exists admins_read_self on public.admins;
drop policy if exists admins_read on public.admins;
create policy admins_read on public.admins
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
-- (No insert/update/delete policies on purpose: admins are added only through the safe functions below.)

-- Requests from people who created an account and are waiting for approval
create table if not exists public.admin_requests (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  created_at timestamptz not null default now()
);
alter table public.admin_requests enable row level security;
drop policy if exists admin_requests_read on public.admin_requests;
create policy admin_requests_read on public.admin_requests
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- Called by the admin app right after someone signs in:
--   * if NO admin exists yet, the first account becomes the owner/admin
--   * otherwise the account is put on the waiting list for an existing admin to approve
create or replace function public.request_admin()
returns text language plpgsql security definer
set search_path = public
as $$
declare uid uuid := auth.uid(); mail text;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.admins where user_id = uid) then return 'admin'; end if;
  select email into mail from auth.users where id = uid;
  if not exists (select 1 from public.admins) then
    insert into public.admins (user_id, email) values (uid, mail);
    delete from public.admin_requests where user_id = uid;
    return 'admin';
  end if;
  insert into public.admin_requests (user_id, email) values (uid, mail) on conflict (user_id) do nothing;
  return 'pending';
end $$;

create or replace function public.approve_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can approve accounts'; end if;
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
  if not public.is_admin() then raise exception 'Only admins can reject accounts'; end if;
  delete from public.admin_requests where user_id = p_user_id;
end $$;

create or replace function public.remove_admin(p_user_id uuid)
returns void language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can remove admins'; end if;
  if p_user_id = auth.uid() then raise exception 'You cannot remove yourself'; end if;
  delete from public.admins where user_id = p_user_id;
end $$;

revoke all on function public.request_admin()        from public;
revoke all on function public.approve_admin(uuid)    from public;
revoke all on function public.reject_admin(uuid)     from public;
revoke all on function public.remove_admin(uuid)     from public;
grant execute on function public.request_admin()     to authenticated;
grant execute on function public.approve_admin(uuid) to authenticated;
grant execute on function public.reject_admin(uuid)  to authenticated;
grant execute on function public.remove_admin(uuid)  to authenticated;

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
returns trigger language plpgsql as $$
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

-- ---------- 5. Table permissions (needed if "auto-expose tables" is off) ----
grant usage on schema public to anon, authenticated;
grant select                 on public.site_content         to anon, authenticated;
grant insert, update         on public.site_content         to authenticated;
grant select                 on public.site_content_history to authenticated;
grant insert                 on public.enquiries            to anon, authenticated;
grant select, update, delete on public.enquiries            to authenticated;
grant select                 on public.admins               to authenticated;
grant select                 on public.admin_requests       to authenticated;

select 'Pure Palette setup complete. Open /admin/ and use "Create account" - the first account becomes the owner.' as result;
