# PayBridge Global — ফ্রি Global Payment, Wallet Tracker ও Smart Invoicing প্ল্যাটফর্ম

বাংলাদেশি ফ্রিল্যান্সার, এজেন্সি ও ডিজিটাল সেলারদের জন্য তৈরি একটি সম্পূর্ণ ফ্রি ওয়েব অ্যাপ —
USD / EUR / GBP ওয়ালেট ট্র্যাকিং, ক্লায়েন্ট ইনভয়েস ও শেয়ারযোগ্য পেমেন্ট লিংক, PDF ডাউনলোড,
আর ব্যাংক / বিকাশ / নগদে payout-এর হিসাব — সব এক ড্যাশবোর্ডে।

**টেকনোলজি:** HTML5 + Tailwind CSS (CDN) + Vanilla JavaScript + Supabase (PostgreSQL, Auth, Row Level Security)।
হোস্টিং: **GitHub + Cloudflare Pages + Supabase** — তিনটাই ফ্রি প্ল্যানে চলবে, মাসে ০ টাকা খরচ।

---

## ফাইলগুলো কী কী

| ফাইল | কাজ |
|---|---|
| `index.html` | ল্যান্ডিং পেজ — লাইভ USD→BDT ফি এস্টিমেটর, ফিচার, প্রাইসিং, FAQ, Sign Up / Log In মডাল |
| `dashboard.html` | ইউজার ড্যাশবোর্ড — ওয়ালেট কার্ড, ইনভয়েস জেনারেটর, লেজার, payout সেটিংস |
| `invoice.html` | পাবলিক পেজ — ক্লায়েন্ট `invoice.html?id=...` লিংকে ইনভয়েস দেখে ও PDF ডাউনলোড করে |
| `config.js` | Supabase URL ও anon key বসানোর জায়গা |
| `app.js` | সব পেজের শেয়ার্ড লজিক (auth, ডেটা, কারেন্সি রেট, PDF) |
| `supabase-setup.sql` | Supabase-এ একবার রান করার সম্পূর্ণ ডেটাবেস স্ক্রিপ্ট |

---

## আগে Demo Mode-এ টেস্ট করুন (কোনো সেটআপ ছাড়াই)

Supabase keys না বসানো থাকলে অ্যাপটা অটোমেটিক **Demo Mode**-এ চলে — নমুনা ডেটাসহ সব ফিচার
ব্রাউজারেই (localStorage-এ) কাজ করে। টেস্ট করতে:

1. ফোল্ডারটা খুলে `index.html` ব্রাউজারে খুলুন (অথবা VS Code-এর Live Server ব্যবহার করুন)।
2. "Create free account" → যেকোনো ইমেইল/পাসওয়ার্ড দিয়ে সাইন আপ করুন → ড্যাশবোর্ডে যাবেন।
3. ইনভয়েস তৈরি করুন → Preview → PDF ডাউনলোড → লিংক কপি করে নতুন ট্যাবে খুলুন →
   Mark paid → Mark withdrawn → ওয়ালেট কার্ড বদলাতে দেখুন।

> নোট: `file://` দিয়ে সরাসরি খুললেও কাজ করবে, তবে লাইভ এক্সচেঞ্জ রেট ও PDF-এর জন্য ইন্টারনেট লাগবে।
> সবচেয়ে ভালো অভিজ্ঞতার জন্য লোকাল সার্ভার ব্যবহার করুন: `npx serve .` অথবা `python3 -m http.server`

---

## ধাপ ১: Supabase প্রজেক্ট তৈরি ও ডেটাবেস সেটআপ

1. [supabase.com](https://supabase.com)-এ গিয়ে ফ্রি অ্যাকাউন্ট খুলুন → **New project**।
   - Project name: `paybridge-global`
   - Database password: শক্তিশালী একটা পাসওয়ার্ড দিন ও কোথাও সেভ করে রাখুন।
   - Region: কাছেরটা বেছে নিন (যেমন Singapore)।
2. প্রজেক্ট তৈরি হয়ে গেলে বাম পাশের মেনু থেকে **SQL Editor** → **New query** খুলুন।
3. এই প্রজেক্টের `supabase-setup.sql` ফাইলের **পুরো লেখাটা কপি করে পেস্ট করুন** → **Run** চাপুন।
   - এতে `profiles`, `invoices`, `transactions` টেবিল, Row Level Security পলিসি,
     সাইন-আপে অটো প্রোফাইল তৈরির ট্রিগার, আর পাবলিক ইনভয়েসের নিরাপদ ফাংশন তৈরি হয়ে যাবে।
   - স্ক্রিপ্টটা আবার রান করলেও সমস্যা নেই — নিরাপদভাবে আবার চালানো যায়।

## ধাপ ২: Supabase keys `config.js`-এ বসান

1. Supabase ড্যাশবোর্ডে **Settings → API**-তে যান।
2. **Project URL** কপি করে `config.js`-এর `SUPABASE_URL`-এ বসান।
3. **anon public** key কপি করে `SUPABASE_ANON_KEY`-তে বসান।

```js
SUPABASE_URL: "https://আপনার-প্রজেক্ট.supabase.co",
SUPABASE_ANON_KEY: "eyJhbGciOi...",
```

> ⚠️ **খুব গুরুত্বপূর্ণ:** কখনোই `service_role` key এই ফাইলে বসাবেন না — ওটা সব সিকিউরিটি বাইপাস করে।
> শুধু `anon` key ব্যবহার করুন; Row Level Security থাকায় এটা ফ্রন্টএন্ডে রাখা সম্পূর্ণ নিরাপদ।

Keys বসালেই Demo Mode বন্ধ হয়ে আসল ডেটাবেস চালু হয়ে যাবে।

## ধাপ ৩: Google Login চালু করুন (ঐচ্ছিক, কিন্তু সুবিধাজনক)

ইমেইল/পাসওয়ার্ড লগইন ডিফল্টভাবেই চালু থাকে। Google লগইন চাইলে:

1. Supabase ড্যাশবোর্ডে **Authentication → Providers → Google** → **Enable** করুন।
2. ওই পেজেই একটা **Callback URL** দেখাবে — সেটা কপি করুন।
3. [Google Cloud Console](https://console.cloud.google.com)-এ নতুন প্রজেক্ট খুলে
   **APIs & Services → Credentials → Create OAuth client ID** (Web application) তৈরি করুন:
   - **Authorized redirect URI**-তে উপরের Callback URL পেস্ট করুন।
   - তৈরি হওয়া **Client ID** ও **Client Secret** কপি করুন।
4. Supabase-এর Google provider পেজে Client ID ও Secret বসিয়ে **Save** করুন।
5. **Authentication → URL Configuration**-এ যান:
   - **Site URL:** আপনার লাইভ সাইটের ঠিকানা (যেমন `https://paybridge-global.pages.dev`)
   - **Redirect URLs:** যোগ করুন
     - `https://paybridge-global.pages.dev/dashboard.html`
     - লোকাল টেস্টের জন্য `http://localhost:3000/dashboard.html` (আপনার পোর্ট অনুযায়ী বদলান)

> ইমেইল কনফার্মেশন বন্ধ করতে চাইলে: **Authentication → Providers → Email** →
> "Confirm email" অপশনটা অফ করে দিন — তাহলে সাইন আপের পরপরই লগইন হয়ে যাবে।

## ধাপ ৪: GitHub-এ কোড পুশ করুন

1. [github.com](https://github.com)-এ নতুন রিপোজিটরি তৈরি করুন, যেমন `paybridge-global` (Public বা Private — দুটোই চলবে)।
2. টার্মিনালে এই ফোল্ডার থেকে:

```bash
git init
git add .
git commit -m "PayBridge Global — initial release"
git branch -M main
git remote add origin https://github.com/আপনার-ইউজারনেম/paybridge-global.git
git push -u origin main
```

## ধাপ ৫: Cloudflare Pages-এ ফ্রি ডিপ্লয়

1. [dash.cloudflare.com](https://dash.cloudflare.com)-এ লগইন করুন → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**।
2. আপনার `paybridge-global` রিপোজিটরি বেছে নিন।
3. বিল্ড সেটিংস:
   - **Framework preset:** None
   - **Build command:** *(খালি রাখুন — কোনো বিল্ড লাগবে না)*
   - **Build output directory:** `/` (রুট)
4. **Save and Deploy** চাপুন। ১ মিনিটের মধ্যে সাইট লাইভ হয়ে যাবে, যেমন:
   `https://paybridge-global.pages.dev`
5. এরপর Supabase-এর **Authentication → URL Configuration**-এ এই আসল URL-টা বসাতে ভুলবেন না (ধাপ ৩-এর ৫ নম্বর পয়েন্ট)।
6. ভবিষ্যতে কোড বদলে GitHub-এ `git push` করলেই Cloudflare অটোমেটিক নতুন ভার্সন ডিপ্লয় করে দেবে।

> বিকল্প: GitHub Pages-ও ব্যবহার করা যায় (Settings → Pages → Deploy from branch → `main` / root),
> তবে Cloudflare Pages দ্রুততর ও কাস্টম ডোমেইন সেটআপ সহজ।

## ধাপ ৬: লাইভ সাইটে ফাইনাল টেস্ট

- [ ] ল্যান্ডিং পেজে ফি এস্টিমেটরে লাইভ রেট দেখাচ্ছে (সবুজ "Live rate" ব্যাজ)
- [ ] ইমেইল/পাসওয়ার্ড দিয়ে সাইন আপ ও লগইন হচ্ছে
- [ ] Google লগইন কাজ করছে (চালু করে থাকলে)
- [ ] Payout settings সেভ হচ্ছে ও ইনভয়েস ফর্মে অটো বসছে
- [ ] ইনভয়েস তৈরি → শেয়ার লিংক অন্য ব্রাউজার/ইনকগনিটোতে খুলছে (লগইন ছাড়াই)
- [ ] PDF ডাউনলোড হচ্ছে
- [ ] Mark paid / Mark withdrawn করলে ওয়ালেট ও লেজার আপডেট হচ্ছে
- [ ] অন্য একটা অ্যাকাউন্ট দিয়ে লগইন করে দেখুন — প্রথম অ্যাকাউন্টের ডেটা দেখা যাচ্ছে না (RLS যাচাই)

---

## সাধারণ সমস্যা ও সমাধান

- **"Demo Mode" ব্যানার এখনো দেখাচ্ছে:** `config.js`-এ keys ঠিকমতো বসানো হয়নি, অথবা পুরনো ক্যাশ —
  হার্ড রিফ্রেশ করুন (Ctrl+Shift+R)।
- **Google লগইনে redirect error:** Supabase-এর Redirect URLs-এ আপনার সাইটের
  `.../dashboard.html` ঠিকানা যোগ করা হয়নি (ধাপ ৩)।
- **সাইন আপের পর ড্যাশবোর্ডে যাচ্ছে না:** ইমেইল কনফার্মেশন চালু আছে — ইনবক্স চেক করুন,
  অথবা ধাপ ৩-এর নোট অনুযায়ী Confirm email অফ করুন।
- **ইনভয়েস লিংক খুলছে না:** `supabase-setup.sql` রান করা হয়েছে কিনা নিশ্চিত করুন —
  পাবলিক ইনভয়েসের জন্য `get_public_invoice` ফাংশনটা ওই স্ক্রিপ্টেই তৈরি হয়।

শুভকামনা — বিশ্বজুড়ে ক্লায়েন্ট, হিসাব এক জায়গায়! 🇧🇩💸

---

## আপডেট নোট (১৫ ডিসেম্বর ২০২৬) — পূর্ণ অডিট ও উন্নয়ন

এই আপডেটে পুরো ওয়েবসাইট খুঁটিয়ে পরীক্ষা করে যা যা ঠিক ও যোগ করা হয়েছে:

### ভুল সংশোধন (Bug fixes)
- Invoice নম্বর এখন আগের সর্বোচ্চ নম্বর + ১ — invoice delete করলেও একই নম্বর আর পুনরায় ব্যবহার হবে না।
- Due date এখন timezone অনুযায়ী একদিন এগিয়ে/পিছিয়ে দেখাবে না।
- Pending invoice-এর due date পেরিয়ে গেলে এখন **Overdue** ব্যাজ ও সতর্কবার্তা দেখায় (dashboard + client-এর invoice পেজে)।
- Invoice delete করলে সংশ্লিষ্ট ledger entry-ও মুছে যায় — ভুল balance আর থাকবে না।
- Double-click-এ Mark paid দুইবার চাপলেও ledger-এ duplicate entry হবে না।
- PDF library লোড না হলে এখন সত্যি error দেখায় (আগে ভুল করে "PDF downloaded" বলত), Print বাটনও যোগ হয়েছে।
- Exchange rate API ধীর/বন্ধ থাকলে ৬ সেকেন্ডে timeout, আগের cache করা rate ব্যবহার হয়।
- Login service (CDN) লোড না হলে পরিষ্কার error message, অদ্ভুত crash নয়।
- Amount/currency/client তথ্যের validation এখন কোডের ভেতরেও আছে (শুধু form-এ নয়)।
- ভুল আকারের invoice link API-তে পাঠানোই হয় না।

### নতুন feature
- **Forgot password** (email reset link) + password show/hide।
- Fee estimator এখন **USD, EUR, GBP** — তিন মুদ্রাতেই।
- Dashboard **Insights**: এই মাসের আয়, awaiting payment, overdue সংখ্যা, মোট withdrawn + শেষ ৬ মাসের income chart।
- Invoice **Edit** (pending), **Duplicate**, client নাম লিখলেই আগের email auto-fill।
- Invoice ও ledger-এ **search + filter**, লম্বা তালিকায় "Show more"।
- Ledger **CSV export** (Excel-এ খুলবে)।
- bKash/Nagad নম্বরের format যাচাই, data লোড না হলে Retry বাটন, session শেষ হলে auto login পেজে ফেরত।

### Security ও future-proof
- `_headers` ফাইলে security header: CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy + ছবির cache।
- Supabase JS library নির্দিষ্ট version-এ pin করা (হঠাৎ ভাঙবে না)।
- SEO: Open Graph/Twitter card, canonical, structured data, `robots.txt`, `sitemap.xml`; dashboard ও invoice পেজ search engine-এ index হবে না।
- সুন্দর 404 পেজ, web app manifest (ফোনে "Add to Home Screen"), JavaScript বন্ধ থাকলে সতর্কবার্তা।
- মোবাইলে section navigation, হালকা রঙের লেখার contrast বাড়ানো (পড়তে সহজ), screen-reader-এর জন্য toast ঘোষণা।

### যা ইচ্ছা করে বাদ রাখা হয়েছে
- Tailwind CDN বদলে compiled CSS: ঝুঁকি বেশি, লাভ কম — CDN-ই রাখা হয়েছে, তবে CSP দিয়ে সীমাবদ্ধ করা হয়েছে।
- Database schema বদল: দরকার হয়নি, তাই Supabase-এ নতুন করে SQL চালাতে হবে না।
- Email reminder / recurring invoice: server-side কাজ লাগে, free tier-এ নির্ভরযোগ্যভাবে করা যায় না বলে বাদ।
- **Dark mode / Light mode**: প্রতিটি পেজের header-এ sun/moon toggle। প্রথমবার system preference অনুসরণ করে, নিজে বদলালে পছন্দটা browser-এ save থাকে (সব পেজে একই)। পেজ লোডের সময় ভুল theme-এর flash হয় না। Dark theme গাঢ় সবুজ-ঘেঁষা (#0A1F18), invoice PDF/print সবসময় light-ই থাকে।
