import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getCycleLabelForMonth, getGraceWindowInfo } from '@/lib/constants';
import { findYearByLabel, getOrCreateYearByLabel } from '@/lib/year';
import { parseStrictMonthParam, parseStrictYearParam } from '@/lib/validation';
import {
  calculateRawMonthlyPercent,
  calculateMonthlyPercent,
  calculatePenalty,
  calculateScore,
  DEFAULT_THRESHOLDS,
  DEFAULT_PENALTY_POINTS,
} from '@/lib/scoring';
import { PenaltyThresholds, PenaltyPointValues } from '@/types';
import { escapeCsv } from '@/lib/csv';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn || !session.isAdmin) {
      return NextResponse.json(
        { error: 'Admin authorization required for full data export' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const monthCheck = parseStrictMonthParam(searchParams.get('month'));
    if (!monthCheck.valid) {
      return NextResponse.json(
        { error: 'Month must be an integer between 1 and 12' },
        { status: 400 }
      );
    }

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const cutoffDay = settings?.cutoffDay || 15;
    const graceDays = settings?.graceDays ?? 3;
    const penaltyThreshold = settings?.penaltyThreshold ?? 100;
    const graceInfo = getGraceWindowInfo(cutoffDay, graceDays);
    const { cycleMonth, cycleYear, isRegistrationDay, settlementDay } = graceInfo.cycleInfo;

    const targetMonth = monthCheck.month ?? cycleMonth;
    const yearCheck = parseStrictYearParam(searchParams.get('year'));
    if (!yearCheck.valid) {
      return NextResponse.json({ error: 'Year must be a valid integer between 2020 and 2100' }, { status: 400 });
    }
    let targetYearNum = cycleYear;
    if (yearCheck.year !== undefined) {
      targetYearNum = yearCheck.year;
    } else if (targetMonth > cycleMonth) {
      targetYearNum = cycleYear - 1;
    }

    const activeYear = await getOrCreateYearByLabel(prisma, cycleYear);
    const targetYearRecord =
      targetYearNum === cycleYear
        ? activeYear
        : await findYearByLabel(prisma, targetYearNum);
    const relevantYearIds = Array.from(
      new Set([activeYear.id, ...(targetYearRecord ? [targetYearRecord.id] : [])])
    );

    let thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS;
    let points: PenaltyPointValues = DEFAULT_PENALTY_POINTS;
    if (settings?.thresholds) {
      try { thresholds = JSON.parse(settings.thresholds); } catch {}
    }
    if (settings?.penaltyPoints) {
      try { points = JSON.parse(settings.penaltyPoints); } catch {}
    }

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
              take: 1,
            },
          },
        },
        snapshots: {
          where: { yearId: { in: relevantYearIds } },
        },
        penaltyLedger: true,
      },
    });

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
        (g) => (g.progressUpdates && g.progressUpdates.length > 0) || g.currentProgress > 0
      );
      const isPendingReg = isRegistrationDay && activeGoals.length === 0;
      const liveActivePenalty = isPendingReg
        ? 0
        : calculatePenalty(activeRawPercent, activeHasAnyProgress, thresholds, points);
      const liveActiveScore = isPendingReg ? 0 : calculateScore(activePercent, liveActivePenalty);

      const activePenalty = isActiveLocked ? 0 : liveActivePenalty;
      const activeScore = isActiveLocked && activeSnap ? activeSnap.score : liveActiveScore;

      const pastPenalties = isActiveLocked
        ? m.penaltyLedger.reduce((acc, p) => acc + p.points, 0)
        : m.penaltyLedger
            .filter((p) => !(p.points > 0 && p.month === cycleMonth && p.yearId === activeYear.id))
            .reduce((acc, p) => acc + p.points, 0);
      const runningPenaltyPoints = Math.max(0, pastPenalties + activePenalty);

      const snapshotScoreTotal = m.snapshots
        .filter((s) => s.yearId === activeYear.id && s.month !== cycleMonth)
        .reduce((acc, s) => acc + s.score, 0);
      const yearlyScore = Math.round(snapshotScoreTotal + activeScore);

      // Exported target-month breakdown (honor locked snapshot if closed)
      const targetGoals = targetYearRecord
        ? m.goals.filter(
            (g) => g.yearId === targetYearRecord.id && g.month === targetMonth
          )
        : [];
      const targetProgresses = targetGoals.map((g) => g.currentProgress);
      const targetRawPercent = calculateRawMonthlyPercent(targetProgresses);
      const targetLivePercent = calculateMonthlyPercent(targetProgresses);
      const targetHasAnyProgress = targetGoals.some(
        (g) => (g.progressUpdates && g.progressUpdates.length > 0) || g.currentProgress > 0
      );
      const targetSnap = targetYearRecord
        ? m.snapshots.find(
            (s) => s.yearId === targetYearRecord.id && s.month === targetMonth
          )
        : undefined;
      const useLockedSnapshot = Boolean(targetSnap?.isLocked);

      const targetPendingReg =
        targetYearRecord !== null &&
        targetYearRecord.id === activeYear.id &&
        targetMonth === cycleMonth &&
        isPendingReg;
      const livePenalty = targetPendingReg
        ? 0
        : calculatePenalty(targetRawPercent, targetHasAnyProgress, thresholds, points);
      const liveScore = targetPendingReg ? 0 : calculateScore(targetLivePercent, livePenalty);

      const monthlyPercent =
        useLockedSnapshot && targetSnap ? Math.round(targetSnap.percent) : targetLivePercent;
      const penalty = useLockedSnapshot && targetSnap ? targetSnap.penalty : livePenalty;
      const currentMonthScore =
        useLockedSnapshot && targetSnap ? Math.round(targetSnap.score) : liveScore;
      const evalPercent = useLockedSnapshot && targetSnap ? targetSnap.percent : targetRawPercent;

      return {
        member: m,
        targetGoals,
        monthlyPercent,
        evalPercent,
        isPendingReg: !useLockedSnapshot && targetPendingReg,
        penalty,
        currentMonthScore,
        runningPenaltyPoints,
        yearlyScore,
      };
    });

    // Sort by yearlyScore descending, then lowest penalties
    const sorted = [...memberSummaries].sort((a, b) => {
      if (b.yearlyScore !== a.yearlyScore) return b.yearlyScore - a.yearlyScore;
      return a.runningPenaltyPoints - b.runningPenaltyPoints;
    });

    const targetCycleLabel = getCycleLabelForMonth(targetMonth, targetYearNum, cutoffDay);

    // Build UTF-8 BOM CSV Output
    const rows: string[] = [];
    const BOM = '\uFEFF';

    // Metadata Header
    rows.push(`${escapeCsv('TEAM 7 SYNDICATE — OFFICIAL DATA & CYCLE EXPORT')}`);
    rows.push(
      `${escapeCsv('Export Generated At')},${escapeCsv(
        new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }) + ' IST'
      )}`
    );
    rows.push(`${escapeCsv('Generated By')},${escapeCsv((session.memberName || 'Admin') + ' (Admin)')}`);
    rows.push(`${escapeCsv('Cycle Label')},${escapeCsv(`${targetCycleLabel} (${targetYearNum})`)}`);
    rows.push(`${escapeCsv('Cycle Month')},${escapeCsv('Month ' + targetMonth)}`);
    rows.push(
      `${escapeCsv('Cutoff Configuration')},${escapeCsv(`Day ${cutoffDay} (Settlement on Day ${settlementDay})`)}`
    );
    rows.push('');

    // Table 1: Member Standings & Performance
    rows.push(`${escapeCsv('=== SECTION 1: MEMBER CYCLE STANDINGS & SCORES ===')}`);
    rows.push(
      [
        escapeCsv('Rank'),
        escapeCsv('Member Name'),
        escapeCsv('Email'),
        escapeCsv('Monthly Progress %'),
        escapeCsv('Cycle Goals'),
        escapeCsv('Cycle Penalty Pts'),
        escapeCsv('Cycle Score'),
        escapeCsv('Cumulative Season Score'),
        escapeCsv('Safe Zone Status'),
      ].join(',')
    );

    sorted.forEach((item, index) => {
      const statusText = item.isPendingReg
        ? 'Registration Pending (0% — Safe)'
        : item.evalPercent >= thresholds.safe
        ? `Safe Zone Secured (>=${thresholds.safe}%)`
        : item.evalPercent >= thresholds.warning
        ? `Needs Push (${thresholds.warning}-${thresholds.safe - 1}%)`
        : item.evalPercent > thresholds.danger
        ? `At Risk (>${thresholds.danger}% to <${thresholds.warning}%)`
        : 'Not Started (0%)';

      rows.push(
        [
          escapeCsv(`#${index + 1}`),
          escapeCsv(item.member.name),
          escapeCsv(item.member.email || 'N/A'),
          escapeCsv(`${item.monthlyPercent}%`),
          escapeCsv(item.targetGoals.length),
          escapeCsv(`${item.penalty} pts`),
          escapeCsv(`${item.currentMonthScore} pts`),
          escapeCsv(`${item.yearlyScore} pts`),
          escapeCsv(statusText),
        ].join(',')
      );
    });

    rows.push('');

    // Table 2: Detailed Goal-by-Goal Breakdown
    rows.push(`${escapeCsv('=== SECTION 2: GRANULAR GOAL-BY-GOAL BREAKDOWN ===')}`);
    rows.push(
      [
        escapeCsv('Member Name'),
        escapeCsv('Goal Title'),
        escapeCsv('Target Description'),
        escapeCsv('Current Progress %'),
        escapeCsv('Status'),
        escapeCsv('Created Date'),
      ].join(',')
    );

    let hasAnyGoals = false;
    memberSummaries.forEach((summary) => {
      if (summary.targetGoals.length > 0) {
        hasAnyGoals = true;
        summary.targetGoals.forEach((g) => {
          const goalStatus =
            g.currentProgress >= 100
              ? 'Complete'
              : g.currentProgress > 0
              ? 'In Progress'
              : 'Not Started';

          rows.push(
            [
              escapeCsv(summary.member.name),
              escapeCsv(g.title),
              escapeCsv(g.target || 'N/A'),
              escapeCsv(`${g.currentProgress}%`),
              escapeCsv(goalStatus),
              escapeCsv(new Date(g.createdAt).toLocaleDateString('en-US', { timeZone: 'Asia/Kolkata' })),
            ].join(',')
          );
        });
      }
    });

    if (!hasAnyGoals) {
      rows.push(`${escapeCsv('No monthly goals registered for this cycle.')}`);
    }

    rows.push('');

    // Table 3: Party Fund Ledger & Debt
    rows.push(`${escapeCsv(`=== SECTION 3: ${penaltyThreshold}-POINT PARTY FUND ACCOUNTABILITY ===`)}`);
    rows.push(
      [
        escapeCsv('Member Name'),
        escapeCsv('Total Accumulated Penalties'),
        escapeCsv(`Points to ${penaltyThreshold}-Pt Party Milestone`),
        escapeCsv('Party Threshold Status'),
      ].join(',')
    );

    memberSummaries.forEach((summary) => {
      const totalPenalties = summary.runningPenaltyPoints;
      const pointsRemaining = Math.max(0, penaltyThreshold - totalPenalties);
      const partyStatus =
        totalPenalties >= penaltyThreshold
          ? `PARTY UNLOCKED (>= ${penaltyThreshold} pts accumulated)`
          : `${pointsRemaining} pts away from party`;

      rows.push(
        [
          escapeCsv(summary.member.name),
          escapeCsv(`${totalPenalties} pts`),
          escapeCsv(`${pointsRemaining} pts`),
          escapeCsv(partyStatus),
        ].join(',')
      );
    });

    const csvContent = BOM + rows.join('\r\n');
    const filename = `Team7_Cycle_Export_Month_${targetMonth}_${targetYearNum}.csv`;

    return new Response(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (err) {
    console.error('CSV Export Error:', err);
    return NextResponse.json({ error: 'Failed to generate CSV export' }, { status: 500 });
  }
}
