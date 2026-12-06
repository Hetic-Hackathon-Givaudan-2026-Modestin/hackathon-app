ALTER TABLE projects ADD COLUMN IF NOT EXISTS mock_chat_state JSONB;

CREATE TABLE IF NOT EXISTS mock_project_messages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mock_project_messages_project_id_idx
  ON mock_project_messages (project_id, id);
