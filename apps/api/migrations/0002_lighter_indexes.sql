-- Fewer index writes per call (free plan: 100,000 rows written per day).
-- One (org_id, day_ist, team_id) index serves both the organisation and the team day queries.
DROP INDEX IF EXISTS idx_calls_org_day;
DROP INDEX IF EXISTS idx_calls_team_day;
CREATE INDEX idx_calls_org_day_team ON calls(org_id, day_ist, team_id);
