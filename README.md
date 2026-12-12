# Pure Palette — Website + Admin PWA (Supabase · GitHub · Cloudflare Pages)

```
public/      ← the website (index.html) and the admin app (public/admin/)  — this is what gets published
functions/   ← Cloudflare Pages Function  /api/enquiry  (verifies Turnstile, then writes the enquiry)
sql/         ← Supabase SQL, run by YOU in the SQL Editor, in numbered order
docs/        ← SECURITY_AUDIT.md, BACKUP_AND_RECOVERY.md
tests/       ← test suites + RESULTS.txt (what was actually executed)
```
**Only `public/` is published.** SQL, docs and function source are never served as web files.
(Earlier instructions said "build output directory `/`". That was wrong for this layout — use `public`.)

## 0. Before anything: protect the three accounts
Turn on **2-factor authentication** for GitHub, Cloudflare and Supabase. Whoever controls these controls the site. Make the GitHub repo **private**.

## 1. Supabase (nothing here runs automatically — you paste each file)
**Back up first if the project already holds data** (docs/BACKUP_AND_RECOVERY.md).

| Situation | Run, in this order |
|---|---|
| **Fresh install** | `01-base-schema.sql` → `02-security-migration.sql` → create the owner user (see file 03) → `03-provision-owner.sql` |
| **Upgrade** (you already ran an older setup and have an admin) | `01-base-schema.sql` → `02-security-migration.sql`. Skip 03: your oldest admin automatically becomes the owner. |
| **Enquiry protection** (both) | `04-enquiry-gateway.sql` → set the gateway secret → deploy Cloudflare (step 2) → test → `05-enquiry-lockdown.sql` |

All files are safe to re-run and never drop tables or delete your content.

**Owner provisioning (fresh install).** Authentication → Users → *Add user* → *Create new user* with your email, a strong password, **Auto Confirm User** ticked. Then put the same email into `03-provision-owner.sql` and Run. Nobody can become owner through the website or API.
**Gateway secret.** Generate 40+ random characters (password manager) and run once: `select private.set_gateway_secret('...');` — keep the same string for Cloudflare (`ENQUIRY_GATEWAY_SECRET`).

**Authentication settings (Dashboard → Authentication):**
- Providers → Email: **Confirm email ON**, minimum password length **10**. Anonymous sign-ins **OFF**.
- URL Configuration: Site URL `https://YOUR-SITE/admin/`, add the same under Redirect URLs (plus your custom domain's `/admin/`).
- Attack Protection: enable **CAPTCHA** → Cloudflare Turnstile with the same secret as step 2 (the admin login already sends the token).
- Prefer "Secure password change" / re-authentication if your plan offers it. Session time-boxing and leaked-password checks are plan-dependent features — enable if available.

## 2. Cloudflare Turnstile + Pages
1. Cloudflare → Turnstile → *Add widget* for your site hostname(s). Copy the **site key** (public) and **secret key** (private).
2. Put the site key into `public/config.js` → `TURNSTILE_SITEKEY` and commit.
3. GitHub: push this whole folder to the repo root.
4. Cloudflare → Workers & Pages → Create → Pages → Connect to Git → pick the repo.
   Framework preset **None** · Build command **(empty)** · **Build output directory: `public`**.
5. Project → Settings → Variables and Secrets (Production **and** Preview if you use previews):

   | Name | Type | Value |
   |---|---|---|
   | `TURNSTILE_SECRET` | **Secret** | Turnstile secret key |
   | `ENQUIRY_GATEWAY_SECRET` | **Secret** | the string from `set_gateway_secret` |
   | `SUPABASE_URL` | Plain | `https://sfvpyyzccrsyvdcuacte.supabase.co` |
   | `SUPABASE_PUBLISHABLE_KEY` | Plain | same publishable key as in `config.js` |
   | `ALLOWED_ORIGINS` | Plain (optional) | extra origins, e.g. `https://www.yourdomain.com` |

   Redeploy after adding variables. **The enquiry endpoint fails closed** (HTTP 503) until all four required values exist.
6. Custom domain: Pages → Custom domains. Add the domain in Turnstile and Supabase redirect URLs too. The CSP in `public/_headers` is domain-independent; it only names the Supabase project.
7. Test on the live site: send an enquiry → it appears in Admin → Enquiries. **Only then** run `05-enquiry-lockdown.sql`.

## 3. First login
Open `/admin/`, sign in as the owner. Other people: *Create account* → they appear under Account → Admin users → the owner approves (max 3 admins in total; at 3, registration closes).

## 4. Production launch checklist
See the end of `docs/SECURITY_AUDIT.md`.

## Changing the Supabase project
Update `public/config.js` **and** the Supabase hostname inside `public/_headers`, otherwise the browser's CSP blocks the connection.
