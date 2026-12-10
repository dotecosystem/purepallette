/* Pure Palette — tiny hand-rolled Supabase client (REST + Auth + Storage). No libraries. */
(function () {
  "use strict";
  var C = window.PP_CONFIG;
  var BASE = C.SUPABASE_URL.replace(/\/+$/, "");
  var SKEY = "pp_admin_session_v1";
  var session = null;

  function load() { try { var s = localStorage.getItem(SKEY); session = s ? JSON.parse(s) : null; } catch (e) { session = null; } }
  function save(s) { session = s; try { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); } catch (e) {} }
  load();

  function now() { return Math.floor(Date.now() / 1000); }

  async function raw(method, path, o) {
    o = o || {};
    var h = { apikey: C.SUPABASE_KEY };
    var tok = o.token || (o.auth && session && session.access_token);
    if (tok) h.Authorization = "Bearer " + tok;
    var k; for (k in (o.headers || {})) h[k] = o.headers[k];
    var init = { method: method, headers: h };
    if (o.body !== undefined) {
      if (typeof Blob !== "undefined" && o.body instanceof Blob) init.body = o.body;
      else { h["Content-Type"] = "application/json"; init.body = JSON.stringify(o.body); }
    }
    var res;
    try { res = await fetch(BASE + path, init); }
    catch (e) {
      /* The browser only says "Failed to fetch" for network errors AND for Content-Security-Policy blocks. Say what to check. */
      var host = BASE.replace(/^https?:\/\//, "");
      var err = new Error("Could not reach the server (" + host + "). Check your internet connection, turn off ad-blockers/VPN for this site, and make sure the Supabase address in config.js matches the one allowed in _headers (connect-src).");
      err.network = true; throw err;
    }
    var text = await res.text(), data = null;
    if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
    if (!res.ok) {
      var msg = (data && (data.message || data.msg || data.error_description || data.error || data.hint)) || ("Request failed (" + res.status + ")");
      if (res.status === 429) msg = "Too many attempts. Please wait a few minutes and try again.";
      var err = new Error(msg); err.status = res.status; err.data = data; throw err;
    }
    return data;
  }

  async function refresh() {
    if (!session || !session.refresh_token) { save(null); throw new Error("Session expired. Please log in again."); }
    try {
      var d = await raw("POST", "/auth/v1/token?grant_type=refresh_token", { body: { refresh_token: session.refresh_token } });
      save(toSession(d));
    } catch (e) { save(null); throw new Error("Session expired. Please log in again."); }
  }
  function toSession(d) {
    return { access_token: d.access_token, refresh_token: d.refresh_token,
      expires_at: d.expires_at || (now() + (d.expires_in || 3600)), user: d.user ? { id: d.user.id, email: d.user.email } : (session && session.user) };
  }
  async function req(method, path, o) {
    o = o || {};
    if (o.auth && session && session.expires_at - now() < 60) await refresh();
    try { return await raw(method, path, o); }
    catch (e) {
      if (o.auth && e.status === 401 && !o._r && session) { await refresh(); o._r = true; return raw(method, path, o); }
      throw e;
    }
  }

  var auth = {
    session: function () { return session; },
    signIn: async function (email, password, captcha) {
      var body = { email: email, password: password }; if (captcha) body.gotrue_meta_security = { captcha_token: captcha };
      var d = await raw("POST", "/auth/v1/token?grant_type=password", { body: body });
      save(toSession(d)); return session;
    },
    /* scope "local" = this device only, "global" = every device. Always wipes local state + cached admin files. */
    signOut: async function (scope) {
      try { if (session) await raw("POST", "/auth/v1/logout?scope=" + (scope === "global" ? "global" : "local"), { auth: true }); } catch (e) {}
      save(null);
      try { if (window.caches) { var ks = await caches.keys(); await Promise.all(ks.map(function (k) { return caches.delete(k); })); } } catch (e) {}
    },
    signUp: async function (email, password, redirectTo, captcha) {
      var sb = { email: email, password: password }; if (captcha) sb.gotrue_meta_security = { captcha_token: captcha };
      var d = await raw("POST", "/auth/v1/signup" + (redirectTo ? "?redirect_to=" + encodeURIComponent(redirectTo) : ""), { body: sb });
      if (d && d.access_token) { save(toSession(d)); return { session: session }; }
      return { session: null };   /* e-mail confirmation required */
    },
    recover: function (email, redirectTo, captcha) {
      var rb = { email: email }; if (captcha) rb.gotrue_meta_security = { captcha_token: captcha };
      return raw("POST", "/auth/v1/recover?redirect_to=" + encodeURIComponent(redirectTo), { body: rb });
    },
    setPassword: function (token, password) {
      return raw("PUT", "/auth/v1/user", { token: token, body: { password: password } });
    },
    startSession: function (accessToken, refreshToken, expiresIn) {
      save({ access_token: accessToken, refresh_token: refreshToken, expires_at: now() + (parseInt(expiresIn, 10) || 3600), user: null });
    },
    me: async function () {
      var u = await req("GET", "/auth/v1/user", { auth: true });
      if (session) { session.user = { id: u.id, email: u.email }; save(session); }
      return u;
    }
  };

  var db = {
    select: function (table, query, auth) { return req("GET", "/rest/v1/" + table + (query ? "?" + query : ""), { auth: !!auth }); },
    insert: function (table, row, auth) { return req("POST", "/rest/v1/" + table, { auth: !!auth, body: row, headers: { Prefer: "return=minimal" } }); },
    upsert: function (table, row, onConflict) {
      return req("POST", "/rest/v1/" + table + "?on_conflict=" + encodeURIComponent(onConflict), { auth: true, body: row, headers: { Prefer: "resolution=merge-duplicates,return=representation" } });
    },
    update: function (table, filter, patch) { return req("PATCH", "/rest/v1/" + table + "?" + filter, { auth: true, body: patch, headers: { Prefer: "return=representation" } }); },
    rpc: function (fn, args) { return req("POST", "/rest/v1/rpc/" + fn, { auth: true, body: args || {} }); },
    remove: function (table, filter) { return req("DELETE", "/rest/v1/" + table + "?" + filter, { auth: true, headers: { Prefer: "return=representation" } }); }
  };

  var storage = {
    publicUrl: function (path) { return BASE + "/storage/v1/object/public/" + C.BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"); },
    upload: async function (path, blob) {
      await req("POST", "/storage/v1/object/" + C.BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"), {
        auth: true, body: blob, headers: { "Content-Type": blob.type || "application/octet-stream", "Cache-Control": "max-age=31536000" } });
      return storage.publicUrl(path);
    },
    list: function () {
      return req("POST", "/storage/v1/object/list/" + C.BUCKET, { auth: true, body: { prefix: "", limit: 200, offset: 0, sortBy: { column: "created_at", order: "desc" } } });
    },
    remove: function (path) { return req("DELETE", "/storage/v1/object/" + C.BUCKET, { auth: true, body: { prefixes: [path] } }); }
  };

  window.PPDB = { auth: auth, db: db, storage: storage, config: C };
})();
