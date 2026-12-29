import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { parseJsonObject } from '@/lib/http';
import { checkRateLimit, recordFailedAttempt, resetRateLimit, getBlockedResetTime, getClientIp } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Team authentication required' }, { status: 401 });
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { memberId, pin } = parsed.data;

    if (!memberId || typeof memberId !== 'string' || memberId.trim().length === 0) {
      return NextResponse.json({ error: 'Valid Member ID is required' }, { status: 400 });
    }

    const normalizedMemberId = memberId.trim();
    const ip = getClientIp(request);
    const ipRateLimitKey = `pin:${normalizedMemberId}:${ip}`;
    const memberRateLimitKey = `pin:global:${normalizedMemberId}`;

    // Dual rate limiting: max 5 failed attempts per IP, max 10 failed attempts globally per member
    const ipLimitStatus = checkRateLimit(ipRateLimitKey, 5, 15 * 60 * 1000);
    const memberLimitStatus = checkRateLimit(memberRateLimitKey, 10, 15 * 60 * 1000);

    if (!ipLimitStatus.allowed || !memberLimitStatus.allowed) {
      const resetTime = getBlockedResetTime(ipLimitStatus, memberLimitStatus);
      const waitMinutes = Math.max(1, Math.ceil((resetTime - Date.now()) / 60000));
      return NextResponse.json(
        { error: `Too many failed PIN attempts for this profile. Try again in ${waitMinutes} minute(s).` },
        { status: 429 }
      );
    }

    const member = await prisma.member.findUnique({
      where: { id: normalizedMemberId },
    });

    if (!member) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      return NextResponse.json({ error: 'System settings not initialized' }, { status: 500 });
    }

    // Check PIN if enabled and member has a PIN hash
    if (settings.pinsEnabled && member.pinHash) {
      if (!pin || typeof pin !== 'string') {
        return NextResponse.json({ error: '4-digit PIN is required' }, { status: 400 });
      }

      if (!/^\d{4}$/.test(pin.trim())) {
        return NextResponse.json({ error: 'PIN must consist of exactly 4 digits (0-9)' }, { status: 400 });
      }

      // Reserve attempt synchronously before async bcrypt to close concurrent burst bypass
      const ipFailure = recordFailedAttempt(ipRateLimitKey, 5, 15 * 60 * 1000);
      const memberFailure = recordFailedAttempt(memberRateLimitKey, 10, 15 * 60 * 1000);

      const isMatch = await bcrypt.compare(pin.trim(), member.pinHash);
      if (!isMatch) {
        const remaining = Math.min(ipFailure.remaining, memberFailure.remaining);
        return NextResponse.json(
          { error: `Incorrect 4-digit PIN. ${remaining} attempt(s) remaining.` },
          { status: 401 }
        );
      }
    }

    // Clear failed attempts on success
    resetRateLimit(ipRateLimitKey);
    resetRateLimit(memberRateLimitKey);

    // Save member selection into session; NEVER auto-elevate admin via PIN (must pass /api/auth/admin)
    session.memberId = member.id;
    session.memberName = member.name;
    session.isAdmin = false;
    await session.save();

    return NextResponse.json({
      success: true,
      member: {
        id: member.id,
        name: member.name,
        avatarColor: member.avatarColor,
        isAdmin: member.isAdmin,
      },
    });
  } catch (error) {
    console.error('PIN verification error:', error);
    return NextResponse.json({ error: 'Failed to verify PIN' }, { status: 500 });
  }
}
