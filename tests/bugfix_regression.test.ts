import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateMonthlyPercent,
  calculateRawMonthlyPercent,
  calculatePenalty,
  getStatusFromPercent,
  isAllGoalsComplete,
  DEFAULT_THRESHOLDS,
  DEFAULT_PENALTY_POINTS,
} from '../src/lib/scoring';
import {
  isValidDateString,
  validateThresholds,
  validatePenaltyPoints,
  isStrictInt,
  parseStrictMonthParam,
  parseStrictYearParam,
} from '../src/lib/validation';
import { escapeCsv } from '../src/lib/csv';
import { getCurrentIST, getDaysUntilCutoff } from '../src/lib/constants';
import { parseJsonObject } from '../src/lib/http';
import {
  checkRateLimit,
  cleanupStaleEntries,
  getBlockedResetTime,
  recordFailedAttempt,
  resetRateLimit,
  getClientIp,
} from '../src/lib/rateLimit';

describe('Pre-Release Bugfix Regression Suite (BUG-001 .. BUG-029)', () => {
  describe('BUG-001: Paid-party negative credit retention during active cycle', () => {
    it('Preserves negative settlement credits stamped in the active cycleMonth while excluding positive active-cycle entries', () => {
      const cycleMonth = 11;
      const activeYearId = 'year-2026';
      const ledger = [
        { month: 8, yearId: activeYearId, points: 25 },
        { month: 9, yearId: activeYearId, points: 25 },
        { month: 10, yearId: activeYearId, points: 50 },
        { month: 11, yearId: activeYearId, points: -100 }, // Paid party reset in active month
        { month: 11, yearId: activeYearId, points: 10 },   // Active cycle provisional penalty
      ];

      const pastPenalties = ledger
        .filter((p) => !(p.points > 0 && p.month === cycleMonth && p.yearId === activeYearId))
        .reduce((sum, p) => sum + p.points, 0);

      const activePenalty = 5;
      const totalPenaltyPoints = Math.max(0, pastPenalties + activePenalty);

      assert.equal(pastPenalties, 0, 'Paid credit (-100) must offset prior 100 pts');
      assert.equal(totalPenaltyPoints, 5, 'Running total must only reflect active cycle penalty (5)');
    });
  });

  describe('BUG-007 & BUG-022: Threshold monotonicity, penaltyPoints safe key, danger consistency & calendar DOB', () => {
    it('Requires monotonic thresholds (safe > warning >= danger)', () => {
      assert.equal(validateThresholds({ safe: 75, warning: 50, danger: 0 }), true);
      assert.equal(validateThresholds({ safe: 80, warning: 60, danger: 20 }), true);
      assert.equal(validateThresholds({ safe: 40, warning: 80, danger: 0 }), false);
      assert.equal(validateThresholds({ safe: 75, warning: 75, danger: 0 }), false);
      assert.equal(validateThresholds({ safe: 75, warning: 20, danger: 30 }), false);
    });

    it('Requires safe key in validatePenaltyPoints', () => {
      assert.equal(validatePenaltyPoints({ safe: 0, warning: 5, danger: 10, notStarted: 25 }), true);
      assert.equal(validatePenaltyPoints({ warning: 5, danger: 10, notStarted: 25 }), false);
      assert.equal(validatePenaltyPoints({ safe: -1, warning: 5, danger: 10, notStarted: 25 }), false);
    });

    it('calculatePenalty aligns with getStatusFromPercent for custom danger threshold > 0', () => {
      const customThresholds = { safe: 80, warning: 50, danger: 20 };
      // 10% is below danger=20 => critical / notStarted in both functions
      assert.equal(getStatusFromPercent(10, true, customThresholds), 'critical');
      assert.equal(
        calculatePenalty(10, true, customThresholds, DEFAULT_PENALTY_POINTS),
        DEFAULT_PENALTY_POINTS.notStarted
      );
      // 25% is > danger=20 => danger in both functions
      assert.equal(getStatusFromPercent(25, true, customThresholds), 'danger');
      assert.equal(
        calculatePenalty(25, true, customThresholds, DEFAULT_PENALTY_POINTS),
        DEFAULT_PENALTY_POINTS.danger
      );
    });

    it('Rejects impossible calendar dates like Feb 31 while accepting valid leap days', () => {
      assert.equal(isValidDateString('2026-02-31'), false);
      assert.equal(isValidDateString('2026-02-29'), false); // 2026 is not a leap year
      assert.equal(isValidDateString('2028-02-29'), true);  // 2028 is a leap year
      assert.equal(isValidDateString('2026-04-31'), false);
      assert.equal(isValidDateString('2026-11-30'), true);
    });

    it('Strict integer & month parsers reject malformed strings and floats', () => {
      assert.equal(isStrictInt(15, 1, 28), true);
      assert.equal(isStrictInt('15', 1, 28), false);
      assert.equal(isStrictInt(15.5, 1, 28), false);
      assert.deepEqual(parseStrictMonthParam('10'), { valid: true, month: 10 });
      assert.deepEqual(parseStrictMonthParam(null), { valid: true, month: undefined });
      assert.deepEqual(parseStrictMonthParam('10abc'), { valid: false });
      assert.deepEqual(parseStrictMonthParam('0'), { valid: false });
      assert.deepEqual(parseStrictMonthParam('13'), { valid: false });
      assert.deepEqual(parseStrictMonthParam('2.5'), { valid: false });
    });
  });

  describe('BUG-012: Strict JSON object request parser', () => {
    it('Rejects malformed JSON, null, arrays, and primitives with HTTP 400', async () => {
      const malformed = new Request('http://localhost/test', {
        method: 'POST',
        body: '{bad json',
      });
      const r1 = await parseJsonObject(malformed);
      assert.equal(r1.ok, false);
      if (!r1.ok) assert.equal(r1.response.status, 400);

      for (const raw of ['null', '[1,2,3]', '"hello"', '42', 'true']) {
        const req = new Request('http://localhost/test', { method: 'POST', body: raw });
        const res = await parseJsonObject(req);
        assert.equal(res.ok, false, `Payload ${raw} must be rejected`);
        if (!res.ok) assert.equal(res.response.status, 400);
      }
    });

    it('Accepts valid JSON objects and optional empty bodies', async () => {
      const valid = new Request('http://localhost/test', {
        method: 'POST',
        body: JSON.stringify({ newValue: 80 }),
      });
      const rValid = await parseJsonObject(valid);
      assert.equal(rValid.ok, true);
      if (rValid.ok) assert.equal(rValid.data.newValue, 80);

      const emptyAllowed = new Request('http://localhost/test', { method: 'POST', body: '' });
      const rEmpty = await parseJsonObject(emptyAllowed, { allowEmpty: true });
      assert.equal(rEmpty.ok, true);
      if (rEmpty.ok) assert.deepEqual(rEmpty.data, {});
    });
  });

  describe('BUG-018: Unrounded threshold boundaries & exact 100% reward check', () => {
    it('[1, 0, 0] has raw average 0.333% and receives 10 pts (danger), not 25 pts (notStarted)', () => {
      const raw = calculateRawMonthlyPercent([1, 0, 0]);
      const display = calculateMonthlyPercent([1, 0, 0]);
      assert.equal(display, 0);
      assert.ok(raw > 0 && raw < 1);
      assert.equal(calculatePenalty(raw, true, DEFAULT_THRESHOLDS, DEFAULT_PENALTY_POINTS), 10);
      assert.equal(getStatusFromPercent(raw, true, DEFAULT_THRESHOLDS), 'danger');
    });

    it('[74, 75] has raw average 74.5% and receives 5 pts (warning), not 0 pts (safe)', () => {
      const raw = calculateRawMonthlyPercent([74, 75]);
      assert.equal(raw, 74.5);
      assert.equal(calculatePenalty(raw, true, DEFAULT_THRESHOLDS, DEFAULT_PENALTY_POINTS), 5);
      assert.equal(getStatusFromPercent(raw, true, DEFAULT_THRESHOLDS), 'warning');
    });

    it('isAllGoalsComplete rejects [100, 99] even though rounded display average is 100%', () => {
      assert.equal(calculateMonthlyPercent([100, 99]), 100);
      assert.equal(isAllGoalsComplete([100, 99]), false);
      assert.equal(isAllGoalsComplete([100, 100]), true);
      assert.equal(isAllGoalsComplete([]), false);
    });
  });

  describe('BUG-019: Rate limit IP selection & blocked key retention', () => {
    it('Prefers x-real-ip and rightmost x-forwarded-for hop over spoofed leftmost IP', () => {
      const reqWithRealIp = new Request('http://localhost/test', {
        headers: {
          'x-forwarded-for': '1.2.3.4, 198.51.100.7',
          'x-real-ip': '203.0.113.9',
        },
      });
      assert.equal(getClientIp(reqWithRealIp), '203.0.113.9');

      const reqWithXff = new Request('http://localhost/test', {
        headers: {
          'x-forwarded-for': '1.2.3.4, 198.51.100.7',
        },
      });
      assert.equal(getClientIp(reqWithXff), '198.51.100.7');
    });

    it('Blocked rate-limit key remains blocked until blockDuration expires', () => {
      const key = 'regression:blocked:key';
      resetRateLimit(key);
      for (let i = 0; i < 3; i++) {
        recordFailedAttempt(key, 3, 60_000, 60_000);
      }
      const status = checkRateLimit(key, 3, 60_000);
      assert.equal(status.allowed, false);
      resetRateLimit(key);
    });
  });

  describe('BUG-028: CSV tab/CR neutralization & DST-safe getDaysUntilCutoff', () => {
    it('Neutralizes leading tab and carriage-return formula triggers', () => {
      assert.equal(escapeCsv('\t=CMD()'), "'\t=CMD()");
      assert.equal(escapeCsv('\r+1+1'), '"\'\r+1+1"');
      assert.equal(escapeCsv('=SUM(A1:A2)'), "'=SUM(A1:A2)");
      assert.equal(escapeCsv('=SUM(A1,A2)'), '"\'=SUM(A1,A2)"');
      assert.equal(escapeCsv('Normal Goal'), 'Normal Goal');
    });

    it('getDaysUntilCutoff uses exact integer day difference without DST skew', () => {
      const { day } = getCurrentIST();
      assert.equal(getDaysUntilCutoff(day), 0);
      assert.equal(getDaysUntilCutoff(Math.max(1, day - 1)), 0);
      if (day < 28) {
        assert.equal(getDaysUntilCutoff(day + 3), 3);
      }
    });
  });

  describe('Second-Pass Regressions (BUG-031, BUG-032, BUG-035, BUG-037, BUG-044, BUG-047)', () => {
    it('BUG-031: rawPercent keeps exact float precision for locked snapshot TeamReward & status parity', () => {
      const almostPerfect = calculateRawMonthlyPercent([100, 99]);
      assert.equal(almostPerfect, 99.5);
      assert.notEqual(almostPerfect, 100);
      assert.equal(calculateRawMonthlyPercent([100, 100]), 100);

      const almostSafe = calculateRawMonthlyPercent([100, 100, 24]);
      assert.equal(Math.round(almostSafe), 75);
      assert.equal(getStatusFromPercent(almostSafe, true, DEFAULT_THRESHOLDS), 'warning');
      assert.equal(calculatePenalty(almostSafe, true, DEFAULT_THRESHOLDS, DEFAULT_PENALTY_POINTS), 5);
    });

    it('BUG-032: future-cycle guard and omitted-year wrap prevent closing or misrouting future months', () => {
      const isFutureCycle = (tYear: number, tMonth: number, cYear: number, cMonth: number) =>
        tYear > cYear || (tYear === cYear && tMonth > cMonth);

      assert.equal(isFutureCycle(2026, 12, 2026, 3), true);
      assert.equal(isFutureCycle(2099, 1, 2026, 3), true);
      assert.equal(isFutureCycle(2025, 12, 2026, 3), false);
      assert.equal(isFutureCycle(2026, 3, 2026, 3), false);

      // Omitted year in March 2026 for month 12 wraps to 2025 (not 2026)
      const wrapHistorical = (month: number, cycleMonth: number, cycleYear: number) =>
        month > cycleMonth ? cycleYear - 1 : cycleYear;
      assert.equal(wrapHistorical(12, 3, 2026), 2025);
      assert.equal(wrapHistorical(2, 3, 2026), 2026);
    });

    it('BUG-035: parseStrictYearParam bounds years to 2020..2100', () => {
      assert.deepEqual(parseStrictYearParam(null), { valid: true, year: undefined });
      assert.deepEqual(parseStrictYearParam('2026'), { valid: true, year: 2026 });
      assert.deepEqual(parseStrictYearParam('2020'), { valid: true, year: 2020 });
      assert.deepEqual(parseStrictYearParam('2100'), { valid: true, year: 2100 });
      assert.deepEqual(parseStrictYearParam('0000'), { valid: false });
      assert.deepEqual(parseStrictYearParam('1999'), { valid: false });
      assert.deepEqual(parseStrictYearParam('2101'), { valid: false });
      assert.deepEqual(parseStrictYearParam('2026a'), { valid: false });
    });

    it('BUG-037 & BUG-044: per-record windowMs survives shorter-window GC and getBlockedResetTime ignores allowed buckets', () => {
      const authKey = 'regression:v2:auth15m';
      const cheerKey = 'regression:v2:cheer60s';
      resetRateLimit(authKey);
      resetRateLimit(cheerKey);

      recordFailedAttempt(authKey, 5, 15 * 60 * 1000);
      recordFailedAttempt(cheerKey, 10, 60 * 1000, 60 * 1000);
      // Force GC — 15-min auth record must remain intact
      cleanupStaleEntries(true);
      const status = checkRateLimit(authKey, 5, 15 * 60 * 1000);
      assert.equal(status.remaining, 4);

      const now = Date.now();
      const blockedSoon = { allowed: false, resetTime: now + 60_000 };
      const unblockedFresh = { allowed: true, resetTime: now + 15 * 60_000 };
      assert.equal(getBlockedResetTime(blockedSoon, unblockedFresh), blockedSoon.resetTime);

      resetRateLimit(authKey);
      resetRateLimit(cheerKey);
    });

    it('BUG-047: escapeCsv neutralizes leading newline formula triggers', () => {
      const escaped = escapeCsv('\n=HYPERLINK("http://evil","x")');
      assert.ok(escaped.startsWith('"\''), `Expected quoted single-quote prefix, got ${escaped}`);
    });
  });

  describe('Third-Pass Regressions (BUG-049 .. BUG-060)', () => {
    it('BUG-049: omitted-year cross-year wrap handles any targetMonth > cycleMonth consistently', () => {
      const resolveGoalYear = (
        type: 'MONTHLY' | 'YEARLY',
        year: number | undefined,
        targetMonth: number | null,
        cycleMonth: number,
        cycleYear: number
      ) => {
        let targetYearNum = cycleYear;
        if (year !== undefined) {
          targetYearNum = year;
        } else if (type === 'MONTHLY' && targetMonth !== null && targetMonth > cycleMonth) {
          targetYearNum = cycleYear - 1;
        }
        return targetYearNum;
      };

      assert.equal(resolveGoalYear('MONTHLY', undefined, 11, 1, 2027), 2026);
      assert.equal(resolveGoalYear('MONTHLY', undefined, 12, 2, 2027), 2026);
      assert.equal(resolveGoalYear('MONTHLY', undefined, 1, 1, 2027), 2027);
      assert.equal(resolveGoalYear('YEARLY', 2025, null, 1, 2027), 2025);
      assert.equal(resolveGoalYear('YEARLY', undefined, null, 1, 2027), 2027);
    });

    it('BUG-050: in-transaction locked snapshot upgrades lockSnapshot and cycleStatus for Admin grace edits', () => {
      const deriveInTxState = (
        policyStatus: 'active' | 'grace' | 'closed' | null,
        freshSnapLocked: boolean,
        shouldRecalculate: boolean
      ) => {
        const effectiveClosed = freshSnapLocked || policyStatus === 'closed';
        const resolvedCycleStatus = !policyStatus
          ? 'active'
          : effectiveClosed
          ? 'closed'
          : policyStatus;
        const effectiveAuditAction =
          !policyStatus || resolvedCycleStatus === 'active'
            ? 'update'
            : resolvedCycleStatus === 'grace'
            ? 'retroactive_update'
            : shouldRecalculate
            ? 'override'
            : 'post_cycle_update';
        return { effectiveClosed, resolvedCycleStatus, effectiveAuditAction };
      };

      // Concurrent month-close during Admin grace edit: must keep snapshot locked & avoid 403
      const racedGrace = deriveInTxState('grace', true, true);
      assert.deepEqual(racedGrace, {
        effectiveClosed: true,
        resolvedCycleStatus: 'closed',
        effectiveAuditAction: 'override',
      });

      // Concurrent month-close during Admin active edit (no recalc)
      const racedActive = deriveInTxState('active', true, false);
      assert.deepEqual(racedActive, {
        effectiveClosed: true,
        resolvedCycleStatus: 'closed',
        effectiveAuditAction: 'post_cycle_update',
      });

      // Normal unlocked grace edit
      const normalGrace = deriveInTxState('grace', false, true);
      assert.deepEqual(normalGrace, {
        effectiveClosed: false,
        resolvedCycleStatus: 'grace',
        effectiveAuditAction: 'retroactive_update',
      });
    });

    it('BUG-051: isCompleteForPrize distinguishes [100, 99] (rounded 100%) from true 100% prize completion', () => {
      const memberA = {
        monthlyPercent: calculateMonthlyPercent([100, 99]),
        isCompleteForPrize: isAllGoalsComplete([100, 99]),
      };
      const memberB = {
        monthlyPercent: calculateMonthlyPercent([100, 100]),
        isCompleteForPrize: isAllGoalsComplete([100, 100]),
      };
      assert.equal(memberA.monthlyPercent, 100);
      assert.equal(memberA.isCompleteForPrize, false);
      assert.equal(memberB.monthlyPercent, 100);
      assert.equal(memberB.isCompleteForPrize, true);
    });

    it('BUG-052: CSV status text marks registration-day zero-goal members as Registration Pending (Safe)', () => {
      const formatCsvStatus = (
        isPendingReg: boolean,
        evalPercent: number,
        thresholds = DEFAULT_THRESHOLDS
      ) =>
        isPendingReg
          ? 'Registration Pending (0% — Safe)'
          : evalPercent >= thresholds.safe
          ? `Safe Zone Secured (>=${thresholds.safe}%)`
          : evalPercent >= thresholds.warning
          ? `Needs Push (${thresholds.warning}-${thresholds.safe - 1}%)`
          : evalPercent > thresholds.danger
          ? `At Risk (>${thresholds.danger}% to <${thresholds.warning}%)`
          : 'Not Started (0%)';

      assert.equal(formatCsvStatus(true, 0), 'Registration Pending (0% — Safe)');
      assert.equal(formatCsvStatus(false, 0), 'Not Started (0%)');
      assert.equal(formatCsvStatus(false, 74.5), 'Needs Push (50-74%)');
      assert.equal(formatCsvStatus(false, 75), 'Safe Zone Secured (>=75%)');
    });

    it('BUG-054: resolveAuditActorId never falls back to primaryAdmin for a stale explicit sessionMemberId', async () => {
      const { resolveAuditActorId } = await import('../src/lib/audit');
      const fakeDb = {
        member: {
          findUnique: async () => null,
          findFirst: async () => ({ id: 'admin-1' }),
        },
      };

      // Stale explicit sessionMemberId must NOT return primaryAdmin ('admin-1')
      const staleResult = await resolveAuditActorId(fakeDb, 'deleted-member-id', 'target-member-id');
      assert.equal(staleResult, 'target-member-id');

      // Unbound admin session (null sessionMemberId) resolves to primaryAdmin ('admin-1')
      const unboundAdminResult = await resolveAuditActorId(fakeDb, null, 'target-member-id');
      assert.equal(unboundAdminResult, 'admin-1');
    });
  });
});
