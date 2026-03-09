-- ============================================
-- EcoLedger Supabase Schema (v3 — with trigger + backfill)
-- Paste this ENTIRE file into Supabase SQL Editor and click Run
-- ============================================

-- STEP 0: Clean slate (safe to re-run)
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP FUNCTION IF EXISTS public.handle_new_user();
DROP POLICY IF EXISTS "Users can read own profile" ON profiles;
DROP POLICY IF EXISTS "Collectors can read any profile" ON profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Collectors can update household profiles" ON profiles;
DROP POLICY IF EXISTS "Households can insert own collections" ON collections;
DROP POLICY IF EXISTS "Users can read own collections" ON collections;
DROP POLICY IF EXISTS "Collectors can read all collections" ON collections;
DROP POLICY IF EXISTS "Collectors can update collections" ON collections;
DROP TABLE IF EXISTS collections;
DROP TABLE IF EXISTS profiles;

-- ============================================
-- 1. PROFILES TABLE
-- ============================================
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'household' CHECK (role IN ('household', 'collector', 'community')),
    wallet_balance NUMERIC NOT NULL DEFAULT 0,
    total_recycled NUMERIC NOT NULL DEFAULT 0,
    total_collected NUMERIC NOT NULL DEFAULT 0,
    total_processed_payouts NUMERIC NOT NULL DEFAULT 0,
    inventory_pet NUMERIC NOT NULL DEFAULT 0,
    inventory_hdpe NUMERIC NOT NULL DEFAULT 0,
    inventory_ldpe NUMERIC NOT NULL DEFAULT 0,
    -- Community-specific fields
    community_name TEXT,
    community_address TEXT,
    resident_count INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================
-- 2. COLLECTIONS TABLE
-- ============================================
CREATE TABLE collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL DEFAULT '',
    user_email TEXT NOT NULL DEFAULT '',
    user_address TEXT NOT NULL DEFAULT '',
    estimated_weight NUMERIC NOT NULL DEFAULT 0,
    types TEXT[] NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    actual_weight NUMERIC,
    payout NUMERIC,
    processed_by UUID REFERENCES profiles(id),
    pickup_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ
);

-- ============================================
-- 3. TRIGGER: Auto-create profile on signup
-- ============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email, name, role)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        COALESCE(NEW.raw_user_meta_data->>'role', 'household')
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- 4. BACKFILL: Create profiles for existing users
--    who registered before the trigger existed
-- ============================================
INSERT INTO public.profiles (id, email, name, role)
SELECT
    id,
    email,
    COALESCE(raw_user_meta_data->>'full_name', split_part(email, '@', 1)),
    COALESCE(raw_user_meta_data->>'role', 'household')
FROM auth.users
WHERE id NOT IN (SELECT id FROM public.profiles)
ON CONFLICT (id) DO NOTHING;

-- ============================================
-- 5. ROW LEVEL SECURITY
-- ============================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;

-- Users can read own profile
CREATE POLICY "Users can read own profile"
    ON profiles FOR SELECT USING (auth.uid() = id);

-- Users can insert own profile (fallback for edge cases)
CREATE POLICY "Users can insert own profile"
    ON profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- Collectors can read any profile
CREATE POLICY "Collectors can read any profile"
    ON profiles FOR SELECT
    USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'collector'));

-- Users can update own profile
CREATE POLICY "Users can update own profile"
    ON profiles FOR UPDATE USING (auth.uid() = id);

-- Collectors can update any profile (wallet credits)
CREATE POLICY "Collectors can update household profiles"
    ON profiles FOR UPDATE
    USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'collector'));

-- Households insert own collections
CREATE POLICY "Households can insert own collections"
    ON collections FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users read own collections
CREATE POLICY "Users can read own collections"
    ON collections FOR SELECT USING (auth.uid() = user_id);

-- Collectors read all collections
CREATE POLICY "Collectors can read all collections"
    ON collections FOR SELECT
    USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'collector'));

-- Collectors update collections
CREATE POLICY "Collectors can update collections"
    ON collections FOR UPDATE
    USING (EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'collector'));
