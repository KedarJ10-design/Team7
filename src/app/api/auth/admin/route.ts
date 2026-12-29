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
      return NextResponse.json({ error: 'Team authentication required before accessing admin' }, { status: 401 });
    }

    const ip = getClientIp(request);
    const ipRateLimitKey = `admin:${ip}`;
    const globalRateLimitKey = 'admin:global';

    // Dual rate limiting: max 5 per IP, 15 globally per 15 min
    const ipLimit = checkRateLimit(ipRateLimitKey, 5, 15 * 60 * 1000);
    const globalLimit = checkRateLimit(globalRateLimitKey, 15, 15 * 60 * 1000);
    if (!ipLimit.allowed || !globalLimit.allowed) {
      const resetTime = getBlockedResetTime(ipLimit, globalLimit);
      const waitMinutes = Math.max(1, Math.ceil((resetTime - Date.now()) / 60000));
      return NextResponse.json(
        { error: `Too many failed admin attempts. Locked out for ${waitMinutes} minute(s).` },
        { status: 429 }
      );
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const { password } = parsed.data;

    if (!password || typeof password !== 'string') {
      return NextResponse.json({ error: 'Admin password is required' }, { status: 400 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      return NextResponse.json({ error: 'Settings not initialized' }, { status: 500 });
    }

    // Reserve attempt synchronously before async bcrypt to close concurrent burst bypass
    const ipFailure = recordFailedAttempt(ipRateLimitKey, 5, 15 * 60 * 1000);
    const globalFailure = recordFailedAttempt(globalRateLimitKey, 15, 15 * 60 * 1000);

    const isMatch = await bcrypt.compare(password, settings.adminPasswordHash);
    if (!isMatch) {
      const remaining = Math.min(ipFailure.remaining, globalFailure.remaining);
      return NextResponse.json(
        { error: `Incorrect admin password. ${remaining} attempt(s) remaining.` },
        { status: 401 }
      );
    }

    // Reset rate limits on success
    resetRateLimit(ipRateLimitKey);
    resetRateLimit(globalRateLimitKey);

    session.isAdmin = true;
    await session.save();

    return NextResponse.json({ success: true, message: 'Admin authenticated' });
  } catch (error) {
    console.error('Admin auth error:', error);
    return NextResponse.json({ error: 'Failed to verify admin password' }, { status: 500 });
  }
}
