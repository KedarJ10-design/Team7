/**
 * Secure CSV field escaping with formula-injection neutralization.
 *
 * CWE-1236: If a field starts with =, +, -, or @ it could be interpreted as
 * a formula by spreadsheet applications. We prefix such fields with a leading
 * single-quote (') which renders harmlessly in Excel/Sheets.
 */
const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@', '\t', '\r', '\n']);

export function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return '';

  let str = String(value);

  // Neutralize formula injection
  if (str.length > 0 && FORMULA_TRIGGERS.has(str[0])) {
    str = `'${str}`;
  }

  // Standard CSV escaping: wrap in double quotes if the value contains
  // commas, newlines, or double quotes. Double quotes are escaped by doubling.
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}
