-- Migration: 20260830021500_secure_device_context_and_rls.sql
-- Description: Add device context fields (timezone, device_hash, last_login_ip) and enforce strict Row-Level Security (RLS) on users table.

-- 1. Ensure required columns exist on public.users
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'UTC',
ADD COLUMN IF NOT EXISTS device_hash TEXT,
ADD COLUMN IF NOT EXISTS last_login_ip TEXT;

-- 2. Indexes for performant lookups and device authentication verification
CREATE INDEX IF NOT EXISTS idx_users_device_hash ON public.users(device_hash);
CREATE INDEX IF NOT EXISTS idx_users_timezone ON public.users(timezone);

-- 3. Enable Row-Level Security on users table
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

-- 4. Clean up any conflicting legacy update policies
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Users can update own device context" ON public.users;
DROP POLICY IF EXISTS "Users can update own record" ON public.users;

-- 5. Create strict RLS UPDATE policy:
-- Ensures a user can ONLY ever UPDATE their own record matching their authenticated auth.uid(),
-- completely preventing ID spoofing or cross-tenant privilege escalation.
CREATE POLICY "Users can update own record"
ON public.users
FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 6. Ensure SELECT policy allows authenticated users to read their own record
DROP POLICY IF EXISTS "Users can view own profile" ON public.users;
CREATE POLICY "Users can view own profile"
ON public.users
FOR SELECT
TO authenticated
USING (auth.uid() = id);
