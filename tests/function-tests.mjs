// Unit tests for functions/api/enquiry.js with a mocked fetch (no network, no real Turnstile / Supabase).
import { onRequestPost, onRequest } from "../functions/api/enquiry.js";
let pass = 0, fail = 0;
const ok = (n, c, x) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (c ? "" : " :: " + x)); };
const ENV = { TURNSTILE_SECRET: "ts-secret", ENQUIRY_GATEWAY_SECRET: "gw-secret-gw-secret-gw-secret-0000", SUPABASE_URL: "https://x.supabase.co", SUPABASE_PUBLISHABLE_KEY: "pk" };
let calls, tsResult, rpcResult, rpcStatus;
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), init });
  if (String(url).includes("turnstile")) return new Response(JSON.stringify({ success: tsResult }), { status: 200 });
  return new Response(JSON.stringify(rpcResult), { status: rpcStatus });
};
const good = { name: "Asha K", phone: "98765 43210", email: "", service: "Deep Cleaning", location: "Adoor", message: "hello", turnstile: "tok", website: "" };
const mk = (body, o = {}) => new Request("https://site.example/api/enquiry", { method: "POST", headers: Object.assign({ "Content-Type": "application/json", Origin: "https://site.example", "CF-Connecting-IP": "9.9.9.9" }, o.headers || {}), body: typeof body === "string" ? body : JSON.stringify(body) });
const run = async (body, o = {}, env = ENV) => { calls = []; tsResult = true; rpcResult = "ok"; rpcStatus = 200; Object.assign(globalThis, o.set || {}); const r = await onRequestPost({ request: mk(body, o), env }); return { status: r.status, j: await r.json(), h: r.headers }; };

let r = await run(good); ok("valid request -> 200", r.status === 200 && r.j.ok === true, JSON.stringify(r));
const rpc = calls.find((c) => c.url.includes("/rpc/submit_enquiry")); const sent = JSON.parse(rpc.init.body);
ok("phone normalised to +91", sent.p_phone === "+919876543210", sent.p_phone);
ok("gateway secret sent only server->Supabase", sent.p_secret === ENV.ENQUIRY_GATEWAY_SECRET && !JSON.stringify(r.j).includes("gw-secret"));
ok("visitor IP forwarded for rate-limit", sent.p_ip === "9.9.9.9");
ok("turnstile verified server-side with secret", calls[0].url.includes("siteverify") && calls[0].init.body.get("secret") === "ts-secret" && calls[0].init.body.get("response") === "tok");
ok("response is no-store + nosniff", r.h.get("Cache-Control") === "no-store" && r.h.get("X-Content-Type-Options") === "nosniff");

r = await run(good, { headers: { Origin: "https://evil.example" } }); ok("foreign Origin refused (CSRF)", r.status === 403 && calls.length === 0, r.status);
r = await run(good, { headers: { Origin: "" } }); ok("missing Origin refused", r.status === 403, r.status);
r = await run(good, { headers: { "Content-Type": "text/plain" } }); ok("non-JSON content type refused", r.status === 415, r.status);
r = await run("x".repeat(5000)); ok("oversized body refused", r.status === 413, r.status);
r = await run("{not json"); ok("malformed JSON -> 400", r.status === 400, r.status);
r = await run([1, 2]); ok("JSON array refused", r.status === 400, r.status);
r = await run(Object.assign({}, good, { turnstile: "" })); ok("missing Turnstile token -> 400 and no DB call", r.status === 400 && !calls.some((c) => c.url.includes("rpc")), r.status);
calls = []; tsResult = false; { const rq = await onRequestPost({ request: mk(good), env: ENV }); ok("failed Turnstile -> 400 and no DB call", rq.status === 400 && !calls.some((c) => c.url.includes("rpc")), rq.status); }
r = await run(Object.assign({}, good, { phone: "12345" })); ok("invalid phone -> 400", r.status === 400, r.status);
r = await run(Object.assign({}, good, { name: "<script>x</script>" })); ok("html in name -> 400", r.status === 400, r.status);
r = await run(Object.assign({}, good, { name: "visit http://spam.com" })); ok("url in name -> 400", r.status === 400, r.status);
r = await run(Object.assign({}, good, { email: "not-an-email" })); ok("invalid email -> 400", r.status === 400, r.status);
r = await run(Object.assign({}, good, { website: "bot" })); ok("honeypot filled -> silent 200, nothing stored", r.status === 200 && calls.length === 0, JSON.stringify(calls.length));
r = await run(good, { set: {} }); 
rpcResult = "rate_limited"; { calls = []; tsResult = true; rpcStatus = 200; const rq = await onRequestPost({ request: mk(good), env: ENV }); ok("DB rate_limited -> 429", rq.status === 429, rq.status); }
rpcResult = "duplicate"; { const rq = await onRequestPost({ request: mk(good), env: ENV }); ok("duplicate -> friendly 200", rq.status === 200, rq.status); }
rpcResult = "forbidden"; { const rq = await onRequestPost({ request: mk(good), env: ENV }); const j = await rq.json(); ok("bad gateway secret -> generic 502 (no detail leak)", rq.status === 502 && !JSON.stringify(j).includes("forbidden"), JSON.stringify(j)); }
rpcStatus = 500; rpcResult = "boom"; { const rq = await onRequestPost({ request: mk(good), env: ENV }); ok("Supabase error -> generic 502", rq.status === 502, rq.status); }
for (const k of Object.keys(ENV)) { const e = Object.assign({}, ENV); delete e[k]; r = await run(good, {}, e); ok("missing env " + k + " -> fail closed 503", r.status === 503, r.status); }
{ const rq = await onRequest({}); ok("other methods -> 405", rq.status === 405, rq.status); }
{ calls = []; tsResult = true; rpcResult = "ok"; rpcStatus = 200; const env = Object.assign({}, ENV, { ALLOWED_ORIGINS: "https://www.site.example" }); const rq = await onRequestPost({ request: mk(good, { headers: { Origin: "https://www.site.example" } }), env }); ok("ALLOWED_ORIGINS custom domain accepted", rq.status === 200, rq.status); }
console.log(`\nFUNCTION TESTS: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
