-- Conserve l'historique fiable déjà présent : chaque ancien modèle possédant
-- des séries enregistrées devient une réalisation terminée unique.
INSERT INTO workout_instances (
  user_id, session_id, session_name, session_snapshot, status,
  started_at, completed_at, last_updated_at
)
SELECT
  s.user_id,
  s.id,
  s.name,
  jsonb_build_object(
    'session_exercises', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', se.id,
        'exercise_name', se.exercise_name,
        'target_sets', se.target_sets,
        'target_reps', se.target_reps,
        'weight', se.weight,
        'rest_seconds', se.rest_seconds,
        'order_index', se.order_index
      ) ORDER BY se.order_index)
      FROM session_exercises se
      WHERE se.session_id = s.id
    ), '[]'::jsonb)
  ),
  'completed',
  COALESCE(MIN(st.completed_at), s.created_at),
  MAX(st.completed_at),
  MAX(st.completed_at)
FROM sessions s
JOIN sets st ON st.session_id = s.id AND st.completed_at IS NOT NULL
WHERE NOT EXISTS (
  SELECT 1 FROM workout_instances wi
  WHERE wi.session_id = s.id AND wi.status = 'completed'
)
GROUP BY s.id, s.user_id, s.name, s.created_at;
