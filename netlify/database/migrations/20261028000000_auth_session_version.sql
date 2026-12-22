-- Version d’authentification utilisée pour révoquer les jetons existants
-- après une réinitialisation du mot de passe ou une suppression de compte.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;
