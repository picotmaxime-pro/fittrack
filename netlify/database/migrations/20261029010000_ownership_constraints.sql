-- Cohérence des propriétaires au niveau PostgreSQL.
-- Les contraintes sur les séries existantes sont NOT VALID : les nouvelles écritures
-- sont vérifiées sans faire échouer la migration à cause d'une ancienne donnée.

ALTER TABLE session_exercises ADD COLUMN IF NOT EXISTS user_id UUID;

UPDATE session_exercises se
SET user_id = s.user_id
FROM sessions s
WHERE s.id = se.session_id AND se.user_id IS NULL;

ALTER TABLE session_exercises ALTER COLUMN user_id SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'sessions_id_user_unique' AND conrelid = 'sessions'::regclass
  ) THEN
    ALTER TABLE sessions ADD CONSTRAINT sessions_id_user_unique UNIQUE (id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'session_exercises_id_user_unique' AND conrelid = 'session_exercises'::regclass
  ) THEN
    ALTER TABLE session_exercises ADD CONSTRAINT session_exercises_id_user_unique UNIQUE (id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_session_exercises_session_user' AND conrelid = 'session_exercises'::regclass
  ) THEN
    ALTER TABLE session_exercises
      ADD CONSTRAINT fk_session_exercises_session_user
      FOREIGN KEY (session_id, user_id) REFERENCES sessions(id, user_id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_sets_session_exercise_user' AND conrelid = 'sets'::regclass
  ) THEN
    ALTER TABLE sets
      ADD CONSTRAINT fk_sets_session_exercise_user
      FOREIGN KEY (session_exercise_id, user_id) REFERENCES session_exercises(id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_sets_exercise_user' AND conrelid = 'sets'::regclass
  ) THEN
    ALTER TABLE sets
      ADD CONSTRAINT fk_sets_exercise_user
      FOREIGN KEY (exercise_id, user_id) REFERENCES session_exercises(id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'fk_sets_session_user' AND conrelid = 'sets'::regclass
  ) THEN
    ALTER TABLE sets
      ADD CONSTRAINT fk_sets_session_user
      FOREIGN KEY (session_id, user_id) REFERENCES sessions(id, user_id)
      ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_session_exercises_user_id ON session_exercises(user_id);
CREATE INDEX IF NOT EXISTS idx_sets_user_exercise ON sets(user_id, exercise_id);
