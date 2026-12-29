import {
  calculateRawMonthlyPercent,
  calculateMonthlyPercent,
  calculatePenalty,
  calculateScore,
  isAllGoalsComplete,
} from '@/lib/scoring';
import { PenaltyThresholds, PenaltyPointValues } from '@/types';

export interface ReconcileMemberMonthParams {
  memberId: string;
  yearId: string;
  month: number;
  thresholds: PenaltyThresholds;
  points: PenaltyPointValues;
  penaltyThreshold: number;
  lockSnapshot: boolean;
  reasonPrefix?: string;
}

/**
 * Atomically recalculate a member's MonthlySnapshot, positive PenaltyLedgerEntry rows,
 * 100-pt PenaltyEvent trigger (and revocation on recovery), and TeamReward status inside a Prisma transaction.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function reconcileMemberMonth(tx: any, params: ReconcileMemberMonthParams) {
  const {
    memberId,
    yearId,
    month,
    thresholds,
    points,
    penaltyThreshold,
    lockSnapshot,
    reasonPrefix = 'Grace reconciliation',
  } = params;

  const goals: Array<{
    currentProgress: number;
    progressUpdates: Array<{ id: string }>;
  }> = await tx.goal.findMany({
    where: {
      memberId,
      yearId,
      type: 'MONTHLY',
      month,
      archivedAt: null,
    },
    include: {
      progressUpdates: { select: { id: true } },
    },
  });

  const progresses = goals.map((g) => g.currentProgress);
  const rawPercent = calculateRawMonthlyPercent(progresses);
  const monthlyPercent = calculateMonthlyPercent(progresses);
  const hasAnyProgress = goals.some(
    (g) => g.progressUpdates.length > 0 || g.currentProgress > 0
  );
  const penalty = calculatePenalty(rawPercent, hasAnyProgress, thresholds, points);
  const score = calculateScore(monthlyPercent, penalty);

  // 1. Refuse to downgrade an already formally locked snapshot; store exact rawPercent for parity
  const existingSnap: { isLocked: boolean } | null = await tx.monthlySnapshot.findUnique({
    where: {
      memberId_yearId_month: {
        memberId,
        yearId,
        month,
      },
    },
    select: { isLocked: true },
  });

  if (existingSnap?.isLocked && !lockSnapshot) {
    throw new Error('SNAPSHOT_LOCKED');
  }

  const nextLocked = Boolean(existingSnap?.isLocked) || lockSnapshot;

  const snapshot = await tx.monthlySnapshot.upsert({
    where: {
      memberId_yearId_month: {
        memberId,
        yearId,
        month,
      },
    },
    update: {
      percent: rawPercent,
      penalty,
      score,
      isLocked: nextLocked,
      closedAt: new Date(),
    },
    create: {
      memberId,
      yearId,
      month,
      percent: rawPercent,
      penalty,
      score,
      isLocked: nextLocked,
      closedAt: new Date(),
    },
  });

  // 2. Replace only positive penalty ledger entries for this (memberId, yearId, month); preserve negative settlement credits
  await tx.penaltyLedgerEntry.deleteMany({
    where: {
      memberId,
      yearId,
      month,
      points: { gt: 0 },
    },
  });

  if (penalty > 0) {
    await tx.penaltyLedgerEntry.create({
      data: {
        memberId,
        points: penalty,
        reason: `${reasonPrefix} (Month ${month}): ${monthlyPercent}% avg → ${penalty} penalty points`,
        month,
        yearId,
      },
    });
  }

  // 3. Re-check 100-pt party trigger (create if >= threshold, revoke unpaid event if dropped below threshold)
  const updatedLedger: Array<{ points: number }> = await tx.penaltyLedgerEntry.findMany({
    where: { memberId },
    select: { points: true },
  });
  const totalPoints = updatedLedger.reduce((acc, p) => acc + p.points, 0);

  if (totalPoints >= penaltyThreshold) {
    const existingUnpaid = await tx.penaltyEvent.findFirst({
      where: {
        memberId,
        paidAt: null,
      },
    });

    if (!existingUnpaid) {
      await tx.penaltyEvent.create({
        data: {
          memberId,
          type: 'party',
          note: `Reached ${totalPoints} penalty points! Party penalty triggered for the team.`,
        },
      });
    }
  } else {
    // Grace-window / override recovery dropped member below threshold: clear dangling unpaid event
    await tx.penaltyEvent.deleteMany({
      where: {
        memberId,
        paidAt: null,
      },
    });
  }

  // 4. Re-evaluate TeamReward for (yearId, month), honoring locked snapshots for other members
  const allMembers: Array<{
    goals: Array<{ currentProgress: number }>;
    snapshots: Array<{ percent: number; isLocked: boolean }>;
  }> = await tx.member.findMany({
    select: {
      goals: {
        where: {
          yearId,
          type: 'MONTHLY',
          month,
          archivedAt: null,
        },
        select: {
          currentProgress: true,
        },
      },
      snapshots: {
        where: {
          yearId,
          month,
        },
        select: {
          percent: true,
          isLocked: true,
        },
      },
    },
  });

  const allHundred =
    allMembers.length > 0 &&
    allMembers.every((m) => {
      const snap = m.snapshots[0];
      if (snap?.isLocked) {
        return snap.percent === 100;
      }
      return isAllGoalsComplete(m.goals.map((g) => g.currentProgress));
    });

  await tx.teamReward.upsert({
    where: {
      yearId_month: {
        yearId,
        month,
      },
    },
    update: {
      unlocked: allHundred,
      note: allHundred
        ? 'All 7 members hit 100%! Team reward unlocked (bike ride / outing)!'
        : null,
    },
    create: {
      yearId,
      month,
      unlocked: allHundred,
      note: allHundred
        ? 'All 7 members hit 100%! Team reward unlocked (bike ride / outing)!'
        : null,
    },
  });

  return { monthlyPercent, penalty, score, snapshot };
}
