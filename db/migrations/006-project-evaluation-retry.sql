ALTER TABLE projects
  ADD COLUMN IF NOT EXISTS evaluation_auto_attempts INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'projects'
      AND column_name = 'evaluation_retry_at'
  ) THEN
    ALTER TABLE projects ADD COLUMN evaluation_retry_at TIMESTAMPTZ;
    UPDATE projects SET evaluation_retry_at = now() + interval '1 minute'
      WHERE status = 'pending';
  END IF;
END $$;
