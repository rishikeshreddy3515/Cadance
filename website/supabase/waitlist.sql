-- Cadence Waitlist Schema Migration
-- Table: public.waitlist
-- Row Level Security: Enabled to prevent public scraping of waitlist emails

create table if not exists public.waitlist (
  id uuid default gen_random_uuid() primary key,
  email text unique not null,
  role text default 'professional' check (role in ('student', 'professional', 'business_owner', 'other')),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS)
alter table public.waitlist enable row level security;

-- Revoke all permissions from anon and authenticated public roles
revoke all on public.waitlist from anon, authenticated;

-- Grant access only to the service_role (used strictly by our Next.js API route)
grant all on public.waitlist to service_role;

-- Policy ensuring only service role can read or insert rows
create policy "Service role has exclusive access to waitlist"
  on public.waitlist
  for all
  using (auth.role() = 'service_role')
  with check (auth.role() = 'service_role');

-- Index on email for fast lookups and constraint enforcement
create index if not exists idx_waitlist_email on public.waitlist(email);

