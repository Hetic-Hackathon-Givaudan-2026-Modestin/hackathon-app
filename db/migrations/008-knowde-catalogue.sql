CREATE TABLE IF NOT EXISTS knowde_catalogue (
  ref TEXT PRIMARY KEY,
  nom TEXT NOT NULL,
  famille TEXT NOT NULL,
  role TEXT NOT NULL,
  naturel BOOLEAN,
  vegan BOOLEAN,
  halal BOOLEAN,
  casher BOOLEAN,
  dosage_boisson_lactee NUMERIC,
  notes TEXT,
  profil_knowde TEXT,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (dosage_boisson_lactee IS NULL OR dosage_boisson_lactee > 0)
);
