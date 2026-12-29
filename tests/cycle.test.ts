import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCycleInfo,
  canRegisterMonthlyGoals,
  getPreviousCycle,
  getCycleLabelForMonth,
  getGraceWindowInfo,
  getMonthEditPolicy,
} from '../src/lib/constants';

describe('30-Day Mid-Month Goal Lifecycle Tests (15th to 14th)', () => {
  describe('Registration Window (1-day on the 15th)', () => {
    it('Allows goal registration on the 15th for regular members', () => {
      const allowed = canRegisterMonthlyGoals(15, false);
      assert.equal(allowed, true);
    });

    it('Blocks goal registration on the 16th for regular members', () => {
      const allowed = canRegisterMonthlyGoals(16, false);
      assert.equal(allowed, false);
    });

    it('Blocks goal registration on the 1st for regular members', () => {
      const allowed = canRegisterMonthlyGoals(1, false);
      assert.equal(allowed, false);
    });

    it('Allows goal registration on ANY day for Admins (Admin Override)', () => {
      assert.equal(canRegisterMonthlyGoals(1, true), true);
      assert.equal(canRegisterMonthlyGoals(10, true), true);
      assert.equal(canRegisterMonthlyGoals(15, true), true);
      assert.equal(canRegisterMonthlyGoals(20, true), true);
      assert.equal(canRegisterMonthlyGoals(31, true), true);
    });
  });

  describe('Cycle Bounds & Date Calculations (15th to 14th)', () => {
    it('On the 15th: cycle starts, isRegistrationDay is true, end month is next month', () => {
      // Test Oct 15, 2026
      const testDate = new Date(2026, 9, 15, 10, 0, 0); // month is 0-indexed in JS Date: 9 = October
      const info = getCycleInfo(testDate);

      assert.equal(info.day, 15);
      assert.equal(info.isRegistrationDay, true);
      assert.equal(info.isEvaluationDay, false);
      assert.equal(info.cycleStartMonth, 10); // Oct
      assert.equal(info.cycleEndMonth, 11);   // Nov
      assert.equal(info.cycleMonth, 10);      // Active cycle is Month 10
      assert.equal(info.cycleLabel, 'Oct 15 – Nov 14');
      assert.ok(info.daysLeft >= 30);
    });

    it('On the 19th: mid-cycle, isRegistrationDay is false, 30-day update active', () => {
      // Test Oct 19, 2026
      const testDate = new Date(2026, 9, 19, 10, 0, 0);
      const info = getCycleInfo(testDate);

      assert.equal(info.day, 19);
      assert.equal(info.isRegistrationDay, false);
      assert.equal(info.isEvaluationDay, false);
      assert.equal(info.cycleStartMonth, 10);
      assert.equal(info.cycleEndMonth, 11);
      assert.equal(info.cycleLabel, 'Oct 15 – Nov 14');
      assert.equal(info.daysLeft, 27);
    });

    it('On the 14th: evaluation day, isEvaluationDay is true', () => {
      // Test Nov 14, 2026
      const testDate = new Date(2026, 10, 14, 10, 0, 0); // 10 = November
      const info = getCycleInfo(testDate);

      assert.equal(info.day, 14);
      assert.equal(info.isRegistrationDay, false);
      assert.equal(info.isEvaluationDay, true);
      assert.equal(info.cycleStartMonth, 10); // Started in Oct
      assert.equal(info.cycleEndMonth, 11);   // Concludes Nov 14
      assert.equal(info.cycleLabel, 'Oct 15 – Nov 14');
    });

    it('On Day 5: belongs to cycle that started on 15th of previous month', () => {
      // Test Nov 5, 2026
      const testDate = new Date(2026, 10, 5, 10, 0, 0);
      const info = getCycleInfo(testDate);

      assert.equal(info.day, 5);
      assert.equal(info.isRegistrationDay, false);
      assert.equal(info.cycleStartMonth, 10); // Oct 15
      assert.equal(info.cycleEndMonth, 11);   // Nov 14
      assert.equal(info.cycleMonth, 10);
      assert.equal(info.cycleLabel, 'Oct 15 – Nov 14');
      assert.equal(info.daysLeft, 10);
    });
  });

  describe('Dynamic Cutoff Day Configuration (e.g. 20th to 19th)', () => {
    it('Allows goal registration on the 20th when cutoffDay is 20', () => {
      assert.equal(canRegisterMonthlyGoals(20, false, 20), true);
      assert.equal(canRegisterMonthlyGoals(15, false, 20), false);
      assert.equal(canRegisterMonthlyGoals(21, false, 20), false);
    });

    it('Computes dynamic 20th-19th cycle bounds correctly on start day', () => {
      // Test Oct 20, 2026 with cutoffDay = 20
      const testDate = new Date(2026, 9, 20, 10, 0, 0); // Oct 20
      const info = getCycleInfo(20, testDate);

      assert.equal(info.day, 20);
      assert.equal(info.cutoffDay, 20);
      assert.equal(info.settlementDay, 19);
      assert.equal(info.isRegistrationDay, true);
      assert.equal(info.isEvaluationDay, false);
      assert.equal(info.cycleStartMonth, 10); // Oct
      assert.equal(info.cycleEndMonth, 11);   // Nov
      assert.equal(info.cycleLabel, 'Oct 20 – Nov 19');
      assert.ok(info.daysLeft >= 30);
    });

    it('Triggers evaluation day on the 19th when cutoffDay is 20', () => {
      // Test Nov 19, 2026 with cutoffDay = 20
      const testDate = new Date(2026, 10, 19, 10, 0, 0); // Nov 19
      const info = getCycleInfo(20, testDate);

      assert.equal(info.day, 19);
      assert.equal(info.cutoffDay, 20);
      assert.equal(info.settlementDay, 19);
      assert.equal(info.isRegistrationDay, false);
      assert.equal(info.isEvaluationDay, true);
      assert.equal(info.cycleStartMonth, 10);
      assert.equal(info.cycleEndMonth, 11);
      assert.equal(info.cycleLabel, 'Oct 20 – Nov 19');
      assert.equal(info.daysLeft, 1);
    });

    it('Seamlessly rolls over to new cycle on the 20th of the next month', () => {
      // Test Nov 20, 2026 with cutoffDay = 20
      const testDate = new Date(2026, 10, 20, 10, 0, 0); // Nov 20
      const info = getCycleInfo(20, testDate);

      assert.equal(info.day, 20);
      assert.equal(info.cutoffDay, 20);
      assert.equal(info.settlementDay, 19);
      assert.equal(info.isRegistrationDay, true);
      assert.equal(info.cycleStartMonth, 11); // Nov
      assert.equal(info.cycleEndMonth, 12);   // Dec
      assert.equal(info.cycleLabel, 'Nov 20 – Dec 19');
    });

    it('Handles edge case where cutoffDay = 1 produces true single-month calendar cycles', () => {
      // Test Jan 1, 2026 with cutoffDay = 1 => Jan 1 – Jan 31
      const jan1 = new Date(2026, 0, 1, 10, 0, 0);
      const janInfo = getCycleInfo(1, jan1);

      assert.equal(janInfo.cutoffDay, 1);
      assert.equal(janInfo.cycleStartMonth, 1);
      assert.equal(janInfo.cycleEndMonth, 1);
      assert.equal(janInfo.settlementDay, 31);
      assert.equal(janInfo.isRegistrationDay, true);
      assert.equal(janInfo.cycleLabel, 'Jan 1 – Jan 31');

      // Test Feb 15, 2026 with cutoffDay = 1 => Feb 1 – Feb 28
      const feb15 = new Date(2026, 1, 15, 10, 0, 0);
      const febInfo = getCycleInfo(1, feb15);

      assert.equal(febInfo.cycleStartMonth, 2);
      assert.equal(febInfo.cycleEndMonth, 2);
      assert.equal(febInfo.settlementDay, 28);
      assert.equal(febInfo.cycleLabel, 'Feb 1 – Feb 28');
    });
  });

  describe('Previous Cycle Lookup, Grace Window & Edit Policy', () => {
    it('getPreviousCycle handles regular months and January -> December year rollover', () => {
      assert.deepEqual(getPreviousCycle(11, 2026), { month: 10, year: 2026 });
      assert.deepEqual(getPreviousCycle(1, 2027), { month: 12, year: 2026 });
    });

    it('getCycleLabelForMonth formats standard, cross-year, and cutoffDay=1 cycles', () => {
      assert.equal(getCycleLabelForMonth(10, 2026, 15), 'Oct 15 – Nov 14');
      assert.equal(getCycleLabelForMonth(12, 2026, 15), 'Dec 15 – Jan 14');
      assert.equal(getCycleLabelForMonth(1, 2026, 1), 'Jan 1 – Jan 31');
      assert.equal(getCycleLabelForMonth(2, 2026, 1), 'Feb 1 – Feb 28');
    });

    it('getGraceWindowInfo opens on rollover day 0..graceDays-1 and expires afterwards', () => {
      // cutoffDay=15, graceDays=3 => Nov 15 (day 0), Nov 16 (day 1), Nov 17 (day 2) in grace; Nov 18 expired
      const day0 = getGraceWindowInfo(15, 3, new Date(2026, 10, 15, 10, 0, 0));
      assert.equal(day0.inGraceWindow, true);
      assert.equal(day0.graceDaysLeft, 3);
      assert.equal(day0.previousMonth, 10);

      const day2 = getGraceWindowInfo(15, 3, new Date(2026, 10, 17, 10, 0, 0));
      assert.equal(day2.inGraceWindow, true);
      assert.equal(day2.graceDaysLeft, 1);

      const day3Expired = getGraceWindowInfo(15, 3, new Date(2026, 10, 18, 10, 0, 0));
      assert.equal(day3Expired.inGraceWindow, false);
      assert.equal(day3Expired.graceDaysLeft, 0);

      const disabledGrace = getGraceWindowInfo(15, 0, new Date(2026, 10, 15, 10, 0, 0));
      assert.equal(disabledGrace.inGraceWindow, false);
      assert.equal(disabledGrace.graceDaysLeft, 0);

      // Custom cutoffDay=20, graceDays=3 => Nov 21 (day 1 after rollover) has 2 days left
      const customCutoff = getGraceWindowInfo(20, 3, new Date(2026, 10, 21, 10, 0, 0));
      assert.equal(customCutoff.inGraceWindow, true);
      assert.equal(customCutoff.graceDaysLeft, 2);
      assert.equal(customCutoff.previousMonth, 10);
    });

    it('getMonthEditPolicy enforces grace recalculation vs formal lock vs admin override', () => {
      const nov16 = new Date(2026, 10, 16, 10, 0, 0); // Day 1 into Nov cycle (Oct is previous)

      const activePolicy = getMonthEditPolicy({
        targetMonth: 11,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(activePolicy.status, 'active');
      assert.equal(activePolicy.canEditProgress, true);
      assert.equal(activePolicy.recalculatesScoring, true);

      const prevInGrace = getMonthEditPolicy({
        targetMonth: 10,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(prevInGrace.status, 'grace');
      assert.equal(prevInGrace.canEditProgress, true);
      assert.equal(prevInGrace.recalculatesScoring, true);

      const prevFormallyLockedMember = getMonthEditPolicy({
        targetMonth: 10,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: true,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(prevFormallyLockedMember.status, 'closed');
      assert.equal(prevFormallyLockedMember.canEditProgress, false);
      assert.equal(prevFormallyLockedMember.recalculatesScoring, false);

      const prevFormallyLockedAdmin = getMonthEditPolicy({
        targetMonth: 10,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: true,
        isAdmin: true,
        testDate: nov16,
      });
      assert.equal(prevFormallyLockedAdmin.status, 'closed');
      assert.equal(prevFormallyLockedAdmin.canEditProgress, true);
      assert.equal(prevFormallyLockedAdmin.recalculatesScoring, false); // Requires explicit opt-in

      const nov25Expired = new Date(2026, 10, 25, 10, 0, 0);
      const prevExpiredMember = getMonthEditPolicy({
        targetMonth: 10,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov25Expired,
      });
      assert.equal(prevExpiredMember.status, 'closed');
      assert.equal(prevExpiredMember.canEditProgress, false);

      const olderMonthMember = getMonthEditPolicy({
        targetMonth: 9,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(olderMonthMember.status, 'closed');
      assert.equal(olderMonthMember.canEditProgress, false);

      // Formal lock overrides even on active cycle (e.g., evaluation day after manual close)
      const formallyLockedActive = getMonthEditPolicy({
        targetMonth: 11,
        targetYear: 2026,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: true,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(formallyLockedActive.status, 'closed');
      assert.equal(formallyLockedActive.canEditProgress, false);

      // Future month returns 'future' status and blocks non-admins
      const futureMonthMember = getMonthEditPolicy({
        targetMonth: 12,
        targetYear: 2026,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(futureMonthMember.status, 'future');
      assert.equal(futureMonthMember.canEditProgress, false);

      // Same month in a prior year is treated as closed archive, never active
      const priorYearSameMonth = getMonthEditPolicy({
        targetMonth: 11,
        targetYear: 2025,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: false,
        isAdmin: false,
        testDate: nov16,
      });
      assert.equal(priorYearSameMonth.status, 'closed');
      assert.equal(priorYearSameMonth.canEditProgress, false);
    });
  });
});
