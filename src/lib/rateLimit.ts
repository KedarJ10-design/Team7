// ═══════════════════════════════════════════
// Sliding-Window Memory Rate Limiter
// ═══════════════════════════════════════════

interface RateLimitRecord {
  attempts: number[];
  windowMs: number;
  blockedUntil?: number;
}

const rateLimitStore = new Map<string, RateLimitRecord>();

export const MAX_STORE_SIZE = 5000;

function enforceMaxStoreSize() {
  if (rateLimitStore.size <= MAX_STORE_SIZE) return;
  const now = Date.now();
  // Pass 1: delete expired entries using each record's own windowMs
  for (const [key, record] of rateLimitStore.entries()) {
    const isBlocked = record.blockedUntil && record.blockedUntil > now;
    if (!isBlocked && record.attempts.every((ts) => now - ts >= record.windowMs)) {
      rateLimitStore.delete(key);
      if (rateLimitStore.size <= MAX_STORE_SIZE * 0.8) return;
    }
  }
  // Pass 2: if still over capacity, evict oldest NON-BLOCKED entries (never evict active lockouts)
  if (rateLimitStore.size > MAX_STORE_SIZE) {
    const targetDeleteCount = Math.floor(MAX_STORE_SIZE * 0.2);
    let deleted = 0;
    for (const [k, record] of rateLimitStore.entries()) {
      const isBlocked = record.blockedUntil && record.blockedUntil > now;
      if (!isBlocked) {
        rateLimitStore.delete(k);
        deleted++;
        if (deleted >= targetDeleteCount) break;
      }
    }
  }
}

// Periodic garbage collection for memory hygiene
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
let lastCleanup = Date.now();

export function cleanupStaleEntries(force = false) {
  const now = Date.now();
  if (!force && now - lastCleanup < CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;

  for (const [key, record] of rateLimitStore.entries()) {
    const activeAttempts = record.attempts.filter((ts) => now - ts < record.windowMs);
    const isBlocked = record.blockedUntil && record.blockedUntil > now;
    if (activeAttempts.length === 0 && !isBlocked) {
      rateLimitStore.delete(key);
    }
  }
}

/**
 * Check if an action is allowed under the rate limit.
 * @param key Unique identifier (e.g. `pin:member123:ip` or `login:ip`)
 * @param maxAttempts Maximum allowed failed attempts before lockout (default: 5)
 * @param windowMs Window duration in milliseconds (default: 15 minutes)
 * @param blockDurationMs Lockout duration when max attempts exceeded (default: 15 minutes)
 */
export function checkRateLimit(
  key: string,
  maxAttempts = 5,
  windowMs = 15 * 60 * 1000,
  blockDurationMs = 15 * 60 * 1000
): { allowed: boolean; remaining: number; resetTime: number } {
  cleanupStaleEntries();
  const now = Date.now();
  const record = rateLimitStore.get(key);

  if (!record) {
    return {
      allowed: true,
      remaining: maxAttempts,
      resetTime: now + windowMs,
    };
  }

  // Check if actively blocked
  if (record.blockedUntil && record.blockedUntil > now) {
    return {
      allowed: false,
      remaining: 0,
      resetTime: record.blockedUntil,
    };
  }

  // Filter attempts within this record's sliding window
  record.windowMs = windowMs;
  const recentAttempts = record.attempts.filter((ts) => now - ts < windowMs);
  record.attempts = recentAttempts;

  if (recentAttempts.length >= maxAttempts) {
    record.blockedUntil = now + blockDurationMs;
    return {
      allowed: false,
      remaining: 0,
      resetTime: record.blockedUntil,
    };
  }

  return {
    allowed: true,
    remaining: maxAttempts - recentAttempts.length,
    resetTime: recentAttempts.length > 0 ? recentAttempts[0] + windowMs : now + windowMs,
  };
}

/**
 * Record an attempt (or failed attempt) synchronously for a given key.
 */
export function recordFailedAttempt(
  key: string,
  maxAttempts = 5,
  windowMs = 15 * 60 * 1000,
  blockDurationMs = 15 * 60 * 1000
): { allowed: boolean; remaining: number; resetTime: number } {
  const now = Date.now();
  let record = rateLimitStore.get(key);

  if (!record) {
    enforceMaxStoreSize();
    record = { attempts: [], windowMs };
    rateLimitStore.set(key, record);
  } else {
    record.windowMs = Math.max(record.windowMs, windowMs);
  }

  record.attempts.push(now);
  const recentAttempts = record.attempts.filter((ts) => now - ts < windowMs);
  record.attempts = recentAttempts;

  if (recentAttempts.length >= maxAttempts) {
    record.blockedUntil = now + blockDurationMs;
    return {
      allowed: false,
      remaining: 0,
      resetTime: record.blockedUntil,
    };
  }

  return {
    allowed: true,
    remaining: maxAttempts - recentAttempts.length,
    resetTime: recentAttempts[0] + windowMs,
  };
}

/**
 * Compute the lockout reset timestamp strictly across disallowed limiters
 * so an unblocked sibling bucket doesn't overwrite remaining wait time with now + windowMs.
 */
export function getBlockedResetTime(
  ...statuses: Array<{ allowed: boolean; resetTime: number }>
): number {
  let maxReset = 0;
  for (const s of statuses) {
    if (!s.allowed && s.resetTime > maxReset) {
      maxReset = s.resetTime;
    }
  }
  return maxReset || Date.now() + 60_000;
}

/**
 * Reset failed attempts on a successful authentication.
 */
export function resetRateLimit(key: string): void {
  rateLimitStore.delete(key);
}

/**
 * Helper to extract client IP address from Next.js request headers.
 * shortcut: trusts x-real-ip when set by an edge proxy (backed by global auth buckets); upgrade to an explicit trusted-proxy env gate if deployed directly without a proxy stripping x-real-ip.
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip');
  if (realIp && realIp.trim().length > 0) {
    return realIp.trim();
  }
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return '127.0.0.1';
}
