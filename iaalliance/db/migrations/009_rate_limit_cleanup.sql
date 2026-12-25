-- Runtime role needs DELETE so expired rate-limit buckets can be removed.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'iaa_app') THEN
    GRANT DELETE ON ops.api_rate_limits TO iaa_app;
  END IF;
END $$;
