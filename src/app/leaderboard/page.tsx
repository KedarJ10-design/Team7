'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
import { useAppShell } from '@/components/AppShell';
import { Avatar } from '@/components/Avatar';
import { ProgressBar } from '@/components/ProgressBar';
import { CheerButton } from '@/components/CheerButton';
import { CrownIcon } from '@/components/ui/Icons';
import { MemberDashboardData, PenaltyPointValues, PenaltyThresholds } from '@/types';
import { getCycleInfo } from '@/lib/constants';
import { DEFAULT_PENALTY_POINTS, DEFAULT_THRESHOLDS } from '@/lib/scoring';
import { SocialRecapModal } from '@/components/SocialRecapModal';

const TeamRadar = dynamic(
  () => import('@/components/charts/TeamRadar').then((mod) => mod.TeamRadar),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          height: '340px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.88rem',
          fontFamily: 'var(--font-mono)',
        }}
      >
        Loading radar visualization...
      </div>
    ),
  }
);

interface SessionInfo {
  isLoggedIn: boolean;
  memberId: string | null;
  member: {
    id: string;
    name: string;
    avatarColor: string;
    isAdmin: boolean;
  } | null;
  isAdmin: boolean;
}

function getPenaltyColor(points: number, penaltyThreshold: number = 100): string {
  const safeCap = Math.max(1, penaltyThreshold);
  const ratio = points / safeCap;
  if (points === 0) return 'var(--status-safe)';
  if (ratio >= 0.75) return 'var(--status-critical)';
  if (ratio >= 0.5) return 'var(--status-danger)';
  return 'var(--status-warning)';
}

function getMobileTierBadge(
  member: MemberDashboardData,
  pointsConfig: PenaltyPointValues = DEFAULT_PENALTY_POINTS
): { label: string; className: string } {
  const pts =
    typeof member.monthPenalty === 'number'
      ? member.monthPenalty
      : member.status === 'safe'
      ? pointsConfig.safe
      : member.status === 'warning'
      ? pointsConfig.warning
      : member.status === 'danger'
      ? pointsConfig.danger
      : pointsConfig.notStarted;
  if (member.status === 'safe') {
    return { label: 'Safe', className: 'badge-safe' };
  }
  if (member.status === 'warning') {
    return { label: `${pts} pts`, className: 'badge-warning' };
  }
  if (member.status === 'danger') {
    return { label: `${pts} pts`, className: 'badge-danger' };
  }
  return { label: `Not Started · ${pts} pts`, className: 'badge-critical' };
}

const PODIUM_LABELS = ['Season Leader', 'Runner-Up', 'Third Place'];

export default function LeaderboardPage() {
  const { setRecapHandler } = useAppShell();
  const prefersReducedMotion = useReducedMotion();
  const [cutoffDay, setCutoffDay] = useState(15);
  const cycleInfo = getCycleInfo(cutoffDay);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [members, setMembers] = useState<MemberDashboardData[]>([]);
  const [thresholds, setThresholds] = useState<PenaltyThresholds>(DEFAULT_THRESHOLDS);
  const [pointsConfig, setPointsConfig] = useState<PenaltyPointValues>(DEFAULT_PENALTY_POINTS);
  const [penaltyThreshold, setPenaltyThreshold] = useState(100);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [isRecapOpen, setIsRecapOpen] = useState(false);

  useEffect(() => {
    setRecapHandler(() => setIsRecapOpen(true));
    return () => setRecapHandler(null);
  }, [setRecapHandler]);

  useEffect(() => {
    const controller = new AbortController();
    async function init() {
      try {
        const [sessionRes, membersRes] = await Promise.all([
          fetch('/api/auth/session', { signal: controller.signal }),
          fetch('/api/members', { signal: controller.signal }),
        ]);

        if (sessionRes.ok) {
          const sessionData = await sessionRes.json();
          setSession(sessionData);
        }

        if (!membersRes.ok) {
          setLoadError('Failed to load leaderboard standings.');
          return;
        }

        const membersData = await membersRes.json();
        setLoadError(null);

        if (membersData.cutoffDay) {
          setCutoffDay(membersData.cutoffDay);
        }
        if (membersData.thresholds && typeof membersData.thresholds === 'object') {
          setThresholds(membersData.thresholds);
        }
        if (membersData.penaltyPoints && typeof membersData.penaltyPoints === 'object') {
          setPointsConfig(membersData.penaltyPoints);
        }
        if (typeof membersData.penaltyThreshold === 'number' && membersData.penaltyThreshold > 0) {
          setPenaltyThreshold(membersData.penaltyThreshold);
        }
        if (membersData.members) {
          const sorted = [...membersData.members].sort(
            (a: MemberDashboardData, b: MemberDashboardData) => {
              if (b.yearlyScore !== a.yearlyScore) {
                return b.yearlyScore - a.yearlyScore;
              }
              return a.penaltyPoints - b.penaltyPoints;
            }
          );
          setMembers(sorted);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load leaderboard:', err);
        setLoadError('Network error while loading leaderboard.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
    init();
    return () => controller.abort();
  }, [retryCounter]);

  if (loading) {
    return (
      <div
        suppressHydrationWarning
        style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}
      >
        <main className="container" suppressHydrationWarning style={{ flex: 1, padding: '1.5rem 1rem' }}>
          <div className="skeleton-banner" suppressHydrationWarning />
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {[1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="skeleton-row" suppressHydrationWarning />
            ))}
          </div>
        </main>
      </div>
    );
  }

  const topScorer = members.length > 0 ? members[0] : null;
  const podiumMembers = members.slice(0, 3);
  const displayYear = cycleInfo?.cycleYear ?? new Date().getFullYear();
  const partyFundStandings = [...members].sort((a, b) => {
    if (b.penaltyPoints !== a.penaltyPoints) {
      return b.penaltyPoints - a.penaltyPoints;
    }
    return a.monthlyPercent - b.monthlyPercent;
  });
  const totalTeamPenaltyPoints = members.reduce((sum, m) => sum + m.penaltyPoints, 0);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
      <style>{`
        .podium-strip-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        .podium-slot {
          padding: 1.35rem 1.5rem;
          border-right: 1px solid var(--border-subtle);
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 1rem;
        }
        .podium-slot:last-child {
          border-right: none;
        }
        .leaderboard-analytics-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          gap: 1.25rem;
          align-items: start;
        }
        @media (max-width: 900px) {
          .podium-strip-grid {
            grid-template-columns: 1fr;
          }
          .podium-slot {
            border-right: none;
            border-bottom: 1px solid var(--border-subtle);
            padding: 1.15rem 1.25rem;
          }
          .podium-slot:last-child {
            border-bottom: none;
          }
          .leaderboard-analytics-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <main className="container" style={{ flex: 1 }}>
        {/* Editorial Page Header */}
        <header
          style={{
            margin: '1.5rem 0 1.35rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                fontWeight: 600,
                letterSpacing: '0.09em',
                textTransform: 'uppercase',
                color: 'var(--accent-green)',
                marginBottom: '0.3rem',
              }}
            >
              Season Standings · {displayYear} · {cycleInfo.cycleLabel}
            </div>
            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(1.85rem, 3.4vw, 2.55rem)',
                fontWeight: 800,
                lineHeight: 1.05,
              }}
            >
              Team Leaderboard
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.35rem' }}>
              Ranked by cumulative yearly score. Tiebreaker: fewest penalty points.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {session?.isAdmin && (
              <a
                href="/api/export/csv"
                download
                className="btn btn-secondary"
                style={{
                  fontSize: '0.84rem',
                  padding: '0.52rem 0.95rem',
                }}
                title="Admin-only 1-click Excel CSV export"
              >
                Export CSV
              </a>
            )}
            <button
              type="button"
              onClick={() => setIsRecapOpen(true)}
              className="btn btn-primary"
              style={{
                fontSize: '0.84rem',
                padding: '0.52rem 1rem',
              }}
              title="Generate and export WhatsApp group chat recap graphic"
            >
              <CrownIcon size={15} />
              WhatsApp Recap
            </button>
          </div>
        </header>

        {/* Single Unified Season Podium Strip */}
        {loadError && (
          <div
            role="alert"
            className="spatial-panel"
            style={{
              marginBottom: '1.25rem',
              padding: '0.85rem 1.1rem',
              background: 'var(--status-critical-bg)',
              border: '1px solid var(--status-critical-border)',
              color: 'var(--status-critical)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setRetryCounter((c) => c + 1);
              }}
              className="btn btn-secondary"
              style={{ padding: '0.32rem 0.75rem', fontSize: '0.78rem' }}
            >
              Retry
            </button>
          </div>
        )}

        {podiumMembers.length > 0 && (
          <section className="spatial-panel" style={{ marginBottom: '1.5rem', padding: 0, overflow: 'hidden' }}>
            <div className="podium-strip-grid">
              {podiumMembers.map((m, idx) => {
                const isFirst = idx === 0;
                return (
                  <div
                    key={m.id}
                    className="podium-slot"
                    style={{
                      borderTop: isFirst ? '2px solid var(--accent)' : '2px solid transparent',
                      background: isFirst ? 'var(--bg-accent-subtle)' : 'transparent',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          color: isFirst ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          textTransform: 'uppercase',
                          letterSpacing: '0.07em',
                          color: isFirst ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {PODIUM_LABELS[idx] || `Rank 0${idx + 1}`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                      <Avatar name={m.name} color={m.avatarColor} size={isFirst ? 'lg' : 'md'} />
                      <div style={{ minWidth: 0 }}>
                        <Link
                          href={`/member/${m.id}`}
                          className="font-display"
                          style={{
                            display: 'block',
                            fontSize: isFirst ? '1.28rem' : '1.1rem',
                            fontWeight: 800,
                            color: 'var(--text-primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {m.name}
                        </Link>
                        <div
                          className="num-tabular"
                          style={{
                            fontSize: '0.8rem',
                            color: 'var(--text-secondary)',
                            marginTop: '0.15rem',
                          }}
                        >
                          Monthly:{' '}
                          <strong style={{ color: m.monthlyPercent >= thresholds.safe ? 'var(--status-safe)' : 'var(--text-primary)' }}>
                            {m.monthlyPercent}%
                          </strong>
                          {' · '}
                          <span style={{ color: getPenaltyColor(m.penaltyPoints, penaltyThreshold), fontWeight: 600 }}>
                            {m.penaltyPoints} pts penalty
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        paddingTop: '0.75rem',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.68rem',
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Yearly Score
                      </span>
                      <span
                        className="font-display num-tabular"
                        style={{
                          fontSize: isFirst ? '1.65rem' : '1.35rem',
                          fontWeight: 800,
                          color: isFirst ? 'var(--accent)' : 'var(--text-primary)',
                        }}
                      >
                        {m.yearlyScore} pts
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Standings Panel */}
        <section className="spatial-panel" style={{ marginBottom: '1.5rem', padding: '1.45rem 1.6rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <h2 className="font-display" style={{ fontSize: '1.28rem', fontWeight: 800 }}>
              Syndicate Standings
            </h2>
            <span
              className="badge badge-green num-tabular"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                fontWeight: 700,
              }}
            >
              {String(members.length).padStart(2, '0')} MEMBERS
            </span>
          </div>

          {/* Desktop Table View (> 640px) */}
          <div className="desktop-standings-table table-responsive">
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '680px' }}>
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid var(--border-subtle)',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.7rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                  }}
                >
                  <th style={{ padding: '0.75rem 0.85rem' }}>RANK</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>MEMBER</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>MONTHLY PROGRESS</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>PENALTIES</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>YEARLY SCORE</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m, idx) => {
                  const isCurrentUser = session?.memberId === m.id;
                  const showCheer = m.status !== 'safe' && !isCurrentUser;

                  return (
                    <tr
                      key={m.id}
                      style={{
                        borderBottom:
                          idx === members.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                        fontSize: '0.9rem',
                        background: isCurrentUser ? 'var(--bg-accent-subtle)' : 'transparent',
                      }}
                    >
                      <td
                        className="num-tabular"
                        style={{
                          padding: '0.9rem 0.85rem',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          color: idx === 0 ? 'var(--accent)' : 'var(--text-muted)',
                          borderLeft: isCurrentUser ? '2px solid var(--accent)' : '2px solid transparent',
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </td>
                      <td style={{ padding: '0.9rem 0.85rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <Avatar name={m.name} color={m.avatarColor} size="sm" />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <Link
                              href={`/member/${m.id}`}
                              style={{ fontWeight: 700, color: 'var(--text-primary)' }}
                            >
                              {m.name}
                            </Link>
                            {isCurrentUser && (
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.62rem',
                                  fontWeight: 700,
                                  letterSpacing: '0.05em',
                                  padding: '0.12rem 0.42rem',
                                  borderRadius: 'var(--radius-xs)',
                                  background: 'var(--accent-green-soft)',
                                  color: 'var(--accent-green)',
                                  border: '1px solid var(--accent-green-border)',
                                }}
                              >
                                YOU
                              </span>
                            )}
                            {m.isAdmin && (
                              <span
                                style={{
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.62rem',
                                  fontWeight: 700,
                                  letterSpacing: '0.05em',
                                  color: 'var(--accent-warm)',
                                }}
                              >
                                ADMIN
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '0.9rem 0.85rem', width: '220px' }}>
                        <ProgressBar
                          progress={m.monthlyPercent}
                          height={7}
                          labelPrefix=""
                          showStatusChip={false}
                          safeThreshold={thresholds.safe}
                          warningThreshold={thresholds.warning}
                        />
                      </td>
                      <td style={{ padding: '0.9rem 0.85rem' }}>
                        <span
                          className="num-tabular"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontWeight: 700,
                            fontSize: '0.86rem',
                            color: getPenaltyColor(m.penaltyPoints, penaltyThreshold),
                          }}
                        >
                          {m.penaltyPoints} pts
                        </span>
                        {m.penaltyPoints >= Math.round(penaltyThreshold * 0.75) && (
                          <span className="badge badge-critical" style={{ marginLeft: '0.45rem', fontSize: '0.64rem' }}>
                            AT RISK
                          </span>
                        )}
                      </td>
                      <td
                        className="num-tabular"
                        style={{
                          padding: '0.9rem 0.85rem',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          fontSize: '0.98rem',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {m.yearlyScore} pts
                      </td>
                      <td style={{ padding: '0.9rem 0.85rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <Link
                            href={`/member/${m.id}`}
                            className="btn btn-secondary"
                            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', height: '38px' }}
                          >
                            View Goals →
                          </Link>
                          {showCheer && (
                            <CheerButton
                              targetMemberId={m.id}
                              targetMemberName={m.name}
                              monthlyPercent={m.monthlyPercent}
                              safeThreshold={thresholds.safe}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Hairline Stack View (<= 640px) */}
          <div className="mobile-standings-cards" style={{ gap: 0 }}>
            {members.map((m, idx) => {
              const isCurrentUser = session?.memberId === m.id;
              const showCheer = m.status !== 'safe' && !isCurrentUser;
              const tierBadge = getMobileTierBadge(m, pointsConfig);

              return (
                <motion.div
                  key={m.id}
                  layout={prefersReducedMotion ? false : 'position'}
                  transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                  className="hairline-row"
                  style={{
                    padding: '1rem 0.75rem',
                    borderBottom:
                      idx === members.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                    borderLeft: isCurrentUser ? '2px solid var(--accent)' : '2px solid transparent',
                    ...(isCurrentUser ? { background: 'var(--bg-accent-subtle)' } : {}),
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    gap: '0.7rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                          color: idx === 0 ? 'var(--accent)' : 'var(--text-muted)',
                          width: '24px',
                          flexShrink: 0,
                        }}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Avatar name={m.name} color={m.avatarColor} size="sm" />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>{m.name}</span>
                          {isCurrentUser && (
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.6rem',
                                fontWeight: 700,
                                padding: '0.1rem 0.38rem',
                                borderRadius: 'var(--radius-xs)',
                                background: 'var(--accent-green-soft)',
                                color: 'var(--accent-green)',
                                border: '1px solid var(--accent-green-border)',
                              }}
                            >
                              YOU
                            </span>
                          )}
                        </div>
                        {m.isAdmin && (
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.62rem',
                              color: 'var(--accent-warm)',
                              fontWeight: 700,
                            }}
                          >
                            ADMIN
                          </span>
                        )}
                      </div>
                    </div>
                    <span className={`badge ${tierBadge.className}`} style={{ fontSize: '0.68rem' }}>
                      {tierBadge.label}
                    </span>
                  </div>

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '0.25rem' }}>
                      <span style={{ color: 'var(--text-muted)' }}>Monthly Progress</span>
                      <strong
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          color: m.monthlyPercent >= thresholds.safe ? 'var(--status-safe)' : 'var(--text-primary)',
                        }}
                      >
                        {m.monthlyPercent}%
                      </strong>
                    </div>
                    <ProgressBar
                      progress={m.monthlyPercent}
                      height={6}
                      showLabel={false}
                      safeThreshold={thresholds.safe}
                      warningThreshold={thresholds.warning}
                    />
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '0.5rem',
                      flexWrap: 'wrap',
                      fontSize: '0.82rem',
                    }}
                  >
                    <div>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--text-muted)',
                          fontSize: '0.66rem',
                          display: 'block',
                          textTransform: 'uppercase',
                        }}
                      >
                        Score · Penalties
                      </span>
                      <strong className="num-tabular" style={{ color: 'var(--text-primary)' }}>
                        {m.yearlyScore} pts
                      </strong>
                      <span style={{ color: 'var(--text-muted)' }}> · </span>
                      <span className="num-tabular" style={{ color: getPenaltyColor(m.penaltyPoints, penaltyThreshold), fontWeight: 700 }}>
                        {m.penaltyPoints} pts
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Link
                        href={`/member/${m.id}`}
                        className="btn btn-secondary"
                        style={{ padding: '0.35rem 0.8rem', fontSize: '0.78rem', height: '38px' }}
                      >
                        View Goals →
                      </Link>
                      {showCheer && (
                        <CheerButton
                          targetMemberId={m.id}
                          targetMemberName={m.name}
                          monthlyPercent={m.monthlyPercent}
                          safeThreshold={thresholds.safe}
                        />
                      )}
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* Side-by-Side Architectural Analytics Grid: Party Fund + Team Radar */}
        <div className="leaderboard-analytics-grid">
          {/* Live 100-Pt Party Fund Standings Meter */}
          <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '0.75rem',
                paddingBottom: '1rem',
                borderBottom: '1px solid var(--border-subtle)',
                marginBottom: '0.85rem',
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    marginBottom: '0.2rem',
                  }}
                >
                  Cumulative Exposure
                </div>
                <h2 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 800 }}>
                  {penaltyThreshold}-Pt Party Fund
                </h2>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.66rem',
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                  }}
                >
                  Team Total
                </div>
                <div
                  className="num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '1rem',
                    fontWeight: 700,
                    color: getPenaltyColor(totalTeamPenaltyPoints, penaltyThreshold),
                  }}
                >
                  {totalTeamPenaltyPoints} pts
                </div>
              </div>
            </div>

            <div>
              {partyFundStandings.map((m, idx) => {
                const safeCap = Math.max(1, penaltyThreshold);
                const pct = Math.min(100, Math.max(0, Math.round((m.penaltyPoints / safeCap) * 100)));
                const isCurrentUser = session?.memberId === m.id;
                return (
                  <div
                    key={m.id}
                    className="hairline-row"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(100px, 140px) 1fr auto',
                      alignItems: 'center',
                      gap: '0.85rem',
                      padding: '0.65rem 0',
                      borderBottom:
                        idx === partyFundStandings.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                      <Avatar name={m.name} color={m.avatarColor} size="sm" />
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: '0.85rem',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {m.name}
                      </span>
                      {isCurrentUser && (
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.58rem',
                            fontWeight: 700,
                            padding: '0.08rem 0.34rem',
                            borderRadius: 'var(--radius-xs)',
                            background: 'var(--accent-green-soft)',
                            color: 'var(--accent-green)',
                            border: '1px solid var(--accent-green-border)',
                          }}
                        >
                          YOU
                        </span>
                      )}
                    </div>

                    <div className="party-meter-track">
                      <div
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          background: getPenaltyColor(m.penaltyPoints, penaltyThreshold),
                          borderRadius: 'var(--radius-full)',
                          transition: 'width 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                        }}
                      />
                    </div>

                    <span
                      className="num-tabular"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: getPenaltyColor(m.penaltyPoints, penaltyThreshold),
                        minWidth: '80px',
                        textAlign: 'right',
                      }}
                    >
                      {m.penaltyPoints} / {penaltyThreshold}
                    </span>
                  </div>
                );
              })}
            </div>

            <p
              style={{
                color: 'var(--text-muted)',
                fontSize: '0.78rem',
                marginTop: '0.85rem',
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--border-subtle)',
                lineHeight: 1.5,
              }}
            >
              Reaching {penaltyThreshold} accumulated penalty points triggers a team party funded by that member. Maintaining ≥ {thresholds.safe}% keeps monthly penalties at {pointsConfig.safe} pts.
            </p>
          </section>

          {/* Team Radar View */}
          <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
            <div style={{ marginBottom: '0.85rem' }}>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: 'var(--accent-green)',
                  marginBottom: '0.2rem',
                }}
              >
                Cohort Comparison · {thresholds.safe}% Safe Benchmark
              </div>
              <h2 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 800 }}>
                Team Performance Radar
              </h2>
            </div>

            <TeamRadar
              data={members.map((m) => ({
                name: m.name,
                percent: m.monthlyPercent,
                status: m.status,
                monthPenalty: m.monthPenalty,
              }))}
              thresholds={thresholds}
              pointsConfig={pointsConfig}
            />
          </section>
        </div>

        {/* WhatsApp & Social Recap Modal */}
        <SocialRecapModal
          isOpen={isRecapOpen}
          onClose={() => setIsRecapOpen(false)}
          members={members}
          topScorer={topScorer}
          cycleLabel={cycleInfo.cycleLabel}
          thresholds={thresholds}
          pointsConfig={pointsConfig}
          penaltyThreshold={penaltyThreshold}
        />
      </main>
    </div>
  );
}
