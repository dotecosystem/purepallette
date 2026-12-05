PURE PALETTE — WEBSITE + ADMIN APP (Supabase + GitHub Pages)
============================================================

WHAT IS IN THIS FOLDER
  index.html, style.css, script.js   the public website (one-page)
  content.js                         loads editable text/images from Supabase + enquiry form
  config.js                          Supabase URL + publishable key (already filled in)
  supabase.js / defaults.js          hand-rolled Supabase client / default site content
  admin/                             the admin app  ->  yoursite/admin/
  supabase-setup.sql                 SQL to run once (tables, security, accounts, image storage)
  supabase-make-admin.sql            optional: make an existing login admin by SQL

ONE-TIME SETUP (about 10 minutes)
  1. Supabase -> SQL Editor -> New query -> paste supabase-setup.sql -> Run.
     (Already ran an older version? Just run this newer file again - it is safe.)
  2. Publish on GitHub Pages (below) and open  .../admin/
  3. Tap "Create account" and register with your email + password.
     The FIRST account created becomes the owner/admin automatically.
     Do this straight away, before sharing the link with anyone.
  4. If Supabase asks you to confirm the email: open the link in your mail, then sign in.
     (Easier: Supabase -> Authentication -> Sign In / Providers -> Email -> turn OFF
      "Confirm email". Supabase's free email sender allows only a few mails per hour.)
  5. Supabase -> Authentication -> URL Configuration:
       Site URL            https://YOUR-USERNAME.github.io/YOUR-REPO/admin/
       Redirect URLs       https://YOUR-USERNAME.github.io/YOUR-REPO/admin/
     (needed for the confirmation / "Forgot password" email links)

MORE ADMINS
  Anyone can press "Create account", but a new account can NOT change anything until
  an existing admin opens Account -> Admin users and taps Approve. Admins can also be
  removed there. (supabase-make-admin.sql is only an optional SQL shortcut.)

GITHUB PAGES
  1. github.com -> New repository (e.g. pure-palette), Public.
  2. Upload EVERYTHING in this folder (index.html at the top level, admin/ folder
     included, and the hidden .nojekyll file).
  3. Repo -> Settings -> Pages -> Source: "Deploy from a branch" -> Branch: main,
     folder: / (root) -> Save. After ~1 minute:
       Website  https://YOUR-USERNAME.github.io/YOUR-REPO/
       Admin    https://YOUR-USERNAME.github.io/YOUR-REPO/admin/
  Custom domain: Settings -> Pages -> Custom domain (then use that domain in the
  Supabase URL settings above).

USING THE ADMIN APP
  Enquiries : every form submission, with call / WhatsApp buttons, status
              (new / contacted / done / spam), private notes, search, CSV export.
  Website   : edit everything - announcement banner (offers/notices), hero banner photo,
              logo, menu & footer labels, welcome line, services, about photo, gallery
              photos, locations, phone numbers, WhatsApp, email, Instagram, form texts,
              Google title/description. Press
              "Save & publish" - the site updates instantly. "Version history"
              restores any of the last 30 saves.
  Images    : upload photos (auto-resized), reuse them anywhere.
  Account   : change password, approve / remove admin users.

SECURITY NOTES
  - config.js holds only the PUBLISHABLE key. Never put a secret / service_role key
    in any file in this folder.
  - Visitors can only (a) read the site content and (b) submit an enquiry.
    Only the admin account can read enquiries, edit content or upload images
    (enforced by Row Level Security in the SQL, not by hiding the admin page).
  - Enquiry form has a hidden bot trap, a 30-second per-device limit and a
    database limit of 15 enquiries per minute.

CONTACT DETAILS SUPPLIED
Jince (Owner): +91 92490 43858 - call / WhatsApp
Nissy (Owner): +91 70254 06014 in the old README, but the website had 70254 00614.
  -> The website still shows 70254 00614. Check which is correct and fix it in
     Admin -> Website -> Contact & Form -> Phone numbers.
Instagram: @_purepalette_26   Email: purepalette26@gmail.com

(c) 2026 Pure Palette. Designed and Developed by DOT Ecosystem.
