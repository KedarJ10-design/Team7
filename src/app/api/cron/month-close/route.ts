import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { getGraceWindowInfo } from '@/lib/constants';
import { getOrCreateYearByLabel } from '@/lib/year';
import { parseJsonObject } from '@/lib/http';
import {
  calculateRawMonthlyPercent,
  calculateMonthlyPercent,
  calculatePenalty,
  calculateScore,
  isAllGoalsComplete,
  DEFAULT_THRESHOLDS,
  DEFAULT_PENALTY_POINTS,
} from '@/lib/scoring';
import { PenaltyThresholds, PenaltyPointValues } from '@/types';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';
import { isStrictInt, timingSafeBearerMatch } from '@/lib/validation';

export async function POST(request: Request) {
  try {
    // Check authorization: Bearer CRON_SECRET or Admin session
    const authHeader = request.headers.get('authorization');
    const configuredCronSecret = process.env.CRON_SECRET;
    const isCronAuthorized = timingSafeBearerMatch(authHeader, configuredCronSecret);

    const session = await getSession();
    const isAdminAuthorized = Boolean(session.isAdmin);

    if (!isCronAuthorized && !isAdminAuthorized) {
      return NextResponse.json({ error: 'Unauthorized: Admin or Cron authentication required' }, { status: 401 });
    }

    const parsed = await parseJsonObject(request, { allowEmpty: true });
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const settings = await prisma.teamSettings.findUnique({ where: { id: 'singleton' } });
    const cutoffDay = settings?.cutoffDay || 15;
    const graceDays = settings?.graceDays ?? 3;
    const graceInfo = getGraceWindowInfo(cutoffDay, graceDays);
    const { cycleMonth, cycleYear, isEvaluationDay } = graceInfo.cycleInfo;

    // Default to active cycle on evaluation day; otherwise default to previous cycle so post-rollover cron never locks an empty new cycle
    let targetMonth = isEvaluationDay ? cycleMonth : graceInfo.previousMonth;
    let targetYear = isEvaluationDay ? cycleYear : graceInfo.previousYear;

    if (body.month !== undefined && body.month !== null) {
      if (!isStrictInt(body.month, 1, 12)) {
        return NextResponse.json({ error: 'Month must be an integer between 1 and 12' }, { status: 400 });
      }
      targetMonth = body.month;
      targetYear = targetMonth > cycleMonth ? cycleYear - 1 : cycleYear;
    }

    if (body.year !== undefined && body.year !== null) {
      if (!isStrictInt(body.year, 2020, 2100)) {
        return NextResponse.json({ error: 'Year must be a valid integer between 2020 and 2100' }, { status: 400 });
      }
      targetYear = body.year;
    }

    if (targetYear > cycleYear || (targetYear === cycleYear && targetMonth > cycleMonth)) {
      return NextResponse.json(
        { error: `Cannot close future cycle (${targetYear}-${String(targetMonth).padStart(2, '0')})` },
        { status: 400 }
      );
    }

    let thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS;
    let points: PenaltyPointValues = DEFAULT_PENALTY_POINTS;
    if (settings?.thresholds) {
      try { thresholds = JSON.parse(settings.thresholds); } catch {}
    }
    if (settings?.penaltyPoints) {
      try { points = JSON.parse(settings.penaltyPoints); } catch {}
    }
    const penaltyThreshold = settings?.penaltyThreshold ?? 100;

    // Atomic Transaction: Read members/goals and execute snapshots, penalty ledgers, party triggers, and team rewards atomically
    const { snapshotsCreated, penaltyEventsCreated, allAtHundred, reward } = await prisma.$transaction(async (tx) => {
      const targetYearRecord = await getOrCreateYearByLabel(tx, targetYear);

      const members = await tx.member.findMany({
        include: {
          goals: {
            where: {
              yearId: targetYearRecord.id,
              type: 'MONTHLY',
              month: targetMonth,
              archivedAt: null,
            },
            include: {
              progressUpdates: { select: { id: true } },
            },
          },
        },
      });

      const snapCreated = [];
      const penEventsCreated = [];
      let allHundred = members.length > 0;

      for (const member of members) {
        const progresses = member.goals.map((g) => g.currentProgress);
        const rawPercent = calculateRawMonthlyPercent(progresses);
        const monthlyPercent = calculateMonthlyPercent(progresses);
        const hasAnyProgress = member.goals.some(
          (g) => g.progressUpdates.length > 0 || g.currentProgress > 0
        );
        const penalty = calculatePenalty(rawPercent, hasAnyProgress, thresholds, points);
        const score = calculateScore(monthlyPercent, penalty);

        if (!isAllGoalsComplete(progresses)) {
          allHundred = false;
        }

        // 1. Write formally locked snapshot using exact rawPercent for status & TeamReward parity
        const snapshot = await tx.monthlySnapshot.upsert({
          where: {
            memberId_yearId_month: {
              memberId: member.id,
              yearId: targetYearRecord.id,
              month: targetMonth,
            },
          },
          update: {
            percent: rawPercent,
            penalty,
            score,
            isLocked: true,
            closedAt: new Date(),
          },
          create: {
            memberId: member.id,
            yearId: targetYearRecord.id,
            month: targetMonth,
            percent: rawPercent,
            penalty,
            score,
            isLocked: true,
            closedAt: new Date(),
          },
        });
        snapCreated.push(snapshot);

        // 2. Replace positive penalty ledger rows for this (member, year, month), preserving negative settlement credits
        await tx.penaltyLedgerEntry.deleteMany({
          where: {
            memberId: member.id,
            yearId: targetYearRecord.id,
            month: targetMonth,
            points: { gt: 0 },
          },
        });

        if (penalty > 0) {
          await tx.penaltyLedgerEntry.create({
            data: {
              memberId: member.id,
              points: penalty,
              reason: `Month ${targetMonth} close: ${monthlyPercent}% avg → ${penalty} penalty points`,
              month: targetMonth,
              yearId: targetYearRecord.id,
            },
          });
        }

        // 3. Evaluate 100-point penalty trigger (and clear dangling unpaid event if total drops below threshold)
        const updatedLedger = await tx.penaltyLedgerEntry.findMany({
          where: { memberId: member.id },
          select: { points: true },
        });
        const totalPoints = updatedLedger.reduce((acc, p) => acc + p.points, 0);

        if (totalPoints >= penaltyThreshold) {
          const existingUnpaid = await tx.penaltyEvent.findFirst({
            where: {
              memberId: member.id,
              paidAt: null,
            },
          });

          if (!existingUnpaid) {
            const newEvent = await tx.penaltyEvent.create({
              data: {
                memberId: member.id,
                type: 'party',
                note: `Reached ${totalPoints} penalty points! Party penalty triggered for the team.`,
              },
            });
            penEventsCreated.push(newEvent);
          }
        } else {
          await tx.penaltyEvent.deleteMany({
            where: {
              memberId: member.id,
              paidAt: null,
            },
          });
        }
      }

      // 4. Team reward evaluation: only when all members have 1+ goals and every goal is at 100%
      const rew = await tx.teamReward.upsert({
        where: {
          yearId_month: {
            yearId: targetYearRecord.id,
            month: targetMonth,
          },
        },
        update: {
          unlocked: allHundred,
          note: allHundred ? 'All 7 members hit 100%! Team reward unlocked (bike ride / outing)!' : null,
        },
        create: {
          yearId: targetYearRecord.id,
          month: targetMonth,
          unlocked: allHundred,
          note: allHundred ? 'All 7 members hit 100%! Team reward unlocked (bike ride / outing)!' : null,
        },
      });

      const actorId = await resolveAuditActorId(tx, session.memberId);
      if (actorId) {
        await writeAuditLog(
          {
            actorId,
            entity: 'month_close',
            entityId: `${targetYear}_month_${targetMonth}`,
            action: 'create',
            newValue: {
              month: targetMonth,
              year: targetYear,
              snapshotsCount: snapCreated.length,
              allAtHundred: allHundred,
              penaltyEventsCount: penEventsCreated.length,
            },
          },
          tx
        );
      }

      return {
        snapshotsCreated: snapCreated,
        penaltyEventsCreated: penEventsCreated,
        allAtHundred: allHundred,
        reward: rew,
      };
    });

    return NextResponse.json({
      success: true,
      month: targetMonth,
      year: targetYear,
      snapshotsCreated: snapshotsCreated.length,
      allAtHundred,
      teamRewardUnlocked: reward.unlocked,
      newPenaltyEvents: penaltyEventsCreated.length,
    });
  } catch (error) {
    console.error('Month-close error:', error);
    return NextResponse.json({ error: 'Failed to execute month close' }, { status: 500 });
  }
}
