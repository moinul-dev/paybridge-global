/**
 * PayBridge Global — light/dark theme toggle.
 * First visit follows the system preference; a manual toggle overrides it
 * and persists in localStorage across pages and visits. The matching
 * no-flash init snippet lives inline in each page's <head>.
 */
(function () {
  "use strict";
  var KEY = "pb_theme";

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }
  function systemDark() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function apply(dark) {
    document.documentElement.classList.toggle("dark", dark);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#0A1F18" : "#0B3D2E");
    document.querySelectorAll(".theme-toggle").forEach(function (btn) {
      btn.setAttribute("aria-pressed", dark ? "true" : "false");
      btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
      btn.title = dark ? "Switch to light mode" : "Switch to dark mode";
    });
  }

  // Sync with whatever the head init decided.
  apply(document.documentElement.classList.contains("dark"));

  document.querySelectorAll(".theme-toggle").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var dark = !document.documentElement.classList.contains("dark");
      try { localStorage.setItem(KEY, dark ? "dark" : "light"); } catch (e) { /* private mode */ }
      apply(dark);
    });
  });

  // Follow live system changes only while the user has not chosen manually.
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    var onChange = function (e) { if (!stored()) apply(e.matches); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  // Enable smooth colour transitions only after first paint (no FOUC fade).
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      document.documentElement.classList.add("theme-ready");
    });
  });
})();
