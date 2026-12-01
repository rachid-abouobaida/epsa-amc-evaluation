/**
 * CSV serialisation, kept framework-free so it can be unit-tested and reused by
 * any table. Mirrors what the grid shows: same columns, same order.
 */

export interface CsvColumn<T> {
  /** Header label written to the file (already translated by the caller). */
  header: string;
  /** Cell value; may return a number/boolean, which is stringified. */
  value: (row: T) => unknown;
}

/** Escapes a value per RFC 4180: quote when it contains , " \n or leading space. */
export function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : String(value);
  if (/[",\n\r]|^\s|\s$/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Serialises rows to CSV text (CRLF line endings, as Excel prefers). */
export function toCsv<T>(
  rows: readonly T[],
  columns: readonly CsvColumn<T>[],
): string {
  const header = columns
    .map((column) => escapeCsvValue(column.header))
    .join(',');
  const body = rows.map((row) =>
    columns.map((column) => escapeCsvValue(column.value(row))).join(','),
  );
  return [header, ...body].join('\r\n');
}

/**
 * Triggers a download in the browser. A UTF-8 BOM is prepended so Excel opens
 * accented text (and Arabic) correctly instead of mojibake.
 */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** `users-2026-01-31.csv` — stable, sortable file names. */
export function buildExportFilename(
  resource: string,
  date = new Date(),
): string {
  const iso = date.toISOString().slice(0, 10);
  return `${resource}-${iso}.csv`;
}
