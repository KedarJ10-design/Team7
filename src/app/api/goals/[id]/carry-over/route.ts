import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getCycleInfo } from '@/lib/constants';
import { getOrCreateYearByLabel } from '@/lib/year';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    if (!session.memberId && !session.isAdmin) {
      return NextResponse.json({ error: 'Personal profile verification required to carry over goals' }, { status: 403 });
    }

    let verifiedSessionMemberId: string | null = null;
    if (session.memberId) {
      const actorMember = await prisma.member.findUnique({
        where: { id: session.memberId },
        select: { id: true },
      });
      if (!actorMember) {
        if (!session.isAdmin) {
          return NextResponse.json(
            { error: 'Member session is no longer valid. Please select your profile again.' },
            { status: 401 }
          );
        }
      } else {
        verifiedSessionMemberId = actorMember.id;
      }
    }

    const { id } = await params;
    const sourceGoal = await prisma.goal.findUnique({
      where: { id },
    });

    if (!sourceGoal || sourceGoal.archivedAt) {
      return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
    }

    if (sourceGoal.type !== 'MONTHLY') {
      return NextResponse.json({ error: 'Only monthly goals can be carried over between cycles' }, { status: 400 });
    }

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const selfEditOnly = settings?.selfEditOnly ?? true;
    if (selfEditOnly && session.memberId !== sourceGoal.memberId && !session.isAdmin) {
      return NextResponse.json({ error: 'Forbidden: You can only carry over your own goals' }, { status: 403 });
    }

    const cutoffDay = settings?.cutoffDay || 15;
    const { day, isRegistrationDay, cycleMonth, cycleYear } = getCycleInfo(cutoffDay);

    if (!isRegistrationDay && !session.isAdmin) {
      return NextResponse.json(
        {
          error: `Monthly goal carry-over is only open on Day ${cutoffDay} of each month (Today is Day ${day}). Only an admin can carry over goals outside this 1-day window.`,
        },
        { status: 403 }
      );
    }

    const activeYear = await getOrCreateYearByLabel(prisma, cycleYear);

    if (sourceGoal.month === cycleMonth && sourceGoal.yearId === activeYear.id) {
      return NextResponse.json({ error: 'Goal is already in the active cycle' }, { status: 400 });
    }

    const normalizedTitle = sourceGoal.title.trim().toLowerCase();

    const createdGoal = await prisma.$transaction(async (tx) => {
      if (!session.isAdmin) {
        const activeSnap = await tx.monthlySnapshot.findUnique({
          where: {
            memberId_yearId_month: {
              memberId: sourceGoal.memberId,
              yearId: activeYear.id,
              month: cycleMonth,
            },
          },
          select: { isLocked: true },
        });
        if (activeSnap?.isLocked) {
          throw new Error('CYCLE_LOCKED');
        }
      }

      // Atomic duplicate check inside transaction prevents TOCTOU duplicate goals
      const existingCycleGoals = await tx.goal.findMany({
        where: {
          memberId: sourceGoal.memberId,
          yearId: activeYear.id,
          type: 'MONTHLY',
          month: cycleMonth,
          archivedAt: null,
        },
        select: { id: true, title: true },
      });

      const isDuplicate = existingCycleGoals.some(
        (g) => g.title.trim().toLowerCase() === normalizedTitle
      );
      if (isDuplicate) {
        throw new Error('DUPLICATE_GOAL');
      }

      const actorId =
        (await resolveAuditActorId(tx, verifiedSessionMemberId, sourceGoal.memberId)) || sourceGoal.memberId;

      const g = await tx.goal.create({
        data: {
          memberId: sourceGoal.memberId,
          yearId: activeYear.id,
          type: 'MONTHLY',
          month: cycleMonth,
          title: sourceGoal.title.trim().slice(0, 200),
          target: sourceGoal.target ? sourceGoal.target.trim().slice(0, 500) : null,
          deadline: null,
          currentProgress: 0,
          isDone: false,
        },
      });

      await writeAuditLog(
        {
          actorId,
          targetMemberId: sourceGoal.memberId,
          entity: 'goal',
          entityId: g.id,
          action: 'carry_over',
          newValue: {
            title: g.title,
            fromMonth: sourceGoal.month,
            toMonth: cycleMonth,
            sourceGoalId: sourceGoal.id,
          },
        },
        tx
      );

      return g;
    });

    return NextResponse.json({ success: true, goal: createdGoal });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'CYCLE_LOCKED') {
      return NextResponse.json(
        { error: 'The current cycle has been formally locked and can only be modified by an admin' },
        { status: 403 }
      );
    }
    if (error instanceof Error && error.message === 'DUPLICATE_GOAL') {
      return NextResponse.json(
        { error: 'This goal is already registered in the current cycle' },
        { status: 409 }
      );
    }
    console.error('Carry over goal error:', error);
    return NextResponse.json({ error: 'Failed to carry over goal' }, { status: 500 });
  }
}
