import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getGraceWindowInfo } from '@/lib/constants';
import { findYearByLabel, getOrCreateYearByLabel } from '@/lib/year';
import { parseJsonObject } from '@/lib/http';
import { isStrictInt, parseStrictMonthParam, parseStrictYearParam } from '@/lib/validation';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const memberId = searchParams.get('memberId');
    const typeParam = searchParams.get('type');
    if (typeParam !== null && typeParam !== 'MONTHLY' && typeParam !== 'YEARLY') {
      return NextResponse.json({ error: 'Type must be MONTHLY or YEARLY' }, { status: 400 });
    }

    const monthCheck = parseStrictMonthParam(searchParams.get('month'));
    if (!monthCheck.valid) {
      return NextResponse.json({ error: 'Month must be an integer between 1 and 12' }, { status: 400 });
    }

    const yearCheck = parseStrictYearParam(searchParams.get('year'));
    if (!yearCheck.valid) {
      return NextResponse.json({ error: 'Year must be a valid integer between 2020 and 2100' }, { status: 400 });
    }

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const graceInfo = getGraceWindowInfo(settings?.cutoffDay || 15, settings?.graceDays ?? 3);
    const { cycleMonth, cycleYear } = graceInfo.cycleInfo;

    let targetYearNum = cycleYear;
    if (yearCheck.year !== undefined) {
      targetYearNum = yearCheck.year;
    } else if (monthCheck.month !== undefined && monthCheck.month > cycleMonth) {
      targetYearNum = cycleYear - 1;
    }

    const targetYearRecord = await findYearByLabel(prisma, targetYearNum);
    if (!targetYearRecord) {
      return NextResponse.json({ goals: [] });
    }

    const goals = await prisma.goal.findMany({
      where: {
        yearId: targetYearRecord.id,
        memberId: memberId || undefined,
        type: typeParam || undefined,
        month: monthCheck.month !== undefined ? monthCheck.month : undefined,
        archivedAt: null,
      },
      include: {
        member: {
          select: {
            id: true,
            name: true,
            avatarColor: true,
            isAdmin: true,
          },
        },
        progressUpdates: {
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return NextResponse.json({ goals });
  } catch (error) {
    console.error('Fetch goals error:', error);
    return NextResponse.json({ error: 'Failed to retrieve goals' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (!session.memberId && !session.isAdmin) {
      return NextResponse.json({ error: 'Personal profile verification required to create goals' }, { status: 403 });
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

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { goals: batchGoals, memberId, title, target, type = 'MONTHLY', month, year, deadline } = body;

    if (!memberId || typeof memberId !== 'string' || memberId.trim().length === 0) {
      return NextResponse.json({ error: 'Valid memberId is required' }, { status: 400 });
    }

    if (type !== 'MONTHLY' && type !== 'YEARLY') {
      return NextResponse.json({ error: 'Goal type must be MONTHLY or YEARLY' }, { status: 400 });
    }

    const targetMember = await prisma.member.findUnique({ where: { id: memberId.trim() } });
    if (!targetMember) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const selfEditOnly = settings?.selfEditOnly ?? true;

    if (selfEditOnly && session.memberId !== targetMember.id && !session.isAdmin) {
      return NextResponse.json({ error: 'Forbidden: You can only create goals for yourself' }, { status: 403 });
    }

    const cutoffDay = settings?.cutoffDay || 15;
    const graceDays = settings?.graceDays ?? 3;
    const graceInfo = getGraceWindowInfo(cutoffDay, graceDays);
    const { day, isRegistrationDay, cycleMonth, cycleYear } = graceInfo.cycleInfo;

    let targetMonth: number | null = null;
    let targetYearNum = cycleYear;

    if (year !== undefined && year !== null) {
      if (!isStrictInt(year, 2020, 2100)) {
        return NextResponse.json({ error: 'Year must be a valid integer between 2020 and 2100' }, { status: 400 });
      }
      if (!session.isAdmin && year !== cycleYear) {
        return NextResponse.json(
          { error: 'Regular members can only register goals for the current active cycle' },
          { status: 403 }
        );
      }
      targetYearNum = year;
    }

    if (type === 'MONTHLY') {
      if (!isRegistrationDay && !session.isAdmin) {
        return NextResponse.json(
          {
            error: `Monthly goal registration is only open on Day ${cutoffDay} of each month (Today is Day ${day}). Only an admin can register goals outside this 1-day window.`,
          },
          { status: 403 }
        );
      }

      if (month !== undefined && month !== null) {
        if (!isStrictInt(month, 1, 12)) {
          return NextResponse.json({ error: 'Month must be an integer between 1 and 12' }, { status: 400 });
        }
        targetMonth = month;
      } else {
        targetMonth = cycleMonth;
      }

      if (!session.isAdmin && targetMonth !== cycleMonth) {
        return NextResponse.json(
          { error: 'Regular members can only register goals for the current active cycle' },
          { status: 403 }
        );
      }

      if ((year === undefined || year === null) && targetMonth > cycleMonth) {
        targetYearNum = cycleYear - 1;
      }
    }

    const targetYearRecord = await getOrCreateYearByLabel(prisma, targetYearNum);
    const actorId = (await resolveAuditActorId(prisma, verifiedSessionMemberId, targetMember.id)) || targetMember.id;

    // Batch rollover creation (strictly validated before DB transaction)
    if (batchGoals !== undefined) {
      if (!Array.isArray(batchGoals) || batchGoals.length === 0) {
        return NextResponse.json({ error: 'goals must be a non-empty array' }, { status: 400 });
      }
      if (type !== 'MONTHLY') {
        return NextResponse.json({ error: 'Batch goal creation is only supported for MONTHLY goals' }, { status: 400 });
      }
      if (batchGoals.length > 25) {
        return NextResponse.json({ error: 'Batch goal creation is capped at 25 goals' }, { status: 400 });
      }

      const validatedItems: Array<{ title: string; target: string | null }> = [];
      for (const rawItem of batchGoals) {
        if (typeof rawItem !== 'object' || rawItem === null || Array.isArray(rawItem)) {
          return NextResponse.json({ error: 'Each batch goal must be a JSON object' }, { status: 400 });
        }
        const item = rawItem as Record<string, unknown>;
        if (typeof item.title !== 'string' || item.title.trim().length === 0 || item.title.trim().length > 200) {
          return NextResponse.json({ error: 'Each batch goal title must be 1 to 200 characters' }, { status: 400 });
        }
        if (item.target !== undefined && item.target !== null && typeof item.target !== 'string') {
          return NextResponse.json({ error: 'Batch goal target must be a string' }, { status: 400 });
        }
        const cleanTarget =
          typeof item.target === 'string' && item.target.trim().length > 0
            ? item.target.trim().slice(0, 500)
            : null;
        validatedItems.push({ title: item.title.trim(), target: cleanTarget });
      }

      const createdGoals = await prisma.$transaction(async (tx) => {
        if (!session.isAdmin && targetMonth !== null) {
          const snap = await tx.monthlySnapshot.findUnique({
            where: {
              memberId_yearId_month: {
                memberId: targetMember.id,
                yearId: targetYearRecord.id,
                month: targetMonth,
              },
            },
            select: { isLocked: true },
          });
          if (snap?.isLocked) {
            throw new Error('CYCLE_LOCKED');
          }
        }

        const results = [];
        for (const item of validatedItems) {
          const newGoal = await tx.goal.create({
            data: {
              memberId: targetMember.id,
              yearId: targetYearRecord.id,
              type: 'MONTHLY',
              month: targetMonth,
              title: item.title,
              target: item.target,
              deadline: null,
              currentProgress: 0,
            },
          });
          results.push(newGoal);

          await writeAuditLog(
            {
              actorId,
              targetMemberId: targetMember.id,
              entity: 'goal',
              entityId: newGoal.id,
              action: 'create',
              newValue: { title: newGoal.title, type: newGoal.type, month: newGoal.month, cloned: true },
            },
            tx
          );
        }
        return results;
      });

      return NextResponse.json({ success: true, goals: createdGoals, count: createdGoals.length });
    }

    // Single goal creation
    if (!title || typeof title !== 'string' || title.trim().length === 0 || title.trim().length > 200) {
      return NextResponse.json({ error: 'Title must be between 1 and 200 characters' }, { status: 400 });
    }

    if (target !== undefined && target !== null && typeof target !== 'string') {
      return NextResponse.json({ error: 'Target must be a string' }, { status: 400 });
    }
    const cleanTarget =
      typeof target === 'string' && target.trim().length > 0 ? target.trim().slice(0, 500) : null;

    if (deadline !== undefined && deadline !== null && typeof deadline !== 'string') {
      return NextResponse.json({ error: 'Deadline must be a string' }, { status: 400 });
    }
    const cleanDeadline =
      typeof deadline === 'string' && deadline.trim().length > 0 ? deadline.trim().slice(0, 40) : null;

    const goal = await prisma.$transaction(async (tx) => {
      if (type === 'MONTHLY' && !session.isAdmin && targetMonth !== null) {
        const snap = await tx.monthlySnapshot.findUnique({
          where: {
            memberId_yearId_month: {
              memberId: targetMember.id,
              yearId: targetYearRecord.id,
              month: targetMonth,
            },
          },
          select: { isLocked: true },
        });
        if (snap?.isLocked) {
          throw new Error('CYCLE_LOCKED');
        }
      }

      const g = await tx.goal.create({
        data: {
          memberId: targetMember.id,
          yearId: targetYearRecord.id,
          type,
          month: type === 'YEARLY' ? null : targetMonth,
          title: title.trim(),
          target: cleanTarget,
          deadline: cleanDeadline,
          currentProgress: 0,
        },
      });

      await writeAuditLog(
        {
          actorId,
          targetMemberId: targetMember.id,
          entity: 'goal',
          entityId: g.id,
          action: 'create',
          newValue: { title: g.title, type: g.type, month: g.month },
        },
        tx
      );

      return g;
    });

    return NextResponse.json({ success: true, goal });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'CYCLE_LOCKED') {
      return NextResponse.json(
        { error: 'This cycle has been formally locked and can only be modified by an admin' },
        { status: 403 }
      );
    }
    console.error('Create goal error:', error);
    return NextResponse.json({ error: 'Failed to create goal' }, { status: 500 });
  }
}
