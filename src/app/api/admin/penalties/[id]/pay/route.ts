import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';
import { parseJsonObject } from '@/lib/http';
import { getCycleInfo } from '@/lib/constants';
import { getOrCreateYearByLabel } from '@/lib/year';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session.isAdmin) {
      return NextResponse.json({ error: 'Admin authorization required' }, { status: 403 });
    }

    const { id } = await params;
    const parsed = await parseJsonObject(request, { allowEmpty: true });
    if (!parsed.ok) return parsed.response;

    const rawNote = parsed.data.note;
    if (rawNote !== undefined && rawNote !== null && typeof rawNote !== 'string') {
      return NextResponse.json({ error: 'Note must be a string' }, { status: 400 });
    }
    const cleanNote =
      typeof rawNote === 'string' && rawNote.trim().length > 0
        ? rawNote.trim().slice(0, 500)
        : 'Party completed and verified by admin';

    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
      const penaltyEvent = await tx.penaltyEvent.findUnique({
        where: { id },
      });

      if (!penaltyEvent) {
        throw new Error('Penalty event not found');
      }

      if (penaltyEvent.paidAt) {
        throw new Error('Penalty has already been marked as paid');
      }

      // 1. Atomically claim unpaid event so concurrent /pay clicks cannot double-credit
      const claimed = await tx.penaltyEvent.updateMany({
        where: { id, paidAt: null },
        data: {
          paidAt: now,
          note: cleanNote,
        },
      });

      if (claimed.count === 0) {
        throw new Error('Penalty has already been marked as paid');
      }

      const updatedEvent = await tx.penaltyEvent.findUnique({ where: { id } });

      // 2. Insert an offsetting negative entry using IST cycle month/year, capped at penaltyThreshold to preserve overflow
      const settings = await tx.teamSettings.findUnique({ where: { id: 'singleton' } });
      const cutoffDay = settings?.cutoffDay || 15;
      const penaltyThreshold = settings?.penaltyThreshold ?? 100;
      const cycleInfo = getCycleInfo(cutoffDay);
      const cycleYearRecord = await getOrCreateYearByLabel(tx, cycleInfo.cycleYear);

      const runningPoints = await tx.penaltyLedgerEntry.findMany({
        where: { memberId: penaltyEvent.memberId },
      });
      const totalPoints = runningPoints.reduce((acc, p) => acc + p.points, 0);
      const resetPoints = totalPoints > 0 ? Math.min(totalPoints, penaltyThreshold) : 0;

      if (resetPoints > 0) {
        await tx.penaltyLedgerEntry.create({
          data: {
            memberId: penaltyEvent.memberId,
            points: -resetPoints,
            reason: `Penalty settlement (-${resetPoints} pts) following paid party event #${id.slice(-6)}`,
            month: cycleInfo.cycleMonth,
            yearId: cycleYearRecord.id,
          },
        });
      }

      // 3. If remaining overflow balance still meets penaltyThreshold, queue the next unpaid party event
      const remainingPoints = totalPoints - resetPoints;
      if (remainingPoints >= penaltyThreshold) {
        const anotherUnpaid = await tx.penaltyEvent.findFirst({
          where: { memberId: penaltyEvent.memberId, paidAt: null },
        });
        if (!anotherUnpaid) {
          await tx.penaltyEvent.create({
            data: {
              memberId: penaltyEvent.memberId,
              type: 'party',
              note: `Carry-over overflow balance (${remainingPoints} penalty points) triggered another party penalty.`,
            },
          });
        }
      }

      // 4. Always write audit log with resolved admin actor
      const actorId = await resolveAuditActorId(tx, session.memberId, penaltyEvent.memberId);
      if (actorId) {
        await writeAuditLog(
          {
            actorId,
            targetMemberId: penaltyEvent.memberId,
            entity: 'penalty_event',
            entityId: id,
            action: 'update',
            oldValue: { paidAt: null },
            newValue: { paidAt: now, resetPoints },
          },
          tx
        );
      }

      return { updatedEvent, resetPoints };
    });

    return NextResponse.json({
      success: true,
      event: result.updatedEvent,
      message: `Penalty event marked as paid. Deducted ${result.resetPoints} penalty points.`,
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'Penalty event not found') {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'Penalty has already been marked as paid') {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error('Pay penalty error:', error);
    return NextResponse.json({ error: 'Failed to mark penalty as paid' }, { status: 500 });
  }
}
