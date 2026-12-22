-- Historique des séances réellement lancées.
-- Une séance peut être démarrée sans être terminée : elle doit tout de même
-- apparaître dans l'historique, avec le moment de sa dernière exécution.
ALTER TABLE sessions
  ADD COLUMN IF NOT EXISTS last_performed_at TIMESTAMPTZ;

-- Préserve l'historique déjà saisi : pour les anciennes séances ayant au moins
-- une série enregistrée, le dernier effort connu devient la dernière exécution.
UPDATE sessions s
SET last_performed_at = completed.last_completed_at
FROM (
  SELECT session_id, MAX(completed_at) AS last_completed_at
  FROM sets
  WHERE session_id IS NOT NULL
    AND completed_at IS NOT NULL
  GROUP BY session_id
) completed
WHERE completed.session_id = s.id
  AND s.last_performed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_user_last_performed
  ON sessions(user_id, last_performed_at DESC)
  WHERE last_performed_at IS NOT NULL;
