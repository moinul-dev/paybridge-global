/**
 * PayBridge Global — shared application logic.
 *
 * One async data API, two backends:
 *   - Supabase mode  (when config.js has real keys): Postgres + Auth + RLS.
 *   - Demo Mode      (keys unset): identical API backed by localStorage,
 *                    seeded with sample data so the product works instantly.
 *
 * Pages load: config.js, supabase-js CDN, then this file, then page logic.
 */
(function () {
  "use strict";

  var CFG = window.PAYBRIDGE_CONFIG;
  var DEMO = window.PAYBRIDGE_IS_DEMO();

  /* ------------------------------------------------------------------ */
  /* Small utilities                                                     */
  /* ------------------------------------------------------------------ */

  /** Escape user input before injecting it into HTML (XSS-safe). */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  var CURRENCY_SYMBOL = { USD: "$", EUR: "€", GBP: "£", BDT: "৳" };

  function formatMoney(amount, currency) {
    var n = Number(amount) || 0;
    try {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: currency || "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n);
    } catch (e) {
      return (CURRENCY_SYMBOL[currency] || "") + n.toFixed(2) + " " + (currency || "");
    }
  }

  function formatBDT(amount) {
    var n = Number(amount) || 0;
    return "৳" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDate(value) {
    if (!value) return "—";
    var d;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (m) {
      // Date-only values (due dates) are calendar dates: parse as LOCAL so
      // the displayed day never shifts with the viewer's timezone.
      d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    } else {
      d = new Date(value);
    }
    if (isNaN(d.getTime())) return String(value);
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }

  /** An invoice is overdue when still pending and its due date has passed. */
  function isOverdue(inv) {
    if (!inv || inv.status !== "pending" || !inv.due_date) return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(inv.due_date));
    if (!m) return false;
    var due = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    return due < today;
  }

  /** Status to show in the UI (derives "overdue" without mutating data). */
  function displayStatus(inv) {
    if (isOverdue(inv)) return "overdue";
    return String((inv && inv.status) || "pending").toLowerCase();
  }

  function generateInvoiceNumber(existingInvoices) {
    var now = new Date();
    var prefix =
      "INV-" + now.getFullYear() + String(now.getMonth() + 1).padStart(2, "0") + "-";
    var max = 0;
    (existingInvoices || []).forEach(function (inv) {
      var num = String((inv && inv.invoice_number) || "");
      if (num.indexOf(prefix) === 0) {
        var seq = parseInt(num.slice(prefix.length), 10);
        if (!isNaN(seq) && seq > max) max = seq;
      }
    });
    // Max+1 sequence plus a short random suffix: even after deleting the
    // latest invoice, its number can never be reissued to another client.
    var suffix = "";
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    for (var i = 0; i < 3; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    return prefix + String(max + 1).padStart(4, "0") + "-" + suffix;
  }

  function shareLink(invoiceId) {
    var base = window.location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
    return base + "invoice.html?id=" + encodeURIComponent(invoiceId);
  }

  /* Toast notifications (creates its own container, no markup needed). */
  function toast(message, type) {
    var wrap = document.getElementById("pb-toasts");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "pb-toasts";
      wrap.setAttribute("aria-live", "polite");
      wrap.style.cssText =
        "position:fixed;bottom:20px;right:20px;z-index:9999;display:flex;flex-direction:column;gap:10px;max-width:min(92vw,360px)";
      document.body.appendChild(wrap);
    }
    var colors = {
      success: "background:#065f46;border-color:#10b981",
      error: "background:#881337;border-color:#F43F5E",
      info: "background:#0B3D2E;border-color:#16A34A",
    };
    var el = document.createElement("div");
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.style.cssText =
      "color:#fff;border:1px solid;border-radius:12px;padding:12px 16px;font-size:14px;" +
      "box-shadow:0 12px 32px rgba(0,0,0,.35);opacity:0;transform:translateY(8px);transition:all .25s;" +
      (colors[type] || colors.info);
    el.textContent = message;
    wrap.appendChild(el);
    requestAnimationFrame(function () {
      el.style.opacity = "1";
      el.style.transform = "translateY(0)";
    });
    setTimeout(function () {
      el.style.opacity = "0";
      setTimeout(function () { el.remove(); }, 300);
    }, 3800);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Live exchange rates (free API, cached, with offline fallback)       */
  /* ------------------------------------------------------------------ */

  var RATE_CACHE_KEY = "pb_rates_cache_v1";
  var ratesToBDT = Object.assign({}, CFG.FALLBACK_RATES_TO_BDT);
  var ratesAreLive = false;

  async function fetchRates() {
    // Serve a fresh-enough cache first (1 hour), refresh in background.
    try {
      var cached = JSON.parse(localStorage.getItem(RATE_CACHE_KEY) || "null");
      if (cached && Date.now() - cached.at < 60 * 60 * 1000 && cached.rates) {
        ratesToBDT = Object.assign({}, CFG.FALLBACK_RATES_TO_BDT, cached.rates);
        ratesAreLive = true;
        return ratesToBDT;
      }
    } catch (e) { /* ignore corrupt cache */ }

    var stale = null;
    try {
      var cachedStale = JSON.parse(localStorage.getItem(RATE_CACHE_KEY) || "null");
      if (cachedStale && cachedStale.rates && cachedStale.rates.USD > 0) stale = cachedStale.rates;
    } catch (e) { /* ignore */ }
    try {
      var controller = window.AbortController ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, 6000) : null;
      var res = await fetch(CFG.RATE_API_URL, controller ? { signal: controller.signal } : undefined);
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error("Rate API HTTP " + res.status);
      var data = await res.json();
      var r = data && data.rates;
      if (!r || !(r.BDT > 20 && r.BDT < 1000)) throw new Error("Rate API returned no sane BDT rate");
      // API is USD-based: 1 USD = r.BDT BDT, 1 USD = r.EUR EUR, etc.
      ratesToBDT = {
        USD: r.BDT,
        EUR: r.EUR ? r.BDT / r.EUR : CFG.FALLBACK_RATES_TO_BDT.EUR,
        GBP: r.GBP ? r.BDT / r.GBP : CFG.FALLBACK_RATES_TO_BDT.GBP,
        BDT: 1,
      };
      ratesAreLive = true;
      try {
        localStorage.setItem(RATE_CACHE_KEY, JSON.stringify({ at: Date.now(), rates: ratesToBDT }));
      } catch (e) { /* storage full/blocked: non-fatal */ }
    } catch (e) {
      // Prefer yesterday's real rate over the hardcoded fallback.
      ratesToBDT = Object.assign({}, CFG.FALLBACK_RATES_TO_BDT, stale || {});
      ratesAreLive = !!stale;
    }
    return ratesToBDT;
  }

  function toBDT(amount, currency) {
    return (Number(amount) || 0) * (ratesToBDT[currency] || 1);
  }

  /* ------------------------------------------------------------------ */
  /* Supabase client (only in live mode)                                 */
  /* ------------------------------------------------------------------ */

  var supabaseClient = null;
  if (!DEMO && window.supabase && window.supabase.createClient) {
    supabaseClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  }
  var SUPABASE_READY = DEMO || !!supabaseClient;
  function requireSupabase() {
    if (!DEMO && !supabaseClient) {
      throw new Error(
        "Could not reach the login service (network or CDN issue). Check your connection and refresh the page."
      );
    }
  }

  /* ------------------------------------------------------------------ */
  /* Demo Mode storage layer                                             */
  /* ------------------------------------------------------------------ */

  var LS = {
    user: "pb_demo_user",
    profile: "pb_demo_profile",
    invoices: "pb_demo_invoices",
    transactions: "pb_demo_transactions",
    seeded: "pb_demo_seeded_v1",
  };

  function lsGet(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function lsSet(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function daysFromNow(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }
  function daysAgoISO(days) {
    var d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString();
  }

  /** Seed realistic sample data once, so the demo dashboard feels alive. */
  function seedDemo() {
    if (lsGet(LS.seeded, false)) return;
    var inv1 = uid(), inv2 = uid(), inv3 = uid(), inv4 = uid();
    var invoices = [
      {
        id: inv1, invoice_number: "INV-DEMO-0001", client_name: "Sarah Mitchell",
        client_email: "sarah@brightstudio.co", description: "Brand identity & logo design package",
        amount: 850, currency: "USD", status: "paid", due_date: daysFromNow(-6),
        payment_instructions: "Payoneer: demo@paybridge.example\nReference: INV-DEMO-0001",
        created_at: daysAgoISO(14),
      },
      {
        id: inv2, invoice_number: "INV-DEMO-0002", client_name: "Lukas Weber",
        client_email: "lukas@webermedia.de", description: "E-commerce website development (milestone 2 of 3)",
        amount: 1200, currency: "EUR", status: "pending", due_date: daysFromNow(9),
        payment_instructions: "Wise: demo@paybridge.example\nReference: INV-DEMO-0002",
        created_at: daysAgoISO(3),
      },
      {
        id: inv3, invoice_number: "INV-DEMO-0003", client_name: "Emma Thompson",
        client_email: "emma@thompsonconsulting.co.uk", description: "Monthly SEO & content retainer — December",
        amount: 640, currency: "GBP", status: "withdrawn", due_date: daysFromNow(-20),
        payment_instructions: "Wise: demo@paybridge.example\nReference: INV-DEMO-0003",
        created_at: daysAgoISO(28),
      },
      {
        id: inv4, invoice_number: "INV-DEMO-0004", client_name: "David Chen",
        client_email: "david@chenlabs.io", description: "Mobile app UI design — 12 screens",
        amount: 1500, currency: "USD", status: "pending", due_date: daysFromNow(14),
        payment_instructions: "Payoneer: demo@paybridge.example\nReference: INV-DEMO-0004",
        created_at: daysAgoISO(1),
      },
    ];
    var transactions = [
      { id: uid(), invoice_id: inv3, type: "income", amount: 640, currency: "GBP", status: "paid", method: "Wise", note: "Emma Thompson — INV-DEMO-0003", created_at: daysAgoISO(21) },
      { id: uid(), invoice_id: inv3, type: "payout", amount: 640, currency: "GBP", status: "withdrawn", method: "bKash", note: "Withdrawn to bKash", created_at: daysAgoISO(20) },
      { id: uid(), invoice_id: inv1, type: "income", amount: 850, currency: "USD", status: "paid", method: "Payoneer", note: "Sarah Mitchell — INV-DEMO-0001", created_at: daysAgoISO(6) },
      { id: uid(), invoice_id: null, type: "income", amount: 320, currency: "USD", status: "paid", method: "Payoneer", note: "Fiverr withdrawal", created_at: daysAgoISO(4) },
      { id: uid(), invoice_id: inv2, type: "income", amount: 1200, currency: "EUR", status: "pending", method: "Wise", note: "Lukas Weber — INV-DEMO-0002 (awaiting payment)", created_at: daysAgoISO(3) },
    ];
    lsSet(LS.invoices, invoices);
    lsSet(LS.transactions, transactions);
    if (!lsGet(LS.profile, null)) {
      lsSet(LS.profile, {
        full_name: "Demo Freelancer", email: "demo@paybridge.example",
        payoneer_email: "demo@paybridge.example", wise_email: "demo@paybridge.example",
        bank_name: "Dutch-Bangla Bank", bank_account: "1234567890123",
        bkash_number: "01700000000", nagad_number: "01800000000",
      });
    }
    lsSet(LS.seeded, true);
  }

  /* ------------------------------------------------------------------ */
  /* Auth helpers                                                        */
  /* ------------------------------------------------------------------ */

  async function getCurrentUser() {
    if (DEMO) return lsGet(LS.user, null);
    if (!supabaseClient) return null;
    var res = await supabaseClient.auth.getSession();
    var session = res.data && res.data.session;
    if (!session) return null;
    return {
      id: session.user.id,
      email: session.user.email,
      full_name:
        (session.user.user_metadata && session.user.user_metadata.full_name) || "",
    };
  }

  async function signUp(email, password, fullName) {
    requireSupabase();
    validateEmail(email, true);
    if (String(password || "").length < 8) throw new Error("Password must be at least 8 characters.");
    if (DEMO) {
      var user = { id: "demo-user", email: email, full_name: fullName || "" };
      lsSet(LS.user, user);
      seedDemo();
      var profile = lsGet(LS.profile, {}) || {};
      profile.full_name = fullName || profile.full_name || "";
      profile.email = email;
      lsSet(LS.profile, profile);
      return { user: user, needsEmailConfirm: false };
    }
    var res = await supabaseClient.auth.signUp({
      email: email,
      password: password,
      options: {
        data: { full_name: fullName || "" },
        emailRedirectTo:
          window.location.href.split(/[?#]/)[0].replace(/[^/]*$/, "") + "dashboard.html",
      },
    });
    if (res.error) throw res.error;
    return { user: res.data.user, needsEmailConfirm: !res.data.session };
  }

  async function signIn(email, password) {
    requireSupabase();
    if (DEMO) {
      var existing = lsGet(LS.user, null);
      var user = {
        id: "demo-user",
        email: email,
        full_name: (existing && existing.full_name) || "",
      };
      lsSet(LS.user, user);
      seedDemo();
      return { user: user };
    }
    var res = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
    if (res.error) throw res.error;
    return { user: res.data.user };
  }

  async function signInWithGoogle() {
    requireSupabase();
    if (DEMO) {
      // Demo Mode has no real OAuth; create a clearly-labelled demo account.
      var user = { id: "demo-user", email: "demo.google@paybridge.example", full_name: "Demo Freelancer" };
      lsSet(LS.user, user);
      seedDemo();
      return { user: user, demo: true };
    }
    var redirectTo = window.location.href.split(/[?#]/)[0].replace(/[^/]*$/, "") + "dashboard.html";
    var res = await supabaseClient.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo },
    });
    if (res.error) throw res.error;
    return { redirecting: true };
  }

  async function signOut() {
    if (DEMO) {
      localStorage.removeItem(LS.user);
      return;
    }
    if (supabaseClient) await supabaseClient.auth.signOut({ scope: "global" });
  }

  async function resetPassword(email) {
    requireSupabase();
    if (DEMO) return { demo: true };
    var redirectTo =
      window.location.href.split(/[?#]/)[0].replace(/[^/]*$/, "") + "index.html";
    var res = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: redirectTo });
    if (res.error) throw res.error;
    return { sent: true };
  }

  async function updatePassword(newPassword) {
    requireSupabase();
    if (String(newPassword || "").length < 8) throw new Error("Password must be at least 8 characters.");
    if (DEMO) return { demo: true };
    var res = await supabaseClient.auth.updateUser({ password: newPassword });
    if (res.error) throw res.error;
    return { updated: true };
  }

  /** Notify when the session ends elsewhere (expiry, another tab, logout). */
  function onAuthChange(callback) {
    if (DEMO || !supabaseClient) return;
    supabaseClient.auth.onAuthStateChange(function (event) { callback(event); });
  }

  /* ------------------------------------------------------------------ */
  /* Data layer — invoices                                               */
  /* ------------------------------------------------------------------ */

  async function listInvoices() {
    if (DEMO) {
      seedDemo();
      return (lsGet(LS.invoices, []) || []).slice().sort(function (a, b) {
        return new Date(b.created_at) - new Date(a.created_at);
      });
    }
    requireSupabase();
    var res = await supabaseClient
      .from("invoices")
      .select("*")
      .order("created_at", { ascending: false });
    if (res.error) throw res.error;
    return res.data || [];
  }

  function validateAmount(amount) {
    var n = Number(amount);
    if (!isFinite(n) || n <= 0) throw new Error("Amount must be a number greater than zero.");
    if (n > 999999999) throw new Error("Amount is too large.");
    return Math.round(n * 100) / 100;
  }
  function validateCurrency(currency) {
    var c = String(currency || "USD").toUpperCase();
    if (CFG.SUPPORTED_CURRENCIES.indexOf(c) === -1) throw new Error("Unsupported currency: " + c);
    return c;
  }
  function validateEmail(email, required) {
    var e = cleanText(email, 254);
    if (!e) { if (required) throw new Error("Email is required."); return ""; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new Error("Enter a valid email address.");
    return e;
  }
  function validateDueDate(value) {
    if (!value) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value));
    if (!m) throw new Error("Due date is invalid.");
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3]))
      throw new Error("Due date is invalid.");
    if (Number(m[1]) < 2020 || Number(m[1]) > 2100) throw new Error("Due date is out of range.");
    return String(value);
  }
  function cleanText(value, maxLen) {
    return String(value == null ? "" : value).trim().slice(0, maxLen);
  }

  async function createInvoice(payload) {
    if (!cleanText(payload.client_name, 120)) throw new Error("Client name is required.");
    if (!cleanText(payload.description, 2000)) throw new Error("Service description is required.");
    var existing = await listInvoices();
    var record = {
      invoice_number: generateInvoiceNumber(existing),
      client_name: cleanText(payload.client_name, 120),
      client_email: validateEmail(payload.client_email, false),
      description: cleanText(payload.description, 2000),
      amount: validateAmount(payload.amount),
      currency: validateCurrency(payload.currency),
      status: "pending",
      due_date: validateDueDate(payload.due_date),
      payment_instructions: cleanText(payload.payment_instructions, 4000),
    };
    if (DEMO) {
      record.id = uid();
      record.created_at = new Date().toISOString();
      var all = lsGet(LS.invoices, []) || [];
      all.unshift(record);
      lsSet(LS.invoices, all);
      return record;
    }
    var user = await getCurrentUser();
    if (!user) throw new Error("You must be signed in to create an invoice.");
    record.user_id = user.id;
    var res = await supabaseClient.from("invoices").insert(record).select().single();
    if (res.error) throw res.error;
    return res.data;
  }

  async function updateInvoiceStatus(id, status) {
    if (["pending", "paid", "withdrawn"].indexOf(status) === -1) throw new Error("Invalid invoice status.");
    if (DEMO) {
      var all = lsGet(LS.invoices, []) || [];
      var found = null;
      all.forEach(function (inv) {
        if (inv.id === id) { inv.status = status; found = inv; }
      });
      lsSet(LS.invoices, all);
      return found;
    }
    var res = await supabaseClient
      .from("invoices")
      .update({ status: status })
      .eq("id", id)
      .select()
      .single();
    if (res.error) throw res.error;
    return res.data;
  }

  async function updateInvoice(id, payload) {
    var patch = {
      client_name: cleanText(payload.client_name, 120),
      client_email: validateEmail(payload.client_email, false),
      description: cleanText(payload.description, 2000),
      amount: validateAmount(payload.amount),
      currency: validateCurrency(payload.currency),
      due_date: validateDueDate(payload.due_date),
      payment_instructions: cleanText(payload.payment_instructions, 4000),
    };
    if (!patch.client_name) throw new Error("Client name is required.");
    if (!patch.description) throw new Error("Service description is required.");
    if (DEMO) {
      var all = lsGet(LS.invoices, []) || [];
      var found = null;
      all.forEach(function (inv) {
        if (inv.id === id) { Object.assign(inv, patch); found = inv; }
      });
      lsSet(LS.invoices, all);
      return found;
    }
    requireSupabase();
    var res = await supabaseClient.from("invoices").update(patch).eq("id", id).select().single();
    if (res.error) throw res.error;
    return res.data;
  }

  async function deleteInvoice(id) {
    if (DEMO) {
      lsSet(LS.invoices, (lsGet(LS.invoices, []) || []).filter(function (i) { return i.id !== id; }));
      lsSet(LS.transactions, (lsGet(LS.transactions, []) || []).filter(function (x) { return x.invoice_id !== id; }));
      return;
    }
    requireSupabase();
    var delTx = await supabaseClient.from("transactions").delete().eq("invoice_id", id);
    if (delTx.error) throw delTx.error;
    var res = await supabaseClient.from("invoices").delete().eq("id", id);
    if (res.error) throw res.error;
  }

  /** Public, client-safe invoice lookup (no login required). */
  async function getPublicInvoice(id) {
    if (!id) return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
      return null; // malformed link: show "not found", never call the API
    }
    if (DEMO) {
      seedDemo();
      var all = lsGet(LS.invoices, []) || [];
      var inv = all.filter(function (i) { return i.id === id; })[0];
      if (!inv) return null;
      var profile = lsGet(LS.profile, {}) || {};
      return Object.assign({}, inv, { issuer_name: profile.full_name || "PayBridge Global user" });
    }
    // SECURITY DEFINER RPC: returns only client-safe fields, so the invoices
    // table itself stays fully locked down by RLS.
    requireSupabase();
    var res = await supabaseClient.rpc("get_public_invoice", { invoice_id: id });
    if (res.error) throw res.error;
    var row = Array.isArray(res.data) ? res.data[0] : res.data;
    return row || null;
  }

  /* ------------------------------------------------------------------ */
  /* Data layer — transactions                                           */
  /* ------------------------------------------------------------------ */

  async function listTransactions() {
    if (DEMO) {
      seedDemo();
      return (lsGet(LS.transactions, []) || []).slice().sort(function (a, b) {
        return new Date(b.created_at) - new Date(a.created_at);
      });
    }
    requireSupabase();
    var res = await supabaseClient
      .from("transactions")
      .select("*")
      .order("created_at", { ascending: false });
    if (res.error) throw res.error;
    return res.data || [];
  }

  async function createTransaction(payload) {
    var type = payload.type === "payout" ? "payout" : "income";
    var status = ["pending", "paid", "withdrawn"].indexOf(payload.status) !== -1
      ? payload.status
      : type === "payout" ? "withdrawn" : "paid";
    var record = {
      invoice_id: payload.invoice_id || null,
      type: type,
      amount: validateAmount(payload.amount),
      currency: validateCurrency(payload.currency),
      status: status,
      method: cleanText(payload.method, 60),
      note: cleanText(payload.note, 300),
    };
    if (DEMO) {
      record.id = uid();
      record.created_at = new Date().toISOString();
      var all = lsGet(LS.transactions, []) || [];
      all.unshift(record);
      lsSet(LS.transactions, all);
      return record;
    }
    var user = await getCurrentUser();
    if (!user) throw new Error("You must be signed in.");
    record.user_id = user.id;
    var res = await supabaseClient.from("transactions").insert(record).select().single();
    if (res.error) throw res.error;
    return res.data;
  }

  async function deleteTransaction(id) {
    if (DEMO) {
      lsSet(LS.transactions, (lsGet(LS.transactions, []) || []).filter(function (t) { return t.id !== id; }));
      return;
    }
    var res = await supabaseClient.from("transactions").delete().eq("id", id);
    if (res.error) throw res.error;
  }

  /* ------------------------------------------------------------------ */
  /* Data layer — profile / payout settings                              */
  /* ------------------------------------------------------------------ */

  async function getProfile() {
    if (DEMO) {
      seedDemo();
      return lsGet(LS.profile, {}) || {};
    }
    var user = await getCurrentUser();
    if (!user) return {};
    var res = await supabaseClient.from("profiles").select("*").eq("id", user.id).maybeSingle();
    if (res.error) throw res.error;
    return res.data || { full_name: user.full_name || "", email: user.email || "" };
  }

  async function saveProfile(profile) {
    var clean = {
      full_name: cleanText(profile.full_name, 120),
      payoneer_email: cleanText(profile.payoneer_email, 254),
      wise_email: cleanText(profile.wise_email, 254),
      bank_name: cleanText(profile.bank_name, 120),
      bank_account: cleanText(profile.bank_account, 60),
      bkash_number: cleanText(profile.bkash_number, 20),
      nagad_number: cleanText(profile.nagad_number, 20),
    };
    clean.payoneer_email = validateEmail(clean.payoneer_email, false);
    clean.wise_email = validateEmail(clean.wise_email, false);
    ["bkash_number", "nagad_number"].forEach(function (k) {
      if (clean[k] && !/^01[3-9]\d{8}$/.test(clean[k].replace(/[\s-]/g, "")))
        throw new Error("Enter a valid Bangladeshi mobile number (01XXXXXXXXX).");
      clean[k] = clean[k].replace(/[\s-]/g, "");
    });
    if (clean.bank_account && !/^[0-9A-Za-z -]{4,60}$/.test(clean.bank_account))
      throw new Error("Bank account number looks invalid.");
    if (DEMO) {
      var existing = lsGet(LS.profile, {}) || {};
      var merged = Object.assign({}, existing, clean);
      lsSet(LS.profile, merged);
      return merged;
    }
    var user = await getCurrentUser();
    if (!user) throw new Error("You must be signed in.");
    clean.id = user.id;
    clean.email = user.email;
    var res = await supabaseClient.from("profiles").upsert(clean).select().single();
    if (res.error) throw res.error;
    return res.data;
  }

  /** Build default payment-instruction text from saved payout settings. */
  function paymentInstructionsFromProfile(profile) {
    var lines = [];
    if (profile.payoneer_email) lines.push("Payoneer: " + profile.payoneer_email);
    if (profile.wise_email) lines.push("Wise: " + profile.wise_email);
    if (profile.bank_name || profile.bank_account) {
      lines.push(
        "Bank transfer (Bangladesh): " +
          [profile.bank_name, profile.bank_account].filter(Boolean).join(" — A/C ")
      );
    }
    if (profile.bkash_number) lines.push("bKash: " + profile.bkash_number);
    if (profile.nagad_number) lines.push("Nagad: " + profile.nagad_number);
    return lines.join("\n");
  }

  /* ------------------------------------------------------------------ */
  /* Wallet balances                                                     */
  /* ------------------------------------------------------------------ */

  /**
   * Available balance per currency =
   *   paid income transactions − withdrawn payout transactions.
   * Pending income is reported separately so users see what is coming.
   */
  function computeBalances(transactions) {
    var balances = {};
    CFG.INVOICE_CURRENCIES.forEach(function (c) {
      balances[c] = { available: 0, pending: 0, withdrawn: 0 };
    });
    (transactions || []).forEach(function (t) {
      if (!balances[t.currency]) balances[t.currency] = { available: 0, pending: 0, withdrawn: 0 };
      var amount = Number(t.amount) || 0;
      if (t.type === "income" && t.status === "paid") balances[t.currency].available += amount;
      else if (t.type === "income" && t.status === "pending") balances[t.currency].pending += amount;
      else if (t.type === "payout" && t.status === "withdrawn") {
        balances[t.currency].available -= amount;
        balances[t.currency].withdrawn += amount;
      }
    });
    return balances;
  }

  /* ------------------------------------------------------------------ */
  /* Invoice PDF export (client-side, zero server cost)                  */
  /* ------------------------------------------------------------------ */

  async function downloadInvoicePDF(element, invoiceNumber) {
    if (!window.html2pdf) {
      throw new Error("PDF library failed to load — check your connection, or use Print instead.");
    }
    if (!element) throw new Error("Invoice document not found.");
    var filename =
      String(invoiceNumber || "invoice").replace(/[^A-Za-z0-9._-]/g, "-") + ".pdf";
    // html2canvas captures blank pages when the source is offscreen
    // (left:-10000px), hidden, or scrolled out of view. Clone the invoice
    // into a visible in-viewport overlay, let it lay out, then capture.
    var overlay = document.createElement("div");
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:99999;background:#ffffff;overflow:auto;padding:16px;box-sizing:border-box";
    var clone = element.cloneNode(true);
    clone.style.width = "100%";
    clone.style.maxWidth = "760px";
    clone.style.margin = "0 auto";
    overlay.appendChild(clone);
    document.body.appendChild(overlay);
    try {
      if (document.fonts && document.fonts.ready) {
        try { await document.fonts.ready; } catch (e) {}
      }
      await new Promise(function (resolve) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { setTimeout(resolve, 200); });
        });
      });
      var rect = clone.getBoundingClientRect();
      if (!rect.width || !rect.height) throw new Error("Invoice layout is empty.");
      await window
        .html2pdf()
        .set({
          margin: [10, 10, 10, 10],
          filename: filename,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: {
            scale: 2,
            useCORS: true,
            backgroundColor: "#ffffff",
            logging: false,
            scrollX: 0,
            scrollY: 0,
            windowWidth: Math.max(document.documentElement.clientWidth, 800),
          },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
        })
        .from(clone)
        .save();
    } finally {
      overlay.remove();
    }
  }

  /** Shared invoice document markup (used by dashboard preview + public page). */
  function invoiceDocumentHTML(inv, issuerName) {
    var statusStyles = {
      pending: "background:#FEF3C7;color:#92400E",
      paid: "background:#DCFCE7;color:#166534",
      withdrawn: "background:#E7EFE9;color:#0E4D39",
      overdue: "background:#FFE4E6;color:#9F1239",
    };
    var status = displayStatus(inv);
    var bdt = toBDT(inv.amount, inv.currency);
    return (
      '<div style="background:#ffffff;color:#0B3D2E;font-family:Inter,system-ui,sans-serif;padding:clamp(18px,5vw,40px);border-radius:16px;max-width:760px;width:100%;box-sizing:border-box;margin:0 auto;overflow-wrap:anywhere">' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;border-bottom:3px solid #16A34A;padding-bottom:20px">' +
      '<div style="display:flex;align-items:center;gap:12px"><img src="logo.png" alt="" style="width:44px;height:44px;object-fit:cover;border-radius:12px;border:1px solid #E6DCC8">' +
      '<div><div style="font-size:26px;font-weight:800;color:#0B3D2E">PayBridge <span style="color:#16A34A">Global</span></div>' +
      '<div style="color:#5F7166;font-size:13px;margin-top:2px">Global payments for Bangladeshi freelancers &amp; agencies</div></div></div>' +
      '<div style="text-align:right"><div style="font-size:22px;font-weight:800;letter-spacing:.04em">INVOICE</div>' +
      '<div style="color:#5F7166;font-size:13px">' + esc(inv.invoice_number || "") + "</div>" +
      '<span style="display:inline-block;margin-top:8px;padding:3px 12px;border-radius:999px;font-size:12px;font-weight:700;text-transform:uppercase;' +
      (statusStyles[status] || statusStyles.pending) + '">' + esc(status) + "</span></div></div>" +

      '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:20px;margin-top:24px">' +
      '<div><div style="font-size:11px;font-weight:700;letter-spacing:.12em;color:#8A9A8F">BILLED TO</div>' +
      '<div style="font-weight:700;margin-top:4px">' + esc(inv.client_name || "") + "</div>" +
      '<div style="color:#5F7166;font-size:14px">' + esc(inv.client_email || "") + "</div></div>" +
      '<div style="text-align:right"><div style="font-size:11px;font-weight:700;letter-spacing:.12em;color:#8A9A8F">FROM</div>' +
      '<div style="font-weight:700;margin-top:4px">' + esc(issuerName || inv.issuer_name || "PayBridge Global user") + "</div>" +
      '<div style="color:#5F7166;font-size:14px">Issued: ' + esc(formatDate(inv.created_at)) + "</div>" +
      '<div style="color:#5F7166;font-size:14px">Due: ' + esc(formatDate(inv.due_date)) + "</div></div></div>" +

      '<table style="width:100%;border-collapse:collapse;margin-top:28px;font-size:14px">' +
      '<thead><tr style="background:#0B3D2E;color:#fff;text-align:left">' +
      '<th style="padding:12px 14px;border-radius:8px 0 0 8px">Description</th>' +
      '<th style="padding:12px 14px;text-align:right;border-radius:0 8px 8px 0">Amount</th></tr></thead>' +
      '<tbody><tr style="border-bottom:1px solid #E6DCC8">' +
      '<td style="padding:14px;white-space:pre-wrap">' + esc(inv.description || "") + "</td>" +
      '<td style="padding:14px;text-align:right;font-weight:600;white-space:nowrap">' +
      esc(formatMoney(inv.amount, inv.currency)) + "</td></tr></tbody></table>" +

      '<div style="display:flex;justify-content:flex-end;margin-top:18px"><div style="text-align:right">' +
      '<div style="color:#5F7166;font-size:13px">Total due</div>' +
      '<div style="font-size:28px;font-weight:800;color:#0B3D2E">' + esc(formatMoney(inv.amount, inv.currency)) + "</div>" +
      (inv.currency !== "BDT"
        ? '<div style="color:#5F7166;font-size:13px">≈ ' + esc(formatBDT(bdt)) + " at today's rate (indicative)</div>"
        : "") +
      "</div></div>" +

      (inv.payment_instructions
        ? '<div style="margin-top:28px;background:#F0FDF4;border:1px solid #BBF7D0;border-radius:12px;padding:18px">' +
          '<div style="font-size:11px;font-weight:700;letter-spacing:.12em;color:#15803D">PAYMENT INSTRUCTIONS</div>' +
          '<div style="margin-top:8px;font-size:14px;white-space:pre-wrap;line-height:1.6">' +
          esc(inv.payment_instructions) + "</div></div>"
        : "") +

      '<div style="margin-top:32px;padding-top:16px;border-top:1px solid #E6DCC8;color:#8A9A8F;font-size:12px;text-align:center">' +
      "Generated with PayBridge Global · Please include the invoice number " +
      esc(inv.invoice_number || "") + " as your payment reference. Thank you for your business." +
      "</div></div>"
    );
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                          */
  /* ------------------------------------------------------------------ */

  window.PB = {
    config: CFG,
    isDemo: DEMO,
    supabase: supabaseClient,
    supabaseReady: SUPABASE_READY,
    esc: esc,
    uid: uid,
    formatMoney: formatMoney,
    formatBDT: formatBDT,
    formatDate: formatDate,
    isOverdue: isOverdue,
    displayStatus: displayStatus,
    toast: toast,
    copyText: copyText,
    fetchRates: fetchRates,
    getRates: function () { return ratesToBDT; },
    ratesAreLive: function () { return ratesAreLive; },
    toBDT: toBDT,
    shareLink: shareLink,
    getCurrentUser: getCurrentUser,
    signUp: signUp,
    signIn: signIn,
    signInWithGoogle: signInWithGoogle,
    signOut: signOut,
    resetPassword: resetPassword,
    updatePassword: updatePassword,
    onAuthChange: onAuthChange,
    listInvoices: listInvoices,
    createInvoice: createInvoice,
    updateInvoiceStatus: updateInvoiceStatus,
    updateInvoice: updateInvoice,
    deleteInvoice: deleteInvoice,
    getPublicInvoice: getPublicInvoice,
    listTransactions: listTransactions,
    createTransaction: createTransaction,
    deleteTransaction: deleteTransaction,
    getProfile: getProfile,
    saveProfile: saveProfile,
    paymentInstructionsFromProfile: paymentInstructionsFromProfile,
    computeBalances: computeBalances,
    downloadInvoicePDF: downloadInvoicePDF,
    invoiceDocumentHTML: invoiceDocumentHTML,
    seedDemo: seedDemo,
  };
})();
