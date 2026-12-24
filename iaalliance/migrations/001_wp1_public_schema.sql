CREATE SCHEMA IF NOT EXISTS ops;
CREATE SCHEMA IF NOT EXISTS wp1;

CREATE TABLE IF NOT EXISTS ops.api_rate_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL DEFAULT now(),
  requests integer NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS wp1.datasets (
  key text PRIMARY KEY,
  title text NOT NULL,
  filename text NOT NULL,
  theme text NOT NULL,
  unit text,
  note text NOT NULL,
  fields jsonb NOT NULL,
  sha256 text NOT NULL,
  row_count integer NOT NULL DEFAULT 0,
  imported_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS wp1.records (
  id uuid PRIMARY KEY,
  dataset_key text NOT NULL REFERENCES wp1.datasets(key),
  source_row integer NOT NULL,
  name text NOT NULL,
  state text,
  district text,
  year text,
  latitude double precision,
  longitude double precision,
  raw jsonb NOT NULL,
  quality_notes jsonb NOT NULL DEFAULT '[]',
  search_text text NOT NULL,
  UNIQUE (dataset_key, source_row),
  CHECK (
    (latitude IS NULL AND longitude IS NULL)
    OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
  )
);

CREATE INDEX IF NOT EXISTS wp1_record_filter ON wp1.records (dataset_key, state, district, year);
CREATE INDEX IF NOT EXISTS wp1_record_location ON wp1.records (latitude, longitude)
  WHERE latitude IS NOT NULL;
