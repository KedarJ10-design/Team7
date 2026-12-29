import crypto from 'crypto';

/** Returns true if the value is a valid month number (1–12). */
export function isValidMonth(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return false;
  return value >= 1 && value <= 12;
}

/** Strict integer range validator (rejects strings, booleans, floats, NaN, Infinity). */
export function isStrictInt(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
  );
}

/** Parse a URL query param for month (1..12) strictly, rejecting "5abc" or "3.5". */
export function parseStrictMonthParam(
  raw: string | null
): { valid: true; month: number | undefined } | { valid: false } {
  if (raw === null) return { valid: true, month: undefined };
  if (!/^\d{1,2}$/.test(raw)) return { valid: false };
  const num = Number(raw);
  if (!isValidMonth(num)) return { valid: false };
  return { valid: true, month: num };
}

/** Parse a URL query param for year (2020..2100) strictly, rejecting "0000" or "2026a". */
export function parseStrictYearParam(
  raw: string | null
): { valid: true; year: number | undefined } | { valid: false } {
  if (raw === null) return { valid: true, year: undefined };
  if (!/^\d{4}$/.test(raw)) return { valid: false };
  const num = Number(raw);
  if (!isStrictInt(num, 2020, 2100)) return { valid: false };
  return { valid: true, year: num };
}

/** Returns true if the string is a valid calendar YYYY-MM-DD or ISO-8601 date. */
export function isValidDateString(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() + 1 === m &&
      dt.getUTCDate() === d
    );
  }
  const d = new Date(value);
  return !isNaN(d.getTime());
}

/** Basic email format validation (RFC 5322 simplified). */
export function isValidEmail(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

/** Validate penalty threshold config is a valid monotonic object (safe > warning >= danger). */
export function validateThresholds(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  const keys = ['safe', 'warning', 'danger'] as const;
  const allValidNums = keys.every(
    (k) =>
      typeof obj[k] === 'number' &&
      Number.isFinite(obj[k]) &&
      (obj[k] as number) >= 0 &&
      (obj[k] as number) <= 100
  );
  if (!allValidNums) return false;
  const safe = obj.safe as number;
  const warning = obj.warning as number;
  const danger = obj.danger as number;
  return safe > warning && warning >= danger;
}

/** Validate penalty points config has valid integer fields for all 4 tiers including safe. */
export function validatePenaltyPoints(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  const keys = ['safe', 'warning', 'danger', 'notStarted'] as const;
  return keys.every((k) => isStrictInt(obj[k], 0, 1000));
}

/**
 * Timing-safe comparison for bearer tokens.
 * Returns true if the authorization header matches `Bearer <secret>`.
 * Uses crypto.timingSafeEqual to prevent timing side-channels.
 */
export function timingSafeBearerMatch(
  authHeader: string | null,
  secret: string | undefined
): boolean {
  if (!authHeader || !secret) return false;

  const expected = `Bearer ${secret}`;
  if (authHeader.length !== expected.length) return false;

  try {
    const a = Buffer.from(authHeader, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
