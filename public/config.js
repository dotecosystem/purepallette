/* Pure Palette — Supabase connection (public values only).
   The publishable key is safe in frontend code because Row Level Security
   protects the data. NEVER put a secret key in this file. */
window.PP_CONFIG = {
  SUPABASE_URL: "https://xhewgbdbvllrxocnqbia.supabase.co",
  SUPABASE_KEY: "sb_publishable_PrGoTKrLEZm6625md4TdMw_ipzYaUL2",
  CONTENT_KEY: "site",
  BUCKET: "site-images",
  /* Cloudflare Turnstile PUBLIC site key (safe to publish). Leave "" until you have created the widget. */
  TURNSTILE_SITEKEY: "",
  ENQUIRY_ENDPOINT: "/api/enquiry"
};
