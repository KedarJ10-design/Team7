'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { MonthCycleState } from '@/types';
import { MONTH_SHORT } from '@/lib/constants';
import { playHapticSound } from '@/lib/sound';

interface CycleMonthSelectorProps {
  availableMonths: number[];
  selectedMonth: number;
  currentMonth: number;
  cycleState?: MonthCycleState | null;
  onSelectMonth: (month: number) => void;
  layoutIdPrefix?: string;
  compact?: boolean;
}

const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
};

export function CycleMonthSelector({
  availableMonths,
  selectedMonth,
  currentMonth,
  cycleState,
  onSelectMonth,
  layoutIdPrefix = 'cycle-month',
  compact = false,
}: CycleMonthSelectorProps) {
  const prefersReducedMotion = useReducedMotion();
  const months = availableMonths.length > 0 ? availableMonths : [currentMonth];

  const renderStatusBadge = () => {
    if (!cycleState) return null;
    if (cycleState.status === 'active') {
      return (
        <span
          className="badge badge-safe num-tabular"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.64rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            padding: '0.18rem 0.5rem',
          }}
        >
          <span className="badge-dot" />
          LIVE
        </span>
      );
    }
    if (cycleState.status === 'grace') {
      return (
        <span
          className="badge badge-warning num-tabular"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.64rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            padding: '0.18rem 0.5rem',
          }}
          title="Grace window open: updates atomically recalculate this month's score and penalties"
        >
          <span className="badge-dot" />
          GRACE · {cycleState.graceDaysLeft}D LEFT
        </span>
      );
    }
    return (
      <span
        className="badge num-tabular"
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.64rem',
          fontWeight: 700,
          letterSpacing: '0.06em',
          padding: '0.18rem 0.5rem',
          background: 'var(--bg-secondary)',
          color: 'var(--text-muted)',
          border: '1px solid var(--border-subtle)',
        }}
        title={cycleState.reason || 'Closed cycle archive'}
      >
        CLOSED · LOCKED
      </span>
    );
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: compact ? '0.45rem' : '0.6rem',
        flexWrap: 'wrap',
        maxWidth: '100%',
      }}
    >
      <div
        className="segmented-control"
        role="tablist"
        aria-label="Select cycle month"
        style={{
          maxWidth: '100%',
          overflowX: months.length > 6 ? 'auto' : 'visible',
          scrollbarWidth: 'none',
        }}
      >
        {months.map((m) => {
          const isSelected = m === selectedMonth;
          const isLive = m === currentMonth;
          const label = MONTH_SHORT[m - 1] || `M${m}`;

          return (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => {
                if (m !== selectedMonth) {
                  playHapticSound('click');
                  onSelectMonth(m);
                }
              }}
              className={`segmented-btn num-tabular ${isSelected ? 'active' : ''}`}
              style={{
                padding: compact ? '0.28rem 0.62rem' : '0.32rem 0.72rem',
                fontSize: compact ? '0.73rem' : '0.76rem',
                flexShrink: 0,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              {isSelected && (
                <motion.span
                  layoutId={layoutIdPrefix}
                  className={isLive ? 'segmented-pill-green' : 'segmented-pill'}
                  transition={prefersReducedMotion ? { duration: 0 } : SPRING_PILL}
                />
              )}
              {isLive && (
                <span
                  aria-hidden="true"
                  style={{
                    width: '5px',
                    height: '5px',
                    borderRadius: '50%',
                    background: isSelected ? 'currentColor' : 'var(--accent-green)',
                    flexShrink: 0,
                  }}
                />
              )}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {renderStatusBadge()}
    </div>
  );
}
