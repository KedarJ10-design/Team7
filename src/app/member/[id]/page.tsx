'use client';

import React, { useCallback, useEffect, useState, useRef, use } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useAppShell } from '@/components/AppShell';
import { Avatar } from '@/components/Avatar';
import { ProgressBar } from '@/components/ProgressBar';
import { ProgressModal } from '@/components/ProgressModal';
import { CycleMonthSelector } from '@/components/CycleMonthSelector';
import { RollingNumber } from '@/components/ui/RollingNumber';
import { playHapticSound } from '@/lib/sound';
import {
  Member,
  Goal,
  MonthlySnapshot,
  AuditLogEntry,
  PenaltyLedgerEntry,
  PenaltyEvent,
  PenaltyThresholds,
  PenaltyPointValues,
  MonthCycleState,
} from '@/types';
import { MONTH_NAMES, MONTH_SHORT, getCycleInfo } from '@/lib/constants';
import {
  calculateMonthlyPercent,
  calculatePenalty,
  calculateScore,
  DEFAULT_THRESHOLDS,
  DEFAULT_PENALTY_POINTS,
} from '@/lib/scoring';
import {
  EditIcon,
  CheckCircleIcon,
} from '@/components/ui/Icons';

const PersonalRadar = dynamic(
  () => import('@/components/charts/PersonalRadar').then((mod) => mod.PersonalRadar),
  {
    ssr: false,
    loading: () => (
      <div
        style={{
          height: '300px',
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

interface AchievementItem {
  id: string;
  code: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

function getPenaltyColor(points: number, penaltyThreshold: number = 100): string {
  const safeCap = Math.max(1, penaltyThreshold);
  const ratio = points / safeCap;
  if (points === 0) return 'var(--status-safe)';
  if (ratio >= 0.75) return 'var(--status-critical)';
  if (ratio >= 0.5) return 'var(--status-danger)';
  return 'var(--status-warning)';
}

function getMonthlyTierMeta(
  status: 'safe' | 'warning' | 'danger' | 'critical',
  penaltyPts: number
): {
  label: string;
  badgeClass: string;
  color: string;
} {
  if (status === 'safe') {
    return {
      label: `Safe Zone · ${penaltyPts} pts`,
      badgeClass: 'badge-safe',
      color: 'var(--status-safe)',
    };
  }
  if (status === 'warning') {
    return {
      label: `Warning · ${penaltyPts} pts`,
      badgeClass: 'badge-warning',
      color: 'var(--status-warning)',
    };
  }
  if (status === 'danger') {
    return {
      label: `At Risk · ${penaltyPts} pts`,
      badgeClass: 'badge-danger',
      color: 'var(--status-danger)',
    };
  }
  return {
    label: `Not Started · ${penaltyPts} pts`,
    badgeClass: 'badge-critical',
    color: 'var(--status-critical)',
  };
}

function formatISTDateTime(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

export default function MemberProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const prefersReducedMotion = useReducedMotion();
  const { refreshSession } = useAppShell();
  const urlMonthParam = searchParams.get('month');
  const urlYearParam = searchParams.get('year');

  const [member, setMember] = useState<Member | null>(null);
  const [yearlyGoal, setYearlyGoal] = useState<Goal | null>(null);
  const [monthlyGoals, setMonthlyGoals] = useState<Goal[]>([]);
  const [snapshots, setSnapshots] = useState<MonthlySnapshot[]>([]);
  const [penaltyLedger, setPenaltyLedger] = useState<PenaltyLedgerEntry[]>([]);
  const [penaltyEvents, setPenaltyEvents] = useState<PenaltyEvent[]>([]);
  const [totalPenaltyPoints, setTotalPenaltyPoints] = useState(0);
  const [cutoffDay, setCutoffDay] = useState(15);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [currentMonth, setCurrentMonth] = useState(10);
  const [availableMonths, setAvailableMonths] = useState<number[]>([]);
  const [cycleState, setCycleState] = useState<MonthCycleState | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<MonthlySnapshot | null>(null);
  const [activeCycleGoalTitles, setActiveCycleGoalTitles] = useState<string[]>([]);
  const [activeGoalCount, setActiveGoalCount] = useState<number | null>(null);
  const [activePenaltyState, setActivePenaltyState] = useState<number | null>(null);
  const [activeStatusState, setActiveStatusState] = useState<'safe' | 'warning' | 'danger' | 'critical' | null>(null);
  const [isAllActiveCompleteState, setIsAllActiveCompleteState] = useState<boolean>(false);
  const [lockedPenaltyPointsState, setLockedPenaltyPointsState] = useState<number | null>(null);
  const [calculatedYearlyScoreState, setCalculatedYearlyScoreState] = useState<number | null>(null);
  const [activeMonthAvgState, setActiveMonthAvgState] = useState<number | null>(null);
  const [carryingGoalId, setCarryingGoalId] = useState<string | null>(null);
  const [penaltyThreshold, setPenaltyThreshold] = useState(100);
  const [thresholds, setThresholds] = useState<PenaltyThresholds>(DEFAULT_THRESHOLDS);
  const [pointsConfig, setPointsConfig] = useState<PenaltyPointValues>(DEFAULT_PENALTY_POINTS);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Modal state
  const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);

  // Confirmation toast
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  // Profile Edit Modal State
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Recent audit logs for this member
  const [recentLogs, setRecentLogs] = useState<AuditLogEntry[]>([]);

  // Reset per-member transient state when navigating between member profiles
  const [prevMemberId, setPrevMemberId] = useState(id);
  if (id !== prevMemberId) {
    setPrevMemberId(id);
    setLoading(true);
    setMember(null);
    setLoadError(null);
    setSelectedMonth(null);
    setSelectedYear(null);
    setSelectedGoal(null);
    setIsEditingProfile(false);
    setEditError(null);
    setRecentLogs([]);
  }

  const cycleInfo = getCycleInfo(cutoffDay);

  const showToast = (message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast(message);
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isEditingProfile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEditingProfile(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditingProfile]);

  const loadData = useCallback(
    async (monthOverride?: number | null, yearOverride?: number | null) => {
      if (loadAbortRef.current) {
        loadAbortRef.current.abort();
      }
      const controller = new AbortController();
      loadAbortRef.current = controller;
      const reqId = ++requestIdRef.current;

      try {
        const targetMonth = monthOverride !== undefined ? monthOverride : selectedMonth;
        const targetYear = yearOverride !== undefined ? yearOverride : selectedYear;
        const qs = new URLSearchParams();
        if (targetMonth) qs.set('month', String(targetMonth));
        if (targetYear) qs.set('year', String(targetYear));
        const memberUrl = qs.toString()
          ? `/api/members/${id}?${qs.toString()}`
          : `/api/members/${id}`;
        const [sessionRes, memberRes, activityRes, settingsRes] = await Promise.all([
          fetch('/api/auth/session', { signal: controller.signal }),
          fetch(memberUrl, { signal: controller.signal }),
          fetch(`/api/activity?memberId=${id}&limit=10`, { signal: controller.signal }),
          fetch('/api/admin/settings', { signal: controller.signal }),
        ]);

        if (reqId !== requestIdRef.current) return;

        const [sessionData, memberData, activityData, settingsData] = await Promise.all([
          sessionRes.ok ? sessionRes.json() : Promise.resolve({}),
          memberRes.json().catch(() => ({})),
          activityRes.ok ? activityRes.json().catch(() => ({})) : Promise.resolve({}),
          settingsRes.ok ? settingsRes.json().catch(() => ({})) : Promise.resolve({}),
        ]);

        if (reqId !== requestIdRef.current) return;

        setSession(sessionData);

        if (settingsData?.settings) {
          if (settingsData.settings.cutoffDay) {
            setCutoffDay(settingsData.settings.cutoffDay);
          }
          if (settingsData.settings.penaltyThreshold) {
            setPenaltyThreshold(settingsData.settings.penaltyThreshold);
          }
          if (settingsData.settings.thresholds) {
            try {
              const parsed =
                typeof settingsData.settings.thresholds === 'string'
                  ? JSON.parse(settingsData.settings.thresholds)
                  : settingsData.settings.thresholds;
              setThresholds(parsed);
            } catch {}
          }
          if (settingsData.settings.penaltyPoints) {
            try {
              const parsed =
                typeof settingsData.settings.penaltyPoints === 'string'
                  ? JSON.parse(settingsData.settings.penaltyPoints)
                  : settingsData.settings.penaltyPoints;
              setPointsConfig(parsed);
            } catch {}
          }
        }

        if (!memberRes.ok || !memberData.member) {
          setMember(null);
          setLoadError(
            memberRes.status === 404
              ? null
              : memberData.error || 'Failed to load member profile.'
          );
          return;
        }

        setLoadError(null);
        setMember(memberData.member);
        setYearlyGoal(memberData.yearlyGoal || null);
        setMonthlyGoals(memberData.monthlyGoals || []);
        setSnapshots(memberData.snapshots || []);
        setPenaltyLedger(memberData.penaltyLedger || []);
        setPenaltyEvents(memberData.penaltyEvents || []);
        setTotalPenaltyPoints(memberData.totalPenaltyPoints || 0);
        if (typeof memberData.cutoffDay === 'number') {
          setCutoffDay(memberData.cutoffDay);
        }
        if (typeof memberData.penaltyThreshold === 'number') {
          setPenaltyThreshold(memberData.penaltyThreshold);
        }
        if (memberData.thresholds && typeof memberData.thresholds === 'object') {
          setThresholds(memberData.thresholds);
        }
        if (memberData.penaltyPoints && typeof memberData.penaltyPoints === 'object') {
          setPointsConfig(memberData.penaltyPoints);
        }
        const fallbackMonth = getCycleInfo(memberData.cutoffDay || 15).cycleMonth;
        setCurrentMonth(memberData.currentMonth || fallbackMonth);
        setSelectedMonth(memberData.selectedMonth ?? memberData.currentMonth ?? fallbackMonth);
        setSelectedYear(
          typeof memberData.selectedYear === 'number' ? memberData.selectedYear : null
        );
        setAvailableMonths(memberData.availableMonths || []);
        setCycleState(memberData.cycleState || null);
        setSelectedSnapshot(memberData.selectedSnapshot || null);
        setActiveCycleGoalTitles(memberData.activeCycleGoalTitles || []);
        setActiveGoalCount(
          typeof memberData.activeGoalCount === 'number' ? memberData.activeGoalCount : null
        );
        setActivePenaltyState(
          typeof memberData.activePenalty === 'number' ? memberData.activePenalty : null
        );
        setActiveStatusState(
          memberData.activeStatus === 'safe' ||
            memberData.activeStatus === 'warning' ||
            memberData.activeStatus === 'danger' ||
            memberData.activeStatus === 'critical'
            ? memberData.activeStatus
            : null
        );
        setIsAllActiveCompleteState(Boolean(memberData.isAllActiveComplete));
        setLockedPenaltyPointsState(
          typeof memberData.lockedPenaltyPoints === 'number'
            ? memberData.lockedPenaltyPoints
            : null
        );
        setCalculatedYearlyScoreState(
          typeof memberData.calculatedYearlyScore === 'number'
            ? memberData.calculatedYearlyScore
            : null
        );
        setActiveMonthAvgState(
          typeof memberData.activeMonthAvg === 'number' ? memberData.activeMonthAvg : null
        );

        setEditName(memberData.member.name || '');
        setEditEmail(memberData.member.email || '');
        setEditPhone(memberData.member.phone || '');
        setEditDob(memberData.member.dob || '');

        if (activityData.logs) {
          setRecentLogs(activityData.logs);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load member profile:', err);
        if (reqId === requestIdRef.current) {
          setLoadError('Network error while loading member profile.');
        }
      } finally {
        if (reqId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [id, selectedMonth, selectedYear]
  );

  useEffect(() => {
    const paramMonth = urlMonthParam ? Number(urlMonthParam) : NaN;
    const paramYear = urlYearParam ? Number(urlYearParam) : NaN;
    const validInitialMonth =
      Number.isInteger(paramMonth) && paramMonth >= 1 && paramMonth <= 12
        ? paramMonth
        : null;
    const validInitialYear =
      Number.isInteger(paramYear) && paramYear >= 2020 && paramYear <= 2100
        ? paramYear
        : null;
    let active = true;
    (async () => {
      if (!active) return;
      await loadData(validInitialMonth, validInitialYear);
    })();
    return () => {
      active = false;
      if (loadAbortRef.current) {
        loadAbortRef.current.abort();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, urlMonthParam, urlYearParam]);

  const handleSelectMonth = (month: number) => {
    loadData(month, null);
  };

  const handleCarryOverGoal = async (goal: Goal) => {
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
      showToast(`Carried over "${goal.title}" to current cycle (0%)`);
      loadData(selectedMonth ?? currentMonth);
    } catch (err) {
      console.error('Failed to carry over goal:', err);
      showToast('Failed to carry over goal');
    } finally {
      setCarryingGoalId(null);
    }
  };

  const handleProgressSuccess = (newProgress: number) => {
    if (!selectedGoal) return;
    const updatedTitle = selectedGoal.title;
    setMonthlyGoals((prev) =>
      prev.map((g) => (g.id === selectedGoal.id ? { ...g, currentProgress: newProgress } : g))
    );
    if (yearlyGoal && yearlyGoal.id === selectedGoal.id) {
      setYearlyGoal({ ...yearlyGoal, currentProgress: newProgress });
    }
    showToast(`Updated "${updatedTitle}" to ${newProgress}%`);
    loadData(selectedMonth ?? currentMonth);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditLoading(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/members/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName,
          email: editEmail,
          phone: editPhone,
          dob: editDob,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data.error || 'Failed to update profile');
        return;
      }
      setIsEditingProfile(false);
      setEditError(null);
      showToast('Profile updated');
      await refreshSession();
      loadData(selectedMonth ?? currentMonth);
    } catch (err) {
      console.error('Failed to update profile:', err);
      setEditError('Network error while saving profile.');
    } finally {
      setEditLoading(false);
    }
  };

  const renderActivitySummary = (log: AuditLogEntry) => {
    try {
      const val = typeof log.newValue === 'string' ? JSON.parse(log.newValue) : log.newValue;
      if (log.entity === 'cheer') {
        return (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
            {val?.message || 'Sent team encouragement'}
          </div>
        );
      }
      if (log.entity === 'member') {
        return (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
            Updated profile details
            {val?.name ? ` (${val.name})` : ''}
          </div>
        );
      }
      if (log.entity === 'penalty_event') {
        return (
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
            Party penalty marked as paid
            {val?.resetPoints ? ` · Reset ${val.resetPoints} pts` : ''}
          </div>
        );
      }
      if (val && typeof val === 'object') {
        const progressVal = val.newValue !== undefined ? val.newValue : val.progress;
        return (
          <div style={{ marginTop: '0.2rem', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
            {val.title && (
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.85rem' }}>
                &ldquo;{val.title}&rdquo;
              </div>
            )}
            {log.action === 'carry_over' && (
              <div style={{ fontSize: '0.81rem', color: 'var(--accent-green)' }}>
                Carried over {typeof val.fromMonth === 'number' ? MONTH_SHORT[val.fromMonth - 1] : ''} →{' '}
                {typeof val.toMonth === 'number' ? MONTH_SHORT[val.toMonth - 1] : 'Current'}
              </div>
            )}
            {progressVal !== undefined && (
              <div style={{ fontSize: '0.81rem', color: 'var(--text-secondary)' }}>
                Progress updated to{' '}
                <strong className="num-tabular" style={{ color: 'var(--text-primary)' }}>
                  {progressVal}%
                </strong>
                {log.action === 'retroactive_update' && (
                  <span style={{ marginLeft: '0.35rem', color: 'var(--status-warning)', fontSize: '0.73rem' }}>
                    (Score recalculated)
                  </span>
                )}
              </div>
            )}
            {val.note && (
              <div style={{ fontStyle: 'italic', fontSize: '0.79rem', color: 'var(--text-muted)' }}>
                &ldquo;{val.note}&rdquo;
              </div>
            )}
          </div>
        );
      }
    } catch {}
    return (
      <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
        {log.action} on {log.entity}
      </div>
    );
  };

  if (loading) {
    return (
      <div
        suppressHydrationWarning
        style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}
      >
        <main className="container" suppressHydrationWarning style={{ flex: 1, padding: '1.5rem 1rem' }}>
          <div className="skeleton-banner-lg" suppressHydrationWarning />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            <div className="skeleton-card-lg" suppressHydrationWarning />
            <div className="skeleton-card-lg" suppressHydrationWarning />
          </div>
        </main>
      </div>
    );
  }

  if (!member) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
        <main className="container" style={{ textAlign: 'center', padding: '4rem 1rem' }}>
          <h2 className="font-display" style={{ fontSize: '1.6rem', fontWeight: 800 }}>
            {loadError ? 'Unable to Load Profile' : 'Member Not Found'}
          </h2>
          {loadError && (
            <div style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
              <p style={{ color: 'var(--status-critical)', fontSize: '0.9rem' }}>{loadError}</p>
              <button type="button" onClick={() => loadData()} className="btn btn-primary">
                Retry
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  const weightPerGoal = monthlyGoals.length > 0 ? Math.round(100 / monthlyGoals.length) : 0;
  const canEdit = session?.isAdmin || session?.memberId === member.id;
  const canCarryOver = cycleInfo.isRegistrationDay || Boolean(session?.isAdmin);
  const activeCycleYear = cycleInfo?.cycleYear ?? new Date().getFullYear();

  const historyForRadar = snapshots.map((s) => ({
    month: s.month,
    percent: s.percent,
    penalty: s.penalty,
  }));

  const effectiveMonth = selectedMonth ?? currentMonth;
  const isViewingLiveCycle = cycleState ? cycleState.isActiveCycle : effectiveMonth === currentMonth;
  const selectedMonthName = MONTH_NAMES[effectiveMonth - 1] || `Month ${effectiveMonth}`;
  const canEditSelectedMonth = canEdit && (cycleState ? cycleState.canEditProgress : true);

  const selectedMonthAvg = calculateMonthlyPercent(monthlyGoals.map((g) => g.currentProgress));
  const currentMonthAvg = activeMonthAvgState ?? selectedMonthAvg;
  const hasAnyProgress = monthlyGoals.some(
    (g) => (g.progressUpdates && g.progressUpdates.length > 0) || g.currentProgress > 0
  );
  const currentCyclePenalty =
    activePenaltyState ?? calculatePenalty(currentMonthAvg, hasAnyProgress, thresholds, pointsConfig);
  const currentMonthScore = calculateScore(currentMonthAvg, currentCyclePenalty);

  // Match /api/members: sum closed past snapshots (excluding active cycleMonth) + active cycle score
  const snapshotTotal = snapshots
    .filter((s) => s.month !== cycleInfo.cycleMonth)
    .reduce((sum, s) => sum + s.score, 0);
  const calculatedYearlyScore = calculatedYearlyScoreState ?? Math.round(snapshotTotal + currentMonthScore);

  const lockedLedgerPoints =
    lockedPenaltyPointsState !== null
      ? Math.max(0, lockedPenaltyPointsState)
      : Math.max(
          0,
          penaltyLedger
            .filter((entry) => !(entry.points > 0 && entry.month === cycleInfo.cycleMonth))
            .reduce((sum, entry) => sum + entry.points, 0)
        );
  const safeThreshold = Math.max(1, penaltyThreshold);
  const lockedPercent = Math.min(100, Math.max(0, Math.round((lockedLedgerPoints / safeThreshold) * 100)));
  const projectedExtraPoints = Math.max(0, totalPenaltyPoints - lockedLedgerPoints);
  const projectedPercent = Math.min(
    100 - lockedPercent,
    Math.max(0, Math.round((projectedExtraPoints / safeThreshold) * 100))
  );
  const partyFundPercent = Math.min(100, Math.max(0, Math.round((totalPenaltyPoints / safeThreshold) * 100)));

  const resolvedActiveStatus: 'safe' | 'warning' | 'danger' | 'critical' =
    activeStatusState ??
    (currentMonthAvg >= thresholds.safe
      ? 'safe'
      : currentMonthAvg >= thresholds.warning
      ? 'warning'
      : currentMonthAvg > thresholds.danger
      ? 'danger'
      : 'critical');
  const tierMeta = getMonthlyTierMeta(resolvedActiveStatus, currentCyclePenalty);
  const liveActiveGoalCount = activeGoalCount ?? monthlyGoals.length;

  const achievements: AchievementItem[] = [
    {
      id: 'clean_sheet',
      code: '01',
      title: 'Clean Sheet',
      description: 'Zero penalty points accumulated this season.',
      unlocked: totalPenaltyPoints === 0,
      progressText: totalPenaltyPoints === 0 ? 'Perfect standing' : `${totalPenaltyPoints} pts accumulated`,
    },
    {
      id: 'safe_zone',
      code: '02',
      title: 'Safe Zone',
      description: `Maintained ≥ ${thresholds.safe}% monthly average to keep penalties at ${pointsConfig.safe}.`,
      unlocked: resolvedActiveStatus === 'safe',
      progressText:
        resolvedActiveStatus === 'safe'
          ? `${currentMonthAvg}% secured`
          : `${currentMonthAvg}% / ${thresholds.safe}% floor`,
    },
    {
      id: 'century_club',
      code: '03',
      title: 'Century Club',
      description: 'Reached 100% completion across monthly goals.',
      unlocked: isAllActiveCompleteState || snapshots.some((s) => s.percent === 100),
      progressText: isAllActiveCompleteState ? '100% achieved' : `${currentMonthAvg}% / 100%`,
    },
    {
      id: 'leader_crown',
      code: '04',
      title: 'Leader Crown',
      description: 'Season achievement standing at or above 300 yearly points.',
      unlocked: calculatedYearlyScore >= 300,
      progressText: `${calculatedYearlyScore} / 300 pts`,
    },
    {
      id: 'team_player',
      code: '05',
      title: 'Team Supporter',
      description: 'Active goal setter with 3+ monthly goals committed.',
      unlocked: liveActiveGoalCount >= 3,
      progressText: `${liveActiveGoalCount} active ${liveActiveGoalCount === 1 ? 'goal' : 'goals'}`,
    },
  ];

  const unlockedCount = achievements.filter((a) => a.unlocked).length;

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 1 }}>
      <style>{`
        .member-editorial-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr);
          gap: 1.25rem;
          align-items: start;
        }
        .member-header-split {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 1.75rem;
          flex-wrap: wrap;
        }
        .member-header-metrics {
          display: flex;
          align-items: flex-end;
          gap: 1.5rem;
          flex-wrap: wrap;
        }
        @media (max-width: 1024px) {
          .member-editorial-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>

      <main className="container" style={{ flex: 1 }}>
        {/* Asymmetric Editorial Profile Header */}
        <section
          className="spatial-panel"
          style={{
            margin: '1.25rem 0 1.5rem',
            padding: '1.5rem 1.75rem',
          }}
        >
          <div className="member-header-split">
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', minWidth: 0, flex: '1 1 320px' }}>
              <Avatar name={member.name} color={member.avatarColor} size="xl" />
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--accent-green)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.55rem',
                    flexWrap: 'wrap',
                    marginBottom: '0.35rem',
                  }}
                >
                  <span>{cycleInfo.cycleLabel}</span>
                  <span>·</span>
                  <span className="num-tabular">{activeCycleYear}</span>
                  {member.isAdmin && (
                    <span
                      style={{
                        color: 'var(--accent)',
                        fontWeight: 700,
                      }}
                    >
                      · ADMIN
                    </span>
                  )}
                </div>

                <h1
                  className="font-display"
                  style={{
                    fontSize: 'clamp(1.75rem, 3.2vw, 2.5rem)',
                    fontWeight: 800,
                    lineHeight: 1.04,
                    color: 'var(--text-primary)',
                  }}
                >
                  {member.name}
                </h1>

                <p
                  style={{
                    color: 'var(--text-secondary)',
                    fontSize: '0.86rem',
                    marginTop: '0.4rem',
                    wordBreak: 'break-word',
                  }}
                >
                  {member.email || 'No email'} · {member.phone || 'No phone'} · DOB: {member.dob || 'Not set'}
                </p>
              </div>
            </div>

            <div className="member-header-metrics">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.35rem' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}
                >
                  Monthly Standing
                </span>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <span
                    className="font-display num-tabular"
                    style={{
                      fontSize: 'clamp(2.25rem, 4vw, 3rem)',
                      fontWeight: 800,
                      lineHeight: 0.95,
                      color: tierMeta.color,
                    }}
                  >
                    <RollingNumber value={currentMonthAvg} suffix="%" />
                  </span>
                  <span className={`badge ${tierMeta.badgeClass}`}>
                    <span className="badge-dot" />
                    {tierMeta.label}
                  </span>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1.25rem',
                  paddingLeft: '1.25rem',
                  borderLeft: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.66rem',
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Yearly Score
                  </div>
                  <div
                    className="num-tabular"
                    style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.15rem' }}
                  >
                    {calculatedYearlyScore} pts
                  </div>
                </div>

                <div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.66rem',
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Party Fund
                  </div>
                  <div
                    className="num-tabular"
                    style={{
                      fontSize: '1.15rem',
                      fontWeight: 700,
                      color: getPenaltyColor(totalPenaltyPoints, penaltyThreshold),
                      marginTop: '0.15rem',
                    }}
                  >
                    {totalPenaltyPoints} / {penaltyThreshold}
                  </div>
                </div>

                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setIsEditingProfile(true)}
                    className="btn btn-secondary"
                    style={{ minHeight: '40px' }}
                  >
                    <EditIcon size={15} /> Edit Profile
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2-Column Editorial Workspace */}
        <div className="member-editorial-grid">
          {/* Primary Column: Yearly Objective + Monthly Goals + Personal Radar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
            {/* Yearly Objective */}
            <section
              className="spatial-panel"
              style={{
                padding: '1.45rem 1.6rem',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  flexWrap: 'wrap',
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
                      color: 'var(--accent)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    {activeCycleYear} Yearly Objective · Excluded from Monthly Penalty
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    {yearlyGoal?.title || 'No annual objective registered yet.'}
                  </h2>
                </div>

                {canEdit && yearlyGoal && (
                  <button
                    type="button"
                    onClick={() => setSelectedGoal(yearlyGoal)}
                    className="btn btn-primary"
                    style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }}
                  >
                    Update %
                  </button>
                )}
              </div>

              {yearlyGoal?.target && (
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '0.65rem', lineHeight: 1.5 }}>
                  {yearlyGoal.target}
                </p>
              )}

              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.72rem',
                  color: 'var(--text-muted)',
                  marginBottom: '0.85rem',
                }}
              >
                Deadline: {yearlyGoal?.deadline || 'End of year'}
              </div>

              <ProgressBar
                progress={yearlyGoal?.currentProgress || 0}
                safeThreshold={thresholds.safe}
                warningThreshold={thresholds.warning}
              />
            </section>

            {/* Monthly Goals — Flat Hairline-Separated Blocks + Historical Cycle Switcher */}
            <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  paddingBottom: '0.85rem',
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
                      color:
                        cycleState?.status === 'grace'
                          ? 'var(--status-warning)'
                          : isViewingLiveCycle
                          ? 'var(--accent-green)'
                          : 'var(--text-muted)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    {isViewingLiveCycle
                      ? 'Active Cycle · Equal Weight'
                      : cycleState?.status === 'grace'
                      ? `${cycleState.cycleLabel} · Grace Window (${cycleState.graceDaysLeft}d left)`
                      : `${cycleState?.cycleLabel || selectedMonthName} · Closed Archive`}
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    {isViewingLiveCycle ? 'Monthly Goals' : `${selectedMonthName} Goals`}
                  </h2>
                </div>
                <span
                  className="badge badge-green num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                  }}
                >
                  {monthlyGoals.length} {monthlyGoals.length === 1 ? 'goal' : 'goals'} · {weightPerGoal}% each ·{' '}
                  {selectedMonthAvg}% avg
                </span>
              </div>

              {availableMonths.length > 0 && (
                <div style={{ paddingTop: '0.85rem', paddingBottom: '0.25rem' }}>
                  <CycleMonthSelector
                    availableMonths={availableMonths}
                    selectedMonth={effectiveMonth}
                    currentMonth={currentMonth}
                    cycleState={cycleState}
                    onSelectMonth={handleSelectMonth}
                    layoutIdPrefix="member-cycle-month"
                    compact={true}
                  />
                </div>
              )}

              {cycleState?.status === 'closed' &&
                selectedSnapshot?.isLocked &&
                Math.round(selectedSnapshot.percent) !== selectedMonthAvg && (
                  <div
                    className="num-tabular"
                    style={{
                      marginTop: '0.75rem',
                      padding: '0.6rem 0.85rem',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.78rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Finalized Snapshot:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {Math.round(selectedSnapshot.percent)}% ({selectedSnapshot.penalty} pts penalty)
                    </strong>
                    {' · '}
                    Current Goal Avg:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>{selectedMonthAvg}%</strong>
                  </div>
                )}

              {monthlyGoals.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', padding: '1.5rem 0 0.5rem', fontSize: '0.9rem' }}>
                  {isViewingLiveCycle
                    ? 'No monthly goals registered yet for this cycle.'
                    : `No monthly goals recorded for ${selectedMonthName}.`}
                </p>
              ) : (
                <div>
                  {monthlyGoals.map((g, idx) => {
                    const latestUpdate = g.progressUpdates?.[0];
                    const alreadyInActive = activeCycleGoalTitles.includes(
                      g.title.trim().toLowerCase()
                    );
                    return (
                      <div
                        key={g.id}
                        className="hairline-row"
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'stretch',
                          gap: '0.75rem',
                          padding: '1.15rem 0.6rem',
                          margin: '0 -0.6rem',
                          borderRadius: 'var(--radius-sm)',
                          borderBottom:
                            idx === monthlyGoals.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'flex-start',
                            gap: '0.9rem',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', minWidth: 0, flex: 1 }}>
                            <span
                              className="num-tabular"
                              style={{
                                fontFamily: 'var(--font-mono)',
                                fontSize: '0.76rem',
                                fontWeight: 700,
                                color: 'var(--text-muted)',
                                paddingTop: '0.18rem',
                                flexShrink: 0,
                              }}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--text-primary)' }}>
                                {g.title}
                              </div>
                              {g.target && (
                                <p
                                  style={{
                                    fontSize: '0.84rem',
                                    color: 'var(--text-secondary)',
                                    marginTop: '0.2rem',
                                    lineHeight: 1.45,
                                  }}
                                >
                                  {g.target}
                                </p>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
                            {!isViewingLiveCycle && canEdit && (
                              <button
                                type="button"
                                onClick={() => handleCarryOverGoal(g)}
                                disabled={alreadyInActive || !canCarryOver || carryingGoalId === g.id}
                                className="btn-quick"
                                style={{
                                  minHeight: '34px',
                                  padding: '0.35rem 0.75rem',
                                  fontSize: '0.76rem',
                                  opacity: alreadyInActive || !canCarryOver ? 0.6 : 1,
                                  cursor: alreadyInActive || !canCarryOver ? 'default' : 'pointer',
                                }}
                                title={
                                  alreadyInActive
                                    ? 'Already registered in the current active cycle'
                                    : !canCarryOver
                                    ? `Carry-over opens on Day ${cutoffDay} registration window (or Admin override)`
                                    : 'Carry over this goal into the current active cycle (starts at 0%)'
                                }
                              >
                                {alreadyInActive
                                  ? 'In Active Cycle'
                                  : carryingGoalId === g.id
                                  ? 'Copying...'
                                  : 'Carry Over →'}
                              </button>
                            )}

                            {canEditSelectedMonth ? (
                              <button
                                type="button"
                                onClick={() => setSelectedGoal(g)}
                                className="goal-update-pill"
                                style={{ minHeight: '34px', padding: '0.38rem 0.85rem', fontSize: '0.8rem', flexShrink: 0, cursor: 'pointer' }}
                              >
                                Update %
                              </button>
                            ) : canEdit ? (
                              <span
                                className="badge"
                                style={{
                                  background: 'var(--bg-secondary)',
                                  color: 'var(--text-muted)',
                                  border: '1px solid var(--border-subtle)',
                                  fontFamily: 'var(--font-mono)',
                                  fontSize: '0.68rem',
                                }}
                              >
                                Locked
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <ProgressBar
                          progress={g.currentProgress}
                          showMilestones={true}
                          safeThreshold={thresholds.safe}
                          warningThreshold={thresholds.warning}
                        />

                        {latestUpdate && (
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'baseline',
                              gap: '0.75rem',
                              flexWrap: 'wrap',
                              fontSize: '0.78rem',
                            }}
                          >
                            <div style={{ color: 'var(--text-secondary)', flex: 1, minWidth: '160px' }}>
                              <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Latest: </span>
                              {latestUpdate.note ? (
                                <span>&ldquo;{latestUpdate.note}&rdquo;</span>
                              ) : (
                                <span className="num-tabular">
                                  {latestUpdate.oldValue}% → {latestUpdate.newValue}%
                                </span>
                              )}
                            </div>
                            <span
                              className="num-tabular"
                              style={{
                                fontFamily: 'var(--font-mono)',
                                color: 'var(--text-muted)',
                                fontSize: '0.72rem',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {formatISTDateTime(latestUpdate.createdAt)}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Personal Progression Radar */}
            <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
              <div style={{ marginBottom: '0.75rem' }}>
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
                  12-Month Closed History
                </div>
                <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                  Personal Radar
                </h2>
              </div>
              <PersonalRadar
                history={historyForRadar}
                thresholds={thresholds}
                pointsConfig={pointsConfig}
              />
            </section>
          </div>

          {/* Secondary Column: Party Fund + Achievements + Activity Log */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', minWidth: 0 }}>
            {/* Party Fund Accountability */}
            <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  flexWrap: 'wrap',
                  marginBottom: '1rem',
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
                    {penaltyThreshold}-Pt Team Party Trigger
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                    Party Fund Accountability
                  </h2>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <span
                    className="num-tabular"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.96rem',
                      fontWeight: 700,
                      color: getPenaltyColor(totalPenaltyPoints, penaltyThreshold),
                    }}
                  >
                    {totalPenaltyPoints} / {penaltyThreshold} pts
                  </span>
                  {totalPenaltyPoints >= penaltyThreshold ? (
                    <span className="badge badge-critical">Triggered</span>
                  ) : totalPenaltyPoints >= Math.round(penaltyThreshold * 0.75) ? (
                    <span className="badge badge-critical">High Risk</span>
                  ) : totalPenaltyPoints === 0 ? (
                    <span className="badge badge-safe">Clean</span>
                  ) : null}
                </div>
              </div>

              {/* Live Party Meter */}
              <div className="party-meter" style={{ marginBottom: '1rem' }}>
                <div className="party-meter-track">
                  <div
                    className="party-meter-locked"
                    style={{ width: `${lockedPercent}%` }}
                  />
                  <div
                    className="party-meter-projected"
                    style={{ width: `${projectedPercent}%` }}
                  />
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                    fontSize: '0.74rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <span>
                    Locked: <strong className="num-tabular" style={{ color: 'var(--text-secondary)' }}>{lockedLedgerPoints} pts</strong>
                    {' · '}
                    Projected: <strong className="num-tabular" style={{ color: 'var(--text-secondary)' }}>{currentCyclePenalty} pts</strong>
                  </span>
                  <span className="num-tabular" style={{ fontFamily: 'var(--font-mono)' }}>
                    {partyFundPercent}%
                  </span>
                </div>
              </div>

              {/* Triggered Party Events */}
              {penaltyEvents.length > 0 && (
                <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      color: 'var(--text-muted)',
                      marginBottom: '0.45rem',
                    }}
                  >
                    Party Events ({penaltyEvents.length})
                  </div>
                  {penaltyEvents.map((ev, idx) => (
                    <div
                      key={ev.id}
                      className="hairline-row"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '0.65rem',
                        flexWrap: 'wrap',
                        padding: '0.65rem 0',
                        borderBottom:
                          idx === penaltyEvents.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                        fontSize: '0.84rem',
                      }}
                    >
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {ev.note || '100-point Party Penalty Event'}
                        </div>
                        <div
                          className="num-tabular"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.72rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.15rem',
                          }}
                        >
                          Triggered {formatISTDateTime(ev.triggeredAt)}
                          {ev.paidAt ? ` · Settled ${formatISTDateTime(ev.paidAt)}` : ''}
                        </div>
                      </div>
                      <span className={`badge ${ev.paidAt ? 'badge-safe' : 'badge-critical'}`}>
                        {ev.paidAt ? 'Paid' : 'Unpaid'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Recent Penalty Ledger */}
              <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    color: 'var(--text-muted)',
                    marginBottom: '0.45rem',
                  }}
                >
                  Recent Penalty Ledger
                </div>
                {penaltyLedger.length > 0 ? (
                  <div>
                    {penaltyLedger.slice(0, 6).map((entry, idx) => (
                      <div
                        key={entry.id}
                        className="hairline-row"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '0.65rem',
                          padding: '0.6rem 0',
                          borderBottom:
                            idx === Math.min(penaltyLedger.length, 6) - 1
                              ? 'none'
                              : '1px solid var(--border-subtle)',
                          fontSize: '0.82rem',
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {MONTH_NAMES[entry.month - 1] || `Month ${entry.month}`}
                          </span>
                          <span style={{ color: 'var(--text-secondary)' }}> — {entry.reason}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexShrink: 0 }}>
                          <span
                            className="num-tabular"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.7rem',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {formatISTDateTime(entry.createdAt)}
                          </span>
                          <span
                            className="num-tabular"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontWeight: 700,
                              color: entry.points > 0 ? 'var(--status-critical)' : 'var(--status-safe)',
                            }}
                          >
                            {entry.points > 0 ? `+${entry.points}` : entry.points} pts
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    {totalPenaltyPoints === 0
                      ? 'Clean slate — no finalized or projected penalty points recorded.'
                      : 'No closed-month penalty ledger entries yet. Current balance reflects active cycle standing.'}
                  </p>
                )}
              </div>
            </section>

            {/* Achievements — Flat Hairline Rows */}
            <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-end',
                  gap: '0.75rem',
                  paddingBottom: '0.9rem',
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
                    Season Milestones
                  </div>
                  <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                    Achievements
                  </h2>
                </div>
                <span
                  className="badge badge-green num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                  }}
                >
                  {unlockedCount} / {achievements.length} UNLOCKED
                </span>
              </div>

              <div>
                {achievements.map((item, idx) => (
                  <div
                    key={item.id}
                    className="hairline-row"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.85rem',
                      padding: '0.85rem 0',
                      borderBottom:
                        idx === achievements.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                      opacity: item.unlocked ? 1 : 0.62,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.7rem', minWidth: 0, flex: 1 }}>
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color: item.unlocked ? 'var(--accent-green)' : 'var(--text-muted)',
                          paddingTop: '0.15rem',
                          flexShrink: 0,
                        }}
                      >
                        {item.code}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {item.title}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.12rem', lineHeight: 1.4 }}>
                          {item.description}
                        </div>
                        <div
                          className="num-tabular"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.71rem',
                            color: item.unlocked ? 'var(--accent-green)' : 'var(--text-muted)',
                            marginTop: '0.25rem',
                          }}
                        >
                          {item.progressText}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`badge ${item.unlocked ? 'badge-green' : ''}`}
                      style={
                        item.unlocked
                          ? undefined
                          : {
                              background: 'var(--bg-secondary)',
                              color: 'var(--text-muted)',
                              border: '1px solid var(--border-subtle)',
                            }
                      }
                    >
                      {item.unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Human-Readable Activity Log */}
            <section className="spatial-panel" style={{ padding: '1.45rem 1.6rem' }}>
              <div
                style={{
                  paddingBottom: '0.9rem',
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
                  Change Audit
                </div>
                <h2 className="font-display" style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                  Recent Activity
                </h2>
              </div>

              {recentLogs.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', padding: '1rem 0 0.25rem', fontSize: '0.88rem' }}>
                  No audit history recorded yet for this member.
                </p>
              ) : (
                <div>
                  {recentLogs.map((log, idx) => (
                    <div
                      key={log.id}
                      className="hairline-row"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '0.65rem',
                        padding: '0.85rem 0',
                        borderBottom:
                          idx === recentLogs.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                        fontSize: '0.84rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                            {log.actor?.name || 'System'}
                          </span>
                          <span
                            className={`badge ${
                              log.action === 'override' || log.action === 'retroactive_update'
                                ? 'badge-warning'
                                : log.action === 'carry_over'
                                ? 'badge-green'
                                : 'badge-safe'
                            }`}
                            style={{ fontSize: '0.66rem', padding: '0.18rem 0.48rem' }}
                          >
                            {log.action === 'retroactive_update'
                              ? 'grace edit'
                              : log.action === 'post_cycle_update'
                              ? 'post-cycle'
                              : log.action === 'carry_over'
                              ? 'carry over'
                              : log.action}
                          </span>
                          <span
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.7rem',
                              color: 'var(--text-muted)',
                              textTransform: 'capitalize',
                            }}
                          >
                            {log.entity.replace('_', ' ')}
                          </span>
                        </div>
                        {renderActivitySummary(log)}
                      </div>
                      <span
                        className="num-tabular"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--text-muted)',
                          fontSize: '0.72rem',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatISTDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Bottom-Right Confirmation Toast (NO inline positioning overrides) */}
      {toast && (
        <div role="status" aria-live="polite" className="toast-banner">
          <span style={{ color: 'var(--status-safe)', display: 'inline-flex', flexShrink: 0 }}>
            <CheckCircleIcon size={16} />
          </span>
          <span style={{ flex: 1 }}>{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              fontSize: '1.1rem',
              lineHeight: 1,
              padding: '0 0.15rem',
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Progress Update Modal */}
      {selectedGoal && (
        <ProgressModal
          goalId={selectedGoal.id}
          goalTitle={selectedGoal.title}
          currentProgress={selectedGoal.currentProgress}
          isOpen={Boolean(selectedGoal)}
          onClose={() => setSelectedGoal(null)}
          onSuccess={handleProgressSuccess}
          cycleStatus={selectedGoal.type === 'YEARLY' ? 'active' : cycleState?.status || 'active'}
          monthLabel={selectedGoal.type === 'YEARLY' ? `${activeCycleYear}` : selectedMonthName}
          graceDaysLeft={selectedGoal.type === 'YEARLY' ? 0 : cycleState?.graceDaysLeft ?? 0}
          isAdmin={Boolean(session?.isAdmin)}
          safeThreshold={thresholds.safe}
          warningThreshold={thresholds.warning}
        />
      )}

      {/* Spring Profile Edit Modal */}
      <AnimatePresence>
        {isEditingProfile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: prefersReducedMotion ? 0 : 0.14 } }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'color-mix(in srgb, var(--bg-primary) 76%, transparent)',
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 120,
              padding: '1rem',
            }}
            onClick={() => setIsEditingProfile(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="edit-profile-modal-title"
              className="spatial-panel"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.14 } }}
              transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 26 }}
              style={{
                width: '100%',
                maxWidth: '450px',
                padding: '1.6rem',
                background: 'var(--bg-card-elevated)',
                border: '1px solid var(--border-card-hover)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '1.25rem',
                  paddingBottom: '0.85rem',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Member Details
                  </div>
                  <h3 id="edit-profile-modal-title" className="font-display" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    Edit Profile
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  aria-label="Close modal"
                  className="btn-quick"
                  style={{
                    width: '40px',
                    height: '40px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 'var(--radius-full)',
                    fontSize: '1.2rem',
                    padding: 0,
                  }}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label htmlFor="edit-profile-name" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Full Name
                  </label>
                  <input
                    id="edit-profile-name"
                    type="text"
                    className="input"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="edit-profile-email" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Email Address
                  </label>
                  <input
                    id="edit-profile-email"
                    type="email"
                    className="input"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="edit-profile-phone" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Contact Number
                  </label>
                  <input
                    id="edit-profile-phone"
                    type="text"
                    className="input"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="edit-profile-dob" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                    Date of Birth
                  </label>
                  <input
                    id="edit-profile-dob"
                    type="date"
                    className="input"
                    value={editDob}
                    onChange={(e) => setEditDob(e.target.value)}
                  />
                </div>

                {editError && (
                  <div
                    role="alert"
                    style={{
                      color: 'var(--status-critical)',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      background: 'var(--status-critical-bg)',
                      padding: '0.6rem 0.85rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--status-critical-border)',
                    }}
                  >
                    {editError}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
                  <button type="button" onClick={() => { setIsEditingProfile(false); setEditError(null); }} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={editLoading} className="btn btn-primary">
                    {editLoading ? 'Saving...' : 'Save Profile'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
