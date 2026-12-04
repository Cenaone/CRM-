BEGIN;
-- Preserve existing reports and RLS; allow the new OpenStreetMap provider.
ALTER TABLE public.maps_prospect_reports
  DROP CONSTRAINT IF EXISTS maps_prospect_reports_engine_check;
ALTER TABLE public.maps_prospect_reports
  ADD CONSTRAINT maps_prospect_reports_engine_check
  CHECK (engine IN ('places_api', 'serper', 'google_search_gemini', 'openstreetmap'));

COMMIT;
