// Cloudflare Pages Function  ->  POST /api/enquiry
// Flow: browser form -> (Turnstile token) -> this function -> Supabase RPC submit_enquiry()
// Secrets live ONLY in Cloudflare environment variables (never in the repo / browser):
//   TURNSTILE_SECRET        (secret)  Cloudflare Turnstile secret key
//   ENQUIRY_GATEWAY_SECRET  (secret)  same long random string you stored with private.set_gateway_secret()
//   SUPABASE_URL            (plain)   https://xxxx.supabase.co
//   SUPABASE_PUBLISHABLE_KEY(plain)   the public publishable/anon key (same as config.js)
//   ALLOWED_ORIGINS         (plain, optional) comma list of extra allowed origins, e.g. https://www.yourdomain.com

const MAX_BODY = 4096;
const SECURITY_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};
const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: SECURITY_HEADERS });
const s = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function onRequestPost({ request, env }) {
  try {
    // --- fail closed if the deployment is not configured ---
    for (const k of ["TURNSTILE_SECRET", "ENQUIRY_GATEWAY_SECRET", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY"]) {
      if (!env[k]) return reply(503, { ok: false, error: "unavailable" });
    }
    // --- CSRF / origin check: only our own pages may call this ---
    const own = new URL(request.url).origin;
    const allowed = new Set([own].concat((env.ALLOWED_ORIGINS || "").split(",").map((x) => x.trim()).filter(Boolean)));
    const origin = request.headers.get("Origin");
    if (!origin || !allowed.has(origin)) return reply(403, { ok: false, error: "forbidden" });
    if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json"))
      return reply(415, { ok: false, error: "bad_request" });

    // --- bounded body ---
    const raw = await request.text();
    if (raw.length > MAX_BODY) return reply(413, { ok: false, error: "too_large" });
    let b; try { b = JSON.parse(raw); } catch (e) { return reply(400, { ok: false, error: "bad_request" }); }
    if (!b || typeof b !== "object" || Array.isArray(b)) return reply(400, { ok: false, error: "bad_request" });

    // --- honeypot (bots fill it) : pretend success ---
    if (s(b.website, 50)) return reply(200, { ok: true });

    // --- server-side validation (the database validates again) ---
    const name = s(b.name, 80), email = s(b.email, 120), service = s(b.service, 120), location = s(b.location, 80), message = s(b.message, 1000);
    let phone = s(b.phone, 20).replace(/[^0-9+]/g, "");
    if (/^[6-9][0-9]{9}$/.test(phone)) phone = "+91" + phone;
    else if (/^91[6-9][0-9]{9}$/.test(phone)) phone = "+" + phone;
    if (name.length < 2 || /[<>]|https?:\/\//i.test(name)) return reply(400, { ok: false, error: "invalid" });
    if (!/^\+91[6-9][0-9]{9}$/.test(phone)) return reply(400, { ok: false, error: "invalid" });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) return reply(400, { ok: false, error: "invalid" });

    // --- Turnstile verification (server-side) ---
    const token = s(b.turnstile, 2100);
    if (!token) return reply(400, { ok: false, error: "captcha" });
    const ip = request.headers.get("CF-Connecting-IP") || "";
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET); form.append("response", token); if (ip) form.append("remoteip", ip);
    const vr = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const vj = await vr.json().catch(() => ({}));
    if (!vr.ok || vj.success !== true) return reply(400, { ok: false, error: "captcha" });

    // --- hand over to the database function (rate limit, duplicates, spam rules live there) ---
    const r = await fetch(env.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1/rpc/submit_enquiry", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: env.SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({
        p_secret: env.ENQUIRY_GATEWAY_SECRET, p_ip: ip, p_name: name, p_phone: phone,
        p_email: email || null, p_service: service || null, p_location: location || null, p_message: message || null,
      }),
    });
    if (!r.ok) return reply(502, { ok: false, error: "server" });
    const result = String(await r.json().catch(() => "")).trim();
    if (result === "ok" || result === "duplicate") return reply(200, { ok: true });
    if (result === "rate_limited") return reply(429, { ok: false, error: "rate_limited" });
    if (result === "busy") return reply(503, { ok: false, error: "busy" });
    if (result === "invalid") return reply(400, { ok: false, error: "invalid" });
    return reply(502, { ok: false, error: "server" });          // 'forbidden' etc. -> generic, details stay in DB log
  } catch (e) {
    return reply(500, { ok: false, error: "server" });
  }
}

// Everything else on this route is refused.
export async function onRequest() { return reply(405, { ok: false, error: "method" }); }
