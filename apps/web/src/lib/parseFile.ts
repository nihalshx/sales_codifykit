import Papa from 'papaparse';

export interface ParsedFile {
  headers: string[];
  records: Array<Record<string, unknown>>;
}

const MAX_BYTES = 15 * 1024 * 1024;

function cellToString(v: unknown): string {
  if (v == null) return '';
  if (v instanceof Date) {
    // Excel dates are calendar days; keep the day as written.
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, '0');
    const d = String(v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(v);
}

/** Reads a CSV or Excel (.xlsx) file in the browser — nothing is stored on a server. */
export async function parseLeadFile(file: File): Promise<ParsedFile> {
  if (file.size > MAX_BYTES) throw new Error('That file is over 15 MB. Split it into smaller files.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.xls') && !name.endsWith('.xlsx'))
    throw new Error(
      'Old .xls files aren’t supported. In Excel, choose “Save as” → .xlsx or CSV, then upload again.',
    );
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    const rows = (await readSheet(file)) as unknown[][];
    const [head = [], ...body] = rows;
    const headers = head.map((h) => cellToString(h).trim());
    const records = body.map((r) => Object.fromEntries(headers.map((h, i) => [h, cellToString(r[i])])));
    return { headers, records };
  }
  if (
    !name.endsWith('.csv') &&
    !name.endsWith('.txt') &&
    file.type &&
    !file.type.includes('csv') &&
    !file.type.includes('text')
  )
    throw new Error('Upload a .csv or .xlsx file.');
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: 'greedy' });
  if (res.errors.length && !res.data.length)
    throw new Error(`Couldn’t read the file: ${res.errors[0]?.message}`);
  return { headers: res.meta.fields ?? [], records: res.data };
}
