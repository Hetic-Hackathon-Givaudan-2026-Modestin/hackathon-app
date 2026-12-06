CREATE TABLE IF NOT EXISTS simulated_orders (
  project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  quantity_kg NUMERIC NOT NULL CHECK (quantity_kg > 0 AND quantity_kg <= 1000000000),
  snapshot JSONB NOT NULL,
  sender TEXT NOT NULL,
  team_recipient TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  customer_attempted_at TIMESTAMPTZ,
  team_attempted_at TIMESTAMPTZ,
  customer_sent_at TIMESTAMPTZ,
  team_sent_at TIMESTAMPTZ
);
