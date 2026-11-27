// Lead assignment plans (BUILD_PLAN §5.2 step 4). Pure: the web app previews, the API applies.

export interface AssignableLead {
  key: string;
  score: number;
  area?: string | null;
  category?: string | null;
}

/** Split evenly, best score first: round-robin over leads sorted by score. */
export function planEven(leads: AssignableLead[], userIds: string[]): Map<string, string> {
  return planWeighted(leads, Object.fromEntries(userIds.map((u) => [u, Number.POSITIVE_INFINITY])), userIds);
}

/**
 * Pick executives by hand: each executive gets up to `counts[user]` leads, dealt round-robin
 * in score order. Leads beyond the total stay unassigned.
 */
export function planWeighted(
  leads: AssignableLead[],
  counts: Record<string, number>,
  order: string[] = Object.keys(counts),
): Map<string, string> {
  const out = new Map<string, string>();
  const users = order.filter((u) => (counts[u] ?? 0) > 0);
  if (users.length === 0) return out;
  const left = new Map(users.map((u) => [u, counts[u] ?? 0]));
  const sorted = [...leads].sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  let i = 0;
  for (const lead of sorted) {
    let tries = 0;
    while (tries < users.length && (left.get(users[i % users.length]!) ?? 0) <= 0) {
      i++;
      tries++;
    }
    if (tries >= users.length) break;
    const u = users[i % users.length]!;
    out.set(lead.key, u);
    left.set(u, (left.get(u) ?? 0) - 1);
    i++;
  }
  return out;
}

/** By area or category: mapping value → executive. Unmapped leads stay unassigned. */
export function planByField(
  leads: AssignableLead[],
  field: 'area' | 'category',
  mapping: Record<string, string>,
): Map<string, string> {
  const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
  const m = new Map(Object.entries(mapping).map(([k, v]) => [norm(k), v]));
  const out = new Map<string, string>();
  for (const l of leads) {
    const u = m.get(norm(l[field]));
    if (u) out.set(l.key, u);
  }
  return out;
}

export function countByUser(plan: Map<string, string>): Record<string, number> {
  const c: Record<string, number> = {};
  for (const u of plan.values()) c[u] = (c[u] ?? 0) + 1;
  return c;
}

/** Distinct values of a field, most common first (for the by-field mapping UI). */
export function fieldValues(leads: AssignableLead[], field: 'area' | 'category'): Array<[string, number]> {
  const c = new Map<string, number>();
  for (const l of leads) {
    const v = (l[field] ?? '').trim();
    if (v) c.set(v, (c.get(v) ?? 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
