# Supabase setup (PurePallette enquiry form)

1. supabase.com -> New project (create under the CLIENT's own account, or yours then transfer).
2. SQL Editor -> paste `supabase/schema.sql` -> Run.
3. Project Settings -> API:
   - Project URL      -> config.js `supabaseUrl`
   - `anon` `public`  -> config.js `supabaseAnonKey`
   - DO NOT use the `service_role` key in the website. Ever.
4. Test: open contact.html, submit an enquiry, check Table Editor -> enquiries.
5. Optional: Database > Webhooks / Edge Function to email or notify the owner on new rows.

Security notes
- The anon key is meant to be public, because RLS allows INSERT only.
- Visitors cannot read other people's enquiries.
- Hidden honeypot field blocks simple bots. For heavy spam, add Cloudflare Turnstile later.
- When hosting (Netlify/Vercel/cPanel) just upload the folder; no build step.
