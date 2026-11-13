/**
 * CSV UTF-8 con escape de fórmulas (§9): valores que empiezan por = + - @ TAB CR se prefijan con «'»
 * para evitar inyección de fórmulas al abrir en Excel/LibreOffice.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let s = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",;\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[], sep = ';'): string {
  const lines = [headers.map(csvCell).join(sep), ...rows.map((r) => r.map(csvCell).join(sep))];
  // BOM para que Excel detecte UTF-8.
  return '﻿' + lines.join('\r\n') + '\r\n';
}
