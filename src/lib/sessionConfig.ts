export const SESSION_COOKIE_NAME = 'team_goal_tracker_session';
export const SESSION_TTL = 60 * 60 * 24 * 7; // 7 days

export function getSessionPassword(): string {
  const pwd = process.env.SESSION_PASSWORD;
  if (!pwd || pwd.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FATAL: SESSION_PASSWORD must be configured and at least 32 characters in production.');
    }
    console.warn('⚠️ WARNING: SESSION_PASSWORD is missing or shorter than 32 characters.');
    return 'dev-team-goal-tracker-session-secret-32-chars-min!';
  }
  return pwd;
}
