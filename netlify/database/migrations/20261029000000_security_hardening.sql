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
