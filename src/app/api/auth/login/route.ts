import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { parseJsonObject } from '@/lib/http';
import { checkRateLimit, recordFailedAttempt, resetRateLimit, getBlockedResetTime, getClientIp } from '@/lib/rateLimit';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipRateLimitKey = `login:${ip}`;
    const globalRateLimitKey = 'login:global';

    // 1. Dual rate limiting check (max 5 failed attempts per IP, 25 globally per 15 min)
    const ipLimit = checkRateLimit(ipRateLimitKey, 5, 15 * 60 * 1000);
    const globalLimit = checkRateLimit(globalRateLimitKey, 25, 15 * 60 * 1000);
    if (!ipLimit.allowed || !globalLimit.allowed) {
      const resetTime = getBlockedResetTime(ipLimit, globalLimit);
      const waitMinutes = Math.max(1, Math.ceil((resetTime - Date.now()) / 60000));
      return NextResponse.json(
        { error: `Too many failed login attempts. Please try again in ${waitMinutes} minute(s).` },
        { status: 429 }
      );
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { password } = parsed.data;

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: 'Password is required' }, { status: 400 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      return NextResponse.json({ error: 'System settings not initialized' }, { status: 500 });
    }

    // 2. Reserve attempt synchronously before async bcrypt to close concurrent burst bypass
    const ipFailure = recordFailedAttempt(ipRateLimitKey, 5, 15 * 60 * 1000);
    const globalFailure = recordFailedAttempt(globalRateLimitKey, 25, 15 * 60 * 1000);

    const isValid = await bcrypt.compare(password, settings.passwordHash);

    if (!isValid) {
      const remaining = Math.min(ipFailure.remaining, globalFailure.remaining);
      return NextResponse.json(
        {
          error: `Invalid team password. ${remaining} attempt(s) remaining.`,
        },
        { status: 401 }
      );
    }

    // 3. Clear failed attempts and reset prior identity/admin claims on team re-login
    resetRateLimit(ipRateLimitKey);
    resetRateLimit(globalRateLimitKey);

    const session = await getSession();
    session.isLoggedIn = true;
    session.memberId = null;
    session.memberName = null;
    session.isAdmin = false;
    await session.save();

    return NextResponse.json({ success: true, message: 'Authenticated successfully' });
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Authentication failed' }, { status: 500 });
  }
}
