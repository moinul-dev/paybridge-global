/* PayBridge Global — mobile bottom app navigation behaviour.
   Homepage: items switch the existing section tabs (swipe stays in sync).
   Dashboard: items jump to sections; active item follows scroll. */
(function () {
  "use strict";
  var header = document.querySelector("header");
  if (header) {
    var onScroll = function () {
      header.classList.toggle("pb-scrolled", window.scrollY > 8);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }
  var nav = document.querySelector(".pb-bottomnav");
  if (!nav) return;
  var items = Array.prototype.slice.call(nav.querySelectorAll("[data-pb-nav]"));

  function setActive(key) {
    items.forEach(function (el) {
      var on = el.getAttribute("data-pb-nav") === key;
      el.classList.toggle("is-active", on);
      if (on) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
  }

  /* Homepage section tabs */
  var tabs = {};
  document.querySelectorAll("[data-section-tab]").forEach(function (t) {
    tabs[t.getAttribute("data-section-tab")] = t;
  });
  if (Object.keys(tabs).length) {
    items.forEach(function (el) {
      el.addEventListener("click", function () {
        var key = el.getAttribute("data-pb-nav");
        if (key === "home") {
          window.scrollTo({ top: 0, behavior: "smooth" });
          setActive("home");
          return;
        }
        if (tabs[key]) {
          tabs[key].click();
          var track = document.getElementById("section-track");
          if (track) {
            var y = track.getBoundingClientRect().top + window.scrollY - 76;
            window.scrollTo({ top: y, behavior: "smooth" });
          }
          setActive(key);
        }
      });
    });
    /* Keep bottom bar in sync when user swipes panels or taps desktop tabs. */
    var sync = function () {
      var active = document.querySelector('[data-section-tab][aria-selected="true"]');
      if (active && window.scrollY > 240) setActive(active.getAttribute("data-section-tab"));
    };
    Object.keys(tabs).forEach(function (k) {
      new MutationObserver(sync).observe(tabs[k], { attributes: true, attributeFilter: ["aria-selected"] });
    });
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        if (window.scrollY <= 240) setActive("home"); else sync();
      });
    }, { passive: true });
    setActive(window.scrollY > 240 ? (document.querySelector('[data-section-tab][aria-selected="true"]') || {}).getAttribute?.("data-section-tab") || "features" : "home");
    return;
  }

  /* Dashboard anchor sections */
  var sections = items.map(function (el) {
    return document.getElementById(el.getAttribute("data-pb-nav"));
  }).filter(Boolean);
  if (sections.length && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) setActive(e.target.id); });
    }, { rootMargin: "-30% 0px -55% 0px" });
    sections.forEach(function (s) { io.observe(s); });
  }
  items.forEach(function (el) {
    el.addEventListener("click", function () { setActive(el.getAttribute("data-pb-nav")); });
  });
})();
