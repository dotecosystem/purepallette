/* Pure Palette — Cloudflare Turnstile helper (public site key only; verification happens on the server). */
(function () {
  "use strict";
  var key = (window.PP_CONFIG || {}).TURNSTILE_SITEKEY || "";
  var loading = null;
  function load() {
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true; s.defer = true; s.onload = function () { res(window.turnstile); }; s.onerror = function () { rej(new Error("Captcha could not load")); };
      document.head.appendChild(s);
    });
    return loading;
  }
  /* mount(el) -> {token(): string, reset()} ; returns null if Turnstile is not configured */
  window.PPTS = {
    enabled: !!key,
    mount: function (el) {
      if (!key || !el) return null;
      var wid = null, tok = "";
      load().then(function (t) {
        wid = t.render(el, { sitekey: key, callback: function (v) { tok = v; }, "expired-callback": function () { tok = ""; }, "error-callback": function () { tok = ""; }, theme: "light" });
      }).catch(function () {});
      return { token: function () { return tok; }, reset: function () { tok = ""; try { if (wid !== null) window.turnstile.reset(wid); } catch (e) {} } };
    }
  };
})();
