-- Compatibilité des comptes créés avant l introduction de la vérification e-mail.
-- Les nouveaux comptes restent explicitement non vérifiés lors de l inscription.
-- Cette migration évite d’exclure les comptes historiques du nouveau parcours de vérification.

UPDATE users
SET email_verified = TRUE
WHERE email_verified = FALSE
  AND created_at < '2026-10-26T00:00:00Z';
