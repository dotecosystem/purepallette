# Pure Palette — Security Audit & Hardening Report

Scope: every file in this repository (HTML, CSS, JS, SQL, Cloudflare config, Pages Function).
Date of work: 9 December 2026. **No claim is made that the system is unhackable.** Section 5 lists what was *not* tested and the risks that remain.

## 1. Findings and fixes

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | **Critical** | **First-registration takeover.** `request_admin()` made whichever account called it first the owner. Anyone who knew the site URL + (public) Supabase URL/key could race the real owner. | Ownership can no longer be claimed through the API. The owner is provisioned **only from the SQL Editor** (`private.provision_owner`, needs a confirmed, pre-created user). `request_admin()` returns `no_owner` when no owner exists. `private` schema is unreachable from the REST API. Recovery: `private.transfer_owner`. |
| 2 | **High** | **Publishing the repo root would publish SQL, docs and function source** (earlier instructions used output dir `/`). | Site moved to `public/`; build output directory is `public`. Test asserts sql/docs/functions are not inside the web root. |
| 3 | **High** | **Direct, unauthenticated enquiry inserts** with only a global 15/min limit: a bot could fill the DB or lock real customers out. | Cloudflare Turnstile (server-verified) → Pages Function → `submit_enquiry()` guarded by a gateway secret (hash stored in DB). Per-IP limit (3 / 10 min, 15 / day, IP stored only as SHA-256), duplicate detection, spam heuristics (stored as `spam`), global flood limit, strict server-side validation, size caps. `05-enquiry-lockdown.sql` then removes the direct-insert path. |
| 4 | Medium | Owner-only rules were not enforced for *reading* the waiting list; denied attempts left no trace (exceptions roll back logging). | Admin RPCs return a status (`ok/denied/full/not_found/owner_protected`) and log denials to `security_events` (owner-readable only, append-only via a private function, 90-day retention, same-event throttling). |
| 5 | Medium | Admins could rewrite *any column* of an enquiry (including the visitor's words). | Column-level grant: admins may update only `status` and `admin_notes`. |
| 6 | Medium | Storage: any file name accepted; an UPDATE policy allowed overwriting existing files. | Insert policy requires `^[0-9]{10,16}-[a-z0-9-]{1,60}\.(jpg\|png\|webp\|gif)$` (no folders, traversal, double extensions, svg/html); **no UPDATE policy**; bucket keeps 5 MB limit and image-only MIME list. |
| 7 | Medium | URL handling used block-lists (`javascript:`) and allowed `data:image/*` (incl. SVG) as link/image values. | Allow-lists on site and in admin validation: links = http(s)/mailto/tel/#/same-site path; images = https/same-site path/raster data URI. Backslashes, control characters and `//` rejected. E2E test injects hostile content and proves nothing executes. |
| 8 | Medium | Service worker cached any same-origin GET under `/admin/`; caches survived logout. | Allow-list of static shell files only; `no-store` responses never cached; **all caches wiped on sign-out**; old caches deleted on update. Admin responses are `Cache-Control: no-store`. |
| 9 | Medium | Auth lifecycle: logout scope unclear, no idle timeout, weak password rule, no captcha hook. | Sign out (this device / all devices), 60-minute idle auto-logout, 10-char letters+numbers password rule, friendly 429 handling, Turnstile token sent on login/sign-up/reset (enable CAPTCHA in Supabase to enforce). |
| 10 | Low | One CSP for everything; `no-cache` on admin; no HSTS. | Per-route CSP (`script-src 'self'` + Turnstile only; **no** `unsafe-inline`/`unsafe-eval` for scripts; `connect-src` limited to self + this Supabase project), `frame-ancestors 'none'`, HSTS, nosniff, Referrer-Policy, Permissions-Policy, COOP, noindex for `/admin/`. |
| 11 | Low | Destructive admin actions: Reject had no confirmation. | Confirm dialogs on Reject, Remove, Approve, Sign-out-everywhere, backup download. |
| 12 | Low | Hard-coded footer year; sample photos/phone mismatch (content issues, not security). | Dynamic year. Phone number mismatch flagged to owner in README of the previous delivery. |
| — | Verified OK | No `eval`/`new Function`; `innerHTML` only with `esc()`-encoded values or constant strings; all admin DOM built with `textContent`; CSV export neutralises `= + - @`; no secrets in any served file; RLS enabled on all tables; privileged functions have fixed `search_path`; EXECUTE revoked from `public`/`anon` on everything except what is needed; SQL uses no dynamic SQL. | — |

### Owner/admin design (answers to the brief)
- Only the explicitly provisioned account is owner; others need **owner** approval; hard cap of **3** admins enforced by trigger + functions + signup guard (even raw SQL cannot exceed it).
- Race conditions: all admin-changing paths take the same advisory lock inside the transaction.
- Owner cannot remove or demote themselves (no such function exists; `remove_admin` refuses the owner). If the owner's *account* is deleted, the oldest admin is auto-promoted so the site is never ownerless.

## 2. Token storage (localStorage) — evaluation, not implemented
Access/refresh tokens live in `localStorage`. **Risk:** any script running on the admin origin (XSS) can read them; HttpOnly cookies would prevent theft of the token.
**Why not changed now:** with a browser talking straight to Supabase, HttpOnly cookies are impossible; it needs a backend-for-frontend. A half-measure in client JS would not add protection.
**Mitigations in place:** strict script CSP (no inline/eval, no third-party script except Turnstile), no third-party libraries, all dynamic content escaped, 60-minute idle logout, short-lived access tokens, global sign-out, cache wipe on logout.
**Migration design (if you want it later):** Pages Functions `/api/auth/*` (login, refresh, logout) call Supabase Auth server-side and set `__Host-` cookies (`HttpOnly; Secure; SameSite=Strict; Path=/`); every admin data/storage call goes through `/api/admin/*` proxy functions that read the cookie, attach the bearer token, enforce an Origin check and a CSRF header; the browser never sees a token; RLS stays as the final authority. Roughly: 6–8 functions + replacing `supabase.js` calls. Do it when the admin population or data sensitivity grows.

## 3. Cloudflare Turnstile / Functions
Secrets only in Cloudflare variables (never in JS or the repo). The function: Origin allow-list (CSRF), JSON-only, 4 KB body cap, validation, server-side Turnstile `siteverify`, forwards visitor IP, generic errors, `no-store`, **fails closed** (503) if misconfigured. Browser-side limits (30-second pause, honeypot) are UX only — the real limits are in the function and database.

## 4. Logging & monitoring
`security_events` (owner sees it in Account → Security log): owner provisioned/transferred, admin requested/approved/rejected/removed, denied owner-only actions, requests when full / no owner, bad gateway secret, enquiry rate-limited / flood / marked spam. Never stores passwords, tokens or keys.
**Not captured by this table (use Supabase dashboard logs):** failed logins (Authentication → Logs), storage upload errors (Storage/API logs), raw REST errors. Review monthly; enable Supabase email alerts if your plan has them.

## 5. Tests — what was actually executed
Results are in `tests/RESULTS.txt`: **DB 110/110, Function 29/29, Browser 61/61** in a local sandbox.
- *DB* (`tests/db-tests.sh`): real PostgreSQL 16 with Supabase-like stubs (roles `anon`/`authenticated`, `auth.users`, `auth.uid()`, `storage.*`). Fresh install, upgrade from the original v1 install (data preserved), idempotent re-runs, takeover attempt, owner/admin rules, 3-admin cap, signup closing, RLS and privilege attacks for `anon` and `authenticated`, storage policy attacks, gateway rate limit/duplicate/spam, lockdown.
- *Function*: mocked `fetch` (CSRF, size, validation, Turnstile failure, secret handling, fail-closed).
- *Browser*: Chromium with the real files and the real `_headers` parsed by a test server; Supabase/Turnstile mocked. Headers, CSP violations, XSS payloads, admin flows, confirmations, SW cache contents, logout cleanup, session expiry, idle timeout, CSV, backup.

**NOT tested (cannot be, from here):** the real Supabase project (GoTrue behaviour, the `auth.users` trigger on your real instance, real Auth rate limits/captcha), the real Cloudflare network (Pages Functions runtime, real Turnstile, HSTS, header joining, custom domains), real email delivery, iOS/Android PWA install, penetration testing by a third party. "CSRF" for the admin REST calls is not applicable (bearer tokens, no cookies); for the function it is covered by the Origin check. Rate limiting of Supabase Auth (brute force) relies on Supabase's own limits + CAPTCHA once you enable it.
**Please run after deployment:** the launch checklist below, in particular items 6–10.

## 6. Residual risks
1. Tokens in localStorage (section 2).
2. `style-src 'unsafe-inline'` (inline `style=` attributes in HTML). Script injection is still blocked; CSS injection could only alter appearance/limited exfiltration.
3. Google Fonts are third-party CSS/fonts without SRI. Self-hosting the fonts removes this.
4. `img-src https:` so admins can use any https image; an attacker-chosen image URL could act as a tracking pixel.
5. Storage MIME check relies on the declared content type; the admin app re-encodes JPEG/PNG/WebP via canvas, but a malicious admin or direct API call by an admin could upload a mislabeled file. Only admins can upload, SVG/HTML names are refused by policy, and `nosniff` applies on your own domain (not on the Supabase storage domain).
6. Trusted admins are fully trusted (can deface the site and read all enquiries). Limit to people you trust; 2FA on their email.
7. Until 3 admins exist, anyone can create an *unapproved* Supabase account (they can do nothing; waiting list capped at 5; enable CAPTCHA + Confirm email to limit junk).
8. Per-IP limits use `CF-Connecting-IP`: reliable behind Cloudflare, but several customers behind one carrier NAT share limits (3 per 10 min).
9. Enquiry form depends on Cloudflare Functions + Turnstile being up; the page also shows Call/WhatsApp as fallback.
10. Supabase plan limits: backups/PITR, leaked-password protection and session time-boxing depend on plan.
11. Human factors: weak owner password, phished email, unprotected GitHub/Cloudflare/Supabase accounts (enable 2FA).

## 7. Production launch checklist
1. ☐ 2FA on GitHub, Cloudflare, Supabase, and the owner's email. Repo private.
2. ☐ Backup taken (README → Backup). SQL 01 → 02 (→ 03 for fresh) run without errors.
3. ☐ Supabase: Confirm email ON, min password 10, anonymous sign-ins OFF, Site URL/redirects set.
4. ☐ Turnstile widget created for the real hostname(s); site key in `config.js`.
5. ☐ Cloudflare Pages: output dir `public`, 4 variables set, redeployed.
6. ☐ `https://YOUR-SITE/` loads; browser console shows no CSP errors.
7. ☐ `/admin/` → sign in as owner; Account shows "Owner"; Security log loads.
8. ☐ Send a test enquiry from a phone → appears in Enquiries; then run `05-enquiry-lockdown.sql`; send another → still works.
9. ☐ Sign-up as a second user → appears as Waiting → owner approves → can edit content; the second user cannot approve/remove anyone.
10. ☐ With 3 admins: a fourth sign-up is refused ("Registration closed").
11. ☐ Check headers: `curl -I https://YOUR-SITE/admin/` → `content-security-policy`, `cache-control: no-store`, `x-robots-tag: noindex`.
12. ☐ Supabase → Authentication → Attack Protection: CAPTCHA (Turnstile) enabled; test a login still works.
13. ☐ Replace sample photos, confirm phone numbers, add custom domain, re-test 6–8 on the domain.
14. ☐ Calendar: monthly "Download backup (JSON)" + glance at Security log and Supabase Auth logs.
