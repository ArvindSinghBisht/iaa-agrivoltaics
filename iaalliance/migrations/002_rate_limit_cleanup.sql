-- Rotated client fingerprints leave one rate-limit row each. Drop windows
-- older than the current minute, and allow the runtime role to do that.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iaa_app') THEN
    GRANT DELETE ON ops.api_rate_limits TO iaa_app;
  END IF;
END $$;
