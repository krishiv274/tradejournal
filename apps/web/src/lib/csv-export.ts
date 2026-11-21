import type { RowErrorDto } from '@tradejournal/shared';

const escape = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Row error report as CSV: line, problem, then the original columns. */
export function errorReportCsv(errors: RowErrorDto[]): string {
  const columns = [...new Set(errors.flatMap((e) => Object.keys(e.raw)))];
  const lines = [
    ['Line', 'Problem', ...columns].map(escape).join(','),
    ...errors.map((e) =>
      [String(e.line), e.message, ...columns.map((c) => e.raw[c] ?? '')].map(escape).join(','),
    ),
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadText(filename: string, text: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
