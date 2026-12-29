'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAppShell } from '@/components/AppShell';
import { Member, PenaltyEvent, TeamSettings } from '@/types';
import { LockIcon, CheckCircleIcon, AlertTriangleIcon, FlameIcon } from '@/components/ui/Icons';
import { getCycleInfo, MONTH_NAMES } from '@/lib/constants';

interface StatusBanner {
  type: 'success' | 'error';
  text: string;
}

const PENALTY_TIERS = [
  {
    code: '01',
    label: 'Safe Zone',
    range: '≥ 75% Avg',
    points: '0 penalty points',
    color: 'var(--status-safe)',
  },
  {
    code: '02',
    label: 'Warning',
    range: '50% to < 75%',
    points: '5 penalty points',
    color: 'var(--status-warning)',
  },
  {
    code: '03',
    label: 'Danger',
    range: '> 0% to < 50%',
    points: '10 penalty points',
    color: 'var(--status-danger)',
  },
  {
    code: '04',
    label: 'Not Started',
    range: '0% (No Progress)',
    points: '25 penalty points',
    color: 'var(--status-critical)',
  },
];

export default function AdminPage() {
  const { refreshSession } = useAppShell();
  const [adminPassword, setAdminPassword] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [loginSubmitting, setLoginSubmitting] = useState(false);

  // Settings state
  const [, setSettings] = useState<TeamSettings | null>(null);
  const [cutoffDay, setCutoffDay] = useState(15);
  const [graceDays, setGraceDays] = useState(3);
  const cycleInfo = getCycleInfo(cutoffDay);
  const [pinsEnabled, setPinsEnabled] = useState(true);
  const [selfEditOnly, setSelfEditOnly] = useState(true);
  const [saveBanner, setSaveBanner] = useState<StatusBanner | null>(null);
  const [saveLoading, setSaveLoading] = useState(false);

  // Month close trigger state
  const [confirmingMonthClose, setConfirmingMonthClose] = useState(false);
  const [closeMonthLoading, setCloseMonthLoading] = useState(false);
  const [monthCloseResult, setMonthCloseResult] = useState<StatusBanner | null>(null);
  const [selectedCloseMonth, setSelectedCloseMonth] = useState(cycleInfo.cycleMonth);

  // Penalties
  const [penaltyEvents, setPenaltyEvents] = useState<PenaltyEvent[]>([]);
  const [penaltiesLoading, setPenaltiesLoading] = useState(false);
  const [payingEventId, setPayingEventId] = useState<string | null>(null);
  const [penaltyBanner, setPenaltyBanner] = useState<StatusBanner | null>(null);

  const loadPenaltyEvents = useCallback(async () => {
    setPenaltiesLoading(true);
    try {
      const membersRes = await fetch('/api/members');
      if (!membersRes.ok) {
        setPenaltyBanner({
          type: 'error',
          text: 'Failed to load party penalty events. Please retry.',
        });
        return;
      }
      const membersData = await membersRes.json();
      const memberList: Member[] = membersData.members || [];

      const detailResults = await Promise.all(
        memberList.map((m) =>
          fetch(`/api/members/${m.id}`)
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        )
      );

      if (memberList.length > 0 && detailResults.every((d) => d === null)) {
        setPenaltyBanner({
          type: 'error',
          text: 'Could not retrieve member penalty history.',
        });
        return;
      }

      const aggregated: PenaltyEvent[] = [];
      for (const detail of detailResults) {
        if (detail?.member && Array.isArray(detail.penaltyEvents)) {
          for (const ev of detail.penaltyEvents as PenaltyEvent[]) {
            aggregated.push({
              ...ev,
              member: detail.member,
            });
          }
        }
      }

      aggregated.sort((a, b) => {
        if (Boolean(a.paidAt) !== Boolean(b.paidAt)) {
          return a.paidAt ? 1 : -1;
        }
        return new Date(b.triggeredAt).getTime() - new Date(a.triggeredAt).getTime();
      });

      setPenaltyEvents(aggregated);
    } catch (err) {
      console.error('Failed to load penalty events:', err);
      setPenaltyBanner({
        type: 'error',
        text: 'Network error while loading party penalty events.',
      });
    } finally {
      setPenaltiesLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [sessionRes, settingsRes] = await Promise.all([
        fetch('/api/auth/session'),
        fetch('/api/admin/settings'),
      ]);

      const sessionData = sessionRes.ok ? await sessionRes.json() : {};
      const settingsData = settingsRes.ok ? await settingsRes.json().catch(() => ({})) : {};

      if (!settingsRes.ok) {
        setSaveBanner({
          type: 'error',
          text: 'Failed to load current configuration from server.',
        });
      }

      if (sessionData.isAdmin) {
        setIsUnlocked(true);
        void loadPenaltyEvents();
      }

      if (settingsData.settings) {
        const cDay = settingsData.settings.cutoffDay || 15;
        setSettings(settingsData.settings);
        setCutoffDay(cDay);
        setSelectedCloseMonth(getCycleInfo(cDay).cycleMonth);
        setGraceDays(settingsData.settings.graceDays ?? 3);
        setPinsEnabled(Boolean(settingsData.settings.pinsEnabled));
        setSelfEditOnly(Boolean(settingsData.settings.selfEditOnly));
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
      setSaveBanner({
        type: 'error',
        text: 'Network error while loading admin configuration.',
      });
    } finally {
      setAuthLoading(false);
    }
  }, [loadPenaltyEvents]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await loadData();
    })();
    return () => {
      active = false;
    };
  }, [loadData]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginSubmitting(true);
    setAuthError('');

    try {
      const res = await fetch('/api/auth/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Incorrect admin password');
      }

      setIsUnlocked(true);
      setAdminPassword('');
      await refreshSession();
      loadData();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setAuthError(err.message);
      } else {
        setAuthError('Authentication failed');
      }
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveLoading(true);
    setSaveBanner(null);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cutoffDay,
          graceDays,
          pinsEnabled,
          selfEditOnly,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update settings');
      }

      setSaveBanner({
        type: 'success',
        text: 'Settings updated and recorded in the audit trail.',
      });
    } catch (err: unknown) {
      setSaveBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error saving settings',
      });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleTriggerMonthClose = async () => {
    const monthName = MONTH_NAMES[selectedCloseMonth - 1] || `Month ${selectedCloseMonth}`;
    const closeYear =
      selectedCloseMonth > cycleInfo.cycleMonth ? cycleInfo.cycleYear - 1 : cycleInfo.cycleYear;
    setCloseMonthLoading(true);
    setConfirmingMonthClose(false);
    setMonthCloseResult(null);

    try {
      const res = await fetch('/api/cron/month-close', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: selectedCloseMonth, year: closeYear }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute month close');
      }

      setMonthCloseResult({
        type: 'success',
        text: `Month Close complete for ${monthName} ${closeYear}. Snapshots recorded: ${data.snapshotsCreated}. Team Reward: ${
          data.teamRewardUnlocked ? 'Unlocked (All 7 at 100%)' : 'Locked'
        }. New party penalties: ${data.newPenaltyEvents}.`,
      });
      loadPenaltyEvents();
    } catch (err: unknown) {
      setMonthCloseResult({
        type: 'error',
        text: err instanceof Error ? err.message : 'Month close failed',
      });
    } finally {
      setCloseMonthLoading(false);
    }
  };

  const handleMarkPenaltyPaid = async (eventId: string) => {
    setPayingEventId(eventId);
    setPenaltyBanner(null);

    try {
      const res = await fetch(`/api/admin/penalties/${eventId}/pay`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to mark penalty as paid');
      }

      setPenaltyBanner({
        type: 'success',
        text: data.message || 'Penalty event marked as paid and counter reset.',
      });
      await loadPenaltyEvents();
    } catch (err: unknown) {
      setPenaltyBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to mark penalty as paid',
      });
    } finally {
      setPayingEventId(null);
    }
  };

  const selectedMonthName = MONTH_NAMES[selectedCloseMonth - 1] || `Month ${selectedCloseMonth}`;
  const resolvedCloseYear =
    selectedCloseMonth > cycleInfo.cycleMonth ? cycleInfo.cycleYear - 1 : cycleInfo.cycleYear;
  const unpaidCount = penaltyEvents.filter((ev) => !ev.paidAt).length;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
      <style>{`
        .penalty-reference-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
        }
        .penalty-reference-cell {
          padding: 1rem 1.1rem;
          border-right: 1px solid var(--border-subtle);
        }
        .penalty-reference-cell:last-child {
          border-right: none;
        }
        @media (max-width: 768px) {
          .penalty-reference-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          .penalty-reference-cell {
            border-bottom: 1px solid var(--border-subtle);
          }
          .penalty-reference-cell:nth-child(2n) {
            border-right: none;
          }
          .penalty-reference-cell:nth-last-child(-n+2) {
            border-bottom: none;
          }
        }
        @media (max-width: 480px) {
          .penalty-reference-grid {
            grid-template-columns: 1fr;
          }
          .penalty-reference-cell {
            border-right: none;
            border-bottom: 1px solid var(--border-subtle);
          }
          .penalty-reference-cell:last-child {
            border-bottom: none;
          }
        }
      `}</style>

      <main className="container" style={{ flex: 1, maxWidth: '880px' }}>
        {/* Editorial Header */}
        <header
          style={{
            margin: '1.5rem 0 1.4rem',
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
              Syndicate Control · Day {cutoffDay} Cutoff · Day {cycleInfo.settlementDay} Settlement
            </div>
            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(1.85rem, 3.4vw, 2.55rem)',
                fontWeight: 800,
                lineHeight: 1.05,
              }}
            >
              Team 7 Administration
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: '0.35rem' }}>
              Manage registration cutoffs, access rules, month-end settlements, and party penalties.
            </p>
          </div>

          {!authLoading && isUnlocked && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <span
                className="badge badge-green num-tabular"
                style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', padding: '0.36rem 0.72rem' }}
              >
                <span className="badge-dot" style={{ background: 'var(--accent-green)' }} />
                Day {cutoffDay} Cutoff · Active
              </span>
              <a
                href="/api/export/csv"
                download
                className="btn"
                style={{
                  fontSize: '0.84rem',
                  padding: '0.52rem 1rem',
                  background: 'var(--accent-green-soft)',
                  color: 'var(--accent-green)',
                  borderColor: 'var(--accent-green-border)',
                }}
                title="Download full Team 7 cycle standings as CSV"
              >
                Export CSV
              </a>
            </div>
          )}
        </header>

        {authLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="skeleton-card" />
            <div className="skeleton-banner" />
          </div>
        ) : !isUnlocked ? (
          <section
            className="spatial-panel"
            style={{
              maxWidth: '430px',
              margin: '2.5rem auto',
              padding: '2rem 1.75rem',
            }}
          >
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.7rem',
                fontWeight: 600,
                letterSpacing: '0.09em',
                textTransform: 'uppercase',
                color: 'var(--accent)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                marginBottom: '0.5rem',
              }}
            >
              <LockIcon size={13} /> Restricted Access
            </div>
            <h2 className="font-display" style={{ fontSize: '1.45rem', fontWeight: 800, marginBottom: '0.4rem' }}>
              Admin Authorization
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginBottom: '1.4rem', lineHeight: 1.5 }}>
              Enter the admin password to unlock syndicate configuration and settlement controls.
            </p>

            <form onSubmit={handleAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label
                  htmlFor="admin-password-input"
                  style={{
                    display: 'block',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '0.4rem',
                  }}
                >
                  Admin Password
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  placeholder="Enter admin password"
                  aria-label="Admin Password"
                  autoComplete="current-password"
                  className="input"
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  style={{ fontSize: '1.05rem', letterSpacing: '0.12em' }}
                  autoFocus
                />
              </div>

              {authError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    color: 'var(--status-critical)',
                    fontSize: '0.84rem',
                    background: 'var(--status-critical-bg)',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--status-critical-border)',
                  }}
                >
                  <AlertTriangleIcon size={16} /> {authError}
                </div>
              )}

              <button type="submit" disabled={loginSubmitting} className="btn btn-primary" style={{ padding: '0.78rem' }}>
                {loginSubmitting ? 'Verifying...' : 'Unlock Admin Panel'}
              </button>
            </form>
          </section>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {/* Cutoff & Access Settings */}
            <section className="spatial-panel" style={{ padding: '1.5rem 1.65rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  paddingBottom: '0.95rem',
                  marginBottom: '1.2rem',
                  borderBottom: '1px solid var(--border-subtle)',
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
                      color: 'var(--accent-green)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    Cycle Configuration
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.28rem', fontWeight: 800 }}>
                    Registration Cutoff &amp; Access Rules
                  </h2>
                </div>
                <span
                  className="badge badge-green num-tabular"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}
                >
                  Cutoff: Day {cutoffDay} · Grace: {graceDays}d
                </span>
              </div>

              <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                <div>
                  <label htmlFor="cutoff-day-input" style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                    Monthly Goal Cutoff Day (1 to 28)
                  </label>
                  <input
                    id="cutoff-day-input"
                    type="number"
                    min="1"
                    max="28"
                    className="input num-tabular"
                    value={cutoffDay}
                    onChange={(e) => setCutoffDay(Number(e.target.value))}
                    required
                  />
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                    After Day {cutoffDay} at midnight IST, all monthly goal titles and targets lock automatically.
                  </span>
                </div>

                <div>
                  <label htmlFor="grace-days-input" style={{ display: 'block', fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                    Previous Cycle Grace Window (0 to 14 days after Day {cutoffDay})
                  </label>
                  <input
                    id="grace-days-input"
                    type="number"
                    min="0"
                    max="14"
                    className="input num-tabular"
                    value={graceDays}
                    onChange={(e) => setGraceDays(Number(e.target.value))}
                    required
                  />
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                    Members can log late progress on the previous month for {graceDays} {graceDays === 1 ? 'day' : 'days'} after rollover (recalculates snapshot &amp; penalties atomically until locked). Set 0 to disable.
                  </span>
                </div>

                <div>
                  <label
                    className="hairline-row"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.7rem',
                      cursor: 'pointer',
                      padding: '0.8rem 0',
                      borderTop: '1px solid var(--border-subtle)',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={pinsEnabled}
                      onChange={(e) => setPinsEnabled(e.target.checked)}
                      style={{ width: '17px', height: '17px', accentColor: 'var(--accent)' }}
                    />
                    <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                      Require 4-digit PIN for Member Profile Selection
                    </span>
                  </label>

                  <label
                    className="hairline-row"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.7rem',
                      cursor: 'pointer',
                      padding: '0.8rem 0',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selfEditOnly}
                      onChange={(e) => setSelfEditOnly(e.target.checked)}
                      style={{ width: '17px', height: '17px', accentColor: 'var(--accent)' }}
                    />
                    <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                      Restrict Edits to Own Goals Only (Admins can edit any)
                    </span>
                  </label>
                </div>

                {saveBanner && (
                  <div
                    role="status"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      color: saveBanner.type === 'success' ? 'var(--status-safe)' : 'var(--status-critical)',
                      fontSize: '0.85rem',
                      background: saveBanner.type === 'success' ? 'var(--status-safe-bg)' : 'var(--status-critical-bg)',
                      padding: '0.7rem 0.9rem',
                      borderRadius: 'var(--radius-sm)',
                      border: `1px solid ${saveBanner.type === 'success' ? 'var(--status-safe-border)' : 'var(--status-critical-border)'}`,
                    }}
                  >
                    {saveBanner.type === 'success' ? <CheckCircleIcon size={16} /> : <AlertTriangleIcon size={16} />}
                    <span>{saveBanner.text}</span>
                  </div>
                )}

                <button type="submit" disabled={saveLoading} className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
                  {saveLoading ? 'Saving...' : 'Save Configuration'}
                </button>
              </form>
            </section>

            {/* Month Close Execution */}
            <section
              className="spatial-panel"
              style={{
                padding: '1.5rem 1.65rem',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <div style={{ flex: 1, minWidth: '240px' }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      color: 'var(--accent)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    Day {cycleInfo.settlementDay} Settlement Engine
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.28rem', fontWeight: 800 }}>
                    Cycle Evaluation &amp; Snapshots
                  </h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '0.3rem', lineHeight: 1.5 }}>
                    Evaluates goals, calculates rewards and penalties, and writes immutable cycle snapshots.
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <label
                      htmlFor="close-month-select"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Target:
                    </label>
                    <select
                      id="close-month-select"
                      value={selectedCloseMonth}
                      onChange={(e) => {
                        setSelectedCloseMonth(Number(e.target.value));
                        setConfirmingMonthClose(false);
                      }}
                      className="input"
                      style={{ padding: '0.45rem 0.75rem', width: 'auto', fontSize: '0.85rem' }}
                    >
                      {MONTH_NAMES.map((name, idx) => {
                        const mNum = idx + 1;
                        const optYear = mNum > cycleInfo.cycleMonth ? cycleInfo.cycleYear - 1 : cycleInfo.cycleYear;
                        return (
                          <option key={mNum} value={mNum}>
                            {name} {optYear} (Month {mNum}){mNum === cycleInfo.cycleMonth ? ' · Active' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {!confirmingMonthClose && (
                    <button
                      type="button"
                      onClick={() => {
                        setMonthCloseResult(null);
                        setConfirmingMonthClose(true);
                      }}
                      disabled={closeMonthLoading}
                      className="btn btn-primary"
                    >
                      <FlameIcon size={15} /> {closeMonthLoading ? 'Calculating...' : 'Evaluate & Close Cycle'}
                    </button>
                  )}
                </div>
              </div>

              {confirmingMonthClose && (
                <div
                  className="animate-fade-in"
                  style={{
                    marginTop: '1.1rem',
                    padding: '0.95rem 1.05rem',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--status-warning-bg)',
                    border: '1px solid var(--status-warning-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.85rem',
                  }}
                >
                  <div style={{ fontSize: '0.86rem', color: 'var(--text-primary)', flex: 1, minWidth: '220px' }}>
                    <strong>Confirm Month Close for {selectedMonthName} {resolvedCloseYear} (Month {selectedCloseMonth})?</strong>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.18rem' }}>
                      This writes immutable snapshots, updates penalty ledgers, and checks 100-pt party triggers.
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => setConfirmingMonthClose(false)}
                      disabled={closeMonthLoading}
                      className="btn btn-secondary"
                      style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleTriggerMonthClose}
                      disabled={closeMonthLoading}
                      className="btn btn-primary"
                      style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem' }}
                    >
                      {closeMonthLoading ? 'Executing...' : 'Confirm Close'}
                    </button>
                  </div>
                </div>
              )}

              {monthCloseResult && (
                <div
                  role="status"
                  style={{
                    marginTop: '1rem',
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    background: monthCloseResult.type === 'success' ? 'var(--status-safe-bg)' : 'var(--status-critical-bg)',
                    border: `1px solid ${monthCloseResult.type === 'success' ? 'var(--status-safe-border)' : 'var(--status-critical-border)'}`,
                    color: monthCloseResult.type === 'success' ? 'var(--status-safe)' : 'var(--status-critical)',
                    fontSize: '0.86rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                  }}
                >
                  {monthCloseResult.type === 'success' ? <CheckCircleIcon size={16} /> : <AlertTriangleIcon size={16} />}
                  <span>{monthCloseResult.text}</span>
                </div>
              )}
            </section>

            {/* 100-Pt Party Penalty Events */}
            <section className="spatial-panel" style={{ padding: '1.5rem 1.65rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  paddingBottom: '0.95rem',
                  borderBottom: '1px solid var(--border-subtle)',
                  marginBottom: '0.75rem',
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
                    Accountability Settlement
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.28rem', fontWeight: 800 }}>
                    100-Pt Party Penalty Events
                  </h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
                    Verify completed team parties to reset a member&apos;s penalty counter to 0.
                  </p>
                </div>

                <span className={`badge ${unpaidCount > 0 ? 'badge-warning' : 'badge-green'} num-tabular`}>
                  {unpaidCount} Unpaid
                </span>
              </div>

              {penaltyBanner && (
                <div
                  role="status"
                  style={{
                    marginBottom: '0.9rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    color: penaltyBanner.type === 'success' ? 'var(--status-safe)' : 'var(--status-critical)',
                    fontSize: '0.84rem',
                    background: penaltyBanner.type === 'success' ? 'var(--status-safe-bg)' : 'var(--status-critical-bg)',
                    padding: '0.7rem 0.9rem',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${penaltyBanner.type === 'success' ? 'var(--status-safe-border)' : 'var(--status-critical-border)'}`,
                  }}
                >
                  {penaltyBanner.type === 'success' ? <CheckCircleIcon size={16} /> : <AlertTriangleIcon size={16} />}
                  <span>{penaltyBanner.text}</span>
                </div>
              )}

              {penaltiesLoading ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', fontFamily: 'var(--font-mono)', padding: '0.75rem 0' }}>
                  Loading party penalty events...
                </p>
              ) : penaltyEvents.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '0.75rem 0 0.25rem' }}>
                  No 100-pt party events triggered yet.
                </p>
              ) : (
                <div>
                  {penaltyEvents.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className="hairline-row"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.85rem',
                        padding: '0.95rem 0',
                        borderBottom:
                          idx === penaltyEvents.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ minWidth: '200px', flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                            {ev.member?.name || 'Member'}
                          </strong>
                          <span className={`badge ${ev.paidAt ? 'badge-safe' : 'badge-critical'}`} style={{ fontSize: '0.68rem' }}>
                            {ev.paidAt ? 'Paid' : 'Unpaid'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {ev.note || 'Reached 100 penalty points — party penalty triggered.'}
                        </div>
                        <div
                          className="num-tabular"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.72rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.22rem',
                          }}
                        >
                          Triggered {new Date(ev.triggeredAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                          {ev.paidAt
                            ? ` · Paid ${new Date(ev.paidAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}`
                            : ''}
                        </div>
                      </div>

                      {!ev.paidAt && (
                        <button
                          type="button"
                          onClick={() => handleMarkPenaltyPaid(ev.id)}
                          disabled={payingEventId === ev.id}
                          className="btn btn-primary"
                          style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem' }}
                        >
                          {payingEventId === ev.id ? 'Updating...' : 'Mark Paid'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Locked Penalty Table Reference — Hairline Divided Strip */}
            <section className="spatial-panel" style={{ padding: 0, overflow: 'hidden' }}>
              <div
                style={{
                  padding: '1.35rem 1.65rem 1rem',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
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
                  Scoring Invariants
                </div>
                <h2 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 800 }}>
                  Locked Penalty Table Reference
                </h2>
              </div>

              <div className="penalty-reference-grid">
                {PENALTY_TIERS.map((tier) => (
                  <div key={tier.code} className="penalty-reference-cell">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '0.5rem',
                      }}
                    >
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.06em',
                          color: tier.color,
                        }}
                      >
                        {tier.label}
                      </span>
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.68rem',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {tier.code}
                      </span>
                    </div>
                    <div
                      className="font-display num-tabular"
                      style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}
                    >
                      {tier.range}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {tier.points}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
