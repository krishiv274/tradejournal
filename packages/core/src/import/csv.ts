/**
 * RFC 4180 CSV parsing: quoted fields, doubled quotes, embedded delimiters and
 * newlines, CRLF/LF/CR line endings, a leading UTF-8 BOM. The delimiter is
 * detected from the first line (`,`, `;` or tab) unless given.
 */
/** UTF-8 byte-order mark some exporters (Excel) prepend. */
const BOM = new RegExp('^' + String.fromCharCode(0xfeff));

export type Delimiter = ',' | ';' | '\t';

export function detectDelimiter(text: string): Delimiter {
  const firstLine = text.replace(BOM, '').split(/\r\n|\n|\r/, 1)[0] ?? '';
  const count = (d: string) => {
    let n = 0;
    let quoted = false;
    for (const ch of firstLine) {
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === d) n++;
    }
    return n;
  };
  const candidates: Delimiter[] = [',', ';', '\t'];
  return candidates.reduce((best, d) => (count(d) > count(best) ? d : best), ',');
}

export function parseCsv(input: string, delimiter: Delimiter = detectDelimiter(input)): string[][] {
  const text = input.replace(BOM, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < text.length) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        quoted = false;
      } else {
        field += ch;
      }
      i++;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) endField();
    else if (ch === '\r') {
      endRow();
      if (text[i + 1] === '\n') i++;
    } else if (ch === '\n') endRow();
    else field += ch;
    i++;
  }
  if (field !== '' || row.length > 0) endRow();

  // Drop fully blank lines (common at the end of exports).
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}
