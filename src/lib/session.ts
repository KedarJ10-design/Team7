import { getIronSession } from 'iron-session';
import { cookies } from 'next/headers';
import { SessionData } from '@/types';
import { SESSION_COOKIE_NAME, SESSION_TTL, getSessionPassword } from './sessionConfig';

export const sessionOptions = {
  password: getSessionPassword(),
  cookieName: SESSION_COOKIE_NAME,
  ttl: SESSION_TTL,
  cookieOptions: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax' as const,
    maxAge: SESSION_TTL,
  },
};

export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, sessionOptions);
}
