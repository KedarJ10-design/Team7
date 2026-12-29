'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { AuditLogEntry, Member } from '@/types';
import { ActivityReactions } from '@/components/activity/ActivityReactions';
import { MONTH_SHORT } from '@/lib/constants';

function getActionBadgeClass(action: string): string {
  if (action === 'override' || action === 'retroactive_update') return 'badge-warning';
  if (action === 'post_cycle_update') return 'badge-safe';
  return 'badge-green';
}

function formatActionLabel(action: string): string {
  if (action === 'retroactive_update') return 'grace edit';
  if (action === 'post_cycle_update') return 'post-cycle';
  if (action === 'carry_over') return 'carry over';
  return action;
}

function renderLogDetails(log: AuditLogEntry) {
  try {
    const val = typeof log.newValue === 'string' ? JSON.parse(log.newValue) : log.newValue;
    if (log.entity === 'cheer') {
      return (
        <div>
          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
            {val?.message || 'Sent encouragement'}
          </span>
        </div>
      );
    }
    if (log.entity === 'member') {
      return (
        <div style={{ color: 'var(--text-secondary)' }}>
          Updated profile details{val?.name ? ` (${val.name})` : ''}
        </div>
      );
    }
    if (log.entity === 'penalty_event') {
      return (
        <div style={{ color: 'var(--text-secondary)' }}>
          Party penalty settled{val?.resetPoints ? ` · Reset ${val.resetPoints} pts` : ''}
        </div>
      );
    }
    if (val && typeof val === 'object') {
      const progressVal = val.newValue !== undefined ? val.newValue : val.progress;
      const monthTag =
        typeof val.month === 'number' ? MONTH_SHORT[val.month - 1] || `M${val.month}` : null;
      return (
        <div>
          {val.title && (
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              &ldquo;{val.title}&rdquo;
            </div>
          )}
          {log.action === 'carry_over' && (
            <div style={{ fontSize: '0.82rem', marginTop: '0.15rem', color: 'var(--accent-green)' }}>
              Carried over {typeof val.fromMonth === 'number' ? MONTH_SHORT[val.fromMonth - 1] : ''} →{' '}
              {typeof val.toMonth === 'number' ? MONTH_SHORT[val.toMonth - 1] : 'Current'}
            </div>
          )}
          {progressVal !== undefined && (
            <div style={{ fontSize: '0.82rem', marginTop: '0.15rem' }}>
              {monthTag ? `${monthTag} cycle progress updated to ` : 'Progress updated to '}
              <strong className="num-tabular" style={{ color: 'var(--text-primary)' }}>
                {progressVal}%
              </strong>
              {log.action === 'retroactive_update' && (
                <span style={{ marginLeft: '0.45rem', color: 'var(--status-warning)', fontSize: '0.75rem' }}>
                  (Score &amp; ledger recalculated)
                </span>
              )}
              {log.action === 'post_cycle_update' && (
                <span style={{ marginLeft: '0.45rem', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                  (Locked score unchanged)
                </span>
              )}
            </div>
          )}
          {val.note && (
            <div style={{ fontStyle: 'italic', fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
              &ldquo;{val.note}&rdquo;
            </div>
          )}
        </div>
      );
    }
  } catch {}
  return log.newValue ? (
    <span style={{ fontSize: '0.82rem' }}>{String(log.newValue)}</span>
  ) : (
    '—'
  );
}

export default function ActivityLogPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [selectedMember, setSelectedMember] = useState('');
  const [selectedEntity, setSelectedEntity] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const handleReactionChange = useCallback(
    (
      logId: string,
      reactions: Record<string, number>,
      userReactions: Record<string, boolean>
    ) => {
      setLogs((prev) =>
        prev.map((log) =>
          log.id === logId ? { ...log, reactions, userReactions } : log
        )
      );
    },
    []
  );

  useEffect(() => {
    const controller = new AbortController();
    async function init() {
      try {
        const membersRes = await fetch('/api/members', { signal: controller.signal });
        if (!membersRes.ok) return;
        const membersData = await membersRes.json();
        if (membersData.members) setMembers(membersData.members);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error(err);
      }
    }
    init();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchLogs() {
      try {
        let query = `/api/activity?page=${page}&limit=20`;
        if (selectedMember) query += `&memberId=${encodeURIComponent(selectedMember)}`;
        if (selectedEntity) query += `&entity=${encodeURIComponent(selectedEntity)}`;

        const res = await fetch(query, { signal: controller.signal });
        if (!res.ok) {
          setLoadError('Failed to load activity logs.');
          return;
        }
        const data = await res.json();
        setLoadError(null);
        if (data.logs) {
          setLogs(data.logs);
          setTotalPages(data.totalPages || 1);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load activity logs:', err);
        setLoadError('Network error while loading activity logs.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
    fetchLogs();
    return () => controller.abort();
  }, [page, selectedMember, selectedEntity, retryCounter]);

  const hasFilters = Boolean(selectedMember || selectedEntity);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
      <style>{`
        .activity-desktop-table {
          display: block;
        }
        .activity-mobile-cards {
          display: none;
        }
        @media (max-width: 768px) {
          .activity-desktop-table {
            display: none;
          }
          .activity-mobile-cards {
            display: flex;
            flex-direction: column;
          }
        }
      `}</style>

      <main className="container" style={{ flex: 1 }}>
        {/* Editorial Header */}
        <header style={{ margin: '1.5rem 0 1.35rem' }}>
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
            Syndicate Audit Ledger · IST Timestamps
          </div>
          <h1
            className="font-display"
            style={{
              fontSize: 'clamp(1.85rem, 3.4vw, 2.55rem)',
              fontWeight: 800,
              lineHeight: 1.05,
            }}
          >
            Team Activity
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: '0.35rem' }}>
            Complete history of goal updates, progress notes, cheers, and cycle settlements.
          </p>
        </header>

        {/* Unified Filter & Activity Ledger Panel */}
        <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
          {/* Filter Bar */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              alignItems: 'flex-end',
              paddingBottom: '1.25rem',
              marginBottom: '0.75rem',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <div style={{ flex: 1, minWidth: '190px' }}>
              <label
                htmlFor="activity-filter-member"
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.68rem',
                  color: 'var(--text-muted)',
                  marginBottom: '0.35rem',
                  fontWeight: 600,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                }}
              >
                Filter by Member
              </label>
              <select
                id="activity-filter-member"
                className="input"
                value={selectedMember}
                onChange={(e) => {
                  setLoading(true);
                  setSelectedMember(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All 7 Friends</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ flex: 1, minWidth: '190px' }}>
              <label
                htmlFor="activity-filter-entity"
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.68rem',
                  color: 'var(--text-muted)',
                  marginBottom: '0.35rem',
                  fontWeight: 600,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                }}
              >
                Filter by Entity
              </label>
              <select
                id="activity-filter-entity"
                className="input"
                value={selectedEntity}
                onChange={(e) => {
                  setLoading(true);
                  setSelectedEntity(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Entities</option>
                <option value="cheer">Team Cheers</option>
                <option value="goal">Goal Changes</option>
                <option value="member">Profile Updates</option>
                <option value="month_close">Month Close</option>
                <option value="settings">Admin Settings</option>
                <option value="penalty_event">Penalty Events</option>
              </select>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setSelectedMember('');
                  setSelectedEntity('');
                  setPage(1);
                }}
                className="btn"
                style={{
                  padding: '0.68rem 0.95rem',
                  fontSize: '0.82rem',
                  background: 'var(--accent-green-soft)',
                  color: 'var(--accent-green)',
                  borderColor: 'var(--accent-green-border)',
                }}
              >
                Reset Filters
              </button>
            )}
          </div>

          {/* Activity Ledger */}
          {loadError && (
            <div
              role="alert"
              style={{
                marginBottom: '1rem',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--status-critical-bg)',
                border: '1px solid var(--status-critical-border)',
                color: 'var(--status-critical)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                fontSize: '0.85rem',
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
                style={{ padding: '0.28rem 0.7rem', fontSize: '0.78rem' }}
              >
                Retry
              </button>
            </div>
          )}

          {loading ? (
            <p
              style={{
                color: 'var(--text-muted)',
                textAlign: 'center',
                padding: '2.5rem 1rem',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.85rem',
              }}
            >
              Loading audit ledger...
            </p>
          ) : logs.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2.5rem 1rem', fontSize: '0.9rem' }}>
              No audit logs found for the selected criteria.
            </p>
          ) : (
            <>
              {/* Desktop Table View (> 768px) */}
              <div className="activity-desktop-table table-responsive">
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '700px' }}>
                  <thead>
                    <tr
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        color: 'var(--text-muted)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.7rem',
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                      }}
                    >
                      <th style={{ padding: '0.75rem 0.85rem' }}>TIMESTAMP (IST)</th>
                      <th style={{ padding: '0.75rem 0.85rem' }}>ACTOR</th>
                      <th style={{ padding: '0.75rem 0.85rem' }}>ACTION</th>
                      <th style={{ padding: '0.75rem 0.85rem' }}>TARGET</th>
                      <th style={{ padding: '0.75rem 0.85rem' }}>DETAILS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log, idx) => (
                      <tr
                        key={log.id}
                        style={{
                          borderBottom:
                            idx === logs.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                          fontSize: '0.86rem',
                        }}
                      >
                        <td
                          className="num-tabular"
                          style={{
                            padding: '0.9rem 0.85rem',
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.76rem',
                            color: 'var(--text-muted)',
                            whiteSpace: 'nowrap',
                            verticalAlign: 'top',
                          }}
                        >
                          {new Date(log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                        <td style={{ padding: '0.9rem 0.85rem', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            <Avatar
                              name={log.actor?.name || 'Actor'}
                              color={log.actor?.avatarColor || 'var(--accent)'}
                              size="sm"
                            />
                            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                              {log.actor?.name || 'System'}
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: '0.9rem 0.85rem', verticalAlign: 'top' }}>
                          <span
                            className={`badge ${getActionBadgeClass(log.action)}`}
                          >
                            {formatActionLabel(log.action)}
                          </span>
                        </td>
                        <td style={{ padding: '0.9rem 0.85rem', color: 'var(--text-primary)', fontWeight: 500, verticalAlign: 'top' }}>
                          {log.targetMember ? log.targetMember.name : log.entity.replace('_', ' ')}
                        </td>
                        <td style={{ padding: '0.9rem 0.85rem', color: 'var(--text-secondary)', verticalAlign: 'top' }}>
                          {renderLogDetails(log)}
                          <ActivityReactions
                            logId={log.id}
                            initialReactions={log.reactions}
                            initialUserReactions={log.userReactions}
                            onReactionChange={handleReactionChange}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Hairline Stack View (<= 768px) */}
              <div className="activity-mobile-cards">
                {logs.map((log, idx) => (
                  <div
                    key={log.id}
                    className="hairline-row"
                    style={{
                      padding: '1rem 0.6rem',
                      margin: '0 -0.6rem',
                      borderRadius: 'var(--radius-sm)',
                      borderBottom:
                        idx === logs.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'stretch',
                      gap: '0.55rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                        <Avatar
                          name={log.actor?.name || 'Actor'}
                          color={log.actor?.avatarColor || 'var(--accent)'}
                          size="sm"
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                            {log.actor?.name || 'System'}
                          </div>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                            Target:{' '}
                            <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                              {log.targetMember ? log.targetMember.name : log.entity.replace('_', ' ')}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={`badge ${getActionBadgeClass(log.action)}`}
                        style={{ fontSize: '0.68rem' }}
                      >
                        {formatActionLabel(log.action)}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {renderLogDetails(log)}
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                      }}
                    >
                      <ActivityReactions
                        logId={log.id}
                        initialReactions={log.reactions}
                        initialUserReactions={log.userReactions}
                        onReactionChange={handleReactionChange}
                      />
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.72rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* Pagination Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '1.25rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            <span
              className="badge badge-green num-tabular"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.74rem',
              }}
            >
              Page {page} of {totalPages}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={page <= 1}
                className="btn btn-secondary"
                style={{ padding: '0.42rem 0.85rem', fontSize: '0.82rem' }}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                disabled={page >= totalPages}
                className="btn btn-secondary"
                style={{ padding: '0.42rem 0.85rem', fontSize: '0.82rem' }}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
