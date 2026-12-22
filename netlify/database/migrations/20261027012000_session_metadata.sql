-- Métadonnées du modèle de séance. Elles organisent le programme, sans
-- modifier la date réelle des réalisations dans workout_instances.
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS planned_day TEXT,
  ADD COLUMN IF NOT EXISTS categories JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS accent_color TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_user_planned_day
  ON sessions(user_id, planned_day);
CREATE INDEX IF NOT EXISTS idx_sessions_categories
  ON sessions USING GIN(categories);
