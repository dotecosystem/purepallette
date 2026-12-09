/* Pure Palette — Admin app (hand-rolled, no libraries). Talks to Supabase through ../supabase.js */
(function () {
  "use strict";
  var P = window.PPDB, C = window.PP_CONFIG, DEF = window.PP_DEFAULTS;

  /* ---------------- helpers ---------------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function h(tag, a, kids) {
    var e = document.createElement(tag), n;
    if (a) for (n in a) {
      var v = a[n];
      if (v == null || v === false) continue;
      if (n === "class") e.className = v;
      else if (n === "text") e.textContent = v;
      else if (n === "value") e.value = v;
      else if (n === "checked") e.checked = true;
      else if (n.slice(0, 2) === "on") e.addEventListener(n.slice(2), v);
      else e.setAttribute(n, v === true ? "" : v);
    }
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).forEach(function (c) {
      if (c == null || c === false) return;
      e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return e;
  }
  function merge(b, o) {
    if (Array.isArray(b)) return Array.isArray(o) ? o : b;
    if (b && typeof b === "object") {
      var r = {}, k;
      for (k in b) r[k] = merge(b[k], o && typeof o === "object" ? o[k] : undefined);
      if (o && typeof o === "object") for (k in o) if (!(k in r)) r[k] = o[k];
      return r;
    }
    return o === undefined || o === null ? b : o;
  }
  function getp(o, p) { return p.split(".").reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function setp(o, p, v) {
    var ks = p.split("."), last = ks.pop(), t = o;
    ks.forEach(function (k) { t = t[k]; });
    t[last] = v;
  }
  function imgOk(u) { u = String(u || "").trim(); return /^https:\/\//i.test(u) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u) || (!/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^\/\//.test(u) && !/[\\\u0000-\u001f]/.test(u)); }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function toast(msg, cls) {
    var t = h("div", { class: "toast " + (cls || ""), text: msg });
    $("#toasts").appendChild(t);
    setTimeout(function () { t.remove(); }, cls === "err" ? 6500 : 3500);
  }
  function previewSrc(u) { u = String(u || "").trim(); if (/^https:\/\//i.test(u) || /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(u)) return u; return u && !/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^\/\//.test(u) ? "../" + u : ""; }
  function fmtTime(x) {
    try { return new Date(x).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }); }
    catch (e) { return String(x); }
  }
  function fmtPhone(p) {
    var d = digits(p);
    if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
    return d.length === 10 ? "+91 " + d.slice(0, 5) + " " + d.slice(5) : String(p || "");
  }
  function waLink(p, name) {
    var d = digits(p); if (d.length === 10) d = "91" + d;
    return "https://wa.me/" + d + "?text=" + encodeURIComponent("Hello " + name + ", thank you for contacting Pure Palette.");
  }
  function show(id) {
    ["view-login", "view-denied", "view-app"].forEach(function (v) { $("#" + v).hidden = v !== id; });
  }
  var ts = window.PPTS && window.PPTS.enabled ? window.PPTS.mount(document.getElementById("auth-ts")) : null;
  function capt(el) { if (!ts) return ""; var t = ts.token(); if (!t) { msg(el, "Please complete the security check first.", "err"); return null; } ts.reset(); return t; }
  function msg(el, text, cls) { el.textContent = text || ""; el.className = "msg" + (cls ? " " + cls : ""); }
  /* password rule: 10+ characters with at least one letter and one number */
  function pwProblem(p) {
    if (p.length < 10) return "Password must be at least 10 characters.";
    if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return "Password must contain both letters and numbers.";
    return "";
  }

  /* ---------------- modal ---------------- */
  function openModal(title, node) {
    $("#modal-title").textContent = title;
    var b = $("#modal-body"); b.innerHTML = ""; b.appendChild(node);
    $("#modal").hidden = false;
  }
  function closeModal() { $("#modal").hidden = true; $("#modal-body").innerHTML = ""; }
  $("#modal-x").addEventListener("click", closeModal);
  $("#modal").addEventListener("click", function (e) { if (e.target === this) closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("#modal").hidden) closeModal(); });

  /* ---------------- auth ---------------- */
  var loginMsg = $("#login-msg");
  function showLogin(text, cls) {
    $("#login-form").hidden = false; $("#signup-form").hidden = true; $("#newpass-form").hidden = true;
    $$("#auth-seg button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-mode") === "in"); });
    $("#auth-seg").hidden = false;
    show("view-login"); msg(loginMsg, text, cls);
  }

  function authMode(m) {
    $$("#auth-seg button").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-mode") === m); });
    $("#login-form").hidden = m !== "in"; $("#signup-form").hidden = m !== "up"; msg(loginMsg, "");
  }
  $$("#auth-seg button").forEach(function (b) { b.addEventListener("click", function () { authMode(b.getAttribute("data-mode")); }); });

  $("#signup-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var em = $("#su-email").value.trim(), a = $("#su-p1").value, b = $("#su-p2").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return msg(loginMsg, "Enter a valid email address.", "err");
    if (pwProblem(a)) return msg(loginMsg, pwProblem(a), "err");
    if (a !== b) return msg(loginMsg, "The two passwords do not match.", "err");
    var btn = $("#su-btn"); btn.disabled = true; msg(loginMsg, "Creating account…");
    try {
      var cap = capt(loginMsg); if (cap === null) { btn.disabled = false; return; }
      var r = await P.auth.signUp(em, a, location.origin + location.pathname, cap);
      $("#su-p1").value = $("#su-p2").value = "";
      if (r.session) { msg(loginMsg, ""); await boot(); }
      else { $("#login-email").value = em; authMode("in"); msg(loginMsg, "Almost done! We sent a confirmation link to " + em + ". Open it, then sign in here. (If no email arrives, check spam, or the account may already exist — try Sign in.)", "ok"); }
    } catch (err) {
      msg(loginMsg, /database error|registration closed|signups? .*(not allowed|disabled)/i.test(err.message)
        ? "Registration is closed: all admin seats are taken. Ask the owner to free a seat first." : err.message, "err");
    }
    finally { btn.disabled = false; }
  });

  $("#login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var email = $("#login-email").value.trim(), pass = $("#login-pass").value;
    if (!email || !pass) return msg(loginMsg, "Enter your email and password.", "err");
    var b = $("#login-btn"); b.disabled = true; msg(loginMsg, "Signing in…");
    try { var cap = capt(loginMsg); if (cap === null) return; await P.auth.signIn(email, pass, cap); $("#login-pass").value = ""; msg(loginMsg, ""); await boot(); }
    catch (err) { msg(loginMsg, /invalid/i.test(err.message) ? "Wrong email or password." : err.message, "err"); }
    finally { b.disabled = false; }
  });

  $("#forgot-btn").addEventListener("click", async function () {
    var email = $("#login-email").value.trim();
    if (!email) return msg(loginMsg, "Type your email above first, then tap “Forgot password?”.", "err");
    msg(loginMsg, "Sending reset link…");
    try { var cap = capt(loginMsg); if (cap === null) return; await P.auth.recover(email, location.origin + location.pathname, cap); msg(loginMsg, "If that email is registered, a reset link has been sent. Open it on this device.", "ok"); }
    catch (err) { msg(loginMsg, err.message, "err"); }
  });

  $("#newpass-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = $("#np1").value, b = $("#np2").value;
    if (pwProblem(a)) return msg(loginMsg, pwProblem(a), "err");
    if (a !== b) return msg(loginMsg, "The two passwords do not match.", "err");
    var btn = $("#np-btn"); btn.disabled = true;
    try {
      await P.auth.setPassword(P.auth.session().access_token, a);
      toast("Password updated", "ok"); $("#np1").value = $("#np2").value = ""; msg(loginMsg, "");
      await boot();
    } catch (err) { msg(loginMsg, err.message, "err"); }
    finally { btn.disabled = false; }
  });

  async function signOut(scope) { stopPolling(); await P.auth.signOut(scope); state.content = null; showLogin(); }
  /* auto sign-out after 60 minutes without any activity */
  var lastActive = Date.now(), IDLE_MS = 60 * 60 * 1000;
  ["click", "keydown", "touchstart", "pointerdown"].forEach(function (ev) { document.addEventListener(ev, function () { lastActive = Date.now(); }, { passive: true }); });
  setInterval(function () {
    if (P.auth.session() && Date.now() - lastActive > IDLE_MS) { signOut().then(function () { showLogin("You were signed out after 60 minutes of inactivity.", "err"); }); }
  }, 30000);
  $("#logout-btn").addEventListener("click", function () { guardedLeave(function () { return signOut("local"); }); });
  $("#logout-all-btn").addEventListener("click", function () { if (window.confirm("Sign out on ALL devices (phone, laptop, …)?")) guardedLeave(function () { return signOut("global"); }); });
  $("#backup-btn").addEventListener("click", async function () {
    if (!window.confirm("The backup file contains customer names and phone numbers. Keep it private. Download it now?")) return;
    try {
      var res = await Promise.all([P.db.select("site_content", "select=key,data,updated_at", true), P.db.select("enquiries", "select=*&order=created_at.desc&limit=5000", true)]);
      var blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), site_content: res[0], enquiries: res[1] }, null, 2)], { type: "application/json" });
      var a = h("a", { href: URL.createObjectURL(blob), download: "pure-palette-backup-" + new Date().toISOString().slice(0, 10) + ".json" });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    } catch (err) { toast("Backup failed: " + err.message, "err"); }
  });
  $("#denied-out").addEventListener("click", function () { signOut("local"); });

  async function isAdmin() {
    var rows = await P.db.select("admins", "select=user_id&user_id=eq." + encodeURIComponent(P.auth.session().user ? P.auth.session().user.id : "00000000-0000-0000-0000-000000000000"), true);
    return !!(rows && rows.length);
  }

  async function boot() {
    var s = P.auth.session();
    if (!s) return showLogin();
    try {
      if (!s.user) { try { await P.auth.me(); } catch (e) {} }
      if (!(await isAdmin())) {
        var status;
        try { status = await P.db.rpc("request_admin"); }
        catch (err) {
          if (err.status === 404 || /function|schema cache/i.test(err.message)) return showLogin("Setup is incomplete: run the latest supabase-setup.sql in Supabase, then sign in again.", "err");
          throw err;
        }
        if (status === "no_owner") {
          await P.auth.signOut();
          return showLogin("This website has no owner yet. The owner must be set up from the Supabase SQL Editor first (see the setup guide).", "err");
        }
        if (status === "unconfirmed") {
          await P.auth.signOut();
          return showLogin("Please confirm your email address first (check your inbox), then sign in again.", "err");
        }
        if (status === "full") {
          await P.auth.signOut();
          return showLogin("All admin seats are taken (maximum 3). This account cannot be added right now.", "err");
        }
        if (status !== "admin") {
          var cur = P.auth.session();
          $("#denied-email").textContent = (cur && cur.user && cur.user.email) || "this account";
          msg($("#denied-msg"), "");
          return show("view-denied");
        }
      }
    } catch (err) {
      if (err.status === 401 || /expired|jwt/i.test(err.message)) { await P.auth.signOut(); return showLogin("Session expired. Please sign in again.", "err"); }
      return showLogin("Could not verify your admin access: " + err.message, "err");
    }
    try { await P.auth.me(); } catch (e) {}
    var u = P.auth.session().user;
    $("#acct-email").textContent = (u && u.email) || "";
    show("view-app");
    await Promise.all([loadContent(), loadEnquiries(true), loadImages(), loadAdmins()]);
    startPolling();
  }

  $("#denied-check").addEventListener("click", async function () {
    msg($("#denied-msg"), "Checking…"); await boot();
    if (!$("#view-denied").hidden) msg($("#denied-msg"), "Not approved yet. Please ask the owner.", "err");
  });

  /* ---------------- admin users ---------------- */
  async function loadAdmins() {
    var box = $("#admin-list");
    try {
      var res = await Promise.all([
        P.db.select("admins", "select=user_id,email,role,created_at&order=created_at.asc", true),
        P.db.select("admin_requests", "select=user_id,email,created_at&order=created_at.asc", true)]);
      var admins = res[0] || [], reqs = res[1] || [], me = P.auth.session().user, myId = me && me.id;
      var iAmOwner = admins.some(function (a) { return a.user_id === myId && a.role === "owner"; });
      var MAX = 3, full = admins.length >= MAX;
      var b = $("#acct-badge"); b.textContent = reqs.length; b.hidden = !reqs.length;
      box.innerHTML = "";
      function call(fn, id, okMsg, confirmMsg) {
        return async function () {
          if (confirmMsg && !window.confirm(confirmMsg)) return;
          try {
            var r = await P.db.rpc(fn, { p_user_id: id });
            var MSG = { denied: "Only the owner can do that.", full: "All 3 admin seats are taken. Remove an admin first.", not_found: "That request no longer exists.", owner_protected: "The owner cannot be removed." };
            if (r === "ok") toast(okMsg, "ok"); else toast(MSG[r] || "Action was not completed.", "err");
            await loadAdmins();
          }
          catch (err) { toast(err.message, "err"); }
        };
      }
      box.appendChild(h("p", { class: "muted", text: admins.length + " of " + MAX + " admin seats used" + (full ? " — registration is closed." : ".") + (iAmOwner ? "" : " Only the owner can approve or remove admins.") }));
      reqs.forEach(function (r) {
        box.appendChild(h("div", { class: "urow" }, [h("span", { class: "who", text: r.email || r.user_id }), h("span", { class: "pill wait", text: "Waiting" }),
          iAmOwner && !full ? h("button", { class: "btn sm primary", type: "button", text: "Approve", onclick: call("approve_admin", r.user_id, "Approved — they can sign in now", "Give " + (r.email || "this person") + " full admin access?") }) : null,
          iAmOwner ? h("button", { class: "btn sm danger", type: "button", text: "Reject", onclick: call("reject_admin", r.user_id, "Request rejected", "Reject the request from " + (r.email || "this person") + "?") }) : null]));
      });
      admins.forEach(function (a) {
        var self = a.user_id === myId, owner = a.role === "owner";
        box.appendChild(h("div", { class: "urow" }, [h("span", { class: "who", text: (a.email || a.user_id) + (self ? " (you)" : "") }), h("span", { class: "pill", text: owner ? "Owner" : "Admin" }),
          iAmOwner && !owner ? h("button", { class: "btn sm danger", type: "button", text: "Remove", onclick: call("remove_admin", a.user_id, "Admin removed", "Remove admin access for " + (a.email || "this person") + "?") }) : null]));
      });
      var sc = $("#seclog-card"); sc.hidden = !iAmOwner;
      if (iAmOwner) {
        var lb = $("#seclog-list"); lb.innerHTML = "";
        try {
          var ev = await P.db.select("security_events", "select=at,kind,detail&order=id.desc&limit=50", true);
          if (!ev.length) lb.appendChild(h("p", { class: "muted", text: "No events yet." }));
          ev.forEach(function (e) { lb.appendChild(h("div", { class: "urow" }, [h("span", { class: "who", text: fmtTime(e.at) + " · " + e.kind + (e.detail ? " · " + e.detail : "") })])); });
        } catch (e2) { lb.appendChild(h("p", { class: "msg err", text: "Could not load the security log." })); }
      }
    } catch (err) { box.innerHTML = ""; box.appendChild(h("p", { class: "msg err", text: "Could not load admin users: " + err.message })); }
  }

  /* ---------------- tabs ---------------- */
  var state = { content: null, saved: "", enq: [], tab: "enq", section: "hero", images: [] };
  $$(".tab").forEach(function (t) {
    t.addEventListener("click", function () { switchTab(t.getAttribute("data-tab")); });
  });
  function switchTab(name) {
    state.tab = name;
    $$(".tab").forEach(function (t) { t.classList.toggle("active", t.getAttribute("data-tab") === name); });
    ["enq", "site", "img", "acct"].forEach(function (n) { $("#tab-" + n).hidden = n !== name; });
    $("#savebar").hidden = !(name === "site" || name === "img");
    if (name === "enq") loadEnquiries(true);
    if (name === "img") renderSlots();
    if (name === "img") loadImages();
    if (name === "acct") loadAdmins();
  }
  function dirty() { return !!state.content && JSON.stringify(state.content) !== state.saved; }
  function guardedLeave(fn) {
    if (dirty() && !window.confirm("You have unsaved website changes. Leave without saving?")) return;
    fn();
  }
  window.addEventListener("beforeunload", function (e) { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------------- enquiries ---------------- */
  var pollTimer = null;
  function startPolling() {
    stopPolling();
    pollTimer = setInterval(function () { if (!document.hidden && state.tab === "enq") loadEnquiries(true, true); }, 60000);
  }
  function stopPolling() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }

  async function loadEnquiries(force, quiet) {
    try {
      state.enq = await P.db.select("enquiries", "select=*&order=created_at.desc&limit=1000", true) || [];
      renderEnquiries();
    } catch (err) {
      if (!quiet) toast("Could not load enquiries: " + err.message, "err");
    }
  }

  function updateBadge() {
    var n = state.enq.filter(function (e) { return e.status === "new"; }).length;
    var b = $("#enq-badge"); b.textContent = n; b.hidden = !n;
  }

  function filteredEnq() {
    var q = $("#enq-q").value.trim().toLowerCase(), st = $("#enq-status").value;
    return state.enq.filter(function (e) {
      if (st && e.status !== st) return false;
      if (!q) return true;
      return [e.name, e.phone, e.email, e.service, e.location, e.message, e.admin_notes].join(" ").toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderEnquiries() {
    updateBadge();
    var list = $("#enq-list"), rows = filteredEnq();
    list.innerHTML = "";
    $("#enq-count").textContent = rows.length + " of " + state.enq.length + " enquiries";
    if (!rows.length) { list.appendChild(h("div", { class: "card", text: state.enq.length ? "No enquiries match your filter." : "No enquiries yet. They will appear here when someone uses the form on your website." })); return; }
    rows.forEach(function (e) { list.appendChild(enqCard(e)); });
  }

  function enqCard(e) {
    var emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.email || "");
    var d = digits(e.phone);
    var meta = h("div", { class: "enq-meta" }, [
      d ? h("a", { href: "tel:+" + (d.length === 10 ? "91" + d : d), text: "📞 " + fmtPhone(e.phone) }) : null,
      d ? h("a", { href: waLink(e.phone, e.name), target: "_blank", rel: "noopener", text: "WhatsApp" }) : null,
      emailOk ? h("a", { href: "mailto:" + e.email, text: "✉ " + e.email }) : null,
      e.service ? h("span", { class: "tag", text: e.service }) : null,
      e.location ? h("span", { class: "tag", text: "📍 " + e.location }) : null
    ]);
    var sel = h("select", { "aria-label": "Status" }, ["new", "contacted", "done", "spam"].map(function (s) {
      return h("option", { value: s, text: s.charAt(0).toUpperCase() + s.slice(1) });
    }));
    sel.value = e.status;
    var card = h("article", { class: "enq s-" + e.status });
    sel.addEventListener("change", async function () {
      var prev = e.status;
      try {
        var r = await P.db.update("enquiries", "id=eq." + encodeURIComponent(e.id), { status: sel.value });
        if (!r || !r.length) throw new Error("Not saved (permission problem?)");
        e.status = sel.value; card.className = "enq s-" + e.status; updateBadge();
      } catch (err) { sel.value = prev; toast("Could not update: " + err.message, "err"); }
    });
    var notes = h("textarea", { placeholder: "Private notes (only admins see this)", maxlength: "2000", "aria-label": "Notes", value: e.admin_notes || "" });
    notes.addEventListener("change", async function () {
      try {
        var v = notes.value.trim() || null;
        var r = await P.db.update("enquiries", "id=eq." + encodeURIComponent(e.id), { admin_notes: v });
        if (!r || !r.length) throw new Error("Not saved (permission problem?)");
        e.admin_notes = v; toast("Note saved", "ok");
      } catch (err) { toast("Could not save note: " + err.message, "err"); }
    });
    var del = h("button", { class: "btn sm danger", type: "button", text: "Delete" });
    del.addEventListener("click", async function () {
      if (!window.confirm("Delete this enquiry from " + e.name + "? This cannot be undone.")) return;
      try {
        await P.db.remove("enquiries", "id=eq." + encodeURIComponent(e.id));
        state.enq = state.enq.filter(function (x) { return x.id !== e.id; }); renderEnquiries(); toast("Deleted", "ok");
      } catch (err) { toast("Could not delete: " + err.message, "err"); }
    });
    card.appendChild(h("div", { class: "enq-head" }, [h("span", { class: "enq-name", text: e.name }), h("span", { class: "enq-time", text: fmtTime(e.created_at) })]));
    card.appendChild(meta);
    if (e.message) card.appendChild(h("div", { class: "enq-msg", text: e.message }));
    card.appendChild(h("div", { class: "enq-foot" }, [sel, notes, del]));
    return card;
  }

  $("#enq-q").addEventListener("input", renderEnquiries);
  $("#enq-status").addEventListener("change", renderEnquiries);
  $("#enq-refresh").addEventListener("click", function () { loadEnquiries(true); });
  $("#enq-csv").addEventListener("click", function () {
    var rows = filteredEnq();
    if (!rows.length) return toast("Nothing to export", "err");
    function cell(v) {
      v = v == null ? "" : String(v);
      if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;           /* stop spreadsheet formula injection */
      return '"' + v.replace(/"/g, '""') + '"';
    }
    var head = ["Date", "Name", "Phone", "Email", "Service", "Location", "Message", "Status", "Notes"];
    var lines = [head.map(cell).join(",")].concat(rows.map(function (e) {
      return [fmtTime(e.created_at), e.name, e.phone, e.email, e.service, e.location, e.message, e.status, e.admin_notes].map(cell).join(",");
    }));
    var blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = h("a", { href: URL.createObjectURL(blob), download: "pure-palette-enquiries-" + new Date().toISOString().slice(0, 10) + ".csv" });
    document.body.appendChild(a); a.click(); a.remove();
  });

  /* ---------------- images ---------------- */
  /* ---- every image slot on the website ---- */
  function slotList() {
    var c = state.content; if (!c) return [];
    var out = [
      { label: "Logo", where: "Top-left of the header (and browser tab text)", path: "brand.logo" },
      { label: "Hero banner photo", where: "Home — big photo at the very top of the website", path: "hero.image" },
      { label: "About photo", where: "“A little about us” section", path: "about.image" }
    ];
    (c.gallery.items || []).forEach(function (g, i) {
      out.push({ label: "Gallery photo " + (i + 1) + (g.caption ? " — " + g.caption : ""), where: "Gallery section" + (i === 0 ? " (large photo)" : ""), path: "gallery.items." + i + ".image" });
    });
    return out;
  }
  function usedMap() {
    var m = {};
    slotList().forEach(function (s) { var u = getp(state.content, s.path); if (u) m[u] = (m[u] ? m[u] + ", " : "") + s.label; });
    return m;
  }
  function renderSlots() {
    var box = $("#slot-list"); if (!box) return; box.innerHTML = "";
    if (!state.content) return;
    slotList().forEach(function (s) {
      var url = getp(state.content, s.path) || "", orig = state.saved ? getp(JSON.parse(state.saved), s.path) : url;
      function apply(u) { setp(state.content, s.path, u); markChanged(); renderSlots(); renderImageGrid($("#img-grid"), null); toast("Image replaced — press Save & publish to make it live", "ok"); }
      box.appendChild(h("div", { class: "slot" }, [
        h("img", { src: previewSrc(url), alt: s.label, loading: "lazy" }),
        h("div", { class: "slot-body" }, [
          url !== orig ? h("span", { class: "chg", text: "Changed — not published yet" }) : null,
          h("b", { text: s.label }), h("span", { class: "where", text: s.where }),
          h("div", { class: "slot-btns" }, [
            h("button", { class: "btn sm primary", type: "button", text: "Upload new photo", onclick: function () { pickFiles(false, function (u) { apply(u[0]); }); } }),
            h("button", { class: "btn sm", type: "button", text: "Choose from library", onclick: function () { openLibrary(apply); } })])])]));
    });
  }

  var MAX_BYTES = 5 * 1024 * 1024;

  function loadImageBitmap(file) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); res(img); };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("Could not read that image.")); };
      img.src = url;
    });
  }
  function toBlob(canvas, type, q) { return new Promise(function (r) { canvas.toBlob(r, type, q); }); }

  async function prepareImage(file) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) throw new Error(file.name + ": only JPG, PNG, WebP or GIF images are allowed.");
    var out = file;
    if (file.type !== "image/gif") {
      try {
        var img = await loadImageBitmap(file), max = 1800, sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        var b = file.type === "image/png" ? await toBlob(cv, "image/png") : await toBlob(cv, "image/jpeg", 0.86);
        if (b && b.size < file.size) out = b;
      } catch (e) { /* fall back to the original file */ }
    }
    if (out.size > MAX_BYTES) throw new Error(file.name + " is too large (max 5 MB).");
    return out;
  }

  function extFor(type) { return { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[type] || "jpg"; }
  function slug(n) { return n.replace(/\.[^.]+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "image"; }

  async function uploadFile(file) {
    var blob = await prepareImage(file);
    var name = Date.now() + "-" + slug(file.name) + "." + extFor(blob.type);
    return P.storage.upload(name, blob);
  }
  function pickFiles(multiple, onDone) {
    var fi = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif" });
    if (multiple) fi.setAttribute("multiple", "");
    fi.addEventListener("change", async function () {
      var files = Array.prototype.slice.call(fi.files || []), urls = [];
      if (!files.length) return;
      toast("Uploading " + files.length + " image" + (files.length > 1 ? "s" : "") + "…");
      for (var i = 0; i < files.length; i++) {
        try { urls.push(await uploadFile(files[i])); }
        catch (err) { toast(err.message, "err"); }
      }
      if (urls.length) { toast("Uploaded", "ok"); await loadImages(); onDone(urls); }
    });
    fi.click();
  }

  async function loadImages() {
    try {
      var rows = await P.storage.list();
      state.images = (rows || []).filter(function (r) { return r.id && r.name; });
      renderImageGrid($("#img-grid"), null);
    } catch (err) { toast("Could not load images: " + err.message, "err"); }
  }
  function renderImageGrid(box, onPick) {
    box.innerHTML = "";
    if (!state.images.length) { box.appendChild(h("p", { class: "muted", text: "No uploaded images yet." })); return; }
    var used = usedMap();
    state.images.forEach(function (im) {
      var url = P.storage.publicUrl(im.name), usedBy = used[P.storage.publicUrl(im.name)], size = im.metadata && im.metadata.size ? Math.round(im.metadata.size / 1024) + " KB" : "";
      var btns = [];
      if (onPick) btns.push(h("button", { class: "btn sm primary", type: "button", text: "Use this", onclick: function () { onPick(url); } }));
      btns.push(h("button", { class: "btn sm", type: "button", text: "Copy URL", onclick: function () {
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { toast("URL copied", "ok"); }, function () { window.prompt("Copy this URL:", url); });
      } }));
      if (!onPick) btns.push(h("button", { class: "btn sm danger", type: "button", text: "Delete", onclick: async function () {
        if (!window.confirm(usedBy ? "This image is currently used on the website (" + usedBy + "). Deleting it will leave a broken picture there. Delete anyway?" : "Delete this image?")) return;
        try { await P.storage.remove(im.name); toast("Deleted", "ok"); await loadImages(); }
        catch (err) { toast("Could not delete: " + err.message, "err"); }
      } }));
      box.appendChild(h("div", { class: "img-card" }, [h("img", { src: url, alt: "", loading: "lazy" }), h("div", null, [usedBy ? h("span", { class: "use", text: "In use: " + usedBy }) : null, h("small", { text: size + (size ? " · " : "") + fmtTime(im.created_at) })].concat(btns))]));
    });
  }
  $("#img-upload").addEventListener("click", function () { pickFiles(true, function () {}); });

  function openLibrary(onPick) {
    var grid = h("div", { class: "img-grid" });
    renderImageGrid(grid, function (u) { closeModal(); onPick(u); });
    openModal("Choose an image", h("div", null, [
      h("div", { class: "bar" }, [h("button", { class: "btn sm primary", type: "button", text: "Upload new", onclick: function () {
        pickFiles(false, function (urls) { closeModal(); onPick(urls[0]); });
      } })]),
      grid
    ]));
  }

  /* ---------------- website content editor ---------------- */
  function H(p, l) { return { t: "heading", p: p, l: l || "Heading" }; }
  var SCHEMA = [
    { id: "banner", label: "Announcement banner", roots: ["announce"], fields: [
      { t: "bool", p: "announce.enabled", l: "Show a banner strip at the very top of the website", hint: "Use it for offers, festival wishes, holiday notices, etc. Turn it off to hide it." },
      { t: "text", p: "announce.text", l: "Banner message" },
      { t: "text", p: "announce.link_text", l: "Link text (optional)", hint: "Example: Call now" },
      { t: "text", p: "announce.link_url", l: "Link address (optional)", hint: "Example: https://wa.me/919249043858 or tel:+919249043858 or #contact" }] },
    { id: "hero", label: "Hero", roots: ["hero"], fields: [
      { t: "text", p: "hero.eyebrow", l: "Small text above the heading" }, H("hero", "Main heading"),
      { t: "area", p: "hero.lead", l: "Intro paragraph" },
      { t: "text", p: "hero.scroll_hint", l: "“Scroll” hint text" }, { t: "text", p: "hero.cta1", l: "Main button text" }, { t: "text", p: "hero.cta2", l: "Second link text" },
      { t: "image", p: "hero.image", l: "Hero photo" }, { t: "text", p: "hero.image_alt", l: "Photo description (for screen readers)" },
      { t: "text", p: "hero.note_title", l: "Floating note — title" }, { t: "text", p: "hero.note_sub", l: "Floating note — subtitle" }] },
    { id: "top", label: "Logo, Menu & Footer", roots: ["brand", "nav", "welcome", "footer"], fields: [
      { t: "image", p: "brand.logo", l: "Logo image", hint: "Leave as pure-palette-logo.jpg to keep the current logo." },
      { t: "text", p: "brand.logo_alt", l: "Logo description" }, { t: "text", p: "nav.cta", l: "Header button text" },
      { t: "text", p: "nav.home", l: "Menu — Home" }, { t: "text", p: "nav.services", l: "Menu — Services" }, { t: "text", p: "nav.about", l: "Menu — About" },
      { t: "text", p: "nav.why", l: "Menu — Why Us" }, { t: "text", p: "nav.gallery", l: "Menu — Gallery" }, { t: "text", p: "nav.contact", l: "Menu — Contact" },
      { t: "text", p: "footer.services", l: "Footer link — Services" }, { t: "text", p: "footer.about", l: "Footer link — About" },
      { t: "text", p: "footer.locations", l: "Footer link — Locations" }, { t: "text", p: "footer.contact", l: "Footer link — Contact" },
      { t: "text", p: "welcome.pre", l: "Welcome line — first word(s)" }, { t: "text", p: "welcome.name", l: "Welcome line — brand name (italic)" },
      { t: "text", p: "brand.name_1", l: "Footer name — first part" }, { t: "text", p: "brand.name_2", l: "Footer name — gold part" },
      { t: "text", p: "brand.tagline", l: "Footer tagline" }, { t: "text", p: "brand.copyright_name", l: "Copyright name" }, { t: "text", p: "brand.credit", l: "“Designed and developed by”" }] },
    { id: "intro", label: "Intro band", roots: ["intro"], fields: [
      { t: "text", p: "intro.eyebrow", l: "Small heading" }, H("intro"), { t: "area", p: "intro.text", l: "Paragraph" }] },
    { id: "services", label: "Services", roots: ["services"], fields: [
      { t: "text", p: "services.eyebrow", l: "Small heading" }, H("services"), { t: "area", p: "services.text", l: "Intro paragraph" },
      { t: "list", p: "services.items", l: "Service cards", min: 1, max: 12, name: "title", add: { icon: "✧", title: "New service", text: "Describe this service." },
        item: [{ k: "icon", l: "Icon (any symbol or emoji)" }, { k: "title", l: "Title" }, { k: "text", l: "Description", t: "area" }],
        hint: "These also fill the “Service” dropdown in the enquiry form." },
      { t: "text", p: "services.cta_text", l: "Bottom line" }, { t: "text", p: "services.cta_button", l: "Bottom button text" }] },
    { id: "about", label: "About", roots: ["about"], fields: [
      { t: "image", p: "about.image", l: "About photo" }, { t: "text", p: "about.image_alt", l: "Photo description" },
      { t: "area", p: "about.stamp", l: "Round stamp text", hint: "Press Enter for a new line." },
      { t: "text", p: "about.eyebrow", l: "Small heading" }, H("about"),
      { t: "area", p: "about.p1", l: "Paragraph 1" }, { t: "area", p: "about.p2", l: "Paragraph 2" }, { t: "text", p: "about.link", l: "Link text" }] },
    { id: "why", label: "Why us", roots: ["why"], fields: [
      { t: "text", p: "why.eyebrow", l: "Small heading" }, H("why"), { t: "area", p: "why.text", l: "Intro paragraph" },
      { t: "list", p: "why.items", l: "Points (numbered automatically)", min: 1, max: 8, name: "title", add: { title: "New point", text: "Describe this point." },
        item: [{ k: "title", l: "Title" }, { k: "text", l: "Description", t: "area" }] }] },
    { id: "gallery", label: "Gallery", roots: ["gallery"], fields: [
      { t: "text", p: "gallery.eyebrow", l: "Small heading" }, H("gallery"), { t: "area", p: "gallery.text", l: "Intro paragraph" },
      { t: "list", p: "gallery.items", l: "Photos", min: 1, max: 8, name: "caption", add: { image: "", alt: "", caption: "New photo" },
        item: [{ k: "image", l: "Photo", t: "image" }, { k: "alt", l: "Photo description" }, { k: "caption", l: "Caption" }],
        hint: "The first photo is shown large. Best with 4 photos." },
      { t: "area", p: "gallery.note", l: "Small note under the gallery", hint: "Clear this box to hide the note." }] },
    { id: "locations", label: "Locations", roots: ["locations"], fields: [
      { t: "text", p: "locations.eyebrow", l: "Small heading" }, H("locations"), { t: "area", p: "locations.text", l: "Intro paragraph" },
      { t: "strings", p: "locations.items", l: "Places you serve", min: 1, max: 30, hint: "These also fill the “Location” dropdown in the enquiry form." }] },
    { id: "contact", label: "Contact & Form", roots: ["contact"], fields: [
      { t: "text", p: "contact.eyebrow", l: "Small heading" }, H("contact"), { t: "area", p: "contact.text", l: "Intro paragraph" },
      { t: "text", p: "contact.phones_label", l: "Phone list label" },
      { t: "strings", p: "contact.phones", l: "Phone numbers", min: 0, max: 5, hint: "10-digit Indian mobile numbers. The first one is used for the floating call button.", kind: "phone" },
      { t: "text", p: "contact.whatsapp", l: "WhatsApp number", hint: "10 digits, no +91.", kind: "phone" },
      { t: "text", p: "contact.wa_message_card", l: "WhatsApp message (contact card icon)" }, { t: "text", p: "contact.wa_message_float", l: "WhatsApp message (floating button)" },
      { t: "text", p: "contact.instagram", l: "Instagram link", hint: "Full link starting with https://", kind: "url" },
      { t: "text", p: "contact.email", l: "Email address", kind: "email" },
      { t: "text", p: "contact.card_eyebrow", l: "Card — small heading" }, { t: "text", p: "contact.card_title", l: "Card — title" },
      { t: "text", p: "contact.form_title", l: "Form — title" }, { t: "area", p: "contact.form_intro", l: "Form — intro text" },
      { t: "text", p: "contact.form_button", l: "Form — button text" }, { t: "area", p: "contact.form_success", l: "Form — message shown after sending" },
      { t: "text", p: "contact.card_bottom", l: "Card — bottom line" }] },
    { id: "closing", label: "Closing banner", roots: ["closing"], fields: [
      { t: "text", p: "closing.eyebrow", l: "Small heading" }, H("closing")] },
    { id: "seo", label: "Google / SEO", roots: ["seo"], fields: [
      { t: "text", p: "seo.title", l: "Page title (browser tab & Google)" },
      { t: "area", p: "seo.description", l: "Description (shown in Google results)", hint: "Around 150 characters works best." }] }
  ];

  async function loadContent() {
    try {
      var rows = await P.db.select("site_content", "select=data&key=eq." + encodeURIComponent(C.CONTENT_KEY));
      state.content = merge(DEF, rows && rows[0] && rows[0].data || {});
    } catch (err) {
      state.content = clone(DEF);
      toast("Could not load saved content (showing defaults): " + err.message, "err");
    }
    state.saved = JSON.stringify(state.content);
    renderNav(); renderSection(); renderSlots(); refreshSaveBar();
  }

  function renderNav() {
    var nav = $("#sec-nav"); nav.innerHTML = "";
    SCHEMA.forEach(function (s) {
      nav.appendChild(h("button", { class: "chip" + (s.id === state.section ? " active" : ""), type: "button", text: s.label, onclick: function () { state.section = s.id; renderNav(); renderSection(); window.scrollTo(0, 0); } }));
    });
  }

  function markChanged() { refreshSaveBar(); }
  function refreshSaveBar() {
    var d = dirty(), st = $("#save-state");
    st.textContent = d ? "● Unsaved changes" : "All changes published"; st.className = d ? "dirty" : "muted";
    $("#save-btn").disabled = !d; $("#discard-btn").disabled = !d;
  }

  function renderSection() {
    var sec = SCHEMA.filter(function (s) { return s.id === state.section; })[0] || SCHEMA[0];
    var body = $("#sec-body"); body.innerHTML = "";
    var reset = h("button", { class: "btn sm ghost", type: "button", text: "Reset section to default", onclick: function () {
      if (!window.confirm("Reset “" + sec.label + "” to the original text? (You can still discard before saving.)")) return;
      sec.roots.forEach(function (r) { state.content[r] = clone(DEF[r]); });
      renderSection(); markChanged();
    } });
    body.appendChild(h("div", { class: "editor-head" }, [h("h2", { text: sec.label }), reset]));
    sec.fields.forEach(function (f) { body.appendChild(fieldNode(f, f.p)); });
  }

  function fieldNode(f, path) {
    if (f.t === "heading") return headingField(f);
    if (f.t === "image") return imageField(f, path);
    if (f.t === "list") return listField(f);
    if (f.t === "strings") return stringsField(f);
    if (f.t === "bool") return boolField(f, path);
    var val = getp(state.content, path);
    var input = f.t === "area" ? h("textarea", { rows: 3, value: val == null ? "" : val }) : h("input", { type: "text", value: val == null ? "" : val });
    input.addEventListener("input", function () { setp(state.content, path, input.value); markChanged(); });
    return h("div", { class: "field" }, [h("label", { class: "flabel", text: f.l }), input, f.hint ? h("span", { class: "hint", text: f.hint }) : null]);
  }

  function boolField(f, path) {
    var c = h("input", { type: "checkbox", checked: !!getp(state.content, path) });
    c.addEventListener("change", function () { setp(state.content, path, c.checked); markChanged(); });
    return h("div", { class: "field" }, [h("label", { class: "switch" }, [c, f.l]), f.hint ? h("span", { class: "hint", text: f.hint }) : null]);
  }

  function headingField(f) {
    var o = state.content[f.p];
    var a = h("input", { type: "text", value: o.title || "", "aria-label": "Main part" });
    var b = h("input", { type: "text", value: o.title_em || "", "aria-label": "Highlighted part" });
    var c = h("input", { type: "checkbox", checked: !!o.title_br });
    a.addEventListener("input", function () { o.title = a.value; markChanged(); });
    b.addEventListener("input", function () { o.title_em = b.value; markChanged(); });
    c.addEventListener("change", function () { o.title_br = c.checked; markChanged(); });
    return h("div", { class: "field" }, [h("span", { class: "flabel", text: f.l }), h("div", { class: "heading-grp" }, [
      h("div", { class: "row" }, [h("label", null, ["Main part", a]), h("label", null, ["Highlighted (gold, italic) part", b])]),
      h("label", { class: "chk" }, [c, "Show the highlighted part on a new line"])])]);
  }

  function imageField(f, path) {
    var url = getp(state.content, path) || "";
    var thumb = h("img", { class: "thumb", alt: "", src: previewSrc(url) });
    var inp = h("input", { type: "text", value: url, placeholder: "https://… or upload a photo" });
    function apply(u) { inp.value = u; setp(state.content, path, u); thumb.src = previewSrc(u); markChanged(); }
    inp.addEventListener("input", function () { setp(state.content, path, inp.value.trim()); thumb.src = previewSrc(inp.value.trim()); markChanged(); });
    var body = h("div", { class: "imgf-body" }, [inp, h("div", { class: "imgf-btns" }, [
      h("button", { class: "btn sm primary", type: "button", text: "Upload photo", onclick: function () { pickFiles(false, function (u) { apply(u[0]); }); } }),
      h("button", { class: "btn sm", type: "button", text: "Choose from library", onclick: function () { openLibrary(apply); } })])]);
    return h("div", { class: "field" }, [h("span", { class: "flabel", text: f.l }), h("div", { class: "imgf" }, [thumb, body]), f.hint ? h("span", { class: "hint", text: f.hint }) : null]);
  }

  function moveBtns(arr, i, rerender) {
    function mv(d) { return function () { var j = i + d, t = arr[i]; arr[i] = arr[j]; arr[j] = t; rerender(); markChanged(); }; }
    return [h("button", { class: "iconbtn", type: "button", title: "Move up", disabled: i === 0, text: "↑", onclick: mv(-1) }),
            h("button", { class: "iconbtn", type: "button", title: "Move down", disabled: i === arr.length - 1, text: "↓", onclick: mv(1) })];
  }

  function listField(f) {
    var arr = getp(state.content, f.p), wrap = h("div", { class: "field" });
    function draw() {
      wrap.innerHTML = "";
      wrap.appendChild(h("span", { class: "flabel", text: f.l + " (" + arr.length + ")" }));
      if (f.hint) wrap.appendChild(h("span", { class: "hint", text: f.hint }));
      arr.forEach(function (it, i) {
        var head = h("div", { class: "item-head" }, [h("b", { text: (i + 1) + ". " + (it[f.name] || "(empty)") })].concat(moveBtns(arr, i, draw)).concat([
          h("button", { class: "iconbtn", type: "button", title: "Remove", disabled: arr.length <= f.min, text: "✕", onclick: function () {
            if (!window.confirm("Remove item " + (i + 1) + "?")) return; arr.splice(i, 1); draw(); markChanged(); } })]));
        var box = h("div", { class: "item" }, [head]);
        f.item.forEach(function (sub) { box.appendChild(fieldNode({ t: sub.t || "text", l: sub.l }, f.p + "." + i + "." + sub.k)); });
        wrap.appendChild(box);
      });
      wrap.appendChild(h("button", { class: "btn sm", type: "button", text: "+ Add", disabled: arr.length >= f.max, onclick: function () { arr.push(clone(f.add)); draw(); markChanged(); } }));
    }
    draw();
    return wrap;
  }

  function stringsField(f) {
    var arr = getp(state.content, f.p), wrap = h("div", { class: "field" });
    function draw() {
      wrap.innerHTML = "";
      wrap.appendChild(h("span", { class: "flabel", text: f.l }));
      if (f.hint) wrap.appendChild(h("span", { class: "hint", text: f.hint }));
      arr.forEach(function (s, i) {
        var inp = h("input", { type: "text", value: s, "aria-label": f.l + " " + (i + 1) });
        inp.addEventListener("input", function () { arr[i] = inp.value; markChanged(); });
        wrap.appendChild(h("div", { class: "strrow" }, [inp].concat(moveBtns(arr, i, draw)).concat([
          h("button", { class: "iconbtn", type: "button", title: "Remove", disabled: arr.length <= f.min, text: "✕", onclick: function () { arr.splice(i, 1); draw(); markChanged(); } })])));
      });
      wrap.appendChild(h("button", { class: "btn sm", type: "button", text: "+ Add", disabled: arr.length >= f.max, onclick: function () { arr.push(""); draw(); markChanged(); } }));
    }
    draw();
    return wrap;
  }

  /* ---- validation & save ---- */
  function trimDeep(v) {
    if (typeof v === "string") return v.trim();
    if (Array.isArray(v)) return v.map(trimDeep);
    if (v && typeof v === "object") { var o = {}; Object.keys(v).forEach(function (k) { o[k] = trimDeep(v[k]); }); return o; }
    return v;
  }
  function validate(c) {
    var errs = [];
    function phoneOk(s) { var d = digits(s); return d.length === 10 || (d.length === 12 && d.indexOf("91") === 0); }
    c.contact.phones = c.contact.phones.filter(function (p) { return p; });
    c.locations.items = c.locations.items.filter(function (p) { return p; });
    c.contact.phones.forEach(function (p, i) { if (!phoneOk(p)) errs.push("Phone number " + (i + 1) + " must be a 10-digit number."); });
    if (c.contact.whatsapp && !phoneOk(c.contact.whatsapp)) errs.push("WhatsApp number must be 10 digits.");
    if (c.contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c.contact.email)) errs.push("Email address looks invalid.");
    if (c.contact.instagram && !/^https?:\/\//i.test(c.contact.instagram)) errs.push("Instagram link must start with https://");
    if (!c.locations.items.length) errs.push("Add at least one location.");
    [["hero.image", "Hero photo"], ["about.image", "About photo"], ["brand.logo", "Logo"]].forEach(function (x) {
      var u = getp(c, x[0]); if (!u) errs.push(x[1] + " is empty."); else if (!imgOk(u)) errs.push(x[1] + " must be an https:// link or an uploaded image.");
    });
    c.gallery.items.forEach(function (g, i) { if (!g.image) errs.push("Gallery photo " + (i + 1) + " has no image."); else if (!imgOk(g.image)) errs.push("Gallery photo " + (i + 1) + " must be an https:// link or an uploaded image."); });
    c.services.items.forEach(function (s, i) { if (!s.title) errs.push("Service " + (i + 1) + " needs a title."); });
    c.why.items.forEach(function (s, i) { if (!s.title) errs.push("Point " + (i + 1) + " in “Why us” needs a title."); });
    if (c.announce.enabled && !c.announce.text) errs.push("Banner is switched on but the message is empty.");
    if (c.announce.link_url && !/^(https?:\/\/|tel:|mailto:|#|\/)/i.test(c.announce.link_url)) errs.push("Banner link must start with https://, tel:, mailto: or #.");
    if (!c.seo.title) errs.push("Page title (SEO) is empty.");
    return errs;
  }

  $("#save-btn").addEventListener("click", async function () {
    var data = trimDeep(state.content), errs = validate(data);
    if (errs.length) { toast(errs[0] + (errs.length > 1 ? " (+" + (errs.length - 1) + " more)" : ""), "err"); return; }
    var btn = this; btn.disabled = true; $("#save-state").textContent = "Saving…";
    try {
      var r = await P.db.upsert("site_content", { key: C.CONTENT_KEY, data: data }, "key");
      if (!r || !r.length) throw new Error("Nothing was saved. Is this account an admin?");
      state.content = data; state.saved = JSON.stringify(data);
      renderSection(); renderSlots(); renderImageGrid($("#img-grid"), null); toast("Published! The website now shows your changes.", "ok");
    } catch (err) { toast("Save failed: " + err.message, "err"); }
    refreshSaveBar();
  });

  $("#discard-btn").addEventListener("click", function () {
    if (!window.confirm("Throw away all unsaved changes?")) return;
    state.content = JSON.parse(state.saved); renderSection(); renderSlots(); refreshSaveBar();
  });

  $("#hist-btn").addEventListener("click", async function () {
    var box = h("div", null, [h("p", { class: "muted", text: "Loading…" })]);
    openModal("Version history", box);
    try {
      var rows = await P.db.select("site_content_history", "select=id,saved_at,data&key=eq." + encodeURIComponent(C.CONTENT_KEY) + "&order=id.desc&limit=30", true);
      box.innerHTML = "";
      if (!rows || !rows.length) { box.appendChild(h("p", { text: "No older versions yet. A copy of the previous version is kept every time you save." })); return; }
      box.appendChild(h("p", { class: "muted", text: "Loading a version puts it in the editor. Nothing changes on the website until you press “Save & publish”." }));
      rows.forEach(function (r) {
        box.appendChild(h("div", { class: "hist" }, [h("span", { text: fmtTime(r.saved_at) }), h("button", { class: "btn sm", type: "button", text: "Load into editor", onclick: function () {
          state.content = merge(DEF, r.data || {}); closeModal(); renderSection(); refreshSaveBar(); toast("Version loaded — review it, then Save & publish", "ok");
        } })]));
      });
    } catch (err) { box.innerHTML = ""; box.appendChild(h("p", { class: "msg err", text: "Could not load history: " + err.message })); }
  });

  /* ---------------- account ---------------- */
  $("#pw-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var a = $("#pw1").value, b = $("#pw2").value;
    if (pwProblem(a)) return toast(pwProblem(a), "err");
    if (a !== b) return toast("The two passwords do not match.", "err");
    var btn = $("#pw-btn"); btn.disabled = true;
    try { await P.auth.me(); await P.auth.setPassword(P.auth.session().access_token, a); $("#pw1").value = $("#pw2").value = ""; toast("Password updated", "ok"); }
    catch (err) { toast(err.message, "err"); }
    finally { btn.disabled = false; }
  });

  /* ---------------- start ---------------- */
  (function init() {
    var hash = new URLSearchParams(location.hash.replace(/^#/, ""));
    if (hash.get("error_description")) {
      history.replaceState(null, "", location.pathname + location.search);
      return showLogin(hash.get("error_description").replace(/\+/g, " ") + ". Request a new reset link.", "err");
    }
    if (hash.get("type") === "recovery" && hash.get("access_token")) {
      P.auth.startSession(hash.get("access_token"), hash.get("refresh_token"), hash.get("expires_in"));
      history.replaceState(null, "", location.pathname + location.search);
      $("#login-form").hidden = true; $("#signup-form").hidden = true; $("#auth-seg").hidden = true; $("#newpass-form").hidden = false; show("view-login");
      return msg(loginMsg, "Choose a new password to finish resetting.", "");
    }
    if (/^(signup|magiclink|invite|email)$/.test(hash.get("type") || "") && hash.get("access_token")) {
      P.auth.startSession(hash.get("access_token"), hash.get("refresh_token"), hash.get("expires_in"));
      history.replaceState(null, "", location.pathname + location.search);
    }
    boot();
  })();
})();
