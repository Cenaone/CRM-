-- ==============================================================================
-- Migration: 20261204_google_maps_prospecting_rls.sql
-- Description: Adds Google Maps prospecting tables (maps_prospect_reports,
--              maps_prospects) with strict per-user RLS and 30-day coordinate
--              cache expiration, plus Maps metadata columns on public.leads.
-- ==============================================================================

-- 1. Extend public.leads with Google Maps fields and 'google_maps' source
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS website TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS address TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS google_place_id TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS maps_data JSONB DEFAULT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leads_source_check'
      AND conrelid = 'public.leads'::regclass
  ) THEN
    ALTER TABLE public.leads DROP CONSTRAINT leads_source_check;
  END IF;
END $$;

ALTER TABLE public.leads
  ADD CONSTRAINT leads_source_check
  CHECK (source IN ('ad_library', 'instagram_scrape', 'csv_import', 'manual', 'google_maps'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_google_place_id
  ON public.leads(user_id, google_place_id)
  WHERE google_place_id IS NOT NULL;

-- 2. Google Maps Prospecting Reports (saved searches per user)
CREATE TABLE IF NOT EXISTS public.maps_prospect_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  niche TEXT NOT NULL,
  city TEXT NOT NULL,
  query TEXT NOT NULL,
  engine TEXT NOT NULL DEFAULT 'places_api' CHECK (engine IN ('places_api', 'serper', 'google_search_gemini', 'openstreetmap')),
  total_results INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_maps_reports_user_id
  ON public.maps_prospect_reports(user_id, created_at DESC);

ALTER TABLE public.maps_prospect_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own maps reports" ON public.maps_prospect_reports;
CREATE POLICY "Users can select own maps reports"
  ON public.maps_prospect_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own maps reports" ON public.maps_prospect_reports;
CREATE POLICY "Users can insert own maps reports"
  ON public.maps_prospect_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own maps reports" ON public.maps_prospect_reports;
CREATE POLICY "Users can update own maps reports"
  ON public.maps_prospect_reports
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own maps reports" ON public.maps_prospect_reports;
CREATE POLICY "Users can delete own maps reports"
  ON public.maps_prospect_reports
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. Google Maps Prospects belonging to a report (30-day coordinate cache policy)
CREATE TABLE IF NOT EXISTS public.maps_prospects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.maps_prospect_reports(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  google_place_id TEXT,
  name TEXT NOT NULL,
  category TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  website TEXT DEFAULT '',
  social_handle TEXT DEFAULT '',
  social_url TEXT DEFAULT '',
  address TEXT DEFAULT '',
  city TEXT DEFAULT '',
  rating NUMERIC(3, 2),
  reviews_count INTEGER DEFAULT 0,
  google_maps_url TEXT DEFAULT '',
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  coords_expires_at TIMESTAMPTZ NOT NULL DEFAULT (timezone('utc'::text, now()) + INTERVAL '30 days'),
  outreach_message TEXT DEFAULT '',
  imported_to_crm BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_maps_prospects_report_id
  ON public.maps_prospects(report_id);

CREATE INDEX IF NOT EXISTS idx_maps_prospects_user_id
  ON public.maps_prospects(user_id);

CREATE INDEX IF NOT EXISTS idx_maps_prospects_coords_expires
  ON public.maps_prospects(coords_expires_at);

ALTER TABLE public.maps_prospects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can select own maps prospects" ON public.maps_prospects;
CREATE POLICY "Users can select own maps prospects"
  ON public.maps_prospects
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own maps prospects" ON public.maps_prospects;
CREATE POLICY "Users can insert own maps prospects"
  ON public.maps_prospects
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own maps prospects" ON public.maps_prospects;
CREATE POLICY "Users can update own maps prospects"
  ON public.maps_prospects
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own maps prospects" ON public.maps_prospects;
CREATE POLICY "Users can delete own maps prospects"
  ON public.maps_prospects
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
