import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getGraceWindowInfo, getMonthEditPolicy } from '@/lib/constants';
import { findYearByLabel, getOrCreateYearByLabel } from '@/lib/year';
import { parseStrictMonthParam, parseStrictYearParam } from '@/lib/validation';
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

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    const cutoffDay = settings?.cutoffDay || 15;
    const graceDays = settings?.graceDays ?? 3;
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

    let thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS;
    let points: PenaltyPointValues = DEFAULT_PENALTY_POINTS;
    if (settings?.thresholds) {
      try { thresholds = JSON.parse(settings.thresholds); } catch {}
    }
    if (settings?.penaltyPoints) {
      try { points = JSON.parse(settings.penaltyPoints); } catch {}
    }
    const penaltyThreshold = settings?.penaltyThreshold ?? 100;
    const pinsEnabled = settings?.pinsEnabled ?? true;

    const members = await prisma.member.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        goals: {
          where: {
            yearId: { in: relevantYearIds },
            type: 'MONTHLY',
            archivedAt: null,
          },
          include: {
            progressUpdates: {
              orderBy: { createdAt: 'desc' },
              take: 3,
            },
          },
          orderBy: { createdAt: 'asc' },
        },
        snapshots: {
          where: { yearId: { in: relevantYearIds } },
        },
        penaltyLedger: true,
      },
    });

    // Build chronologically descending availableMonths including Dec of previousYear when in January
    const monthKeyMap = new Map<string, { year: number; month: number }>();
    const addAvailable = (yr: number, mo: number) => {
      const k = `${yr}-${mo}`;
      if (!monthKeyMap.has(k)) monthKeyMap.set(k, { year: yr, month: mo });
    };
    addAvailable(cycleYear, cycleMonth);
    addAvailable(graceInfo.previousYear, graceInfo.previousMonth);
    for (const m of members) {
      for (const g of m.goals) {
        const yr = yearNumById.get(g.yearId);
        if (yr !== undefined && g.month !== null) addAvailable(yr, g.month);
      }
      for (const s of m.snapshots) {
        const yr = yearNumById.get(s.yearId);
        if (yr !== undefined) addAvailable(yr, s.month);
      }
    }
    const sortedMonthPairs = Array.from(monthKeyMap.values()).sort(
      (a, b) => b.year * 100 + b.month - (a.year * 100 + a.month)
    );
    const availableMonths: number[] = [];
    for (const pair of sortedMonthPairs) {
      if (!availableMonths.includes(pair.month)) {
        availableMonths.push(pair.month);
      }
    }

    // Team-wide lock check (or self-member lock when logged in as a specific member)
    const selfMemberForLock = session.memberId
      ? members.find((m) => m.id === session.memberId)
      : null;
    const isFormallyLocked = !selectedYearRecord
      ? false
      : selfMemberForLock
      ? selfMemberForLock.snapshots.some(
          (s) => s.yearId === selectedYearRecord.id && s.month === selectedMonth && s.isLocked
        )
      : members.length > 0 &&
        members.every((m) =>
          m.snapshots.some(
            (s) => s.yearId === selectedYearRecord.id && s.month === selectedMonth && s.isLocked
          )
        );

    const cycleState = getMonthEditPolicy({
      targetMonth: selectedMonth,
      targetYear: selectedYearNum,
      cutoffDay,
      graceDays,
      isFormallyLocked,
      isAdmin: Boolean(session.isAdmin),
    });

    const hidePii = pinsEnabled && !session.memberId && !session.isAdmin;

    const memberSummaries = members.map((m) => {
      // Active-cycle stats: honor formally locked active snapshot so settled/locked cycles never drift
      const activeSnap = m.snapshots.find(
        (s) => s.yearId === activeYear.id && s.month === cycleMonth
      );
      const isActiveLocked = Boolean(activeSnap?.isLocked);

      const activeGoals = m.goals.filter(
        (g) => g.yearId === activeYear.id && g.month === cycleMonth
      );
      const activeProgresses = activeGoals.map((g) => g.currentProgress);
      const activeRawPercent = calculateRawMonthlyPercent(activeProgresses);
      const activePercent = calculateMonthlyPercent(activeProgresses);
      const activeHasAnyProgress = activeGoals.some(
        (g) => g.progressUpdates.length > 0 || g.currentProgress > 0
      );
      const isPendingRegistration = isRegistrationDay && activeGoals.length === 0;
      const liveActivePenalty = isPendingRegistration
        ? 0
        : calculatePenalty(activeRawPercent, activeHasAnyProgress, thresholds, points);
      const liveActiveScore = isPendingRegistration
        ? 0
        : calculateScore(activePercent, liveActivePenalty);

      const activePenalty = isActiveLocked ? 0 : liveActivePenalty;
      const activeScore = isActiveLocked && activeSnap ? activeSnap.score : liveActiveScore;

      // When active cycle is formally locked, all ledger entries (including active cycle) are locked
      const pastPenalties = isActiveLocked
        ? m.penaltyLedger.reduce((acc, p) => acc + p.points, 0)
        : m.penaltyLedger
            .filter((p) => !(p.points > 0 && p.month === cycleMonth && p.yearId === activeYear.id))
            .reduce((acc, p) => acc + p.points, 0);
      const lockedPenaltyPoints = Math.max(0, pastPenalties);
      const penaltyPoints = Math.max(0, pastPenalties + activePenalty);

      // Yearly score = sum of active-year snapshots (excluding active cycle) + active month score
      const snapshotScoreTotal = m.snapshots
        .filter((s) => s.yearId === activeYear.id && s.month !== cycleMonth)
        .reduce((acc, s) => acc + s.score, 0);
      const yearlyScore = Math.round(snapshotScoreTotal + activeScore);

      // Selected-month breakdown
      const selectedGoals = selectedYearRecord
        ? m.goals.filter(
            (g) => g.yearId === selectedYearRecord.id && g.month === selectedMonth
          )
        : [];
      const liveGoalProgresses = selectedGoals.map((g) => g.currentProgress);
      const liveRawPercent = calculateRawMonthlyPercent(liveGoalProgresses);
      const livePercent = calculateMonthlyPercent(liveGoalProgresses);
      const liveHasAnyProgress = selectedGoals.some(
        (g) => g.progressUpdates.length > 0 || g.currentProgress > 0
      );
      const selectedPendingReg =
        selectedYearRecord !== null &&
        selectedYearRecord.id === activeYear.id &&
        selectedMonth === cycleMonth &&
        isPendingRegistration;
      const livePenalty = selectedPendingReg
        ? 0
        : calculatePenalty(liveRawPercent, liveHasAnyProgress, thresholds, points);
      const liveScore = selectedPendingReg ? 0 : calculateScore(livePercent, livePenalty);

      const selectedSnap = selectedYearRecord
        ? m.snapshots.find(
            (s) => s.yearId === selectedYearRecord.id && s.month === selectedMonth
          )
        : undefined;
      const useLockedSnapshot = Boolean(selectedSnap?.isLocked);

      const monthlyPercent =
        useLockedSnapshot && selectedSnap ? Math.round(selectedSnap.percent) : livePercent;
      const monthPenalty =
        useLockedSnapshot && selectedSnap ? selectedSnap.penalty : livePenalty;
      const currentMonthScore =
        useLockedSnapshot && selectedSnap ? Math.round(selectedSnap.score) : liveScore;

      const status =
        !useLockedSnapshot && selectedPendingReg
          ? 'safe'
          : getStatusFromPercent(
              useLockedSnapshot && selectedSnap ? selectedSnap.percent : liveRawPercent,
              useLockedSnapshot ? monthlyPercent > 0 : liveHasAnyProgress,
              thresholds
            );

      const isCompleteForPrize =
        useLockedSnapshot && selectedSnap
          ? selectedSnap.percent === 100
          : isAllGoalsComplete(liveGoalProgresses);

      return {
        id: m.id,
        name: m.name,
        email: hidePii ? null : m.email,
        phone: hidePii ? null : m.phone,
        dob: hidePii ? null : m.dob,
        avatarColor: m.avatarColor,
        isAdmin: m.isAdmin,
        monthlyPercent,
        penaltyPoints,
        yearlyScore,
        currentMonthScore,
        liveGoalPercent: livePercent,
        monthPenalty,
        activePenalty,
        lockedPenaltyPoints,
        activeGoalCount: activeGoals.length,
        snapshotPercent: selectedSnap ? Math.round(selectedSnap.percent) : null,
        isSnapshotLocked: Boolean(selectedSnap?.isLocked),
        goalCount: selectedGoals.length,
        status,
        goals: selectedGoals,
        isCompleteForPrize,
      };
    });

    const sorted = [...memberSummaries].sort((a, b) => {
      if (b.yearlyScore !== a.yearlyScore) {
        return b.yearlyScore - a.yearlyScore;
      }
      return a.penaltyPoints - b.penaltyPoints;
    });

    const rewardProgress = memberSummaries.filter((m) => m.isCompleteForPrize).length;
    const cleanSummaries = memberSummaries;
    const cleanTopScorer = sorted.length > 0 ? sorted[0] : null;

    const selfMemberRecord = session.memberId
      ? members.find((m) => m.id === session.memberId)
      : null;
    const activeCycleGoalTitles = selfMemberRecord
      ? selfMemberRecord.goals
          .filter((g) => g.yearId === activeYear.id && g.month === cycleMonth)
          .map((g) => g.title.trim().toLowerCase())
      : [];

    return NextResponse.json({
      members: cleanSummaries,
      topScorer: cleanTopScorer,
      rewardProgress,
      totalMembers: cleanSummaries.length,
      currentMonth: cycleMonth,
      selectedMonth,
      selectedYear: selectedYearNum,
      previousMonth: graceInfo.previousMonth,
      currentYear: cycleYear,
      cutoffDay,
      graceDays,
      availableMonths,
      cycleState,
      activeCycleGoalTitles,
      thresholds,
      penaltyPoints: points,
      penaltyThreshold,
      pinsEnabled,
    });
  } catch (error) {
    console.error('Fetch members error:', error);
    return NextResponse.json({ error: 'Failed to retrieve members' }, { status: 500 });
  }
}
