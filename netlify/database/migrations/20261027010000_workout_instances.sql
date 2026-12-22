-- Les séances sont des modèles réutilisables. Chaque entraînement réellement
-- lancé est une instance indépendante, persistée par compte.
CREATE TABLE IF NOT EXISTS workout_instances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  session_name TEXT NOT NULL,
  session_snapshot JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'completed', 'abandoned')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  current_exercise_index INTEGER NOT NULL DEFAULT 0,
  current_set_index INTEGER NOT NULL DEFAULT 0,
  completed_sets JSONB NOT NULL DEFAULT '{}',
  is_resting BOOLEAN NOT NULL DEFAULT FALSE,
  rest_end_at TIMESTAMPTZ,
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Une seule instance active ou en pause par utilisateur : l'index permet à
-- l'API de rendre le démarrage idempotent même avec deux requêtes concurrentes.
CREATE UNIQUE INDEX IF NOT EXISTS idx_workout_instances_one_open_per_user
  ON workout_instances(user_id)
  WHERE status IN ('active', 'paused');
CREATE INDEX IF NOT EXISTS idx_workout_instances_history
  ON workout_instances(user_id, completed_at DESC)
  WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_workout_instances_session_history
  ON workout_instances(user_id, session_id, completed_at DESC)
  WHERE status = 'completed';

CREATE TABLE IF NOT EXISTS workout_instance_sets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  workout_instance_id UUID REFERENCES workout_instances(id) ON DELETE CASCADE NOT NULL,
  session_exercise_id UUID REFERENCES session_exercises(id) ON DELETE SET NULL,
  set_number INTEGER NOT NULL,
  planned_reps INTEGER NOT NULL DEFAULT 0,
  completed_reps INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(workout_instance_id, session_exercise_id, set_number)
);

CREATE INDEX IF NOT EXISTS idx_workout_instance_sets_instance
  ON workout_instance_sets(workout_instance_id, completed_at ASC);
