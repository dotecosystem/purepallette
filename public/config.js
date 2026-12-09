/* Pure Palette — Supabase connection (public values only).
   The publishable key is safe in frontend code because Row Level Security
   protects the data. NEVER put a secret key in this file. */
window.PP_CONFIG = {
  SUPABASE_URL: "https://sfvpyyzccrsyvdcuacte.supabase.co",
  SUPABASE_KEY: "sb_publishable_bDDXLnK7UWUtpO6G8q3AYA_VCHNw1IL",
  CONTENT_KEY: "site",
  BUCKET: "site-images",
  /* Cloudflare Turnstile PUBLIC site key (safe to publish). Leave "" until you have created the widget. */
  TURNSTILE_SITEKEY: "0x4AAAAAAAGn5LP8_PzS6TWJC",
  ENQUIRY_ENDPOINT: "/api/enquiry"
};
