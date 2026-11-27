// Opening-line and WhatsApp personalisation (BUILD_PLAN §5.3).
export const EXEC_NAME_KEY = 'exec_first_name';
export const EXEC_NAME_TOKEN = `{{${EXEC_NAME_KEY}}}`;

/** Replaces {{key}} placeholders. Unknown keys are left as they are. */
export function renderTemplate(
  tpl: string | null | undefined,
  vars: Record<string, string | undefined>,
): string {
  if (!tpl) return '';
  return tpl.replace(/\{\{\s*([a-z_][a-z0-9_]*)\s*\}\}/gi, (m, k: string) => vars[k] ?? m);
}

const INTRO = /\b(?:This is|I'm|I’m|I am)\s+([A-Z][a-zA-Z]+)\b/g;

/** Most common name after "This is " / "I'm " across the opening lines (e.g. "Rahul"). */
export function detectNameToReplace(lines: Array<string | null | undefined>): string | null {
  const counts = new Map<string, number>();
  for (const line of lines) {
    if (!line) continue;
    for (const m of line.matchAll(INTRO)) {
      const name = m[1];
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  let best: string | null = null;
  let n = 0;
  for (const [k, v] of counts) if (v > n) [best, n] = [k, v];
  return best;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Swaps the exporter's name for the executive placeholder, only where it introduces the caller. */
export function templatize(text: string | null | undefined, name: string | null | undefined): string | null {
  if (!text) return null;
  if (!name) return text;
  const re = new RegExp(`\\b(This is|I'm|I’m|I am)\\s+${escapeRe(name)}\\b`, 'g');
  return text.replace(re, `$1 ${EXEC_NAME_TOKEN}`);
}

/** Pulls the pre-filled text out of a wa.me / api.whatsapp.com link. */
export function whatsappTextFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const text = u.searchParams.get('text');
    return text && text.trim() ? text : null;
  } catch {
    return null;
  }
}

export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? '').trim().split(/\s+/)[0]?.replace(/\.$/, '') ?? '';
}

export function initials(fullName: string | null | undefined): string {
  const parts = (fullName ?? '')
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  const a = parts[0]?.[0] ?? '';
  const b = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '');
  return (a + b).toUpperCase();
}
