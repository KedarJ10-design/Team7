import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getGraceWindowInfo, getMonthEditPolicy } from '@/lib/constants';
import { findYearByLabel, getOrCreateYearByLabel } from '@/lib/year';
import { parseJsonObject } from '@/lib/http';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';
import {
  calculateRawMonthlyPercent,
  calculateMonthlyPercent,
  calculatePenalty,
  calculateScore,
  getStatusFromPercent,
  isAllGoalsComplete,
  DEFAULT_THRESHOLDS,
  DEFAULT_PENALTY_POINTS,
} from '@/lib/scoring';
import { PenaltyThresholds, PenaltyPointValues } from '@/types';
import { isValidEmail, isValidDateString, parseStrictMonthParam, parseStrictYearParam } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id } = await params;

    // Verify member exists before touching or resolving Year rows (prevents 404 Year pollution)
    const memberExists = await prisma.member.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!memberExists) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    const cutoffDay = settings?.cutoffDay || 15;
    const graceDays = settings?.graceDays ?? 3;
    const penaltyThreshold = settings?.penaltyThreshold ?? 100;
    const pinsEnabled = settings?.pinsEnabled ?? true;
    const graceInfo = getGraceWindowInfo(cutoffDay, graceDays);
    const { cycleMonth, cycleYear, isRegistrationDay } = graceInfo.cycleInfo;

    const { searchParams } = new URL(request.url);
    const monthCheck = parseStrictMonthParam(searchParams.get('month'));
    if (!monthCheck.valid) {
      return NextResponse.json({ error: 'Month must be an integer between 1 and 12' }, { status: 400 });
    }
    const selectedMonth = monthCheck.month ?? cycleMonth;

    const yearCheck = parseStrictYearParam(searchParams.get('year'));
    if (!yearCheck.valid) {
      return NextResponse.json({ error: 'Year must be a valid integer between 2020 and 2100' }, { status: 400 });
    }
    let selectedYearNum = cycleYear;
    if (yearCheck.year !== undefined) {
      selectedYearNum = yearCheck.year;
    } else if (selectedMonth > cycleMonth) {
      selectedYearNum = cycleYear - 1;
    }

    const activeYear = await getOrCreateYearByLabel(prisma, cycleYear);
    const prevYear =
      graceInfo.previousYear === cycleYear
        ? activeYear
        : await getOrCreateYearByLabel(prisma, graceInfo.previousYear);
    const selectedYearRecord =
      selectedYearNum === cycleYear
        ? activeYear
        : selectedYearNum === graceInfo.previousYear
        ? prevYear
        : await findYearByLabel(prisma, selectedYearNum);

    const relevantYearIds = Array.from(
      new Set([activeYear.id, prevYear.id, ...(selectedYearRecord ? [selectedYearRecord.id] : [])])
    );
    const yearNumById = new Map<string, number>([
      [activeYear.id, cycleYear],
      [prevYear.id, graceInfo.previousYear],
      ...(selectedYearRecord ? [[selectedYearRecord.id, selectedYearNum] as [string, number]] : []),
    ]);

    const member = await prisma.member.findUnique({
      where: { id },
      include: {
        goals: {
          where: {
            yearId: { in: relevantYearIds },
            archivedAt: null,
          },
          include: {
            progressUpdates: {
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        snapshots: {
          where: { yearId: { in: relevantYearIds } },
          orderBy: { month: 'asc' },
        },
        penaltyLedger: {
          orderBy: { createdAt: 'desc' },
        },
        penaltyEvents: {
          orderBy: { triggeredAt: 'desc' },
        },
      },
    });

    if (!member) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    const yearlyGoal = member.goals.find(
      (g) => g.type === 'YEARLY' && g.yearId === activeYear.id
    ) || member.goals.find((g) => g.type === 'YEARLY');
    const activeCycleGoals = member.goals.filter(
      (g) => g.type === 'MONTHLY' && g.yearId === activeYear.id && g.month === cycleMonth
    );
    const monthlyGoals = selectedYearRecord
      ? member.goals.filter(
          (g) => g.type === 'MONTHLY' && g.yearId === selectedYearRecord.id && g.month === selectedMonth
        )
      : [];
    const activeCycleGoalTitles = activeCycleGoals.map((g) => g.title.trim().toLowerCase());

    // Chronologically descending availableMonths including Dec of prevYear in January
    const monthKeyMap = new Map<string, { year: number; month: number }>();
    const addAvailable = (yr: number, mo: number) => {
      const k = `${yr}-${mo}`;
      if (!monthKeyMap.has(k)) monthKeyMap.set(k, { year: yr, month: mo });
    };
    addAvailable(cycleYear, cycleMonth);
    addAvailable(graceInfo.previousYear, graceInfo.previousMonth);
    for (const g of member.goals) {
      const yr = yearNumById.get(g.yearId);
      if (g.type === 'MONTHLY' && yr !== undefined && g.month !== null) {
        addAvailable(yr, g.month);
      }
    }
    for (const s of member.snapshots) {
      const yr = yearNumById.get(s.yearId);
      if (yr !== undefined) addAvailable(yr, s.month);
    }
    const sortedPairs = Array.from(monthKeyMap.values()).sort(
      (a, b) => b.year * 100 + b.month - (a.year * 100 + a.month)
    );
    const availableMonths: number[] = [];
    for (const p of sortedPairs) {
      if (!availableMonths.includes(p.month)) availableMonths.push(p.month);
    }

    let thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS;
    let points: PenaltyPointValues = DEFAULT_PENALTY_POINTS;
    if (settings?.thresholds) {
      try { thresholds = JSON.parse(settings.thresholds); } catch {}
    }
    if (settings?.penaltyPoints) {
      try { points = JSON.parse(settings.penaltyPoints); } catch {}
    }

    const activeSnap = member.snapshots.find(
      (s) => s.yearId === activeYear.id && s.month === cycleMonth
    );
    const isActiveLocked = Boolean(activeSnap?.isLocked);

    const activeProgresses = activeCycleGoals.map((g) => g.currentProgress);
    const activeRawAvg = calculateRawMonthlyPercent(activeProgresses);
    const liveActiveMonthAvg = calculateMonthlyPercent(activeProgresses);
    const activeHasAnyProgress = activeCycleGoals.some(
      (g) => (g.progressUpdates && g.progressUpdates.length > 0) || g.currentProgress > 0
    );
    const isPendingRegistration = isRegistrationDay && activeCycleGoals.length === 0;
    const liveActivePenalty = isPendingRegistration
      ? 0
      : calculatePenalty(activeRawAvg, activeHasAnyProgress, thresholds, points);
    const liveActiveMonthScore = isPendingRegistration
      ? 0
      : calculateScore(liveActiveMonthAvg, liveActivePenalty);

    const activeMonthAvg =
      isActiveLocked && activeSnap ? Math.round(activeSnap.percent) : liveActiveMonthAvg;
    const activePenalty = isActiveLocked ? 0 : liveActivePenalty;
    const activeMonthScore =
      isActiveLocked && activeSnap ? activeSnap.score : liveActiveMonthScore;
    const activeStatus =
      !isActiveLocked && isPendingRegistration
        ? 'safe'
        : getStatusFromPercent(
            isActiveLocked && activeSnap ? activeSnap.percent : activeRawAvg,
            isActiveLocked ? activeMonthAvg > 0 : activeHasAnyProgress,
            thresholds
          );
    const isAllActiveComplete =
      isActiveLocked && activeSnap
        ? activeSnap.percent === 100
        : isAllGoalsComplete(activeProgresses);

    // When active cycle is formally locked, all ledger entries (including active cycle) are locked
    const pastPenaltyPoints = isActiveLocked
      ? member.penaltyLedger.reduce((acc, p) => acc + p.points, 0)
      : member.penaltyLedger
          .filter((p) => !(p.points > 0 && p.month === cycleMonth && p.yearId === activeYear.id))
          .reduce((acc, p) => acc + p.points, 0);
    const lockedPenaltyPoints = Math.max(0, pastPenaltyPoints);
    const totalPenaltyPoints = Math.max(0, pastPenaltyPoints + activePenalty);

    const activeYearSnapshots = member.snapshots.filter((s) => s.yearId === activeYear.id);
    const snapshotTotal = activeYearSnapshots
      .filter((s) => s.month !== cycleMonth)
      .reduce((sum, s) => sum + s.score, 0);
    const calculatedYearlyScore = Math.round(snapshotTotal + activeMonthScore);

    const selectedSnapshot = selectedYearRecord
      ? member.snapshots.find(
          (s) => s.yearId === selectedYearRecord.id && s.month === selectedMonth
        ) || null
      : null;
    const cycleState = getMonthEditPolicy({
      targetMonth: selectedMonth,
      targetYear: selectedYearNum,
      cutoffDay,
      graceDays,
      isFormallyLocked: Boolean(selectedSnapshot?.isLocked),
      isAdmin: Boolean(session.isAdmin),
    });

    // REDACT sensitive PIN hash (and pre-PIN PII when pinsEnabled and unbound)
    const hidePii = pinsEnabled && !session.memberId && !session.isAdmin;
    const { pinHash: _pinHash, ...safeMemberBase } = member;
    void _pinHash;
    const safeMember = hidePii
      ? { ...safeMemberBase, email: null, phone: null, dob: null }
      : safeMemberBase;

    return NextResponse.json({
      member: safeMember,
      yearlyGoal,
      monthlyGoals,
      snapshots: activeYearSnapshots,
      penaltyLedger: member.penaltyLedger,
      penaltyEvents: member.penaltyEvents,
      totalPenaltyPoints,
      lockedPenaltyPoints,
      activePenalty,
      activeStatus,
      isAllActiveComplete,
      activeGoalCount: activeCycleGoals.length,
      calculatedYearlyScore,
      activeMonthAvg,
      selectedMonth,
      selectedYear: selectedYearNum,
      currentMonth: cycleMonth,
      previousMonth: graceInfo.previousMonth,
      cutoffDay,
      graceDays,
      thresholds,
      penaltyPoints: points,
      penaltyThreshold,
      availableMonths,
      cycleState,
      selectedSnapshot,
      activeCycleGoalTitles,
    });
  } catch (error) {
    console.error('Fetch member error:', error);
    return NextResponse.json({ error: 'Failed to retrieve member' }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { name, email, phone, dob } = parsed.data;

    const existing = await prisma.member.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    // Permission check: member can only edit own profile unless admin
    if (session.memberId !== id && !session.isAdmin) {
      return NextResponse.json({ error: 'Forbidden: You can only edit your own profile' }, { status: 403 });
    }

    // Strict input type & format validation (check typeof BEFORE .trim())
    let validName = existing.name;
    if (name !== undefined) {
      if (typeof name !== 'string' || name.trim().length === 0 || name.trim().length > 50) {
        return NextResponse.json({ error: 'Name must be between 1 and 50 characters' }, { status: 400 });
      }
      validName = name.trim();
    }

    let validEmail = existing.email;
    if (email !== undefined) {
      if (email === null || email === '') {
        validEmail = null;
      } else if (typeof email !== 'string') {
        return NextResponse.json({ error: 'Email must be a string' }, { status: 400 });
      } else if (email.trim() === '') {
        validEmail = null;
      } else if (!isValidEmail(email.trim())) {
        return NextResponse.json({ error: 'Invalid email address format' }, { status: 400 });
      } else {
        validEmail = email.trim();
      }
    }

    let validPhone = existing.phone;
    if (phone !== undefined) {
      if (phone === null || phone === '') {
        validPhone = null;
      } else if (typeof phone !== 'string') {
        return NextResponse.json({ error: 'Phone number must be a string' }, { status: 400 });
      } else if (phone.trim() === '') {
        validPhone = null;
      } else if (phone.trim().length > 20) {
        return NextResponse.json({ error: 'Phone number cannot exceed 20 characters' }, { status: 400 });
      } else {
        validPhone = phone.trim();
      }
    }

    let validDob = existing.dob;
    if (dob !== undefined) {
      if (dob === null || dob === '') {
        validDob = null;
      } else if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || !isValidDateString(dob)) {
        return NextResponse.json({ error: 'Date of birth must be a valid calendar date formatted YYYY-MM-DD' }, { status: 400 });
      } else {
        validDob = dob;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const upd = await tx.member.update({
        where: { id },
        data: {
          name: validName,
          email: validEmail,
          phone: validPhone,
          dob: validDob,
        },
      });

      const actorId = (await resolveAuditActorId(tx, session.memberId, id)) || id;
      await writeAuditLog(
        {
          actorId,
          targetMemberId: id,
          entity: 'member',
          entityId: id,
          action: 'update',
          oldValue: { name: existing.name },
          newValue: { name: upd.name },
        },
        tx
      );

      return upd;
    });

    const { pinHash: _pinHash, ...safeUpdated } = updated;
    void _pinHash;
    return NextResponse.json({ success: true, member: safeUpdated });
  } catch (error) {
    console.error('Update member error:', error);
    return NextResponse.json({ error: 'Failed to update member' }, { status: 500 });
  }
}
