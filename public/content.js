/* Pure Palette — renders editable site content from Supabase and handles the enquiry form.
   The HTML already contains the default content, so the page works even if Supabase is unreachable. */
(function () {
  "use strict";
  var P = window.PPDB, C = window.PP_CONFIG, DEF = window.PP_DEFAULTS;
  var CACHE_KEY = "pp_content_cache_v1", LAST_ENQ = "pp_last_enquiry";
  var content = DEF;
  /* Service titles that have a dedicated landing page under /services/ (matched case-insensitively; edited titles simply render without a link). */
  var SERVICE_PAGES = {
    "residential cleaning": "/services/residential-cleaning",
    "commercial cleaning": "/services/commercial-cleaning",
    "deep cleaning": "/services/deep-cleaning",
    "post construction cleaning": "/services/post-construction-cleaning",
    "sofa shampoo wash": "/services/sofa-shampoo-wash",
    "water tank cleaning": "/services/water-tank-cleaning",
    "interlock / pressure washing": "/services/interlock-pressure-washing",
    "painting, electrical & plumbing works": "/services/painting-electrical-plumbing"
  };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function get(o, path) { return path.split(".").reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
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
  /* Allow-lists (not block-lists). Links: http(s), mailto, tel, #anchor, same-site path. Images: https, same-site path, raster data: URIs. */
  function safeUrl(u) {
    u = String(u || "").trim();
    if (!u || /[\\\u0000-\u001f]/.test(u) || /^\/\//.test(u)) return "";
    if (/^(https?:|mailto:|tel:)/i.test(u) || /^[#\/]/.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return "";
    return u;
  }
  function safeImg(u) {
    u = String(u || "").trim();
    if (!u || /[\\\u0000-\u001f]/.test(u) || /^\/\//.test(u)) return "";
    if (/^https:\/\//i.test(u) || /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+\/=]+$/i.test(u)) return u;
    if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return "";
    return u;
  }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function intl(d) { return d.length === 10 ? "91" + d : d; }
  function setAttr(el, a, v) { if (el.getAttribute(a) !== v) el.setAttribute(a, v); }

  function heading(el, o) {
    if (!o) return;
    var h = esc(o.title).replace(/\n/g, "<br>");
    if (o.title_em) h += (o.title_br ? "<br>" : (h ? " " : "")) + "<em>" + esc(o.title_em) + "</em>";
    el.innerHTML = h;
  }

  function render(c) {
    content = c;
    if (c.seo) {
      if (c.seo.title) document.title = c.seo.title;
      var md = $('meta[name="description"]');
      if (md && c.seo.description) md.setAttribute("content", c.seo.description);
    }
    $$("[data-t]").forEach(function (el) {
      var v = get(c, el.getAttribute("data-t"));
      if (typeof v === "string" || typeof v === "number") {
        el.textContent = v;
        if (el.hasAttribute("data-hide-empty")) el.hidden = !String(v).trim();
      }
    });
    $$("[data-ml]").forEach(function (el) {
      var v = get(c, el.getAttribute("data-ml"));
      if (typeof v === "string") el.innerHTML = esc(v).replace(/\n/g, "<br>");
    });
    $$("[data-h]").forEach(function (el) { heading(el, c[el.getAttribute("data-h")]); });
    $$("[data-img]").forEach(function (el) {
      var u = safeImg(get(c, el.getAttribute("data-img")));
      if (u) setAttr(el, "src", u);
      var al = el.getAttribute("data-alt");
      if (al) { var t = get(c, al); if (typeof t === "string") el.setAttribute("alt", t); }
    });
    $$("[data-brand]").forEach(function (el) {
      var b = c[el.getAttribute("data-brand")];
      el.innerHTML = esc(b.name_1) + " <em>" + esc(b.name_2) + "</em>";
    });

    var sv = $("#service-grid");
    if (sv && c.services.items) sv.innerHTML = c.services.items.map(function (it) {
      var pg = SERVICE_PAGES[String(it.title || "").trim().toLowerCase()];
      var ttl = pg ? '<a href="' + pg + '">' + esc(it.title) + "</a>" : esc(it.title);
      return '<article class="service-card reveal visible"><div class="service-icon">' + esc(it.icon) + "</div><h3>" + ttl + "</h3><p>" + esc(it.text) + "</p></article>";
    }).join("");
    var vl = $("#values");
    if (vl && c.why.items) vl.innerHTML = c.why.items.map(function (it, i) {
      return '<article class="value reveal visible"><span>' + (i < 9 ? "0" : "") + (i + 1) + "</span><div><h3>" + esc(it.title) + "</h3><p>" + esc(it.text) + "</p></div></article>";
    }).join("");
    var gl = $("#gallery-grid");
    if (gl && c.gallery.items) gl.innerHTML = c.gallery.items.map(function (it, i) {
      return '<figure class="' + (i === 0 ? "g-wide " : "") + 'reveal visible"><img src="' + esc(safeImg(it.image)) + '" alt="' + esc(it.alt) + '" loading="lazy" decoding="async"><figcaption>' + esc(it.caption) + "</figcaption></figure>";
    }).join("");
    var ll = $("#location-list");
    if (ll && c.locations.items) ll.innerHTML = c.locations.items.map(function (s) { return "<span>" + esc(s) + "</span>"; }).join("");

    renderAnnounce(c.announce);
    renderContact(c.contact);
    renderSelects(c);
  }

  function renderAnnounce(a) {
    var el = $("#announce"); if (!el) return;
    a = a || {};
    var on = !!(a.enabled && String(a.text || "").trim());
    el.hidden = !on; el.textContent = "";
    if (!on) return;
    var t = document.createElement("span"); t.textContent = a.text; el.appendChild(t);
    var u = safeUrl(a.link_url);
    if (u && String(a.link_text || "").trim()) {
      var l = document.createElement("a"); l.href = u; l.textContent = a.link_text;
      if (/^https?:/i.test(u)) { l.target = "_blank"; l.rel = "noopener"; }
      el.appendChild(l);
    }
  }

  function renderContact(k) {
    var phones = (k.phones || []).filter(function (p) { return digits(p).length >= 6; });
    var person = $("#phones");
    if (person) person.innerHTML = "<small>" + esc(k.phones_label) + "</small>" + phones.map(function (p) {
      return '<a href="tel:+' + intl(digits(p)) + '">' + esc(p) + "</a>";
    }).join("");
    var tel = phones.length ? "tel:+" + intl(digits(phones[0])) : "";
    var call = $("#lnk-call"), fcall = $("#float-call");
    [call, fcall].forEach(function (a) { if (a) { if (tel) a.setAttribute("href", tel); a.hidden = !tel; } });
    var wad = digits(k.whatsapp);
    function wa(msg) { return "https://wa.me/" + intl(wad) + (msg ? "?text=" + encodeURIComponent(msg) : ""); }
    var w1 = $("#lnk-wa"), w2 = $("#float-wa");
    if (w1) { w1.setAttribute("href", wa(k.wa_message_card)); w1.hidden = !wad; }
    if (w2) { w2.setAttribute("href", wa(k.wa_message_float)); w2.hidden = !wad; }
    var ig = $("#lnk-ig"), igu = safeUrl(k.instagram);
    if (ig) { if (/^https?:/i.test(igu)) ig.setAttribute("href", igu); ig.hidden = !/^https?:/i.test(igu); }
    var ml = $("#lnk-mail"), ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(k.email || "");
    if (ml) { if (ok) ml.setAttribute("href", "mailto:" + k.email); ml.hidden = !ok; }
  }

  function fillSelect(sel, first, items, extra) {
    if (!sel) return;
    var cur = sel.value;
    var opts = ['<option value="">' + esc(first) + "</option>"].concat(items.concat(extra ? [extra] : []).map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + "</option>";
    }));
    sel.innerHTML = opts.join("");
    if (cur) sel.value = cur;
  }
  function renderSelects(c) {
    fillSelect($("#eq-service"), "Select a service", (c.services.items || []).map(function (i) { return i.title; }), "Other / Not sure");
    fillSelect($("#eq-location"), "Select a location", c.locations.items || [], "Other");
  }

  /* ---------- Enquiry form ---------- */
  function normPhone(v) {
    var d = digits(v);
    if (d.length === 12 && d.indexOf("91") === 0) d = d.slice(2);
    else if (d.length === 11 && d.charAt(0) === "0") d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : "";
  }
  function initForm() {
    var form = $("#enquiry-form"); if (!form) return;
    var status = $("#eq-status"), btn = $("#eq-submit"), ts = null;
    if (window.PPTS && window.PPTS.enabled) { var box = document.createElement("div"); box.id = "eq-ts"; box.style.margin = "4px 0 12px"; form.insertBefore(box, btn); ts = window.PPTS.mount(box); }
    function fv(n) { return (form.querySelector('[name="' + n + '"]').value || "").trim(); }
    function say(msg, cls) { status.textContent = msg; status.className = "form-status" + (cls ? " " + cls : ""); }
    function bad(msg, field) { say(msg, "err"); var el = form.querySelector('[name="' + field + '"]'); if (el) el.focus(); }
    function ok() { say(content.contact.form_success || DEF.contact.form_success, "ok"); form.reset(); }

    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      if (fv("website")) { ok(); return; }               /* honeypot: bots fill this */
      var name = fv("name").replace(/\s+/g, " "), phone = normPhone(fv("phone")), email = fv("email");
      if (name.length < 2) return bad("Please enter your name.", "name");
      if (!phone) return bad("Please enter a valid 10-digit mobile number.", "phone");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad("Please enter a valid email address or leave it empty.", "email");
      var last = 0; try { last = parseInt(localStorage.getItem(LAST_ENQ), 10) || 0; } catch (e) {}
      if (Date.now() - last < 30000) return say("Please wait a few seconds before sending another enquiry.", "err");
      btn.disabled = true; say("Sending…", "");
      try {
        var payload = { name: name, phone: "+91" + phone, email: email || null, service: fv("service") || null, location: fv("location") || null, message: fv("message") || null };
        if (ts) {
          var tok = ts.token();
          if (!tok) { say("Please complete the security check above, then press Send again.", "err"); btn.disabled = false; return; }
          payload.turnstile = tok;
          var r = await fetch(P.config.ENQUIRY_ENDPOINT || "/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          if (r.status === 429) { say("Too many enquiries from this device. Please wait a while or call us.", "err"); ts.reset(); btn.disabled = false; return; }
          if (!r.ok) throw new Error("gateway " + r.status);
          ts.reset();
        } else {
          /* Turnstile not configured yet: legacy direct insert (works only until sql/05-enquiry-lockdown.sql is applied) */
          payload.source = "website"; await P.db.insert("enquiries", payload);
        }
        try { localStorage.setItem(LAST_ENQ, String(Date.now())); } catch (e) {}
        ok();
      } catch (e) {
        if (window.console) console.warn("Enquiry failed:", e);
        say("Sorry, we couldn't send your enquiry right now. Please call or WhatsApp us instead.", "err");
      } finally { btn.disabled = false; }
    });
  }

  /* ---------- Boot ---------- */
  var cachedStr = null;
  try { cachedStr = localStorage.getItem(CACHE_KEY); } catch (e) {}
  var cached = null; try { cached = cachedStr ? JSON.parse(cachedStr) : null; } catch (e) { cached = null; }
  render(merge(DEF, cached || {}));
  initForm();

  P.db.select("site_content", "select=data&key=eq." + encodeURIComponent(C.CONTENT_KEY)).then(function (rows) {
    var data = rows && rows[0] && rows[0].data;
    if (!data || typeof data !== "object") return;
    var s = JSON.stringify(data);
    if (s === cachedStr) return;
    render(merge(DEF, data));
    try { localStorage.setItem(CACHE_KEY, s); } catch (e) {}
  }).catch(function (e) { if (window.console) console.warn("Content load failed, showing defaults:", e); });
})();
