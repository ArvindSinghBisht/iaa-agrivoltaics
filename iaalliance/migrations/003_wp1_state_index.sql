-- State exploration filters records by state without a dataset, so the
-- dataset-leading filter index cannot serve those lookups on its own.
CREATE INDEX IF NOT EXISTS wp1_record_state ON wp1.records (state, district);
CREATE INDEX IF NOT EXISTS wp1_record_state_dataset ON wp1.records (state, dataset_key);
CREATE INDEX IF NOT EXISTS wp1_record_state_mapped ON wp1.records (state, id)
  WHERE latitude IS NOT NULL;
