import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';
import { parseJsonObject } from '@/lib/http';
import { getMonthEditPolicy } from '@/lib/constants';
import { DEFAULT_THRESHOLDS, DEFAULT_PENALTY_POINTS } from '@/lib/scoring';
import { reconcileMemberMonth } from '@/lib/reconcile';
import { PenaltyThresholds, PenaltyPointValues, MonthCycleState } from '@/types';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id } = await params;
    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { newValue, note, recalculateScoring } = parsed.data;

    if (typeof newValue !== 'number' || !Number.isFinite(newValue)) {
      return NextResponse.json({ error: 'Progress value must be a valid number between 0 and 100' }, { status: 400 });
    }

    if (note !== undefined && note !== null && typeof note !== 'string') {
      return NextResponse.json({ error: 'Note must be a string' }, { status: 400 });
    }

    const clampedValue = Math.max(0, Math.min(100, Math.round(newValue)));

    const goal = await prisma.goal.findUnique({
      where: { id },
      include: { member: true, year: true },
    });

    if (!goal || goal.archivedAt) {
      return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
    }

    // Permission check: only goal owner or admin can update progress
    if (session.memberId !== goal.memberId && !session.isAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: You can only update your own goals' },
        { status: 403 }
      );
    }

    // Reject individually locked goals for non-admins
    if (goal.lockedAt && !session.isAdmin) {
      return NextResponse.json(
        { error: 'This goal is locked and can only be edited by an admin' },
        { status: 403 }
      );
    }

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    let policy: MonthCycleState | null = null;
    let shouldRecalculate = false;

    // Cycle State, Grace Window & Closed-Cycle Reconciliation Check (per-member lock + exact year match)
    if (goal.type === 'MONTHLY' && goal.month !== null) {
      const memberSnap = await prisma.monthlySnapshot.findUnique({
        where: {
          memberId_yearId_month: {
            memberId: goal.memberId,
            yearId: goal.yearId,
            month: goal.month,
          },
        },
        select: { isLocked: true },
      });

      const goalYearNum = Number(goal.year.label);
      policy = getMonthEditPolicy({
        targetMonth: goal.month,
        targetYear: Number.isInteger(goalYearNum) ? goalYearNum : undefined,
        cutoffDay: settings?.cutoffDay ?? 15,
        graceDays: settings?.graceDays ?? 3,
        isFormallyLocked: Boolean(memberSnap?.isLocked),
        isAdmin: Boolean(session.isAdmin),
      });

      if (!policy.canEditProgress) {
        return NextResponse.json(
          { error: policy.reason || `Month ${goal.month} cycle has closed and is locked.` },
          { status: 403 }
        );
      }

      if (policy.status === 'grace') {
        shouldRecalculate = true;
      } else if (policy.status === 'closed') {
        shouldRecalculate = Boolean(session.isAdmin && recalculateScoring === true);
      }
    }

    const actorId = (await resolveAuditActorId(prisma, session.memberId, goal.memberId)) || goal.memberId;
    const validatedNote =
      typeof note === 'string' && note.trim().length > 0 ? note.trim().slice(0, 500) : null;

    let thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS;
    let points: PenaltyPointValues = DEFAULT_PENALTY_POINTS;
    if (settings?.thresholds) {
      try { thresholds = JSON.parse(settings.thresholds); } catch {}
    }
    if (settings?.penaltyPoints) {
      try { points = JSON.parse(settings.penaltyPoints); } catch {}
    }

    // Atomic Transaction: Re-verify lock state and currentProgress inside tx so concurrent month-close cannot be bypassed or cause stale Admin 403/audit metadata
    const [updatedGoal, updateRecord, effectiveCycleStatus] = await prisma.$transaction(async (tx) => {
      const freshGoal = await tx.goal.findUnique({
        where: { id },
        select: { currentProgress: true, archivedAt: true, lockedAt: true },
      });

      if (!freshGoal || freshGoal.archivedAt) {
        throw new Error('GOAL_NOT_FOUND');
      }

      if (freshGoal.lockedAt && !session.isAdmin) {
        throw new Error('LOCKED_FORBIDDEN');
      }

      let freshSnapLocked = false;
      if (goal.type === 'MONTHLY' && goal.month !== null) {
        const freshSnap = await tx.monthlySnapshot.findUnique({
          where: {
            memberId_yearId_month: {
              memberId: goal.memberId,
              yearId: goal.yearId,
              month: goal.month,
            },
          },
          select: { isLocked: true },
        });
        freshSnapLocked = Boolean(freshSnap?.isLocked);
        if (freshSnapLocked && !session.isAdmin) {
          throw new Error('LOCKED_FORBIDDEN');
        }
      }

      const effectiveClosed = freshSnapLocked || policy?.status === 'closed';
      const resolvedCycleStatus = !policy
        ? 'active'
        : effectiveClosed
        ? 'closed'
        : policy.status;

      const effectiveDefaultNote =
        resolvedCycleStatus === 'grace'
          ? actorId === goal.memberId
            ? 'Grace window progress update'
            : 'Admin grace window update'
          : resolvedCycleStatus === 'closed'
          ? 'Post-cycle progress update'
          : actorId === goal.memberId
          ? 'Progress updated'
          : 'Admin progress update';

      const effectiveAuditAction =
        !policy || resolvedCycleStatus === 'active'
          ? 'update'
          : resolvedCycleStatus === 'grace'
          ? 'retroactive_update'
          : shouldRecalculate
          ? 'override'
          : 'post_cycle_update';

      const oldValue = freshGoal.currentProgress;

      const g = await tx.goal.update({
        where: { id },
        data: {
          currentProgress: clampedValue,
          isDone: clampedValue === 100,
        },
      });

      const p = await tx.progressUpdate.create({
        data: {
          goalId: goal.id,
          actorId,
          oldValue,
          newValue: clampedValue,
          note: validatedNote || effectiveDefaultNote,
        },
      });

      if (shouldRecalculate && goal.month !== null) {
        await reconcileMemberMonth(tx, {
          memberId: goal.memberId,
          yearId: goal.yearId,
          month: goal.month,
          thresholds,
          points,
          penaltyThreshold: settings?.penaltyThreshold ?? 100,
          lockSnapshot: effectiveClosed,
          reasonPrefix: effectiveClosed
            ? 'Admin retroactive override'
            : 'Grace reconciliation',
        });
      }

      await writeAuditLog(
        {
          actorId,
          targetMemberId: goal.memberId,
          entity: 'goal',
          entityId: goal.id,
          action: effectiveAuditAction,
          oldValue: { progress: oldValue, month: goal.month },
          newValue: {
            title: goal.title,
            progress: clampedValue,
            newValue: clampedValue,
            note: validatedNote,
            month: goal.month,
            cycleStatus: resolvedCycleStatus,
            recalculatedScoring: shouldRecalculate,
          },
        },
        tx
      );

      return [g, p, resolvedCycleStatus] as const;
    });

    return NextResponse.json({
      success: true,
      goal: updatedGoal,
      updateRecord,
      cycleStatus: effectiveCycleStatus,
      recalculatedScoring: shouldRecalculate,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'GOAL_NOT_FOUND') {
      return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
    }
    if (
      error instanceof Error &&
      (error.message === 'LOCKED_FORBIDDEN' || error.message === 'SNAPSHOT_LOCKED')
    ) {
      return NextResponse.json(
        { error: 'This cycle or goal has been formally locked and can only be edited by an admin' },
        { status: 403 }
      );
    }
    console.error('Progress update error:', error);
    return NextResponse.json({ error: 'Failed to update progress' }, { status: 500 });
  }
}
