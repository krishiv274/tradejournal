/** A sheet after the header row has been located. Row numbers are 1-based in the file. */
export interface Table {
  header: string[];
  rows: { line: number; cells: string[] }[];
}

/** Lower-case, strip punctuation/spaces: "Trade Price (₹)" → "tradeprice". */
export function normalizeHeader(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Finds the header row: the first row (within the first 30) for which `isHeader`
 * holds, else the first row. Broker reports often begin with title/summary lines.
 */
export function toTable(sheet: string[][], isHeader?: (normalized: string[]) => boolean): Table {
  const limit = Math.min(sheet.length, 30);
  let headerIndex = 0;
  if (!isHeader) {
    // Unknown layout: the header is the first of the widest rows (title lines like
    // "Name, Sample Trader" above the table have fewer filled cells).
    const filled = (r: string[]) => r.filter((c) => c.trim() !== '').length;
    let widest = -1;
    for (let i = 0; i < limit; i++) {
      if (filled(sheet[i]!) > widest) {
        widest = filled(sheet[i]!);
        headerIndex = i;
      }
    }
  } else {
    for (let i = 0; i < limit; i++) {
      if (isHeader(sheet[i]!.map(normalizeHeader))) {
        headerIndex = i;
        break;
      }
    }
  }
  const header = (sheet[headerIndex] ?? []).map((h) => h.trim());
  const rows: Table['rows'] = [];
  for (let i = headerIndex + 1; i < sheet.length; i++) {
    const cells = sheet[i]!.map((c) => c.trim());
    if (cells.every((c) => c === '')) continue;
    rows.push({ line: i + 1, cells });
  }
  return { header, rows };
}

/** Column index lookup by any of several aliases (compared normalised). */
export function columnIndex(header: string[], aliases: readonly string[]): number {
  const normalized = header.map(normalizeHeader);
  for (const alias of aliases) {
    const i = normalized.indexOf(normalizeHeader(alias));
    if (i >= 0) return i;
  }
  return -1;
}
