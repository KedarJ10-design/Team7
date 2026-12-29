// ═══════════════════════════════════════════
// Constants — Colors, defaults, and config
// ═══════════════════════════════════════════

export const STATUS_COLORS = {
  safe: '#22c55e',
  warning: '#f59e0b',
  danger: '#f97316',
  critical: '#ef4444',
} as const;

export const AVATAR_COLORS = [
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#f43f5e', // rose
  '#14b8a6', // teal
  '#f59e0b', // amber
  '#3b82f6', // blue
] as const;

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
] as const;

export const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

/**
 * Get the current month (1-12) and year in IST
 */
export function getCurrentIST(): { month: number; year: number; day: number; date: Date } {
  const now = new Date();
  const istOffset = 5.5 * 60 * 60 * 1000; // IST is UTC+5:30
  const istDate = new Date(now.getTime() + istOffset);
  return {
    month: istDate.getUTCMonth() + 1,
    year: istDate.getUTCFullYear(),
    day: istDate.getUTCDate(),
    date: istDate,
  };
}

/**
 * Calculate days until cutoff for a given month
 */
export function getDaysUntilCutoff(cutoffDay: number): number {
  const { day } = getCurrentIST();
  if (day > cutoffDay) return 0; // Cutoff has passed
  return Math.max(0, cutoffDay - day);
}

/**
 * Check if the current date is before the cutoff
 */
export function isBeforeCutoff(cutoffDay: number): boolean {
  const { day } = getCurrentIST();
  return day <= cutoffDay;
}

export interface CycleInfo {
  day: number;
  month: number;
  year: number;
  cycleMonth: number;
  cycleYear: number;
  cycleStartMonth: number;
  cycleStartYear: number;
  cycleEndMonth: number;
  cycleEndYear: number;
  isRegistrationDay: boolean;
  isEvaluationDay: boolean;
  daysLeft: number;
  cycleLabel: string;
  cutoffDay: number;
  settlementDay: number;
}

/**
 * Get the current 30-day tracking cycle info based on dynamic cutoffDay (defaults to 15th-14th)
 */
export function getCycleInfo(cutoffDayOrDate?: number | Date, testDate?: Date): CycleInfo {
  let cutoffDay = 15;
  let tDate = testDate;

  if (typeof cutoffDayOrDate === 'number') {
    cutoffDay = Math.min(28, Math.max(1, Math.round(cutoffDayOrDate)));
  } else if (cutoffDayOrDate instanceof Date) {
    tDate = cutoffDayOrDate;
  }

  const istOffset = 5.5 * 60 * 60 * 1000;
  let year: number;
  let month: number;
  let day: number;
  let currentMs: number;

  if (tDate) {
    year = tDate.getFullYear();
    month = tDate.getMonth() + 1;
    day = tDate.getDate();
    currentMs = Date.UTC(year, month - 1, day, tDate.getHours(), tDate.getMinutes(), tDate.getSeconds());
  } else {
    const now = new Date();
    const istInstant = new Date(now.getTime() + istOffset);
    year = istInstant.getUTCFullYear();
    month = istInstant.getUTCMonth() + 1;
    day = istInstant.getUTCDate();
    currentMs = Date.UTC(year, month - 1, day, istInstant.getUTCHours(), istInstant.getUTCMinutes(), istInstant.getUTCSeconds());
  }

  const isRegistrationDay = day === cutoffDay;

  let cycleStartMonth = month;
  let cycleStartYear = year;
  let cycleEndMonth = month === 12 ? 1 : month + 1;
  let cycleEndYear = month === 12 ? year + 1 : year;
  let cycleMonth = month;
  let cycleYear = year;

  if (day < cutoffDay) {
    cycleStartMonth = month === 1 ? 12 : month - 1;
    cycleStartYear = month === 1 ? year - 1 : year;
    cycleEndMonth = month;
    cycleEndYear = year;
    cycleMonth = cycleStartMonth;
    cycleYear = cycleStartYear;
  }

  // Calculate dynamic settlement day (one day before cutoffDay in the end month)
  // E.g. cutoffDay 20 -> settlementDay 19; cutoffDay 15 -> settlementDay 14.
  // If cutoffDay is 1, the cycle spans the single calendar month (1st to last day of cycleStartMonth).
  let settlementDay = cutoffDay - 1;
  if (cutoffDay === 1) {
    cycleEndMonth = cycleStartMonth;
    cycleEndYear = cycleStartYear;
    settlementDay = new Date(Date.UTC(cycleStartYear, cycleStartMonth, 0)).getUTCDate();
  }

  const isEvaluationDay = day === settlementDay;

  // Target end date in IST is the settlement day of cycleEndMonth at 23:59:59
  const endMs = Date.UTC(cycleEndYear, cycleEndMonth - 1, settlementDay, 23, 59, 59);
  const diffMs = endMs - currentMs;
  const daysLeft = Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));

  return {
    day,
    month,
    year,
    cycleMonth,
    cycleYear,
    cycleStartMonth,
    cycleStartYear,
    cycleEndMonth,
    cycleEndYear,
    isRegistrationDay,
    isEvaluationDay,
    daysLeft,
    cycleLabel: `${MONTH_SHORT[cycleStartMonth - 1]} ${cutoffDay} – ${MONTH_SHORT[cycleEndMonth - 1]} ${settlementDay}`,
    cutoffDay,
    settlementDay,
  };
}

import { MonthCycleState } from '@/types';

/**
 * Check if registration for new monthly goals is open (on cutoffDay for regular members, or any day for admin)
 */
export function canRegisterMonthlyGoals(day: number, isAdmin: boolean, cutoffDay: number = 15): boolean {
  if (isAdmin) return true;
  return day === cutoffDay;
}

/**
 * Resolve the immediately preceding cycle (month & year), handling January -> December rollover.
 */
export function getPreviousCycle(cycleMonth: number, cycleYear: number): { month: number; year: number } {
  if (cycleMonth <= 1) {
    return { month: 12, year: cycleYear - 1 };
  }
  return { month: cycleMonth - 1, year: cycleYear };
}

/**
 * Compute a display label (e.g. "Oct 15 – Nov 14") for any arbitrary cycle start month & year.
 */
export function getCycleLabelForMonth(month: number, year: number, cutoffDay: number = 15): string {
  const clampedCutoff = Math.min(28, Math.max(1, Math.round(cutoffDay)));
  let endMonth = month === 12 ? 1 : month + 1;
  let settlementDay = clampedCutoff - 1;
  if (clampedCutoff === 1) {
    endMonth = month;
    settlementDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  }
  const startName = MONTH_SHORT[month - 1] || `M${month}`;
  const endName = MONTH_SHORT[endMonth - 1] || `M${endMonth}`;
  return `${startName} ${clampedCutoff} – ${endName} ${settlementDay}`;
}

/**
 * Evaluate whether the current date falls inside the configurable post-rollover grace window
 * for editing the immediately previous cycle.
 */
export function getGraceWindowInfo(
  cutoffDay: number = 15,
  graceDays: number = 3,
  testDate?: Date
): {
  inGraceWindow: boolean;
  graceDaysLeft: number;
  daysSinceCycleStart: number;
  previousMonth: number;
  previousYear: number;
  cycleInfo: CycleInfo;
} {
  const cycleInfo = getCycleInfo(cutoffDay, testDate);
  const currentUtc = Date.UTC(cycleInfo.year, cycleInfo.month - 1, cycleInfo.day);
  const startUtc = Date.UTC(cycleInfo.cycleStartYear, cycleInfo.cycleStartMonth - 1, cycleInfo.cutoffDay);
  const daysSinceCycleStart = Math.floor((currentUtc - startUtc) / (1000 * 60 * 60 * 24));
  const clampedGrace = Math.max(0, Math.min(14, Math.round(graceDays)));
  const inGraceWindow = clampedGrace > 0 && daysSinceCycleStart >= 0 && daysSinceCycleStart < clampedGrace;
  const graceDaysLeft = inGraceWindow ? clampedGrace - daysSinceCycleStart : 0;
  const prev = getPreviousCycle(cycleInfo.cycleMonth, cycleInfo.cycleYear);

  return {
    inGraceWindow,
    graceDaysLeft,
    daysSinceCycleStart,
    previousMonth: prev.month,
    previousYear: prev.year,
    cycleInfo,
  };
}

/**
 * Determine editability and scoring-recalculation policy for a given cycle month.
 */
export function getMonthEditPolicy(params: {
  targetMonth: number;
  targetYear?: number;
  cutoffDay: number;
  graceDays: number;
  isFormallyLocked: boolean;
  isAdmin: boolean;
  testDate?: Date;
}): MonthCycleState {
  const grace = getGraceWindowInfo(params.cutoffDay, params.graceDays, params.testDate);
  const activeMonth = grace.cycleInfo.cycleMonth;
  const activeYear = grace.cycleInfo.cycleYear;
  const effectiveTargetYear =
    params.targetYear !== undefined
      ? params.targetYear
      : params.targetMonth === grace.previousMonth && activeMonth === 1
      ? grace.previousYear
      : activeYear;

  const isActiveCycle = params.targetMonth === activeMonth && effectiveTargetYear === activeYear;
  const isPreviousCycle =
    params.targetMonth === grace.previousMonth && effectiveTargetYear === grace.previousYear;
  const isFuture =
    effectiveTargetYear > activeYear ||
    (effectiveTargetYear === activeYear && params.targetMonth > activeMonth);

  const cycleLabel = getCycleLabelForMonth(
    params.targetMonth,
    effectiveTargetYear,
    grace.cycleInfo.cutoffDay
  );

  if (isFuture) {
    return {
      month: params.targetMonth,
      status: 'future',
      isActiveCycle: false,
      isPreviousCycle: false,
      inGraceWindow: false,
      graceDaysLeft: 0,
      isFormallyLocked: false,
      canEditProgress: params.isAdmin,
      recalculatesScoring: false,
      cycleLabel,
      reason: 'Future cycles are not yet open.',
    };
  }

  if (params.isFormallyLocked) {
    return {
      month: params.targetMonth,
      status: 'closed',
      isActiveCycle,
      isPreviousCycle,
      inGraceWindow: false,
      graceDaysLeft: 0,
      isFormallyLocked: true,
      canEditProgress: params.isAdmin,
      recalculatesScoring: false,
      cycleLabel,
      reason: 'Cycle was formally closed by Admin.',
    };
  }

  if (isActiveCycle) {
    return {
      month: params.targetMonth,
      status: 'active',
      isActiveCycle: true,
      isPreviousCycle: false,
      inGraceWindow: false,
      graceDaysLeft: 0,
      isFormallyLocked: false,
      canEditProgress: true,
      recalculatesScoring: true,
      cycleLabel,
    };
  }

  if (isPreviousCycle && grace.inGraceWindow) {
    return {
      month: params.targetMonth,
      status: 'grace',
      isActiveCycle: false,
      isPreviousCycle: true,
      inGraceWindow: true,
      graceDaysLeft: grace.graceDaysLeft,
      isFormallyLocked: false,
      canEditProgress: true,
      recalculatesScoring: true,
      cycleLabel,
    };
  }

  const reason = isPreviousCycle
    ? 'Grace window has expired for the previous cycle.'
    : 'Older historical cycles are locked.';

  return {
    month: params.targetMonth,
    status: 'closed',
    isActiveCycle: false,
    isPreviousCycle,
    inGraceWindow: false,
    graceDaysLeft: 0,
    isFormallyLocked: false,
    canEditProgress: params.isAdmin,
    recalculatesScoring: false,
    cycleLabel,
    reason,
  };
}

