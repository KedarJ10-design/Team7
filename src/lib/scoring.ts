// ═══════════════════════════════════════════
// Scoring Engine — Monthly %, Penalties, Scores
// ═══════════════════════════════════════════

import { PenaltyThresholds, PenaltyPointValues } from '@/types';

/**
 * Calculate the exact unrounded equal-weight average of monthly goal progress.
 * Returns 0 if no goals exist.
 */
export function calculateRawMonthlyPercent(goalProgressValues: number[]): number {
  if (goalProgressValues.length === 0) return 0;
  const sum = goalProgressValues.reduce((acc, val) => acc + val, 0);
  return sum / goalProgressValues.length;
}

/**
 * Calculate the rounded equal-weight average of monthly goal progress (for display & score).
 * Each goal has equal weight: N goals = 100/N% weight each.
 * Returns 0 if no goals exist.
 */
export function calculateMonthlyPercent(goalProgressValues: number[]): number {
  return Math.round(calculateRawMonthlyPercent(goalProgressValues));
}

/**
 * Returns true only when at least one goal exists and EVERY goal is literally at 100%.
 * Prevents premature rounding (e.g. [100, 99] -> 99.5 -> 100) from falsely unlocking 100% rewards.
 */
export function isAllGoalsComplete(goalProgressValues: number[]): boolean {
  return goalProgressValues.length > 0 && goalProgressValues.every((v) => v === 100);
}

/**
 * Determine penalty points based on monthly average %.
 *
 * Boundary rules (from the client spec):
 * - ≥ 75% → 0 (safe)
 * - 50% to < 75% → 5 (warning)
 * - > 0% to < 50% → 10 (danger)
 * - 0% with no progress recorded → 25 (not started)
 */
export function calculatePenalty(
  percent: number,
  _hasAnyProgress: boolean,
  thresholds: PenaltyThresholds,
  points: PenaltyPointValues
): number {
  if (percent >= thresholds.safe) return points.safe;       // ≥ 75 → 0
  if (percent >= thresholds.warning) return points.warning; // 50–74.99 → 5
  if (percent > thresholds.danger) return points.danger;    // 0.01–49.99 → 10
  return points.notStarted;                                 // 0 → 25
}

/**
 * Calculate monthly score: round(monthly %) − penalty points.
 * Can be negative if penalty exceeds percent.
 */
export function calculateScore(percent: number, penalty: number): number {
  return Math.round(percent) - penalty;
}

/**
 * Get status color category based on monthly percent.
 */
export function getStatusFromPercent(
  percent: number,
  _hasAnyProgress: boolean,
  thresholds: PenaltyThresholds
): 'safe' | 'warning' | 'danger' | 'critical' {
  if (percent >= thresholds.safe) return 'safe';
  if (percent >= thresholds.warning) return 'warning';
  if (percent > thresholds.danger) return 'danger';
  return 'critical';
}

/**
 * Default thresholds (used if settings can't be loaded)
 */
export const DEFAULT_THRESHOLDS: PenaltyThresholds = {
  safe: 75,
  warning: 50,
  danger: 0,
};

export const DEFAULT_PENALTY_POINTS: PenaltyPointValues = {
  safe: 0,
  warning: 5,
  danger: 10,
  notStarted: 25,
};
