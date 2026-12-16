-- ============================================================================
-- PayBridge Global — Supabase database setup
-- ----------------------------------------------------------------------------
-- HOW TO USE:
--   1. Open your Supabase project -> SQL Editor -> New query.
--   2. Paste this entire file and click "Run".
--   3. It is safe to re-run: tables use IF NOT EXISTS and policies are
--      dropped/recreated, so running it twice will not break anything.
--
-- SECURITY MODEL:
--   * Row Level Security (RLS) is enabled on every table.
--   * A signed-in user can only ever see/change their OWN rows
--     (auth.uid() = user_id / id).
--   * The public invoice page does NOT read the invoices table directly.
--     It calls get_public_invoice(), a SECURITY DEFINER function that
--     returns only client-safe fields for one invoice id.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- profiles: one row per user, holds payout / receiving details
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  full_name      text not null default '',
  email          text not null default '',
  payoneer_email text not null default '',
  wise_email     text not null default '',
  bank_name      text not null default '',
  bank_account   text not null default '',
  bkash_number   text not null default '',
  nagad_number   text not null default '',
  created_at     timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- invoices: client invoices + shareable payment links
-- ----------------------------------------------------------------------------
create table if not exists public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  invoice_number       text not null,
  client_name          text not null,
  client_email         text not null default '',
  description          text not null default '',
  amount               numeric(14, 2) not null check (amount > 0),
  currency             text not null default 'USD'
                         check (currency in ('USD', 'EUR', 'GBP', 'BDT')),
  status               text not null default 'pending'
                         check (status in ('pending', 'paid', 'withdrawn', 'overdue')),
  due_date             date,
  payment_instructions text not null default '',
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- transactions: income + payout ledger
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  invoice_id uuid references public.invoices (id) on delete set null,
  type       text not null check (type in ('income', 'payout')),
  amount     numeric(14, 2) not null check (amount > 0),
  currency   text not null default 'USD'
               check (currency in ('USD', 'EUR', 'GBP', 'BDT')),
  status     text not null default 'paid'
               check (status in ('pending', 'paid', 'withdrawn')),
  method     text not null default '',
  note       text not null default '',
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------------
create index if not exists idx_invoices_user_created
  on public.invoices (user_id, created_at desc);
create index if not exists idx_invoices_user_status
  on public.invoices (user_id, status);
create index if not exists idx_transactions_user_created
  on public.transactions (user_id, created_at desc);
create index if not exists idx_transactions_invoice
  on public.transactions (invoice_id);
create index if not exists idx_invoices_user_number
  on public.invoices (user_id, invoice_number);

-- ----------------------------------------------------------------------------
-- updated_at trigger for invoices
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at
  before update on public.invoices
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Auto-create a profile row when a new user signs up
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Row Level Security: owner-only access on every table
-- ----------------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.invoices     enable row level security;
alter table public.transactions enable row level security;

-- Table privileges for the Data API (PostgREST). RLS policies below still
-- restrict every row to its owner; anon gets no table access at all (the
-- public invoice page uses the get_public_invoice() RPC at the end).
grant select, insert, update, delete on public.profiles     to authenticated;
grant select, insert, update, delete on public.invoices     to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;

-- profiles (owner = id)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own" on public.profiles
  for delete using (auth.uid() = id);

-- invoices (owner = user_id)
drop policy if exists "invoices_select_own" on public.invoices;
create policy "invoices_select_own" on public.invoices
  for select using (auth.uid() = user_id);

drop policy if exists "invoices_insert_own" on public.invoices;
create policy "invoices_insert_own" on public.invoices
  for insert with check (auth.uid() = user_id);

drop policy if exists "invoices_update_own" on public.invoices;
create policy "invoices_update_own" on public.invoices
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "invoices_delete_own" on public.invoices;
create policy "invoices_delete_own" on public.invoices
  for delete using (auth.uid() = user_id);

-- transactions (owner = user_id)
drop policy if exists "transactions_select_own" on public.transactions;
create policy "transactions_select_own" on public.transactions
  for select using (auth.uid() = user_id);

drop policy if exists "transactions_insert_own" on public.transactions;
create policy "transactions_insert_own" on public.transactions
  for insert with check (auth.uid() = user_id);

drop policy if exists "transactions_update_own" on public.transactions;
create policy "transactions_update_own" on public.transactions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "transactions_delete_own" on public.transactions;
create policy "transactions_delete_own" on public.transactions
  for delete using (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- Public invoice lookup for invoice.html?id=...
-- SECURITY DEFINER so anonymous clients can view ONE invoice by its
-- unguessable UUID without any direct access to the invoices table.
-- Returns only client-safe fields (no user_id, no internal data).
-- ----------------------------------------------------------------------------
create or replace function public.get_public_invoice(invoice_id uuid)
returns table (
  id                   uuid,
  invoice_number       text,
  client_name          text,
  client_email         text,
  description          text,
  amount               numeric,
  currency             text,
  status               text,
  due_date             date,
  payment_instructions text,
  created_at           timestamptz,
  issuer_name          text
)
language sql
security definer
set search_path = public
stable
as $$
  select
    i.id,
    i.invoice_number,
    i.client_name,
    i.client_email,
    i.description,
    i.amount,
    i.currency,
    i.status,
    i.due_date,
    i.payment_instructions,
    i.created_at,
    coalesce(nullif(p.full_name, ''), 'PayBridge Global user') as issuer_name
  from public.invoices i
  left join public.profiles p on p.id = i.user_id
  where i.id = invoice_id;
$$;

revoke all on function public.get_public_invoice(uuid) from public;
grant execute on function public.get_public_invoice(uuid) to anon, authenticated;

-- ============================================================================
-- Done. Next steps:
--   1. Settings -> API: copy Project URL + anon public key into config.js.
--   2. Authentication -> Providers: enable Email, and Google if you want it.
--   3. Authentication -> URL Configuration: add your site URL(s) as
--      redirect URLs (see README.md).
-- ============================================================================

-- ============================================================================
-- SECURITY HARDENING MIGRATION (2026-12-16) — safe to re-run.
-- Run this whole file again in Supabase SQL Editor to apply.
-- ============================================================================

-- 1) Length / size limits at the database level (client checks can be bypassed
--    by calling the API directly, so the DB must enforce them too).
alter table public.invoices drop constraint if exists invoices_lengths;
alter table public.invoices add constraint invoices_lengths check (
  char_length(invoice_number) <= 40 and char_length(client_name) <= 120 and
  char_length(client_email) <= 254 and char_length(description) <= 2000 and
  char_length(payment_instructions) <= 4000 and amount <= 999999999
);
alter table public.transactions drop constraint if exists transactions_lengths;
alter table public.transactions add constraint transactions_lengths check (
  char_length(method) <= 60 and char_length(note) <= 300 and amount <= 999999999
);
alter table public.profiles drop constraint if exists profiles_lengths;
alter table public.profiles add constraint profiles_lengths check (
  char_length(full_name) <= 120 and char_length(email) <= 254 and
  char_length(payoneer_email) <= 254 and char_length(wise_email) <= 254 and
  char_length(bank_name) <= 120 and char_length(bank_account) <= 60 and
  char_length(bkash_number) <= 20 and char_length(nagad_number) <= 20
);

-- 2) Anonymous role gets NO direct table access at all (defense in depth;
--    RLS already returned zero rows, this removes the privilege entirely).
revoke all on public.profiles, public.invoices, public.transactions from anon;

-- 3) Public invoice RPC no longer exposes the client's email address to
--    anyone holding the link. (Return type changes, so drop + recreate.)
drop function if exists public.get_public_invoice(uuid);
create function public.get_public_invoice(invoice_id uuid)
returns table (
  id uuid, invoice_number text, client_name text, description text,
  amount numeric, currency text, status text, due_date date,
  payment_instructions text, created_at timestamptz, issuer_name text
)
language sql security definer set search_path = public stable
as $$
  select i.id, i.invoice_number, i.client_name, i.description, i.amount,
         i.currency, i.status, i.due_date, i.payment_instructions, i.created_at,
         coalesce(nullif(p.full_name, ''), 'PayBridge Global user')
  from public.invoices i
  left join public.profiles p on p.id = i.user_id
  where i.id = invoice_id;
$$;
revoke all on function public.get_public_invoice(uuid) from public;
grant execute on function public.get_public_invoice(uuid) to anon, authenticated;
