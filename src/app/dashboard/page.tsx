'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Avatar } from '@/components/Avatar';
import { useAppShell } from '@/components/AppShell';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressModal } from '@/components/ProgressModal';
import { RollingNumber } from '@/components/ui/RollingNumber';
import {
  CheckCircleIcon,
  ShieldCheckIcon,
  TargetIcon,
} from '@/components/ui/Icons';
import { MemberDashboardData, MonthCycleState, PenaltyPointValues, PenaltyThresholds } from '@/types';
import { MONTH_NAMES, MONTH_SHORT, getCycleInfo } from '@/lib/constants';
import { DEFAULT_PENALTY_POINTS, DEFAULT_THRESHOLDS } from '@/lib/scoring';
import { CheerButton } from '@/components/CheerButton';
import { CycleMonthSelector } from '@/components/CycleMonthSelector';
import { fireConfetti } from '@/lib/confetti';
import { playHapticSound } from '@/lib/sound';
import { SocialRecapModal } from '@/components/SocialRecapModal';

const TeamRadar = dynamic(
  () => import('@/components/charts/TeamRadar').then((mod) => mod.TeamRadar),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          height: '320px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-muted)',
          fontSize: '0.86rem',
          fontFamily: 'var(--font-mono)',
        }}
      >
        Loading Radar Telemetry...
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

interface ActiveGoalModalState {
  id: string;
  title: string;
  currentProgress: number;
}

const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

function getProgressColor(percent: number, thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS): string {
  if (percent >= thresholds.safe) return 'var(--status-safe)';
  if (percent >= thresholds.warning) return 'var(--status-warning)';
  if (percent > thresholds.danger) return 'var(--status-danger)';
  return 'var(--status-critical)';
}

function getPenaltyColor(points: number, penaltyThreshold: number = 100): string {
  const safeCap = Math.max(1, penaltyThreshold);
  const ratio = points / safeCap;
  if (points === 0) return 'var(--status-safe)';
  if (ratio >= 0.75) return 'var(--status-critical)';
  if (ratio >= 0.5) return 'var(--status-danger)';
  return 'var(--status-warning)';
}

function getStandingMeta(
  member: MemberDashboardData,
  pointsConfig: PenaltyPointValues = DEFAULT_PENALTY_POINTS
): {
  badgeLabel: string;
  shortLabel: string;
  badgeClass: string;
  color: string;
} {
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
    return {
      badgeLabel: `Safe · ${pts} pts`,
      shortLabel: 'Safe',
      badgeClass: 'badge-safe',
      color: 'var(--status-safe)',
    };
  }
  if (member.status === 'warning') {
    return {
      badgeLabel: `${pts} pts`,
      shortLabel: `${pts} pts`,
      badgeClass: 'badge-warning',
      color: 'var(--status-warning)',
    };
  }
  if (member.status === 'danger') {
    return {
      badgeLabel: `${pts} pts`,
      shortLabel: `${pts} pts`,
      badgeClass: 'badge-danger',
      color: 'var(--status-danger)',
    };
  }
  return {
    badgeLabel: `${pts} pts`,
    shortLabel: `${pts} pts`,
    badgeClass: 'badge-critical',
    color: 'var(--status-critical)',
  };
}

export default function DashboardPage() {
  const { setRecapHandler } = useAppShell();
  const prefersReducedMotion = useReducedMotion();
  const [cutoffDay, setCutoffDay] = useState(15);
  const cycleInfo = getCycleInfo(cutoffDay);
  const [members, setMembers] = useState<MemberDashboardData[]>([]);
  const [topScorer, setTopScorer] = useState<MemberDashboardData | null>(null);
  const [rewardProgress, setRewardProgress] = useState(0);
  const [currentMonth, setCurrentMonth] = useState(10);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [availableMonths, setAvailableMonths] = useState<number[]>([]);
  const [cycleState, setCycleState] = useState<MonthCycleState | null>(null);
  const [activeCycleGoalTitles, setActiveCycleGoalTitles] = useState<string[]>([]);
  const [thresholds, setThresholds] = useState<PenaltyThresholds>(DEFAULT_THRESHOLDS);
  const [pointsConfig, setPointsConfig] = useState<PenaltyPointValues>(DEFAULT_PENALTY_POINTS);
  const [penaltyThreshold, setPenaltyThreshold] = useState(100);
  const [carryingGoalId, setCarryingGoalId] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [filter, setFilter] = useState<'all' | 'safe' | 'risk'>('all');
  const [activeView, setActiveView] = useState<'roster' | 'radar'>('roster');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  const [recapInitialTab, setRecapInitialTab] = useState<'visual' | 'whatsapp'>('visual');
  const [activeGoalModal, setActiveGoalModal] = useState<ActiveGoalModalState | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const openRecapModal = useCallback((tab: 'visual' | 'whatsapp' = 'visual') => {
    playHapticSound('click');
    setRecapInitialTab(tab);
    setIsRecapOpen(true);
  }, []);

  // Register recap handler with persistent AppShell Navbar
  useEffect(() => {
    setRecapHandler(() => openRecapModal('visual'));
    return () => setRecapHandler(null);
  }, [setRecapHandler, openRecapModal]);

  const applyMembersPayload = useCallback((membersData: Record<string, unknown>) => {
    if (Array.isArray(membersData.members)) {
      setMembers(membersData.members as MemberDashboardData[]);
      setTopScorer((membersData.topScorer as MemberDashboardData | null) ?? null);
      setRewardProgress(typeof membersData.rewardProgress === 'number' ? membersData.rewardProgress : 0);
      const curM = typeof membersData.currentMonth === 'number' ? membersData.currentMonth : 10;
      setCurrentMonth(curM);
      setSelectedMonth(typeof membersData.selectedMonth === 'number' ? membersData.selectedMonth : curM);
      if (typeof membersData.selectedYear === 'number') {
        setSelectedYear(membersData.selectedYear);
      }
      setAvailableMonths(Array.isArray(membersData.availableMonths) ? (membersData.availableMonths as number[]) : []);
      setCycleState((membersData.cycleState as MonthCycleState | null) || null);
      setActiveCycleGoalTitles(
        Array.isArray(membersData.activeCycleGoalTitles)
          ? (membersData.activeCycleGoalTitles as string[])
          : []
      );
    }
    if (typeof membersData.cutoffDay === 'number') {
      setCutoffDay(membersData.cutoffDay);
    }
    if (membersData.thresholds && typeof membersData.thresholds === 'object') {
      setThresholds(membersData.thresholds as PenaltyThresholds);
    }
    if (membersData.penaltyPoints && typeof membersData.penaltyPoints === 'object') {
      setPointsConfig(membersData.penaltyPoints as PenaltyPointValues);
    }
    if (typeof membersData.penaltyThreshold === 'number' && membersData.penaltyThreshold > 0) {
      setPenaltyThreshold(membersData.penaltyThreshold);
    }
  }, []);

  const fetchMembers = useCallback(
    async (monthOverride?: number, yearOverride?: number | null) => {
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const reqId = ++requestIdRef.current;

      try {
        const targetMonth = monthOverride !== undefined ? monthOverride : selectedMonth;
        const targetYear = yearOverride !== undefined ? yearOverride : selectedYear;
        const qs = new URLSearchParams();
        if (targetMonth) qs.set('month', String(targetMonth));
        if (targetYear) qs.set('year', String(targetYear));
        const url = qs.toString() ? `/api/members?${qs.toString()}` : '/api/members';
        const membersRes = await fetch(url, { signal: controller.signal });
        if (!membersRes.ok) {
          if (reqId === requestIdRef.current) {
            setLoadError('Could not load syndicate data. Please try again.');
          }
          return;
        }
        const membersData = await membersRes.json();
        if (reqId !== requestIdRef.current) return;
        setLoadError(null);
        applyMembersPayload(membersData);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to refresh dashboard:', err);
        if (reqId === requestIdRef.current) {
          setLoadError('Network error while loading dashboard data.');
        }
      }
    },
    [selectedMonth, selectedYear, applyMembersPayload]
  );

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(message);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const handleSelectMonth = useCallback(
    async (month: number) => {
      // Let backend resolve the right year for the chosen cycle month instead of carrying over stale selectedYear
      await fetchMembers(month, null);
    },
    [fetchMembers]
  );

  const handleCarryOverGoal = useCallback(
    async (goal: { id: string; title: string }) => {
      setCarryingGoalId(goal.id);
      playHapticSound('click');
      try {
        const res = await fetch(`/api/goals/${goal.id}/carry-over`, {
          method: 'POST',
        });
        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || 'Could not carry over goal');
          return;
        }
        playHapticSound('success');
        showToast(`Carried over "${goal.title}" to live cycle (0%)`);
        await fetchMembers(selectedMonth ?? currentMonth);
      } catch (err) {
        console.error('Carry over failed:', err);
        showToast('Failed to carry over goal');
      } finally {
        setCarryingGoalId(null);
      }
    },
    [fetchMembers, selectedMonth, currentMonth, showToast]
  );

  const handleProgressSuccess = async (newProgress: number) => {
    const goal = activeGoalModal;
    setActiveGoalModal(null);

    if (goal) {
      showToast(`${goal.title} updated to ${newProgress}%`);
    }

    await fetchMembers(selectedMonth ?? currentMonth);
  };

  useEffect(() => {
    const controller = new AbortController();
    const reqId = ++requestIdRef.current;

    async function init() {
      try {
        const params =
          typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
        const paramMonth = params ? Number(params.get('month')) : NaN;
        const paramYear = params ? Number(params.get('year')) : NaN;
        const validInitialMonth =
          Number.isInteger(paramMonth) && paramMonth >= 1 && paramMonth <= 12
            ? paramMonth
            : null;
        const validInitialYear =
          Number.isInteger(paramYear) && paramYear >= 2020 && paramYear <= 2100
            ? paramYear
            : null;
        const initQs = new URLSearchParams();
        if (validInitialMonth) initQs.set('month', String(validInitialMonth));
        if (validInitialYear) initQs.set('year', String(validInitialYear));
        const membersUrl = initQs.toString()
          ? `/api/members?${initQs.toString()}`
          : '/api/members';

        const [sessionRes, membersRes] = await Promise.all([
          fetch('/api/auth/session', { signal: controller.signal }),
          fetch(membersUrl, { signal: controller.signal }),
        ]);

        if (reqId !== requestIdRef.current) return;

        if (sessionRes.ok) {
          const sessionData = await sessionRes.json();
          setSession(sessionData);
        }

        if (!membersRes.ok) {
          setLoadError('Failed to load syndicate dashboard.');
          return;
        }

        const membersData = await membersRes.json();
        if (reqId !== requestIdRef.current) return;
        setLoadError(null);
        applyMembersPayload(membersData);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load dashboard:', err);
        if (reqId === requestIdRef.current) {
          setLoadError('Network error while loading dashboard.');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    }
    init();
    return () => {
      controller.abort();
      if (fetchAbortRef.current) {
        fetchAbortRef.current.abort();
      }
    };
  }, [applyMembersPayload]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const displayMonth = selectedMonth ?? currentMonth;
  const isViewingLiveCycle = cycleState ? cycleState.isActiveCycle : displayMonth === currentMonth;
  const canEditDisplayedCycle = cycleState ? cycleState.canEditProgress : true;
  const canCarryOver = cycleInfo.isRegistrationDay || Boolean(session?.isAdmin);
  const monthName = MONTH_NAMES[displayMonth - 1] || 'Current Cycle';
  const activeCycleLabel = cycleState?.cycleLabel || cycleInfo.cycleLabel;
  const displayYear = selectedYear ?? cycleInfo.cycleYear ?? new Date().getFullYear();
  const memberCycleQuery = isViewingLiveCycle ? '' : `?month=${displayMonth}&year=${displayYear}`;
  const endDate = `${MONTH_SHORT[cycleInfo.cycleEndMonth - 1]} ${cycleInfo.settlementDay}`;
  const daysRemaining = cycleInfo.daysLeft;

  if (loading) {
    return (
      <div
        suppressHydrationWarning
        style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}
      >
        <main className="container" suppressHydrationWarning style={{ flex: 1 }}>
          <div className="skeleton-banner" suppressHydrationWarning />
          <div className="workspace-split" suppressHydrationWarning>
            <div className="skeleton-card-lg" style={{ height: '420px' }} suppressHydrationWarning />
            <div className="skeleton-card-lg" style={{ height: '420px' }} suppressHydrationWarning />
          </div>
        </main>
      </div>
    );
  }

  const totalMembers = members.length;
  const totalPercent = members.reduce((acc, m) => acc + m.monthlyPercent, 0);
  const teamAverage = totalMembers > 0 ? Math.round(totalPercent / totalMembers) : 0;
  const safeCount = members.filter((m) => m.status === 'safe').length;
  const riskCount = totalMembers - safeCount;

  // Compute canonical cycle standings (01..07) sorted by monthlyPercent desc, then yearlyScore desc
  const rankedMembers = [...members].sort((a, b) => {
    if (b.monthlyPercent !== a.monthlyPercent) return b.monthlyPercent - a.monthlyPercent;
    if (b.yearlyScore !== a.yearlyScore) return b.yearlyScore - a.yearlyScore;
    return a.penaltyPoints - b.penaltyPoints;
  });

  const cycleRankById = new Map<string, number>();
  rankedMembers.forEach((m, index) => {
    cycleRankById.set(m.id, index + 1);
  });

  const displayedMembers = rankedMembers.filter((m) => {
    if (filter === 'safe') return m.status === 'safe';
    if (filter === 'risk') return m.status !== 'safe';
    return true;
  });

  const seasonRankedMembers = [...members].sort((a, b) => {
    if (b.yearlyScore !== a.yearlyScore) return b.yearlyScore - a.yearlyScore;
    return b.monthlyPercent - a.monthlyPercent;
  });

  // Self member for Left Focus Cockpit (or null for unbound admin)
  const selfMember = session?.memberId
    ? members.find((m) => m.id === session.memberId) ?? null
    : null;
  const selfStatus = selfMember ? getStandingMeta(selfMember, pointsConfig) : null;
  const selfRemainingToSafe = selfMember
    ? Math.max(0, thresholds.safe - selfMember.monthlyPercent)
    : 0;

  const sortedSelfGoals = selfMember?.goals
    ? [...selfMember.goals].sort((a, b) => {
        const tierA = a.currentProgress < thresholds.safe ? 0 : a.currentProgress < 100 ? 1 : 2;
        const tierB = b.currentProgress < thresholds.safe ? 0 : b.currentProgress < 100 ? 1 : 2;
        if (tierA !== tierB) return tierA - tierB;
        return a.currentProgress - b.currentProgress;
      })
    : [];

  const selfSafeGoalsCount = sortedSelfGoals.filter((g) => g.currentProgress >= thresholds.safe).length;

  // Highest-risk member for the Party Fund Meter (always uses active-cycle locked/projected split)
  const highestRiskMember =
    members.length > 0
      ? [...members].sort((a, b) => {
          if (b.penaltyPoints !== a.penaltyPoints) return b.penaltyPoints - a.penaltyPoints;
          return a.monthlyPercent - b.monthlyPercent;
        })[0]
      : null;

  const safePenaltyCap = Math.max(1, penaltyThreshold);
  const highestRiskTotal = highestRiskMember?.penaltyPoints ?? 0;
  const highestRiskLocked =
    highestRiskMember && typeof highestRiskMember.lockedPenaltyPoints === 'number'
      ? Math.max(0, highestRiskMember.lockedPenaltyPoints)
      : 0;
  const highestRiskProjected = Math.max(0, highestRiskTotal - highestRiskLocked);
  const lockedBarWidth = Math.min(100, Math.round((highestRiskLocked / safePenaltyCap) * 100));
  const projectedBarWidth = Math.min(
    100 - lockedBarWidth,
    Math.round((highestRiskProjected / safePenaltyCap) * 100)
  );

  const radarData = members.map((m) => ({
    name: m.name,
    percent: m.monthlyPercent,
    status: m.status,
    monthPenalty: m.monthPenalty,
  }));

  const isPrizeUnlocked = totalMembers > 0 && rewardProgress === totalMembers;

  const filterOptions: Array<{ key: 'all' | 'safe' | 'risk'; label: string }> = [
    { key: 'all', label: `All (${totalMembers})` },
    { key: 'safe', label: `Safe (${safeCount})` },
    { key: 'risk', label: `Needs Push (${riskCount})` },
  ];

  const viewOptions: Array<{ key: 'roster' | 'radar'; label: string }> = [
    { key: 'roster', label: 'Roster' },
    { key: 'radar', label: 'Radar' },
  ];

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>

      <main className="container" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {loadError && (
          <div
            role="alert"
            className="spatial-panel"
            style={{
              padding: '0.85rem 1.1rem',
              background: 'var(--status-critical-bg)',
              border: '1px solid var(--status-critical-border)',
              color: 'var(--status-critical)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap',
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => fetchMembers(displayMonth)}
              className="btn btn-secondary"
              style={{ padding: '0.32rem 0.75rem', fontSize: '0.78rem' }}
            >
              Retry
            </button>
          </div>
        )}

        {/* 1. Unified Architectural Command Strip */}
        <section
          className="spatial-panel command-strip command-strip-hero"
          aria-label="Cycle Masthead and Team Telemetry"
        >
          {/* Left: Cycle Masthead */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', minWidth: 0 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.68rem',
                fontWeight: 600,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'var(--text-muted)',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: isViewingLiveCycle
                    ? 'var(--accent-highlight)'
                    : cycleState?.status === 'grace'
                    ? 'var(--status-warning)'
                    : 'var(--text-muted)',
                  flexShrink: 0,
                }}
              />
              <span>{activeCycleLabel}</span>
            </div>

            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(1.55rem, 2.5vw, 2.05rem)',
                fontWeight: 800,
                letterSpacing: '-0.03em',
                lineHeight: 1.05,
                color: 'var(--text-primary)',
              }}
            >
              {monthName} {displayYear}
            </h1>

            <div
              className="num-tabular"
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.65rem',
                marginTop: '0.15rem',
              }}
            >
              {isViewingLiveCycle ? (
                <>
                  <span
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: 500,
                      color: cycleInfo.isRegistrationDay ? 'var(--accent-highlight)' : 'var(--text-secondary)',
                    }}
                  >
                    {cycleInfo.isRegistrationDay
                      ? 'Registration Open Today'
                      : `Cycle ends ${endDate} · ${daysRemaining}d left`}
                  </span>

                  {cycleInfo.isRegistrationDay && (
                    <Link
                      href="/goals/register"
                      className="btn"
                      style={{
                        height: '32px',
                        padding: '0 0.85rem',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--accent-highlight)',
                        color: 'var(--accent-highlight-ink)',
                      }}
                    >
                      Register Goals →
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 500,
                      color: cycleState?.status === 'grace' ? 'var(--status-warning)' : 'var(--text-secondary)',
                    }}
                  >
                    {cycleState?.status === 'grace'
                      ? `Grace Window (${cycleState.graceDaysLeft}d left) · Edits recalculate score`
                      : `Closed Archive · ${cycleState?.reason || 'Historical cycle'}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectMonth(currentMonth)}
                    className="btn-quick hero-utility-btn-accent"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '0.24rem 0.65rem',
                    }}
                  >
                    Back to Live Cycle →
                  </button>
                </>
              )}
            </div>

            {availableMonths.length > 0 && (
              <div style={{ marginTop: '0.45rem' }}>
                <CycleMonthSelector
                  availableMonths={availableMonths}
                  selectedMonth={displayMonth}
                  currentMonth={currentMonth}
                  cycleState={cycleState}
                  onSelectMonth={handleSelectMonth}
                  layoutIdPrefix="dashboard-month"
                  compact={true}
                />
              </div>
            )}
          </div>

          {/* Right: Live Team Telemetry Strip + Utility Actions */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1.1rem',
              flexWrap: 'wrap',
              minWidth: 0,
            }}
          >
            {/* 3 Hairline-Separated Readouts */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '1.15rem',
                flexWrap: 'wrap',
                flex: '1 1 260px',
                minWidth: 0,
              }}
            >
              {/* Readout 1: Team Pulse */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minWidth: '108px' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.64rem',
                    fontWeight: 600,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}
                >
                  Team Pulse
                </span>
                <div
                  className="font-display num-tabular"
                  style={{
                    fontSize: '1.55rem',
                    fontWeight: 800,
                    lineHeight: 1.05,
                    letterSpacing: '-0.03em',
                    color: teamAverage >= thresholds.safe ? 'var(--accent-highlight)' : 'var(--text-primary)',
                  }}
                >
                  <RollingNumber value={teamAverage} suffix="%" />
                </div>
                <span
                  className="num-tabular"
                  style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', fontWeight: 500 }}
                >
                  {safeCount}/{totalMembers || 7} in Safe Zone
                </span>
              </div>

              <span className="command-divider" aria-hidden="true" />

              {/* Readout 2: 100-Pt Party Fund */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.28rem',
                  flex: '1 1 160px',
                  maxWidth: '240px',
                  minWidth: '140px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '0.4rem',
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.64rem',
                      fontWeight: 600,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                    }}
                  >
                    {penaltyThreshold}-Pt Party Fund
                  </span>
                  <span
                    className="num-tabular"
                    style={{
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color:
                        highestRiskTotal === 0
                          ? 'var(--accent-highlight)'
                          : getPenaltyColor(highestRiskTotal, penaltyThreshold),
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <RollingNumber value={highestRiskTotal} /> / {penaltyThreshold} pts
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '0.4rem',
                    fontSize: '0.78rem',
                  }}
                >
                  <span
                    style={{
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {highestRiskMember && highestRiskTotal > 0 ? highestRiskMember.name : 'All Clear'}
                  </span>
                  {highestRiskProjected > 0 && (
                    <span
                      className="num-tabular"
                      style={{ fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}
                    >
                      +{highestRiskProjected} proj
                    </span>
                  )}
                </div>

                <div className="party-meter">
                  <div
                    className="party-meter-track"
                    style={{
                      background: 'var(--track-bg)',
                      borderColor: 'var(--track-border)',
                    }}
                    title={
                      highestRiskMember
                        ? `${highestRiskMember.name}: ${highestRiskLocked} locked + ${highestRiskProjected} projected = ${highestRiskTotal} / ${penaltyThreshold} pts`
                        : `0 / ${penaltyThreshold} pts`
                    }
                  >
                    {lockedBarWidth > 0 && (
                      <div
                        className="party-meter-locked"
                        style={{
                          width: `${lockedBarWidth}%`,
                          background: getPenaltyColor(highestRiskTotal, penaltyThreshold),
                        }}
                      />
                    )}
                    {projectedBarWidth > 0 && (
                      <div
                        className="party-meter-projected"
                        style={{ width: `${projectedBarWidth}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>

              <span className="command-divider" aria-hidden="true" />

              {/* Readout 3: 7/7 Team Prize */}
              <div
                onClick={() => {
                  if (isPrizeUnlocked) {
                    playHapticSound('success');
                    fireConfetti({ theme: 'team', particleCount: 110 });
                  }
                }}
                role={isPrizeUnlocked ? 'button' : undefined}
                tabIndex={isPrizeUnlocked ? 0 : undefined}
                onKeyDown={(e) => {
                  if (isPrizeUnlocked && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    playHapticSound('success');
                    fireConfetti({ theme: 'team', particleCount: 110 });
                  }
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.32rem',
                  cursor: isPrizeUnlocked ? 'pointer' : 'default',
                }}
                title={
                  isPrizeUnlocked
                    ? 'All 7 members reached 100%. Click to celebrate.'
                    : 'Unlocks when all 7 members reach 100%'
                }
              >
                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.64rem',
                      fontWeight: 600,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                    }}
                  >
                    7/7 Team Prize
                  </span>
                  <span
                    className="num-tabular"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      color: isPrizeUnlocked ? 'var(--accent-highlight)' : 'var(--text-primary)',
                    }}
                  >
                    {rewardProgress}/{totalMembers || 7}
                  </span>
                </div>

                <div className="prize-dots" aria-label={`Team Prize progress: ${rewardProgress} of ${totalMembers || 7} at 100 percent`}>
                  {members.map((m) => {
                    const hit100 =
                      typeof m.isCompleteForPrize === 'boolean'
                        ? m.isCompleteForPrize
                        : m.monthlyPercent === 100;
                    return (
                      <span
                        key={m.id}
                        className={`prize-dot ${hit100 ? 'prize-dot-safe' : ''}`}
                        title={`${m.name}: ${m.monthlyPercent}%`}
                        aria-label={`${m.name}: ${m.monthlyPercent}%`}
                        style={{
                          width: '24px',
                          height: '24px',
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.66rem',
                          fontWeight: hit100 ? 700 : 600,
                          background: hit100 ? undefined : 'var(--bg-secondary)',
                          borderColor: hit100 ? undefined : 'var(--track-border)',
                          color: hit100 ? 'var(--cta-text)' : 'var(--text-secondary)',
                        }}
                      >
                        {m.name.charAt(0).toUpperCase()}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Utility Actions */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0, flexWrap: 'wrap' }}>
              {session?.isAdmin && (
                <a
                  href={`/api/export/csv?month=${displayMonth}&year=${displayYear}`}
                  download
                  onClick={() => playHapticSound('click')}
                  className="btn-quick hero-utility-btn"
                  title={`Export ${monthName} ${displayYear} CSV`}
                >
                  CSV
                </a>
              )}
              <button
                type="button"
                onClick={() => openRecapModal('visual')}
                className="btn-quick hero-utility-btn"
                title="Open Social Recap Card"
              >
                Recap
              </button>
              <button
                type="button"
                onClick={() => openRecapModal('whatsapp')}
                className="btn-quick hero-utility-btn-accent"
                title="Generate WhatsApp Pulse Broadcast"
              >
                WhatsApp
              </button>
            </div>
          </div>
        </section>

        {/* 2. Asymmetric 2-Column Workspace: Left My Focus Cockpit | Right Syndicate 01-07 Roster */}
        <div className="workspace-split">
          {/* LEFT COLUMN: My Focus Cockpit */}
          <section className="spatial-panel panel-accent-self" aria-label="My Focus Cockpit" style={{ padding: '1.35rem 1.4rem' }}>
            {selfMember && selfStatus ? (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {/* Cockpit Top Bar */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.85rem',
                        marginBottom: '1.1rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', minWidth: 0 }}>
                        <Avatar
                          name={selfMember.name}
                          color={selfMember.avatarColor}
                          size="md"
                        />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <h2
                              className="font-display"
                              style={{
                                fontSize: '1.2rem',
                                fontWeight: 700,
                                letterSpacing: '-0.02em',
                                color: 'var(--text-primary)',
                                lineHeight: 1.15,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {selfMember.name}
                            </h2>
                            <span
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.62rem',
                                fontWeight: 700,
                                letterSpacing: '0.07em',
                                color: 'var(--accent)',
                                background: 'var(--bg-accent-subtle)',
                                padding: '0.14rem 0.42rem',
                                borderRadius: '4px',
                                flexShrink: 0,
                              }}
                            >
                              YOU
                            </span>
                          </div>
                          <div
                            className="num-tabular"
                            style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.18rem' }}
                          >
                            {selfMember.goalCount} active {selfMember.goalCount === 1 ? 'goal' : 'goals'} · Season {selfMember.yearlyScore} pts
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.35rem', flexShrink: 0 }}>
                        <div
                          className="font-display num-tabular"
                          style={{
                            fontSize: '2.1rem',
                            fontWeight: 800,
                            lineHeight: 0.95,
                            letterSpacing: '-0.04em',
                            color: getProgressColor(selfMember.monthlyPercent, thresholds),
                          }}
                        >
                          <RollingNumber value={selfMember.monthlyPercent} suffix="%" />
                        </div>
                        <span className={`badge num-tabular ${selfStatus.badgeClass}`}>
                          <span className="badge-dot" />
                          {selfStatus.badgeLabel}
                        </span>
                      </div>
                    </div>

                    {/* Razor-sharp Bullet-Graph Standing Meter */}
                    <ProgressBar
                      progress={selfMember.monthlyPercent}
                      height={10}
                      variant="meter"
                      showMilestones={true}
                      showStatusChip={false}
                      labelPrefix="Cycle Standing"
                      safeThreshold={thresholds.safe}
                      warningThreshold={thresholds.warning}
                    />

                    {/* Concise Pace Line + Penalty Fund Tally */}
                    <div
                      className="num-tabular"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                        marginTop: '0.7rem',
                        fontSize: '0.78rem',
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          color: selfMember.status === 'safe' ? 'var(--status-safe)' : 'var(--text-secondary)',
                        }}
                      >
                        {selfMember.status === 'safe'
                          ? `Safe Zone secured · ${pointsConfig.safe} penalty pts`
                          : `+${Math.max(1, selfRemainingToSafe)}% to reach ${thresholds.safe}% Safe Zone`}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontSize: '0.74rem' }}>
                        Fund{' '}
                        <strong style={{ color: getPenaltyColor(selfMember.penaltyPoints, penaltyThreshold) }}>
                          {selfMember.penaltyPoints} / {penaltyThreshold} pts
                        </strong>
                      </span>
                    </div>

                    {/* Hairline Divider -> Your Monthly Goals */}
                    <div
                      style={{
                        marginTop: '1.15rem',
                        paddingTop: '1rem',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '0.55rem',
                        }}
                      >
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            letterSpacing: '0.07em',
                            textTransform: 'uppercase',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {isViewingLiveCycle ? 'Your Monthly Goals' : `Your ${monthName} Goals`}
                        </span>
                        {sortedSelfGoals.length > 0 && (
                          <span
                            className="num-tabular"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              color:
                                selfSafeGoalsCount === sortedSelfGoals.length
                                  ? 'var(--status-safe)'
                                  : 'var(--text-muted)',
                            }}
                          >
                            {selfSafeGoalsCount}/{sortedSelfGoals.length} safe
                          </span>
                        )}
                      </div>

                      {sortedSelfGoals.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          {sortedSelfGoals.map((g) => {
                            const goalColor = getProgressColor(g.currentProgress, thresholds);
                            const clamped = Math.max(0, Math.min(100, g.currentProgress));
                            const alreadyInActive = activeCycleGoalTitles.includes(
                              g.title.trim().toLowerCase()
                            );
                            const openGoalModal = () => {
                              if (!canEditDisplayedCycle) return;
                              playHapticSound('click');
                              setActiveGoalModal({
                                id: g.id,
                                title: g.title,
                                currentProgress: g.currentProgress,
                              });
                            };
                            return (
                              <div
                                key={g.id}
                                className="cockpit-goal-row"
                                style={{
                                  width: '100%',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={openGoalModal}
                                  disabled={!canEditDisplayedCycle}
                                  title={g.title}
                                  style={{
                                    flex: '1 1 0%',
                                    minWidth: 0,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.85rem',
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    textAlign: 'left',
                                    color: 'inherit',
                                    cursor: canEditDisplayedCycle ? 'pointer' : 'default',
                                  }}
                                >
                                  <div
                                    style={{
                                      flex: '1 1 0%',
                                      minWidth: 0,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      gap: '0.42rem',
                                    }}
                                  >
                                    <span
                                      title={g.title}
                                      style={{
                                        fontSize: '0.88rem',
                                        fontWeight: 600,
                                        color: 'var(--text-primary)',
                                        whiteSpace: 'nowrap',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        display: 'block',
                                      }}
                                    >
                                      {g.title}
                                    </span>

                                    {/* Slim inline goal bar with 75% tick */}
                                    <div
                                      aria-hidden="true"
                                      style={{
                                        position: 'relative',
                                        width: '100%',
                                        height: '4px',
                                        borderRadius: '9999px',
                                        background: 'var(--track-bg)',
                                      }}
                                    >
                                      <div
                                        style={{
                                          width: `${clamped}%`,
                                          height: '100%',
                                          borderRadius: '9999px',
                                          background: goalColor,
                                          transition: 'width 0.35s var(--ease-out-expo)',
                                        }}
                                      />
                                      <span
                                        style={{
                                          position: 'absolute',
                                          left: `${thresholds.safe}%`,
                                          top: '-2px',
                                          bottom: '-2px',
                                          width: '1.5px',
                                          background:
                                            clamped >= thresholds.safe ? 'var(--status-safe)' : 'var(--track-safe-line)',
                                          opacity: 0.75,
                                        }}
                                      />
                                    </div>
                                  </div>

                                  <span
                                    className="num-tabular"
                                    style={{
                                      fontFamily: 'var(--font-mono)',
                                      fontSize: '0.86rem',
                                      fontWeight: 700,
                                      color: goalColor,
                                      minWidth: '38px',
                                      textAlign: 'right',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {g.currentProgress}%
                                  </span>
                                </button>

                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                                  {!isViewingLiveCycle && (
                                    <button
                                      type="button"
                                      onClick={() => handleCarryOverGoal(g)}
                                      disabled={alreadyInActive || !canCarryOver || carryingGoalId === g.id}
                                      className="btn-quick"
                                      style={{
                                        minHeight: '30px',
                                        padding: '0 0.6rem',
                                        borderRadius: 'var(--radius-full)',
                                        fontSize: '0.7rem',
                                        opacity: alreadyInActive || !canCarryOver ? 0.6 : 1,
                                        cursor: alreadyInActive || !canCarryOver ? 'default' : 'pointer',
                                      }}
                                      title={
                                        alreadyInActive
                                          ? 'Already registered in active cycle'
                                          : !canCarryOver
                                          ? `Carry-over opens on Day ${cutoffDay} registration window (or Admin override)`
                                          : 'Carry over this goal into the current active cycle (starts at 0%)'
                                      }
                                    >
                                      {alreadyInActive
                                        ? 'In Active'
                                        : carryingGoalId === g.id
                                        ? 'Copying...'
                                        : 'Carry Over'}
                                    </button>
                                  )}

                                  {canEditDisplayedCycle ? (
                                    <button
                                      type="button"
                                      onClick={openGoalModal}
                                      className="goal-update-pill"
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        minHeight: '30px',
                                        padding: '0 0.7rem',
                                        borderRadius: 'var(--radius-full)',
                                        fontSize: '0.73rem',
                                        flexShrink: 0,
                                        cursor: 'pointer',
                                      }}
                                    >
                                      Update
                                    </button>
                                  ) : (
                                    <span
                                      className="badge"
                                      style={{
                                        fontFamily: 'var(--font-mono)',
                                        fontSize: '0.65rem',
                                        padding: '0.18rem 0.5rem',
                                        background: 'var(--bg-secondary)',
                                        color: 'var(--text-muted)',
                                        border: '1px solid var(--border-subtle)',
                                      }}
                                    >
                                      Locked
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div
                          style={{
                            padding: '1.1rem 0.9rem',
                            borderRadius: 'var(--radius-sm)',
                            border: '1px dashed var(--border-card)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                            {isViewingLiveCycle
                              ? 'No active goals this cycle'
                              : `No goals recorded in ${monthName}`}
                          </span>
                          {isViewingLiveCycle && (cycleInfo.isRegistrationDay || session?.isAdmin) && (
                            <Link
                              href="/goals/register"
                              className="btn btn-primary"
                              style={{ height: '34px', padding: '0 0.85rem', fontSize: '0.78rem' }}
                            >
                              Register Goals →
                            </Link>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom Hairline Footer */}
                    <div
                      style={{
                        marginTop: '1rem',
                        paddingTop: '0.85rem',
                        borderTop: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                      }}
                    >
                      <Link
                        href={`/member/${selfMember.id}${memberCycleQuery}`}
                        className="link-green"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          minHeight: '36px',
                          fontSize: '0.83rem',
                          fontWeight: 700,
                          color: 'var(--accent-green)',
                        }}
                      >
                        Manage Goals &amp; Audit History →
                      </Link>
                    </div>
                  </div>
            ) : (
              /* Admin viewing without a bound memberId: Season Leader Spotlight + Admin Link */
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                    marginBottom: '0.75rem',
                  }}
                >
                  Admin View · Season Leader Spotlight
                </div>

                {topScorer ? (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '0.85rem',
                        marginBottom: '1rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', minWidth: 0 }}>
                        <Avatar name={topScorer.name} color={topScorer.avatarColor} size="md" />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <h2
                              className="font-display"
                              style={{
                                fontSize: '1.25rem',
                                fontWeight: 700,
                                color: 'var(--text-primary)',
                                lineHeight: 1.15,
                              }}
                            >
                              {topScorer.name}
                            </h2>
                            <span
                              className="badge-leader"
                              style={{
                                fontSize: '0.62rem',
                                padding: '0.14rem 0.44rem',
                                borderRadius: '4px',
                              }}
                            >
                              LEADER
                            </span>
                          </div>
                          <div
                            className="num-tabular"
                            style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.18rem' }}
                          >
                            Season {topScorer.yearlyScore} pts · Fund {topScorer.penaltyPoints} / {penaltyThreshold} pts
                          </div>
                        </div>
                      </div>

                      <div
                        className="font-display num-tabular"
                        style={{
                          fontSize: '2.1rem',
                          fontWeight: 800,
                          lineHeight: 0.95,
                          letterSpacing: '-0.04em',
                          color: getProgressColor(topScorer.monthlyPercent, thresholds),
                        }}
                      >
                        {topScorer.monthlyPercent}%
                      </div>
                    </div>

                    <ProgressBar
                      progress={topScorer.monthlyPercent}
                      height={10}
                      variant="meter"
                      showMilestones={true}
                      showStatusChip={false}
                      labelPrefix="Leader Cycle Standing"
                      safeThreshold={thresholds.safe}
                      warningThreshold={thresholds.warning}
                    />
                  </>
                ) : (
                  <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
                    Syndicate telemetry is active across {totalMembers} members.
                  </p>
                )}

                <div
                  style={{
                    marginTop: '1.25rem',
                    paddingTop: '1rem',
                    borderTop: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <Link href="/admin" className="btn btn-primary" style={{ height: '38px', fontSize: '0.82rem' }}>
                    Admin Console →
                  </Link>
                  {topScorer && (
                    <Link
                      href={`/member/${topScorer.id}${memberCycleQuery}`}
                      className="link-green"
                      style={{
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: 'var(--accent-green)',
                        minHeight: '36px',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      Inspect Leader Profile →
                    </Link>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* RIGHT COLUMN: Syndicate 01-07 Roster */}
          <section className="spatial-panel" aria-label="Syndicate Roster" style={{ padding: '1.35rem 1.4rem' }}>
            {/* Roster Header Bar */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                paddingBottom: '0.95rem',
                borderBottom: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <h2
                  className="font-display"
                  style={{
                    fontSize: '1.2rem',
                    fontWeight: 700,
                    letterSpacing: '-0.02em',
                    color: 'var(--text-primary)',
                    lineHeight: 1.15,
                  }}
                >
                  Syndicate Roster
                </h2>
                <span
                  className="badge badge-green num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.55rem',
                  }}
                >
                  {String(totalMembers || 7).padStart(2, '0')}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                {/* Filter Segmented Control (visible in Roster view) */}
                {activeView === 'roster' && (
                  <div className="segmented-control" role="tablist" aria-label="Filter syndicate members">
                    {filterOptions.map((opt) => {
                      const isActive = filter === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => {
                            playHapticSound('click');
                            setFilter(opt.key);
                          }}
                          className={`segmented-btn num-tabular ${isActive ? 'active' : ''}`}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="dashboard-filter"
                              className="segmented-pill"
                              transition={prefersReducedMotion ? { duration: 0 } : SPRING_PILL}
                            />
                          )}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Roster / Radar View Toggle */}
                <div className="segmented-control" role="tablist" aria-label="Switch syndicate view">
                  {viewOptions.map((opt) => {
                    const isActive = activeView === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => {
                          playHapticSound('click');
                          setActiveView(opt.key);
                        }}
                        className={`segmented-btn ${isActive ? 'active' : ''}`}
                        style={isActive ? { color: 'var(--accent-green-ink)' } : undefined}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="dashboard-view"
                            className="segmented-pill-green"
                            transition={prefersReducedMotion ? { duration: 0 } : SPRING_PILL}
                          />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* ROSTER <-> RADAR CROSS-MORPH */}
            <AnimatePresence mode="wait">
              {activeView === 'roster' ? (
                <motion.div
                  key="roster"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.985 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
                  {displayedMembers.length === 0 ? (
                <div
                  style={{
                    padding: '3rem 1rem',
                    textAlign: 'center',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.65rem',
                  }}
                >
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      background: filter === 'risk' ? 'var(--status-safe-bg)' : 'var(--bg-accent-subtle)',
                      color: filter === 'risk' ? 'var(--status-safe)' : 'var(--accent)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {filter === 'risk' ? <ShieldCheckIcon size={20} /> : <TargetIcon size={20} />}
                  </div>
                  <h3 className="font-display" style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {filter === 'risk'
                      ? 'Everyone is in the Safe Zone'
                      : filter === 'safe'
                      ? 'No members in the Safe Zone yet'
                      : 'No members found'}
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', maxWidth: '34ch' }}>
                    {filter === 'risk'
                      ? `All ${totalMembers} syndicate members are at or above the ${thresholds.safe}% safe threshold.`
                      : `Reach ${thresholds.safe}% average across monthly goals to secure ${pointsConfig.safe} penalty points.`}
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="btn btn-secondary"
                    style={{ marginTop: '0.35rem', height: '34px', padding: '0 0.95rem', fontSize: '0.8rem' }}
                  >
                    Show All
                  </button>
                </div>
              ) : (
                <div role="list" aria-label="Syndicate member standings">
                  {displayedMembers.map((m) => {
                    const rank = cycleRankById.get(m.id) ?? 1;
                    const isSelf = session?.memberId === m.id;
                    const isTopLeader = topScorer?.id === m.id;
                    const standing = getStandingMeta(m, pointsConfig);

                    return (
                      <motion.div
                        key={m.id}
                        layout={prefersReducedMotion ? false : 'position'}
                        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        role="listitem"
                        className={`roster-row ${isSelf ? 'roster-row-self' : ''}`}
                      >
                        {/* Col 1: Mono Index 01..07 */}
                        <span
                          className="num-tabular"
                          style={
                            rank === 1
                              ? {
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: '24px',
                                  height: '22px',
                                  borderRadius: 'var(--radius-xs)',
                                  background: 'var(--accent-highlight)',
                                  color: 'var(--accent-highlight-ink)',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.72rem',
                                  fontWeight: 800,
                                }
                              : {
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  width: '24px',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.76rem',
                                  fontWeight: 700,
                                  color: 'var(--text-muted)',
                                }
                          }
                        >
                          {String(rank).padStart(2, '0')}
                        </span>

                        {/* Col 2: Avatar + Name Link + Subtle Tags & Status Subtitle */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                          <Avatar name={m.name} color={m.avatarColor} size="sm" />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                              <Link
                                href={`/member/${m.id}${memberCycleQuery}`}
                                style={{
                                  fontSize: '0.9rem',
                                  fontWeight: 700,
                                  color: 'var(--text-primary)',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {m.name}
                              </Link>
                              {isSelf && (
                                <span
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '0.58rem',
                                    fontWeight: 700,
                                    letterSpacing: '0.06em',
                                    color: 'var(--accent)',
                                    background: 'var(--bg-accent-subtle)',
                                    padding: '0.08rem 0.35rem',
                                    borderRadius: '3px',
                                    flexShrink: 0,
                                  }}
                                >
                                  YOU
                                </span>
                              )}
                              {isTopLeader && (
                                <span className="badge-leader">
                                  LEADER
                                </span>
                              )}
                            </div>
                            <div
                              className="num-tabular"
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 600,
                                color: standing.color,
                                lineHeight: 1.25,
                              }}
                            >
                              {standing.shortLabel}
                            </div>
                          </div>
                        </div>

                        {/* Col 3: Clean Inline Progress Bar */}
                        <div style={{ minWidth: 0 }}>
                          <ProgressBar
                            progress={m.monthlyPercent}
                            height={7}
                            variant="meter"
                            showLabel={false}
                            labelPrefix=""
                            showStatusChip={false}
                            ariaLabel={`${m.name} progress ${m.monthlyPercent}%`}
                            safeThreshold={thresholds.safe}
                            warningThreshold={thresholds.warning}
                          />
                        </div>

                        {/* Col 4: Percentage + Muted Penalty Ratio */}
                        <div
                          className="num-tabular"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'flex-end',
                            lineHeight: 1.2,
                            minWidth: '52px',
                          }}
                        >
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.88rem',
                              fontWeight: 700,
                              color: getProgressColor(m.monthlyPercent, thresholds),
                            }}
                          >
                            {m.monthlyPercent}%
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.68rem',
                              fontWeight: 500,
                              color:
                                m.penaltyPoints > 0
                                  ? getPenaltyColor(m.penaltyPoints, penaltyThreshold)
                                  : 'var(--text-muted)',
                            }}
                          >
                            {m.penaltyPoints}/{penaltyThreshold}
                          </span>
                        </div>

                        {/* Col 5: Cheer (Peers below safe threshold) + Profile Arrow */}
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: '0.35rem',
                          }}
                        >
                          {m.status !== 'safe' && !isSelf && (
                            <CheerButton
                              targetMemberId={m.id}
                              targetMemberName={m.name}
                              monthlyPercent={m.monthlyPercent}
                              safeThreshold={thresholds.safe}
                            />
                          )}
                          <Link
                            href={`/member/${m.id}${memberCycleQuery}`}
                            aria-label={`View ${m.name}'s goals`}
                            style={{
                              minWidth: '36px',
                              minHeight: '36px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              borderRadius: 'var(--radius-xs)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--text-secondary)',
                              fontSize: '0.92rem',
                              fontWeight: 600,
                              transition: 'var(--transition)',
                            }}
                          >
                            →
                          </Link>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                  )}
                </motion.div>
              ) : (
                /* RADAR VIEW */
                <motion.div
                  key="radar"
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.985 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
                  style={{ paddingTop: '1rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
                >
                <div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.75rem' }}>
                    Dashed ring marks the <strong style={{ color: 'var(--status-safe)' }}>{thresholds.safe}% Safe Floor</strong>.
                    Every member outside finishes the cycle penalty-free.
                  </p>
                  <TeamRadar data={radarData} thresholds={thresholds} pointsConfig={pointsConfig} />
                </div>

                {/* Compact Season Leader & Yearly Score Comparison */}
                <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.9rem' }}>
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
                        letterSpacing: '0.07em',
                        textTransform: 'uppercase',
                        color: 'var(--text-muted)',
                      }}
                    >
                      Season Standings · Yearly Score
                    </span>
                    <Link
                      href="/leaderboard"
                      className="link-green"
                      style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent-green)' }}
                    >
                      Full Leaderboard →
                    </Link>
                  </div>

                  <div>
                    {seasonRankedMembers.map((m, idx) => {
                      const isLeader = topScorer?.id === m.id;
                      return (
                        <div
                          key={m.id}
                          className="hairline-row"
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            padding: '0.55rem 0.25rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
                            <span
                              className="num-tabular"
                              style={
                                idx === 0
                                  ? {
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '22px',
                                      height: '20px',
                                      borderRadius: 'var(--radius-xs)',
                                      background: 'var(--accent-highlight)',
                                      color: 'var(--accent-highlight-ink)',
                                      fontFamily: 'var(--font-mono)',
                                      fontSize: '0.7rem',
                                      fontWeight: 800,
                                      flexShrink: 0,
                                    }
                                  : {
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      width: '22px',
                                      fontFamily: 'var(--font-mono)',
                                      fontSize: '0.72rem',
                                      fontWeight: 700,
                                      color: 'var(--text-muted)',
                                      flexShrink: 0,
                                    }
                              }
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <Link
                              href={`/member/${m.id}${memberCycleQuery}`}
                              style={{
                                fontSize: '0.86rem',
                                fontWeight: 600,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {m.name}
                            </Link>
                            {isLeader && (
                              <span className="badge-leader">
                                LEADER
                              </span>
                            )}
                          </div>

                          <div
                            className="num-tabular"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.85rem',
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.78rem',
                              flexShrink: 0,
                            }}
                          >
                            <span style={{ color: getProgressColor(m.monthlyPercent, thresholds), fontWeight: 700 }}>
                              {m.monthlyPercent}%
                            </span>
                            <span style={{ color: 'var(--text-primary)', fontWeight: 700, minWidth: '58px', textAlign: 'right' }}>
                              {m.yearlyScore} pts
                            </span>
                            <span
                              style={{
                                color: m.penaltyPoints > 0 ? getPenaltyColor(m.penaltyPoints, penaltyThreshold) : 'var(--text-muted)',
                                minWidth: '46px',
                                textAlign: 'right',
                              }}
                            >
                              {m.penaltyPoints}/{penaltyThreshold}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p
                    className="num-tabular"
                    style={{
                      marginTop: '0.75rem',
                      fontSize: '0.73rem',
                      color: 'var(--text-muted)',
                      lineHeight: 1.5,
                    }}
                  >
                    Scoring: ≥{thresholds.safe}% Safe ({pointsConfig.safe} pts) · {thresholds.warning}–{thresholds.safe - 1}% ({pointsConfig.warning} pts) · {thresholds.danger + 1}–{thresholds.warning - 1}% ({pointsConfig.danger} pts) · ≤{thresholds.danger}% ({pointsConfig.notStarted} pts) · {penaltyThreshold} pts triggers Party Fund.
                  </p>
                </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Direct Per-Goal Progress Modal */}
        {activeGoalModal && (
          <ProgressModal
            key={activeGoalModal.id}
            isOpen={true}
            goalId={activeGoalModal.id}
            goalTitle={activeGoalModal.title}
            currentProgress={activeGoalModal.currentProgress}
            onClose={() => setActiveGoalModal(null)}
            onSuccess={handleProgressSuccess}
            cycleStatus={cycleState?.status || 'active'}
            monthLabel={monthName}
            graceDaysLeft={cycleState?.graceDaysLeft ?? 0}
            isAdmin={Boolean(session?.isAdmin)}
            safeThreshold={thresholds.safe}
            warningThreshold={thresholds.warning}
          />
        )}

        {/* Social Recap Modal */}
        <SocialRecapModal
          isOpen={isRecapOpen}
          onClose={() => setIsRecapOpen(false)}
          members={rankedMembers}
          topScorer={topScorer}
          cycleLabel={activeCycleLabel}
          initialTab={recapInitialTab}
          thresholds={thresholds}
          pointsConfig={pointsConfig}
          penaltyThreshold={penaltyThreshold}
        />

        {/* Confirmation Toast (positioning & mobile nav clearance owned by globals.css) */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="toast-banner"
          >
            <CheckCircleIcon size={16} color="var(--status-safe)" style={{ flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {toastMessage}
            </span>
            <button
              type="button"
              onClick={() => setToastMessage(null)}
              aria-label="Dismiss notification"
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '1.1rem',
                lineHeight: 1,
                cursor: 'pointer',
                padding: '0 0.15rem',
                flexShrink: 0,
              }}
            >
              ×
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
