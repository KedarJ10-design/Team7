'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { MONTH_NAMES, getCycleInfo } from '@/lib/constants';
import { Goal, Member } from '@/types';
import { LockIcon, ScaleIcon, CheckCircleIcon, AlertTriangleIcon, CalendarIcon } from '@/components/ui/Icons';
import { useFormDraft } from '@/hooks/useFormDraft';
import { playHapticSound } from '@/lib/sound';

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

export default function RegisterGoalsPage() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [cutoffDay, setCutoffDay] = useState(15);
  const cycleInfo = getCycleInfo(cutoffDay);
  const [existingGoals, setExistingGoals] = useState<Goal[]>([]);
  const [yearlyGoal, setYearlyGoal] = useState<Goal | null>(null);
  const [previousGoals, setPreviousGoals] = useState<Goal[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [cloning, setCloning] = useState(false);
  const goalsAbortRef = useRef<AbortController | null>(null);
  const goalsReqIdRef = useRef(0);

  // Persistent Form Drafts (localStorage auto-sync)
  const [title, setTitle, clearTitleDraft, hasTitleRestored] = useFormDraft('goal_title', '');
  const [target, setTarget, clearTargetDraft, hasTargetRestored] = useFormDraft('goal_target', '');
  const [goalType, setGoalType] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');
  const [deadline, setDeadline] = useState('');

  const isDraftActive = (hasTitleRestored || hasTargetRestored) && (Boolean(title) || Boolean(target));

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [currentMonth, setCurrentMonth] = useState(cycleInfo.cycleMonth);
  const [isLocked, setIsLocked] = useState(false);
  const monthName = MONTH_NAMES[cycleInfo.cycleMonth - 1] || 'Current Month';
  const displayYear = cycleInfo?.cycleYear ?? new Date().getFullYear();

  const loadMemberGoals = useCallback(async (memberId: string, month: number) => {
    if (goalsAbortRef.current) {
      goalsAbortRef.current.abort();
    }
    const controller = new AbortController();
    goalsAbortRef.current = controller;
    const reqId = ++goalsReqIdRef.current;

    try {
      const prevMonth = month === 1 ? 12 : month - 1;
      const [currentRes, prevRes, yearlyRes] = await Promise.all([
        fetch(`/api/goals?memberId=${memberId}&month=${month}`, { signal: controller.signal }),
        fetch(`/api/goals?memberId=${memberId}&month=${prevMonth}`, { signal: controller.signal }),
        fetch(`/api/goals?memberId=${memberId}&type=YEARLY`, { signal: controller.signal }),
      ]);
      if (reqId !== goalsReqIdRef.current) return;

      if (!currentRes.ok && !prevRes.ok && !yearlyRes.ok) {
        setExistingGoals([]);
        setPreviousGoals([]);
        setYearlyGoal(null);
        setErrorMsg('Failed to load goals for the selected member.');
        return;
      }

      const [currentData, prevData, yearlyData] = await Promise.all([
        currentRes.ok ? currentRes.json() : Promise.resolve({}),
        prevRes.ok ? prevRes.json() : Promise.resolve({}),
        yearlyRes.ok ? yearlyRes.json() : Promise.resolve({}),
      ]);
      if (reqId !== goalsReqIdRef.current) return;

      setExistingGoals(
        Array.isArray(currentData.goals)
          ? currentData.goals.filter((g: Goal) => g.type === 'MONTHLY')
          : []
      );
      setPreviousGoals(
        Array.isArray(prevData.goals)
          ? prevData.goals.filter((g: Goal) => g.type === 'MONTHLY')
          : []
      );
      setYearlyGoal(
        Array.isArray(yearlyData.goals)
          ? yearlyData.goals.find((g: Goal) => g.type === 'YEARLY') ?? null
          : null
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      console.error('Failed to load goals:', err);
      if (reqId === goalsReqIdRef.current) {
        setExistingGoals([]);
        setPreviousGoals([]);
        setYearlyGoal(null);
        setErrorMsg('Network error while loading goals.');
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function init() {
      try {
        const [sessionRes, membersRes, settingsRes] = await Promise.all([
          fetch('/api/auth/session', { signal: controller.signal }),
          fetch('/api/members', { signal: controller.signal }),
          fetch('/api/admin/settings', { signal: controller.signal }),
        ]);

        if (!membersRes.ok) {
          setLoadError('Failed to load goal registration data. Please retry.');
          return;
        }

        const [sessionData, membersData, settingsData] = await Promise.all([
          sessionRes.ok ? sessionRes.json() : Promise.resolve({}),
          membersRes.json(),
          settingsRes.ok ? settingsRes.json() : Promise.resolve({}),
        ]);
        if (controller.signal.aborted) return;

        setLoadError(null);
        const cDay = settingsData.settings?.cutoffDay || 15;
        setCutoffDay(cDay);
        const dynamicInfo = getCycleInfo(cDay);
        setCurrentMonth(dynamicInfo.cycleMonth);
        setIsLocked(!dynamicInfo.isRegistrationDay && !sessionData.isAdmin);

        setSession(sessionData);
        if (membersData.members) {
          setMembers(membersData.members);
          const defaultMemberId = sessionData.memberId || membersData.members[0]?.id;
          setSelectedMemberId(defaultMemberId);
          if (defaultMemberId) {
            await loadMemberGoals(defaultMemberId, dynamicInfo.cycleMonth);
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load goal registration data:', err);
        setLoadError('Network error while loading goal registration data.');
      } finally {
        if (!controller.signal.aborted) {
          setInitialLoading(false);
        }
      }
    }
    init();
    return () => {
      controller.abort();
      if (goalsAbortRef.current) {
        goalsAbortRef.current.abort();
      }
    };
  }, [loadMemberGoals, retryCounter]);

  const handlePreFillGoal = (prevGoal: Goal) => {
    setTitle(prevGoal.title);
    setTarget(prevGoal.target || '');
    setGoalType('MONTHLY');
    playHapticSound('step');
    setSuccessMsg(`Pre-filled "${prevGoal.title}". Tweak details and click "Register Goal" to confirm.`);
  };

  const handleCloneAllGoals = async () => {
    if (previousGoals.length === 0 || isLocked) return;
    setCloning(true);
    setErrorMsg('');
    setSuccessMsg('');
    playHapticSound('click');

    try {
      const res = await fetch('/api/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: selectedMemberId,
          type: 'MONTHLY',
          month: cycleInfo.cycleMonth,
          goals: previousGoals.map((g) => ({
            title: g.title,
            target: g.target,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to clone previous goals');
      }

      playHapticSound('success');
      setSuccessMsg(`Cloned ${data.count || previousGoals.length} goals with 0% initial progress.`);
      loadMemberGoals(selectedMemberId, cycleInfo.cycleMonth);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clone goals');
    } finally {
      setCloning(false);
    }
  };

  const handleMemberChange = (id: string) => {
    setSelectedMemberId(id);
    loadMemberGoals(id, currentMonth);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Goal title is required');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await fetch('/api/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: selectedMemberId,
          title: title.trim(),
          target: target.trim(),
          type: goalType,
          month: goalType === 'MONTHLY' ? cycleInfo.cycleMonth : null,
          deadline: deadline || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to create goal');
      }

      setSuccessMsg(
        goalType === 'YEARLY'
          ? 'Yearly objective saved!'
          : 'Goal registered successfully! Weight recalculated.'
      );
      clearTitleDraft();
      clearTargetDraft();
      setDeadline('');
      playHapticSound('success');
      loadMemberGoals(selectedMemberId, currentMonth);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to register goal');
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) {
    return (
      <div
        suppressHydrationWarning
        style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}
      >
        <main className="container" suppressHydrationWarning style={{ flex: 1, maxWidth: '820px', padding: '1.5rem 1rem' }}>
          <div className="skeleton-banner" suppressHydrationWarning />
          <div className="skeleton-card-lg" suppressHydrationWarning style={{ marginBottom: '1.5rem' }} />
          <div className="skeleton-row" suppressHydrationWarning />
        </main>
      </div>
    );
  }

  const canRegisterMonthly = !isLocked;
  const currentCount = existingGoals.length;
  const nextCount = currentCount + 1;
  const currentWeight = currentCount > 0 ? Math.round(100 / currentCount) : 0;
  const nextWeight = Math.round(100 / nextCount);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>

      <main className="container" style={{ flex: 1, maxWidth: '820px' }}>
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
            Goal Registration · {cycleInfo.cycleLabel} · {displayYear}
          </div>
          <h1
            className="font-display"
            style={{
              fontSize: 'clamp(1.85rem, 3.4vw, 2.5rem)',
              fontWeight: 800,
              lineHeight: 1.05,
            }}
          >
            Add Team Goals
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: '0.35rem' }}>
            Commit to 1–4 monthly goals with equal-weight scoring, or refine your yearly objective anytime.
          </p>
        </header>

        {/* Registration Window Notice */}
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
                setInitialLoading(true);
                setRetryCounter((c) => c + 1);
              }}
              className="btn btn-secondary"
              style={{ padding: '0.32rem 0.75rem', fontSize: '0.78rem' }}
            >
              Retry
            </button>
          </div>
        )}

        <section
          className="spatial-panel"
          style={{
            marginBottom: '1.35rem',
            padding: '1.35rem 1.5rem',
            borderLeft: `3px solid ${cycleInfo.isRegistrationDay
                ? 'var(--status-safe)'
                : session?.isAdmin
                  ? 'var(--status-warning)'
                  : 'var(--status-critical)'
              }`,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.9rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.85rem' }}>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <div className="font-display" style={{ fontWeight: 700, fontSize: '1.08rem', color: 'var(--text-primary)' }}>
                {cycleInfo.isRegistrationDay
                  ? `Monthly Registration Window Open Today (Day ${cutoffDay})`
                  : `Monthly Goal Registration Closed (${cycleInfo.cycleLabel})`}
              </div>
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '0.3rem', lineHeight: 1.55 }}>
                {cycleInfo.isRegistrationDay ? (
                  `Team members can register 1–4 monthly goals today for the new 30-day cycle (${cycleInfo.cycleLabel}).`
                ) : session?.isAdmin ? (
                  `Monthly registration opens for members on Day ${cutoffDay} of each cycle. Admin override is active — you can register goals anytime.`
                ) : (
                  <>
                    New monthly goals (1–4 recommended) can only be registered on <strong>Day {cutoffDay}</strong> of each cycle.
                    Your <strong>Yearly Objective</strong> remains open anytime below, and progress updates remain open until Day {cycleInfo.settlementDay} settlement.
                  </>
                )}
              </div>
            </div>

            <span
              className={`badge ${cycleInfo.isRegistrationDay
                  ? 'badge-safe'
                  : session?.isAdmin
                    ? 'badge-warning'
                    : 'badge-critical'
                }`}
            >
              {cycleInfo.isRegistrationDay ? (
                <>
                  <CalendarIcon size={13} /> Open Today (Day {cutoffDay})
                </>
              ) : session?.isAdmin ? (
                <>
                  <LockIcon size={13} /> Admin Override
                </>
              ) : (
                <>
                  <LockIcon size={13} /> Opens on Day {cutoffDay}
                </>
              )}
            </span>
          </div>

          {!canRegisterMonthly && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.6rem',
                paddingTop: '0.75rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              {session?.memberId && (
                <Link
                  href={`/member/${session.memberId}`}
                  className="btn btn-primary"
                  style={{ padding: '0.48rem 0.95rem', fontSize: '0.84rem' }}
                >
                  Update Existing Goals →
                </Link>
              )}
              {goalType === 'MONTHLY' && (
                <button
                  type="button"
                  onClick={() => setGoalType('YEARLY')}
                  className="btn btn-secondary"
                  style={{ padding: '0.48rem 0.95rem', fontSize: '0.84rem' }}
                >
                  Set Yearly Objective Instead
                </button>
              )}
            </div>
          )}
        </section>

        {/* 1-Click Habit Continuity Rollover */}
        {previousGoals.length > 0 && existingGoals.length === 0 && (
          <section
            className="spatial-panel animate-fade-in"
            style={{
              marginBottom: '1.35rem',
              padding: '1.35rem 1.5rem',
              borderLeft: '3px solid var(--accent-green)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '0.9rem',
                marginBottom: '0.95rem',
              }}
            >
              <div style={{ flex: 1, minWidth: '220px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
                  <h2 className="font-display" style={{ fontWeight: 800, fontSize: '1.08rem', color: 'var(--text-primary)' }}>
                    Habit Continuity Rollover
                  </h2>
                  <span
                    className="badge badge-green num-tabular"
                    style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem' }}
                  >
                    {previousGoals.length} {previousGoals.length === 1 ? 'habit' : 'habits'} from last cycle
                  </span>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.3rem', lineHeight: 1.5 }}>
                  Continuing your routine? Pre-fill individual goals below or clone all habits in one click (all progress starts clean at 0%).
                </p>
              </div>

              <button
                type="button"
                onClick={handleCloneAllGoals}
                disabled={isLocked || cloning}
                className="btn"
                style={{
                  fontSize: '0.84rem',
                  padding: '0.52rem 1rem',
                  background: 'var(--accent-green)',
                  color: 'var(--accent-green-ink)',
                  borderColor: 'var(--accent-green-border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {cloning ? 'Cloning...' : `Clone All ${previousGoals.length} Goals`}
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '0.45rem',
                alignItems: 'center',
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--border-subtle)',
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.68rem',
                  color: 'var(--accent-green)',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  marginRight: '0.2rem',
                }}
              >
                Or pre-fill:
              </span>
              {previousGoals.map((pg) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => handlePreFillGoal(pg)}
                  disabled={isLocked}
                  className="btn-quick"
                  style={{
                    background: 'var(--accent-green-soft)',
                    color: 'var(--accent-green)',
                    borderColor: 'var(--accent-green-border)',
                  }}
                  title="Click to load into the form below"
                >
                  {pg.title}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Goal Registration Form */}
        <section className="spatial-panel" style={{ marginBottom: '1.5rem', padding: '1.5rem 1.65rem' }}>
          {isDraftActive && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '0.75rem',
                padding: '0.65rem 0.9rem',
                marginBottom: '1.25rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-accent-subtle)',
                border: '1px solid var(--border-card-hover)',
                fontSize: '0.82rem',
              }}
            >
              <span style={{ color: 'var(--accent)', fontWeight: 600 }}>
                Draft auto-saved &amp; restored from your previous session
              </span>
              <button
                type="button"
                onClick={() => {
                  clearTitleDraft();
                  clearTargetDraft();
                }}
                className="btn-quick"
                style={{ padding: '0.22rem 0.6rem', fontSize: '0.75rem' }}
              >
                Clear Draft
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Member Selector */}
            <div>
              <label htmlFor="goal-member-select" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                Team Member
              </label>
              <select
                id="goal-member-select"
                className="input"
                value={selectedMemberId}
                onChange={(e) => handleMemberChange(e.target.value)}
                disabled={!session?.isAdmin && Boolean(session?.memberId)}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {session?.memberId === m.id ? '(You)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Goal Type Selector */}
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.45rem' }}>
                Goal Scope
              </label>
              <div className="scope-selector-grid">
                <label className={`scope-option-card ${goalType === 'MONTHLY' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="goalType"
                    checked={goalType === 'MONTHLY'}
                    onChange={() => setGoalType('MONTHLY')}
                    style={{ accentColor: 'var(--accent)', width: '17px', height: '17px', cursor: 'pointer' }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      Monthly Goal
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {monthName} Cycle · 1–4 goals · Safe Zone ≥ 75%
                    </div>
                  </div>
                </label>

                <label className={`scope-option-card ${goalType === 'YEARLY' ? 'active' : ''}`}>
                  <input
                    type="radio"
                    name="goalType"
                    checked={goalType === 'YEARLY'}
                    onChange={() => setGoalType('YEARLY')}
                    style={{ accentColor: 'var(--accent)', width: '17px', height: '17px', cursor: 'pointer' }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      Yearly Objective
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {displayYear} Milestone · Open Anytime · No Monthly Penalty
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Goal Title */}
            <div>
              <label htmlFor="goal-title-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                Goal Title *
              </label>
              <input
                id="goal-title-input"
                type="text"
                className="input"
                placeholder="e.g. Complete cloud certification exam"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isLocked && goalType === 'MONTHLY'}
                required
              />
            </div>

            {/* Target Description */}
            <div>
              <label htmlFor="goal-target-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                Target Details &amp; Criteria
              </label>
              <textarea
                id="goal-target-input"
                className="input"
                rows={2}
                placeholder="Define measurable acceptance criteria..."
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                disabled={isLocked && goalType === 'MONTHLY'}
              />
            </div>

            {/* Deadline for Yearly Goals */}
            {goalType === 'YEARLY' && (
              <div>
                <label htmlFor="goal-deadline-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                  Target Completion Date
                </label>
                <input
                  id="goal-deadline-input"
                  type="date"
                  className="input"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                />
              </div>
            )}

            {/* Equal Weight Calculation Preview */}
            {goalType === 'MONTHLY' && (
              <div
                style={{
                  padding: '0.95rem 1.05rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.84rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: 'var(--accent-green)',
                    marginBottom: '0.4rem',
                  }}
                >
                  <ScaleIcon size={14} /> Equal-Weight Rule (1–4 Monthly Goals)
                </div>
                <div style={{ color: 'var(--text-primary)' }}>
                  Currently registered:{' '}
                  <strong className="num-tabular">
                    {currentCount} {currentCount === 1 ? 'goal' : 'goals'}
                  </strong>{' '}
                  (<span className="num-tabular">{currentWeight}%</span> weight each).
                </div>
                <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  With this new goal:{' '}
                  <strong className="num-tabular">
                    {nextCount} {nextCount === 1 ? 'goal' : 'goals'}
                  </strong>{' '}
                  (<span className="num-tabular">{nextWeight}%</span> weight each).
                  {nextCount > 4 && (
                    <span style={{ color: 'var(--status-warning)', fontWeight: 600 }}>
                      {' '}· Tip: 1–4 focused goals keeps execution crisp.
                    </span>
                  )}
                </div>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  color: 'var(--status-critical)',
                  fontSize: '0.85rem',
                  background: 'var(--status-critical-bg)',
                  padding: '0.7rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--status-critical-border)',
                }}
              >
                <AlertTriangleIcon size={16} /> {errorMsg}
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  color: 'var(--status-safe)',
                  fontSize: '0.85rem',
                  background: 'var(--status-safe-bg)',
                  padding: '0.7rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--status-safe-border)',
                }}
              >
                <CheckCircleIcon size={16} /> {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (isLocked && goalType === 'MONTHLY')}
              className="btn btn-primary"
              style={{ padding: '0.85rem 1.25rem', fontSize: '0.95rem' }}
            >
              {loading ? (
                'Registering...'
              ) : isLocked && goalType === 'MONTHLY' ? (
                <>
                  <LockIcon size={15} /> Monthly Registration Closed (Opens on Day {cutoffDay})
                </>
              ) : goalType === 'YEARLY' ? (
                `+ Save ${displayYear} Yearly Objective`
              ) : session?.isAdmin && !cycleInfo.isRegistrationDay ? (
                '+ Register Goal (Admin Override)'
              ) : (
                '+ Register Monthly Goal'
              )}
            </button>
          </form>
        </section>

        {/* Existing Registered Goals — Flat Hairline Rows */}
        <section className="spatial-panel" style={{ padding: '1.45rem 1.65rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingBottom: '0.95rem',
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
                  color: 'var(--text-muted)',
                  marginBottom: '0.2rem',
                }}
              >
                Committed for {monthName}
              </div>
              <h2 className="font-display" style={{ fontSize: '1.22rem', fontWeight: 800 }}>
                Registered Goals (<span className="num-tabular">{existingGoals.length}</span>)
              </h2>
            </div>

            {session?.memberId && selectedMemberId === session.memberId && existingGoals.length > 0 && (
              <Link
                href={`/member/${session.memberId}`}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}
              >
                Update Existing Goals →
              </Link>
            )}
          </div>

          {yearlyGoal && (
            <div
              style={{
                marginTop: '1rem',
                marginBottom: '0.5rem',
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--accent)',
                  marginBottom: '0.2rem',
                }}
              >
                {displayYear} Yearly Objective{yearlyGoal.deadline ? ` · Target ${yearlyGoal.deadline}` : ''}
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.94rem', color: 'var(--text-primary)' }}>
                {yearlyGoal.title}
              </div>
              {yearlyGoal.target && (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.18rem', lineHeight: 1.45 }}>
                  {yearlyGoal.target}
                </p>
              )}
            </div>
          )}

          {existingGoals.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', padding: '1.1rem 0 0.25rem', fontSize: '0.88rem' }}>
              No monthly goals registered for this member yet.
            </p>
          ) : (
            <div>
              {existingGoals.map((g, idx) => (
                <div
                  key={g.id}
                  className="hairline-row"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '0.85rem',
                    padding: '0.95rem 0',
                    borderBottom:
                      idx === existingGoals.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', minWidth: 0, flex: 1 }}>
                    <span
                      className="num-tabular"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                        paddingTop: '0.16rem',
                        flexShrink: 0,
                      }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>{g.title}</strong>
                      {g.target && (
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.45 }}>
                          {g.target}
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="badge badge-safe num-tabular">
                    {Math.round(100 / existingGoals.length)}% weight
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
