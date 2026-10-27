import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getCurrentIST, isBeforeCutoff, getCycleInfo } from '@/lib/constants';
import { writeAuditLog } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const memberId = searchParams.get('memberId');
    const month = searchParams.get('month');

    const activeYear = await prisma.year.findFirst({
      where: { isActive: true },
    });

    const goals = await prisma.goal.findMany({
      where: {
        yearId: activeYear?.id,
        memberId: memberId || undefined,
        month: month ? parseInt(month, 10) : undefined,
        archivedAt: null,
      },
      include: {
        member: true,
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

    const body = await request.json().catch(() => ({}));
    const { goals: batchGoals, memberId, title, target, type = 'MONTHLY', month, deadline } = body;

    if (!memberId || typeof memberId !== 'string') {
      return NextResponse.json({ error: 'Valid memberId is required' }, { status: 400 });
    }

    // Check ownership if selfEditOnly is enabled
    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const actorId = session.memberId || memberId;

    if (settings?.selfEditOnly && session.memberId !== memberId && !session.isAdmin) {
      return NextResponse.json({ error: 'Forbidden: You can only create goals for yourself' }, { status: 403 });
    }

    const cutoffDay = settings?.cutoffDay || 15;
    const { day, isRegistrationDay, cycleMonth } = getCycleInfo(cutoffDay);
    let targetMonth: number | null = month ? Number(month) : cycleMonth;

    if (type === 'MONTHLY') {
      if (!isRegistrationDay && !session.isAdmin) {
        return NextResponse.json({
          error: `Monthly goal registration is only open on Day ${cutoffDay} of each month (Today is Day ${day}). Only an admin can register goals outside this 1-day window.`,
        }, { status: 403 });
      }
    } else {
      targetMonth = null;
    }

    const activeYear = await prisma.year.findFirst({
      where: { isActive: true },
    });

    if (!activeYear) {
      return NextResponse.json({ error: 'No active year found' }, { status: 500 });
    }

    // Batch rollover creation
    if (Array.isArray(batchGoals) && batchGoals.length > 0) {
      const createdGoals = await prisma.$transaction(async (tx) => {
        const results = [];
        for (const item of batchGoals) {
          const itemTitle = (item.title || '').trim();
          if (!itemTitle) continue;

          const newGoal = await tx.goal.create({
            data: {
              memberId,
              yearId: activeYear.id,
              type: 'MONTHLY',
              month: targetMonth,
              title: itemTitle.slice(0, 200),
              target: item.target ? String(item.target).trim() : null,
              deadline: null,
              currentProgress: 0,
            },
          });
          results.push(newGoal);

          await writeAuditLog(
            {
              actorId,
              targetMemberId: memberId,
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

    if (type !== 'MONTHLY' && type !== 'YEARLY') {
      return NextResponse.json({ error: 'Goal type must be MONTHLY or YEARLY' }, { status: 400 });
    }

    const goal = await prisma.$transaction(async (tx) => {
      const g = await tx.goal.create({
        data: {
          memberId,
          yearId: activeYear.id,
          type: type || 'MONTHLY',
          month: type === 'YEARLY' ? null : targetMonth,
          title: title.trim(),
          target: target ? target.trim() : null,
          deadline: deadline || null,
          currentProgress: 0,
        },
      });

      await writeAuditLog(
        {
          actorId,
          targetMemberId: memberId,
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
  } catch (error) {
    console.error('Create goal error:', error);
    return NextResponse.json({ error: 'Failed to create goal' }, { status: 500 });
  }
}
