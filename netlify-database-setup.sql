-- FitTrack - Schéma pour Netlify Database (PostgreSQL / Neon)
-- Exécutez ce script dans la console SQL de Netlify / Neon si vous configurez la base manuellement.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  auth_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '1 hour'),
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  first_name TEXT,
  last_name TEXT,
  goals TEXT,
  preferences JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  date TIMESTAMPTZ DEFAULT NOW(),
  last_performed_at TIMESTAMPTZ,
  planned_day TEXT,
  categories JSONB NOT NULL DEFAULT '[]',
  accent_color TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS session_exercises (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE NOT NULL,
  exercise_name TEXT NOT NULL,
  target_sets INTEGER NOT NULL,
  target_reps INTEGER NOT NULL,
  weight DECIMAL,
  rest_seconds INTEGER NOT NULL,
  order_index INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sets (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  session_exercise_id UUID REFERENCES session_exercises(id) ON DELETE CASCADE,
  exercise_id UUID REFERENCES session_exercises(id) ON DELETE CASCADE,
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL,
  planned_reps INTEGER NOT NULL,
  completed_reps INTEGER DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Instances d'entraînement : une réalisation distincte d'une séance modèle.
CREATE TABLE IF NOT EXISTS workout_instances (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE NOT NULL,
  session_id UUID REFERENCES sessions(id) ON DELETE SET NULL,
  session_name TEXT NOT NULL,
  session_snapshot JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'abandoned')),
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

CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_email_verifications_token ON email_verifications(token);
CREATE INDEX IF NOT EXISTS idx_email_verifications_user_id ON email_verifications(user_id);
CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token);
CREATE INDEX IF NOT EXISTS idx_password_resets_user_id ON password_resets(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_date ON sessions(date DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_last_performed ON sessions(user_id, last_performed_at DESC) WHERE last_performed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sessions_user_planned_day ON sessions(user_id, planned_day);
CREATE INDEX IF NOT EXISTS idx_sessions_categories ON sessions USING GIN(categories);
CREATE INDEX IF NOT EXISTS idx_session_exercises_session_id ON session_exercises(session_id);
CREATE INDEX IF NOT EXISTS idx_sets_session_exercise_id ON sets(session_exercise_id);
CREATE INDEX IF NOT EXISTS idx_sets_session_id ON sets(session_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_workout_instances_one_open_per_user ON workout_instances(user_id) WHERE status IN ('active', 'paused');
CREATE INDEX IF NOT EXISTS idx_workout_instances_history ON workout_instances(user_id, completed_at DESC) WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_workout_instances_session_history ON workout_instances(user_id, session_id, completed_at DESC) WHERE status = 'completed';
CREATE INDEX IF NOT EXISTS idx_workout_instance_sets_instance ON workout_instance_sets(workout_instance_id, completed_at ASC);
-- Durcissement additif : ne modifie pas les migrations déjà appliquées.
-- Les anciens jetons en clair sont hachés puis supprimés de leur colonne historique.

ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS token_hash TEXT;
ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS auth_version INTEGER;

UPDATE email_verifications ev
SET token_hash = encode(digest(COALESCE(ev.token, ev.id::text), 'sha256'), 'hex')
WHERE ev.token_hash IS NULL;

UPDATE email_verifications ev
SET auth_version = u.auth_version
FROM users u
WHERE u.id = ev.user_id AND ev.auth_version IS NULL;

ALTER TABLE email_verifications ALTER COLUMN token DROP NOT NULL;
ALTER TABLE email_verifications ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE email_verifications ALTER COLUMN auth_version SET DEFAULT 0;
ALTER TABLE email_verifications ALTER COLUMN auth_version SET NOT NULL;
UPDATE email_verifications SET token = NULL WHERE token_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_verifications_token_hash
  ON email_verifications(token_hash);
CREATE INDEX IF NOT EXISTS idx_email_verifications_auth_version
  ON email_verifications(user_id, auth_version);

ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS token_hash TEXT;
ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS auth_version INTEGER;

UPDATE password_resets pr
SET token_hash = encode(digest(COALESCE(pr.token, pr.id::text), 'sha256'), 'hex')
WHERE pr.token_hash IS NULL;

UPDATE password_resets pr
SET auth_version = u.auth_version
FROM users u
WHERE u.id = pr.user_id AND pr.auth_version IS NULL;

ALTER TABLE password_resets ALTER COLUMN token DROP NOT NULL;
ALTER TABLE password_resets ALTER COLUMN token_hash SET NOT NULL;
ALTER TABLE password_resets ALTER COLUMN auth_version SET DEFAULT 0;
ALTER TABLE password_resets ALTER COLUMN auth_version SET NOT NULL;
UPDATE password_resets SET token = NULL WHERE token_hash IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_password_resets_token_hash
  ON password_resets(token_hash);
CREATE INDEX IF NOT EXISTS idx_password_resets_auth_version
  ON password_resets(user_id, auth_version);

-- Refresh tokens aléatoires, stockés uniquement sous forme de hash.
CREATE TABLE IF NOT EXISTS auth_refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  auth_version INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_user_id
  ON auth_refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_refresh_tokens_lookup
  ON auth_refresh_tokens(token_hash, used, expires_at);

-- Fin de la référence manuelle ; les instructions ci-dessus sont idempotentes.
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
-- Compatibilité des comptes créés avant l introduction de la vérification e-mail.
-- Les nouveaux comptes restent explicitement non vérifiés lors de l inscription.
-- Cette migration évite d’exclure les comptes historiques du nouveau parcours de vérification.

UPDATE users
SET email_verified = TRUE
WHERE email_verified = FALSE
  AND created_at < '2026-10-26T00:00:00Z';
