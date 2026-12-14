/**
 * PayBridge Global — application configuration.
 *
 * HOW TO CONNECT SUPABASE (2 minutes):
 *   1. Open your Supabase project dashboard: https://supabase.com/dashboard
 *   2. Go to Settings -> API.
 *   3. Copy "Project URL" and paste it as SUPABASE_URL below.
 *   4. Copy the "anon public" key and paste it as SUPABASE_ANON_KEY below.
 *
 * SECURITY NOTE:
 *   The anon key is safe to expose in frontend code because every table is
 *   protected by Row Level Security (see supabase-setup.sql).
 *   NEVER paste the "service_role" key here — it bypasses all security.
 *
 * DEMO MODE:
 *   While the two values below are left as-is, the app automatically runs in
 *   Demo Mode: everything works in the browser using localStorage, with
 *   sample data, so you can test the full product before connecting Supabase.
 */
window.PAYBRIDGE_CONFIG = {
  // Paste your Supabase Project URL here, e.g. "https://abcdefgh.supabase.co"
  SUPABASE_URL: "https://sjgmvzqpwklniqscpjso.supabase.co",

  // Paste your Supabase "anon public" key here (Settings -> API).
  SUPABASE_ANON_KEY: "sb_publishable_PgmxNjjNMVCIeIUpforu9Q_II4TgMN5",

  APP_NAME: "PayBridge Global",
  SUPPORTED_CURRENCIES: ["USD", "EUR", "GBP", "BDT"],
  INVOICE_CURRENCIES: ["USD", "EUR", "GBP"],

  // Fallback exchange rates (1 unit of currency -> BDT), used only when the
  // live rate API is unreachable. Live rates are fetched at runtime.
  FALLBACK_RATES_TO_BDT: { USD: 122.5, EUR: 132.0, GBP: 155.0, BDT: 1 },

  // Free, no-API-key live exchange-rate endpoint (base: USD).
  RATE_API_URL: "https://open.er-api.com/v6/latest/USD",
};

/**
 * Returns true when Supabase keys have not been configured yet,
 * in which case the whole app runs on the localStorage Demo Mode layer.
 */
window.PAYBRIDGE_IS_DEMO = function () {
  var c = window.PAYBRIDGE_CONFIG;
  return (
    !c.SUPABASE_URL ||
    !c.SUPABASE_ANON_KEY ||
    c.SUPABASE_URL.indexOf("YOUR_SUPABASE") === 0 ||
    c.SUPABASE_ANON_KEY.indexOf("YOUR_SUPABASE") === 0
  );
};
