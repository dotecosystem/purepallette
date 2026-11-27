-- PurePallette enquiries table. Run once in Supabase Dashboard > SQL Editor.
create table if not exists public.enquiries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  name        text not null check (char_length(name) between 1 and 120),
  phone       text not null check (char_length(phone) between 5 and 30),
  email       text check (email is null or char_length(email) <= 160),
  service     text not null check (char_length(service) between 1 and 120),
  location    text check (location is null or char_length(location) <= 200),
  message     text check (message is null or char_length(message) <= 2000),
  source_page text check (source_page is null or char_length(source_page) <= 60),
  status      text not null default 'new'
);

alter table public.enquiries enable row level security;

-- Website visitors (anon key) may ONLY insert. They cannot read, edit or delete.
drop policy if exists "anon can insert enquiries" on public.enquiries;
create policy "anon can insert enquiries"
  on public.enquiries for insert to anon
  with check (status = 'new');

grant insert on public.enquiries to anon;
-- Owner reads enquiries in Dashboard > Table Editor (service role, never exposed to the site).
