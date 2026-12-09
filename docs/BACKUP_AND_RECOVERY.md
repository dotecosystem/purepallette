# Backup & recovery

## What matters
1. **Website content** (`site_content`, plus the last 30 versions in `site_content_history`)
2. **Enquiries** (`enquiries`) — customer names and phone numbers
3. **Images** (Storage bucket `site-images`)
4. **Code** — GitHub (every deploy is a commit)

## Before any SQL migration on a live project
- Supabase → Database → Backups: note the latest backup (daily backups are plan-dependent; free projects may not have downloadable ones).
- Admin app → Account → **Download backup (JSON)** — content + all enquiries. Store it somewhere private (it contains personal data).
- Optional full dump from your own computer (needs the DB connection string from Supabase → Connect; keep it secret):
  `pg_dump "<connection-string>" --no-owner --format=custom -f pure-palette.dump`
- Images: Dashboard → Storage → site-images → download, or keep the originals; the site can also be rebuilt from the originals.

## Routine
- Monthly: Download backup (JSON) from the admin app. Keep the last 3.
- After large content edits: Version history in Admin → Website can restore any of the last 30 saves.

## Recovery
| Problem | Fix |
|---|---|
| Bad content edit | Admin → Website → Version history → restore |
| Owner forgot password | Supabase → Authentication → Users → Send password recovery / set password |
| Owner lost the email account or leaves | Create + confirm the new person's user, then in SQL Editor: `select private.transfer_owner('new@email');` |
| An admin's account is compromised | Owner: Account → Admin users → Remove, and Supabase → Users → delete / reset that user; "Sign out on all devices" |
| Everything lost | New Supabase project → run sql/01–05 → restore content by pasting the JSON `site_content[0].data` into the table row (`site_content` key `site`) and re-inserting enquiries from the JSON |
| Bad deploy | Cloudflare Pages → Deployments → roll back to the previous deployment |
| Gateway secret leaked | `select private.set_gateway_secret('new-long-random');` and update the Cloudflare secret |
