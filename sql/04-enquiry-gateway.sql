-- =====================================================================
--  PURE PALETTE — 04 ENQUIRY GATEWAY  (additive; the old form keeps working until you run 05)
--  Adds the server-side function that the Cloudflare Pages Function calls AFTER it has verified
--  the Cloudflare Turnstile token. Run once. Safe to re-run (it never changes an existing secret
--  unless you call private.set_gateway_secret yourself).
-- =====================================================================
create table if not exists private.gateway_secret (
  id          int primary key check (id = 1),
  secret_hash bytea not null
);

-- You call this ONCE from the SQL Editor with a long random string (e.g. 40+ random characters from a
-- password manager). The same string goes into Cloudflare as ENQUIRY_GATEWAY_SECRET. Only its hash is stored.
create or replace function private.set_gateway_secret(p_secret text)
returns text language plpgsql security definer
set search_path = public
as $$
begin
  if p_secret is null or char_length(p_secret) < 32 then raise exception 'Use at least 32 characters.'; end if;
  insert into private.gateway_secret (id, secret_hash) values (1, sha256(convert_to(p_secret, 'utf8')))
  on conflict (id) do update set secret_hash = excluded.secret_hash;
  return 'gateway secret stored (hash only)';
end $$;
revoke all on function private.set_gateway_secret(text) from public, anon, authenticated;

create table if not exists private.enquiry_meta (
  enquiry_id uuid primary key references public.enquiries(id) on delete cascade,
  ip_hash    text not null,
  msg_hash   text not null,
  phone_norm text not null,
  created_at timestamptz not null default now()
);
create index if not exists enquiry_meta_ip_idx    on private.enquiry_meta (ip_hash, created_at desc);
create index if not exists enquiry_meta_phone_idx on private.enquiry_meta (phone_norm, msg_hash, created_at desc);

create or replace function public.submit_enquiry(
  p_secret text, p_ip text, p_name text, p_phone text,
  p_email text, p_service text, p_location text, p_message text)
returns text language plpgsql security definer
set search_path = public
as $$
declare
  ok   boolean;
  ipk  text;  mh text;  ph text;  st text := 'new';  new_id uuid;
  n_name text := btrim(coalesce(p_name,''));
  n_phone text := regexp_replace(coalesce(p_phone,''), '[^0-9+]', '', 'g');
  n_email text := nullif(btrim(coalesce(p_email,'')), '');
  n_service text := nullif(btrim(coalesce(p_service,'')), '');
  n_location text := nullif(btrim(coalesce(p_location,'')), '');
  n_message text := nullif(btrim(coalesce(p_message,'')), '');
  links int;
begin
  -- 1. caller must know the gateway secret (only the Cloudflare Function does)
  select (secret_hash = sha256(convert_to(coalesce(p_secret,''), 'utf8'))) into ok from private.gateway_secret where id = 1;
  if ok is not true then
    perform private.log_event('enquiry_bad_gateway_secret', null);
    return 'forbidden';
  end if;
  -- 2. strict validation (the table has its own checks too)
  if char_length(n_name) not between 2 and 80
     or n_name ~ '[<>]|https?://' then return 'invalid'; end if;
  if n_phone !~ '^\+91[6-9][0-9]{9}$' then return 'invalid'; end if;
  if n_email is not null and (char_length(n_email) > 120 or n_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$') then return 'invalid'; end if;
  if char_length(coalesce(n_service,'')) > 120 or char_length(coalesce(n_location,'')) > 80
     or char_length(coalesce(n_message,'')) > 1000 then return 'invalid'; end if;
  -- 3. rate limits (per visitor IP hash, and global)
  ipk := encode(sha256(convert_to(coalesce(nullif(p_ip,''),'unknown'), 'utf8')), 'hex');
  perform pg_advisory_xact_lock(hashtext('pp_enquiry_' || ipk));
  if (select count(*) from private.enquiry_meta where ip_hash = ipk and created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from private.enquiry_meta where ip_hash = ipk and created_at > now() - interval '24 hours') >= 15 then
    perform private.log_event('enquiry_rate_limited', null);
    return 'rate_limited';
  end if;
  if (select count(*) from public.enquiries where created_at > now() - interval '1 minute') >= 30 then
    perform private.log_event('enquiry_global_flood', null);
    return 'busy';
  end if;
  -- 4. duplicate protection (same phone + same message within 30 minutes)
  mh := encode(sha256(convert_to(lower(coalesce(n_message,'')), 'utf8')), 'hex');
  ph := n_phone;
  if exists (select 1 from private.enquiry_meta where phone_norm = ph and msg_hash = mh and created_at > now() - interval '30 minutes') then
    return 'duplicate';
  end if;
  -- 5. simple spam heuristics: stored as status 'spam' (visible to admins, easy to delete), visitor sees success
  links := coalesce(array_length(regexp_split_to_array(lower(coalesce(n_message,'')), 'https?://|www\.'), 1), 1) - 1;
  if links >= 2 or lower(coalesce(n_message,'')) ~ '(viagra|casino|crypto|bitcoin|loan offer|seo service)' then
    st := 'spam';
    perform private.log_event('enquiry_marked_spam', null);
  end if;
  insert into public.enquiries (name, phone, email, service, location, message, source, status)
  values (n_name, n_phone, n_email, n_service, n_location, n_message, 'website', st)
  returning id into new_id;
  insert into private.enquiry_meta (enquiry_id, ip_hash, msg_hash, phone_norm) values (new_id, ipk, mh, ph);
  return 'ok';
end $$;

revoke all on function public.submit_enquiry(text,text,text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_enquiry(text,text,text,text,text,text,text,text) to anon;

-- NEXT: run, once, with your own random string:
--   select private.set_gateway_secret('PASTE-A-LONG-RANDOM-STRING-HERE');
select 'Enquiry gateway installed. Now store the gateway secret (see comment above).' as result;
