import { NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { parseJsonObject } from '@/lib/http';
import { checkRateLimit, recordFailedAttempt } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session || !session.isLoggedIn || !session.memberId) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    // Rate limit: max 10 cheers per minute per member (1-minute lockout window)
    const rateKey = `cheer:${session.memberId}`;
    const cheerLimit = checkRateLimit(rateKey, 10, 60 * 1000, 60 * 1000);
    if (!cheerLimit.allowed) {
      return NextResponse.json({ error: 'Too many cheers sent. Please wait a moment.' }, { status: 429 });
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { targetMemberId, message } = parsed.data;

    if (!targetMemberId || typeof targetMemberId !== 'string' || targetMemberId.trim().length === 0) {
      return NextResponse.json({ error: 'Target member ID is required' }, { status: 400 });
    }

    if (message !== undefined && message !== null && typeof message !== 'string') {
      return NextResponse.json({ error: 'Message must be a string' }, { status: 400 });
    }

    const cleanTargetId = targetMemberId.trim();
    if (cleanTargetId === session.memberId) {
      return NextResponse.json({ error: 'Cannot cheer yourself' }, { status: 400 });
    }

    recordFailedAttempt(rateKey, 10, 60 * 1000, 60 * 1000);

    const [actor, target] = await Promise.all([
      prisma.member.findUnique({
        where: { id: session.memberId },
        select: { id: true },
      }),
      prisma.member.findUnique({
        where: { id: cleanTargetId },
        select: { id: true, name: true },
      }),
    ]);

    if (!actor) {
      return NextResponse.json(
        { error: 'Session profile no longer exists. Please select your profile again.' },
        { status: 401 }
      );
    }

    if (!target) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    const rawMessage = typeof message === 'string' && message.trim().length > 0
      ? message.trim().slice(0, 100)
      : null;
    const cheerMessage = rawMessage || 'Sent a cheer to push towards the Safe Zone! 💪';

    // Persist directly so DB errors never silently return HTTP 200
    await prisma.auditLog.create({
      data: {
        actorId: actor.id,
        targetMemberId: target.id,
        entity: 'cheer',
        entityId: target.id,
        action: 'create',
        newValue: JSON.stringify({ message: cheerMessage }),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Cheered ${target.name}!`,
    });
  } catch (error) {
    console.error('Cheer API error:', error);
    return NextResponse.json({ error: 'Failed to send cheer' }, { status: 500 });
  }
}
