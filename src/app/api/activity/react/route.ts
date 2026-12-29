import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { writeAuditLog } from '@/lib/audit';
import { parseJsonObject } from '@/lib/http';
import { checkRateLimit, recordFailedAttempt } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.isLoggedIn || !session.memberId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    // Rate limit: max 30 reactions per minute per member (1-minute lockout window)
    const rateKey = `react:${session.memberId}`;
    const reactLimit = checkRateLimit(rateKey, 30, 60 * 1000, 60 * 1000);
    if (!reactLimit.allowed) {
      return NextResponse.json({ error: 'Reaction rate limit exceeded. Please wait a moment.' }, { status: 429 });
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { logId, emoji } = parsed.data;

    const allowedEmojis = ['🔥', '👏', '🚀', '❤️'];
    if (
      typeof logId !== 'string' ||
      logId.trim().length === 0 ||
      typeof emoji !== 'string' ||
      !allowedEmojis.includes(emoji)
    ) {
      return NextResponse.json({ error: 'Valid logId and emoji required' }, { status: 400 });
    }

    recordFailedAttempt(rateKey, 30, 60 * 1000, 60 * 1000);

    const cleanLogId = logId.trim();
    const memberId = session.memberId;

    const result = await prisma.$transaction(async (tx) => {
      const actor = await tx.member.findUnique({
        where: { id: memberId },
        select: { id: true },
      });
      if (!actor) {
        return { staleActor: true as const, notFound: false as const };
      }

      // Verify logId exists and is not a reaction row
      const targetLog = await tx.auditLog.findUnique({
        where: { id: cleanLogId },
        select: { id: true, entity: true },
      });
      if (!targetLog || targetLog.entity === 'reaction') {
        return { staleActor: false as const, notFound: true as const };
      }

      // Atomic toggle using deleteMany so concurrent toggles cannot throw P2025 or leave duplicates
      const deleted = await tx.auditLog.deleteMany({
        where: {
          actorId: memberId,
          entity: 'reaction',
          entityId: cleanLogId,
          action: 'react',
          newValue: JSON.stringify({ emoji }),
        },
      });

      if (deleted.count > 0) {
        return { staleActor: false as const, notFound: false as const, toggled: 'removed' as const };
      }

      await writeAuditLog(
        {
          actorId: memberId,
          entity: 'reaction',
          entityId: cleanLogId,
          action: 'react',
          newValue: { emoji },
        },
        tx
      );

      return { staleActor: false as const, notFound: false as const, toggled: 'added' as const };
    });

    if (result.staleActor) {
      return NextResponse.json(
        { error: 'Session profile no longer exists. Please select your profile again.' },
        { status: 401 }
      );
    }

    if (result.notFound) {
      return NextResponse.json({ error: 'Target audit log not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      toggled: result.toggled,
      emoji,
    });
  } catch (error) {
    console.error('Reaction API error:', error);
    return NextResponse.json({ error: 'Failed to record reaction' }, { status: 500 });
  }
}
