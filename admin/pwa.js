/* Pure Palette Admin — install button + service worker registration (admin app only). */
(function () {
  "use strict";
  var deferred = null;
  var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
  var ua = navigator.userAgent || "";
  var isIOS = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var btns = Array.prototype.slice.call(document.querySelectorAll("[data-install]"));

  function setVisible(v) { btns.forEach(function (b) { b.hidden = !v; }); }
  setVisible(!standalone);

  function toast(text, cls) {
    var box = document.getElementById("toasts"); if (!box) return;
    var t = document.createElement("div"); t.className = "toast " + (cls || ""); t.textContent = text; box.appendChild(t);
    setTimeout(function () { t.remove(); }, 4000);
  }

  function help() {
    var title = document.getElementById("modal-title"), body = document.getElementById("modal-body"), modal = document.getElementById("modal");
    if (!title || !body || !modal) return;
    title.textContent = "Install Pure Palette Admin";
    body.innerHTML = "";
    var steps = isIOS
      ? ["Open this page in Safari (not inside another app).", "Tap the Share button (square with an arrow).", "Scroll down and tap “Add to Home Screen”.", "Tap Add. The Pure Palette Admin icon appears on your home screen."]
      : ["Open the browser menu (⋮ or the install icon in the address bar).", "Tap “Install app” or “Add to Home screen”.", "Confirm. The Pure Palette Admin icon appears on your device."];
    var ol = document.createElement("ol"); ol.style.lineHeight = "1.9"; ol.style.paddingLeft = "20px";
    steps.forEach(function (s) { var li = document.createElement("li"); li.textContent = s; ol.appendChild(li); });
    body.appendChild(ol);
    modal.hidden = false;
  }

  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); deferred = e; if (!standalone) setVisible(true); });
  window.addEventListener("appinstalled", function () { deferred = null; setVisible(false); toast("App installed — open it from your home screen", "ok"); });

  btns.forEach(function (b) {
    b.addEventListener("click", async function () {
      if (deferred) {
        var d = deferred; deferred = null;
        try { d.prompt(); var r = await d.userChoice; if (r && r.outcome === "accepted") setVisible(false); }
        catch (err) { help(); }
      } else help();
    });
  });

  window.addEventListener("offline", function () { toast("You are offline — changes cannot be saved until you reconnect", "err"); });
  window.addEventListener("online", function () { toast("Back online", "ok"); });

  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js", { scope: "./" }).catch(function (err) { if (window.console) console.warn("Service worker not registered:", err); });
    });
  }
})();
