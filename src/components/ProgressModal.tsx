'use client';

import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { TargetIcon } from './ui/Icons';
import { fireConfetti } from '@/lib/confetti';
import { playHapticSound } from '@/lib/sound';
import { CycleStatus } from '@/types';

export interface ProgressUpdateResult {
  goalId: string;
  goalTitle: string;
  previousProgress: number;
  newProgress: number;
}

interface ProgressModalProps {
  goalId: string;
  goalTitle: string;
  currentProgress: number;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newProgress: number, updated?: ProgressUpdateResult) => void;
  cycleStatus?: CycleStatus;
  monthLabel?: string;
  graceDaysLeft?: number;
  isAdmin?: boolean;
  safeThreshold?: number;
  warningThreshold?: number;
}

export function ProgressModal({
  goalId,
  goalTitle,
  currentProgress,
  isOpen,
  onClose,
  onSuccess,
  cycleStatus = 'active',
  monthLabel,
  graceDaysLeft = 0,
  isAdmin = false,
  safeThreshold = 75,
  warningThreshold = 50,
}: ProgressModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const [value, setValue] = useState(currentProgress);
  const [note, setNote] = useState('');
  const [recalculateScoring, setRecalculateScoring] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detentPop, setDetentPop] = useState(0);

  // Sync slider & note state cleanly whenever modal opens or target goal changes
  const syncKey = isOpen ? `${goalId}:${currentProgress}` : '';
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (isOpen) {
      setValue(currentProgress);
      setDetentPop(0);
      setNote('');
      setRecalculateScoring(false);
      setError('');
    }
  }

  const applyProgressValue = (nextOrUpdater: number | ((prev: number) => number)) => {
    const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(value) : nextOrUpdater;
    const clamped = Math.min(100, Math.max(0, next));
    const crossedSafeZone =
      (value < safeThreshold && clamped >= safeThreshold) ||
      (value >= safeThreshold && clamped < safeThreshold);
    if (crossedSafeZone) {
      playHapticSound('step');
      setDetentPop((p) => p + 1);
    }
    setValue(clamped);
  };

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, loading, onClose]);

  const delta = value - currentProgress;
  const deltaText = delta > 0 ? `+${delta}%` : delta < 0 ? `${delta}%` : '0%';
  const impactText =
    value >= 100
      ? 'Complete · 0 pts'
      : value >= safeThreshold
      ? 'Safe Zone · 0 pts'
      : `${safeThreshold - value}% to Safe Zone`;

  const valueColor =
    value >= safeThreshold
      ? 'var(--status-safe)'
      : value >= warningThreshold
      ? 'var(--status-warning)'
      : value > 0
      ? 'var(--status-danger)'
      : 'var(--status-critical)';

  const impactPillStyle: React.CSSProperties =
    value >= safeThreshold
      ? {
          background: 'var(--status-safe-bg)',
          border: '1px solid var(--status-safe-border)',
          color: 'var(--status-safe)',
        }
      : value >= warningThreshold
      ? {
          background: 'var(--status-warning-bg)',
          border: '1px solid var(--status-warning-border)',
          color: 'var(--status-warning)',
        }
      : value > 0
      ? {
          background: 'var(--status-danger-bg)',
          border: '1px solid var(--status-danger-border)',
          color: 'var(--status-danger)',
        }
      : {
          background: 'var(--status-critical-bg)',
          border: '1px solid var(--status-critical-border)',
          color: 'var(--status-critical)',
        };

  const handleQuickAdd = (amount: number) => {
    playHapticSound('step');
    applyProgressValue((prev) => Math.min(100, Math.max(0, prev + amount)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    setLoading(true);
    setError('');

    try {
      const res = await fetch(`/api/goals/${goalId}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newValue: value,
          note: note.trim(),
          recalculateScoring,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update progress');
      }

      if (value >= 100) {
        playHapticSound('success');
        fireConfetti({ theme: 'gold', particleCount: 85 });
      } else if (value >= safeThreshold && currentProgress < safeThreshold) {
        playHapticSound('success');
        fireConfetti({ theme: 'safe', particleCount: 70 });
      } else {
        playHapticSound('click');
      }

      onSuccess(value, {
        goalId,
        goalTitle,
        previousProgress: currentProgress,
        newProgress: value,
      });
      onClose();
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('An unexpected error occurred');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="progress-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--modal-backdrop)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 180,
            padding: '1rem',
          }}
          onClick={() => {
            if (!loading) onClose();
          }}
        >
          <motion.div
            key="progress-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="progress-modal-title"
            className="spatial-panel panel-accent-self"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.14 } }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 280, damping: 26 }
            }
            style={{
              width: '100%',
              maxWidth: '500px',
              padding: 'clamp(1.2rem, 4vw, 1.75rem)',
              background: 'var(--bg-card-elevated)',
              border: '1px solid var(--border-card-hover)',
              boxShadow: 'var(--glass-specular), var(--shadow-md)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-accent-subtle)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <TargetIcon size={17} />
                </div>
                <h3
                  id="progress-modal-title"
                  className="font-display"
                  style={{ fontSize: '1.18rem', fontWeight: 700, color: 'var(--text-primary)' }}
                >
                  Log Goal Progress
                </h3>
              </div>

              <button
                type="button"
                onClick={onClose}
                disabled={loading}
                aria-label="Close modal"
                style={{
                  background: 'transparent',
                  border: '1px solid transparent',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-muted)',
                  fontSize: '1.35rem',
                  cursor: 'pointer',
                  lineHeight: 1,
                  minWidth: '44px',
                  minHeight: '44px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: '-0.5rem',
                }}
              >
                ×
              </button>
            </div>

            <p
              style={{
                color: 'var(--text-primary)',
                fontSize: '0.92rem',
                fontWeight: 600,
                marginBottom: cycleStatus !== 'active' ? '0.85rem' : '1.25rem',
                padding: '0.7rem 0.95rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderLeft: '3px solid var(--accent)',
              }}
            >
              {goalTitle}
            </p>

            {cycleStatus === 'grace' && (
              <div
                style={{
                  marginBottom: '1rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--status-warning-bg)',
                  border: '1px solid var(--status-warning-border)',
                  color: 'var(--status-warning)',
                  fontSize: '0.78rem',
                  lineHeight: 1.45,
                  fontWeight: 500,
                }}
              >
                <strong>Grace Window ({graceDaysLeft}d left) · {monthLabel || 'Previous Cycle'}</strong> — Saving atomically recalculates this month&apos;s snapshot, score, and penalty ledger.
              </div>
            )}

            {cycleStatus === 'closed' && isAdmin && (
              <div
                style={{
                  marginBottom: '1rem',
                  padding: '0.7rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.78rem',
                  lineHeight: 1.45,
                  color: 'var(--text-secondary)',
                }}
              >
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Closed Archive · {monthLabel || 'Past Cycle'}</strong> — Locked scores and penalties remain unchanged by default.
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginTop: '0.5rem',
                    cursor: 'pointer',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={recalculateScoring}
                    onChange={(e) => setRecalculateScoring(e.target.checked)}
                    style={{ width: '15px', height: '15px', accentColor: 'var(--accent)' }}
                  />
                  <span>Also recalculate locked snapshot &amp; penalty ledger for {monthLabel || 'this month'}</span>
                </label>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    marginBottom: '0.65rem',
                  }}
                >
                  <motion.span
                    key={detentPop}
                    initial={prefersReducedMotion || detentPop === 0 ? false : { scale: 1.09 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                    className="num-tabular font-mono"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.73rem',
                      fontWeight: 600,
                      padding: '0.28rem 0.65rem',
                      borderRadius: 'var(--radius-full)',
                      ...impactPillStyle,
                    }}
                  >
                    {currentProgress}% → {value}% ({deltaText}) · {impactText}
                  </motion.span>

                  <span
                    className="font-display num-tabular"
                    style={{
                      fontWeight: 800,
                      fontSize: '1.55rem',
                      color: valueColor,
                      lineHeight: 1,
                    }}
                  >
                    {value}%
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('step');
                      applyProgressValue((prev) => Math.max(0, prev - 5));
                    }}
                    className="btn-quick num-tabular font-mono"
                    title="Decrease by 5%"
                    style={{ padding: '0.45rem 0.65rem', fontWeight: 700, minHeight: '36px' }}
                  >
                    −5%
                  </button>

                  <div style={{ flex: 1, position: 'relative', paddingBottom: '1.15rem', paddingTop: '0.25rem' }}>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      aria-label="Goal progress percentage"
                      className="progress-range-slider"
                      value={value}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Math.abs(val - value) >= 5) {
                          playHapticSound('click');
                        }
                        applyProgressValue(val);
                      }}
                      style={{
                        width: '100%',
                        accentColor: 'var(--accent)',
                        cursor: 'pointer',
                        height: '8px',
                        borderRadius: '5px',
                        display: 'block',
                      }}
                    />
                    {/* Crisp Safe Zone alignment tick */}
                    <div
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: `${safeThreshold}%`,
                        top: '0',
                        bottom: '0.9rem',
                        width: '2px',
                        transform: 'translateX(-50%)',
                        background: value >= safeThreshold ? 'var(--status-safe)' : 'var(--track-safe-line)',
                        boxShadow: '0 0 0 1px var(--bg-card-elevated)',
                        borderRadius: '1px',
                        pointerEvents: 'none',
                      }}
                    />
                    <motion.span
                      key={`tick-${detentPop}`}
                      aria-hidden="true"
                      initial={prefersReducedMotion || detentPop === 0 ? false : { scale: 1.18 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                      className="num-tabular font-mono"
                      style={{
                        position: 'absolute',
                        left: `${safeThreshold}%`,
                        bottom: 0,
                        transform: 'translateX(-50%)',
                        fontSize: '0.63rem',
                        fontWeight: 700,
                        color: value >= safeThreshold ? 'var(--status-safe)' : 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        pointerEvents: 'none',
                      }}
                    >
                      {safeThreshold}% Safe
                    </motion.span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('step');
                      applyProgressValue((prev) => Math.min(100, prev + 5));
                    }}
                    className="btn-quick num-tabular font-mono"
                    title="Increase by 5%"
                    style={{ padding: '0.45rem 0.65rem', fontWeight: 700, minHeight: '36px' }}
                  >
                    +5%
                  </button>
                </div>

                {/* Quick jump buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.6rem' }}>
                  <button type="button" onClick={() => handleQuickAdd(10)} className="btn-quick num-tabular font-mono">
                    +10%
                  </button>
                  <button type="button" onClick={() => handleQuickAdd(25)} className="btn-quick num-tabular font-mono">
                    +25%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('step');
                      applyProgressValue(warningThreshold);
                    }}
                    className="btn-quick num-tabular font-mono"
                  >
                    Set {warningThreshold}%
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('step');
                      applyProgressValue(safeThreshold);
                    }}
                    className="btn-quick num-tabular font-mono"
                  >
                    Set {safeThreshold}% (Safe)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playHapticSound('success');
                      applyProgressValue(100);
                    }}
                    className="btn-quick num-tabular font-mono"
                    style={{ color: 'var(--status-safe)', borderColor: 'var(--status-safe-border)' }}
                  >
                    100% Done
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="progress-note-input"
                  style={{
                    display: 'block',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                    marginBottom: '0.4rem',
                  }}
                >
                  Accomplishment note <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>(optional)</span>
                </label>
                <textarea
                  id="progress-note-input"
                  className="input"
                  rows={2}
                  maxLength={500}
                  placeholder="Optional note (e.g., Shipped auth module)..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  style={{
                    color: 'var(--status-critical)',
                    fontSize: '0.84rem',
                    background: 'var(--status-critical-bg)',
                    padding: '0.65rem 0.9rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--status-critical-border)',
                  }}
                >
                  {error}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.25rem' }}>
                <button type="button" onClick={onClose} disabled={loading} className="btn btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={loading} className="btn btn-primary">
                  {loading ? 'Saving...' : 'Save Progress'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
