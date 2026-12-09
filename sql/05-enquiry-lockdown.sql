-- =====================================================================
--  PURE PALETTE — 05 ENQUIRY LOCKDOWN   (run LAST, only after the Cloudflare Function works)
--  After this, the ONLY way to create an enquiry is website form -> Turnstile -> Cloudflare
--  Function -> submit_enquiry(). Direct calls to the Supabase REST API are refused.
--  Test first: send an enquiry from the live site and see it in the admin app.
--  To undo (emergency): re-run the "enquiries_public_insert" section of 01-base-schema.sql.
-- =====================================================================
drop policy if exists enquiries_public_insert on public.enquiries;
revoke insert on public.enquiries from anon, authenticated;
select 'Direct enquiry inserts are now blocked; only the gateway can create enquiries.' as result;
