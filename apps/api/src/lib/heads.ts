import { all } from './db';

/** Who should hear about a lead's team: its head(s), or the admins when the team has none. */
export async function teamWatchers(db: D1Database, orgId: string, teamId: string | null): Promise<string[]> {
  const heads = teamId
    ? await all<{ id: string }>(
        db,
        "SELECT id FROM users WHERE org_id = ? AND team_id = ? AND role = 'head' AND is_active = 1",
        orgId,
        teamId,
      )
    : [];
  if (heads.length) return heads.map((h) => h.id);
  const admins = await all<{ id: string }>(
    db,
    "SELECT id FROM users WHERE org_id = ? AND role = 'admin' AND is_active = 1",
    orgId,
  );
  return admins.map((a) => a.id);
}
