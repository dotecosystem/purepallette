-- =====================================================================
--  PURE PALETTE — OPTIONAL: make an existing login an admin by SQL
--  (Normally NOT needed: just use "Create account" in /admin/ — the first
--   account becomes the owner and later accounts are approved inside the app.)
--
--  FIRST create your login:
--    Dashboard → Authentication → Users → Add user → Create new user
--    Enter your email + a strong password, tick "Auto Confirm User", Create.
--
--  THEN replace the email on the line marked  <<<  and Run this query.
-- =====================================================================
do $$
declare
  admin_email text := 'YOUR_EMAIL_HERE@example.com';   -- <<< put the SAME email you used above
  uid uuid;
begin
  select id into uid from auth.users where lower(email) = lower(admin_email);
  if uid is null then
    raise exception 'No user found with email %. Create the user first (Authentication → Users → Add user).', admin_email;
  end if;
  insert into public.admins (user_id, email) values (uid, admin_email)
  on conflict (user_id) do nothing;
end $$;

select a.email, a.created_at from public.admins a;   -- you should see your email listed
