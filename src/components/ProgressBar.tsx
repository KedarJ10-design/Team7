'use client';

import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

export interface ProgressBarProps {
  progress: number; // 0 to 100
  showLabel?: boolean;
  height?: number;
  labelPrefix?: string;
  variant?: 'segmented' | 'meter';
  showMilestones?: boolean;
  showStatusChip?: boolean;
  ariaLabel?: string;
  safeThreshold?: number;
  warningThreshold?: number;
}

export function ProgressBar({
  progress,
  showLabel = true,
  height = 8,
  labelPrefix = 'Progress',
  variant = 'segmented',
  showMilestones = false,
  showStatusChip = true,
  ariaLabel,
  safeThreshold = 75,
  warningThreshold = 50,
}: ProgressBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  const springTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 220, damping: 28 };

  const getGradient = (p: number) => {
    if (p >= safeThreshold) return 'var(--gradient-safe)';
    if (p >= warningThreshold) return 'var(--gradient-warning)';
    if (p > 0) return 'var(--gradient-danger)';
    return 'var(--gradient-critical)';
  };

  const getTextColor = (p: number) => {
    if (p >= safeThreshold) return 'var(--status-safe)';
    if (p >= warningThreshold) return 'var(--status-warning)';
    if (p > 0) return 'var(--status-danger)';
    return 'var(--status-critical)';
  };

  const getChipStyles = (p: number) => {
    if (p >= safeThreshold) {
      return { background: 'var(--status-safe-bg)', border: '1px solid var(--status-safe-border)' };
    }
    if (p >= warningThreshold) {
      return { background: 'var(--status-warning-bg)', border: '1px solid var(--status-warning-border)' };
    }
    if (p > 0) {
      return { background: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)' };
    }
    return { background: 'var(--status-critical-bg)', border: '1px solid var(--status-critical-border)' };
  };

  const getStatusLabel = (p: number) => {
    if (p >= 100) return 'Complete';
    if (p >= safeThreshold) return 'Safe';
    if (p >= warningThreshold) return 'Warning';
    if (p > 0) return 'At Risk';
    return 'Not Started';
  };

  const gradient = getGradient(clamped);
  const textColor = getTextColor(clamped);
  const chipStyles = getChipStyles(clamped);
  const statusLabel = getStatusLabel(clamped);
  const computedAriaLabel =
    ariaLabel || (labelPrefix ? `${labelPrefix}: ${clamped}%` : `Progress: ${clamped}%`);

  const milestonesRow = showMilestones ? (
    <div
      className="num-tabular font-mono"
      style={{
        position: 'relative',
        height: '1.15rem',
        fontSize: '0.64rem',
        color: 'var(--text-muted)',
        marginTop: '0.38rem',
        lineHeight: 1,
      }}
    >
      <span style={{ position: 'absolute', left: 0, top: 0 }}>0%</span>
      <span
        style={{
          position: 'absolute',
          left: `${warningThreshold}%`,
          top: 0,
          transform: 'translateX(-50%)',
          color: clamped >= warningThreshold && clamped < safeThreshold ? 'var(--status-warning)' : 'var(--text-muted)',
          fontWeight: clamped >= warningThreshold && clamped < safeThreshold ? 700 : 500,
          whiteSpace: 'nowrap',
        }}
      >
        {warningThreshold}%
      </span>
      <span
        style={{
          position: 'absolute',
          left: `${safeThreshold}%`,
          top: 0,
          transform: 'translateX(-50%)',
          color: clamped >= safeThreshold ? 'var(--status-safe)' : 'var(--text-secondary)',
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.25rem',
          whiteSpace: 'nowrap',
        }}
      >
        <span
          style={{
            width: '5px',
            height: '5px',
            borderRadius: '50%',
            background: clamped >= safeThreshold ? 'var(--status-safe)' : 'var(--track-safe-line)',
            flexShrink: 0,
          }}
        />
        {safeThreshold}% Safe
      </span>
      <span style={{ position: 'absolute', right: 0, top: 0 }}>100%</span>
    </div>
  ) : null;

  return (
    <div style={{ width: '100%', userSelect: 'none', pointerEvents: 'none' }}>
      {showLabel && (
        <div
          style={{
            display: 'flex',
            justifyContent: labelPrefix ? 'space-between' : 'flex-end',
            alignItems: 'center',
            marginBottom: '0.4rem',
            fontSize: '0.8rem',
          }}
        >
          {labelPrefix && (
            <span style={{ color: 'var(--text-secondary)', fontWeight: 600, letterSpacing: '0.015em' }}>
              {labelPrefix}
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span
              className="num-tabular font-mono"
              style={{
                color: textColor,
                fontWeight: 700,
                fontSize: '0.86rem',
                letterSpacing: '-0.02em',
              }}
            >
              {clamped}%
            </span>
            {showStatusChip && (
              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.14rem 0.45rem',
                  borderRadius: 'var(--radius-full)',
                  color: textColor,
                  ...chipStyles,
                }}
              >
                {statusLabel}
              </span>
            )}
          </div>
        </div>
      )}

      {variant === 'segmented' ? (
        <div>
          <div
            role="progressbar"
            aria-valuenow={clamped}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={computedAriaLabel}
            style={{
              position: 'relative',
              display: 'flex',
              gap: '3px',
              width: '100%',
              height: `${height}px`,
              alignItems: 'center',
            }}
          >
            {Array.from({ length: 10 }).map((_, i) => {
              const segStart = i * 10;
              const segEnd = (i + 1) * 10;
              let fillRatio = 0;
              if (clamped >= segEnd) {
                fillRatio = 1;
              } else if (clamped > segStart) {
                fillRatio = (clamped - segStart) / 10;
              }

              const tierTint =
                segEnd > safeThreshold
                  ? 'var(--track-zone-safe)'
                  : segEnd > warningThreshold
                  ? 'var(--track-zone-warn)'
                  : 'var(--track-zone-risk)';

              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: '100%',
                    background: `linear-gradient(${tierTint}, ${tierTint}), var(--track-bg)`,
                    borderRadius: '3px',
                    overflow: 'hidden',
                    border: '1px solid var(--track-border)',
                    position: 'relative',
                  }}
                >
                  <motion.div
                    initial={false}
                    animate={{ width: `${fillRatio * 100}%` }}
                    transition={springTransition}
                    style={{
                      height: '100%',
                      background: gradient,
                    }}
                  />
                </div>
              );
            })}

            {/* Crisp perpendicular Safe Zone threshold notch */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${safeThreshold}%`,
                top: '-2px',
                bottom: '-2px',
                width: '2px',
                transform: 'translateX(-50%)',
                borderRadius: '1px',
                background: clamped >= safeThreshold ? 'var(--status-safe)' : 'var(--track-safe-line)',
                boxShadow: '0 0 0 1px var(--bg-card)',
                zIndex: 4,
              }}
            />
          </div>

          {milestonesRow}
        </div>
      ) : (
        <div>
          <div style={{ position: 'relative', width: '100%' }}>
            <div
              role="progressbar"
              aria-valuenow={clamped}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={computedAriaLabel}
              style={{
                width: '100%',
                height: `${height}px`,
                backgroundColor: 'var(--track-bg)',
                backgroundImage: `linear-gradient(90deg, var(--track-zone-risk) 0% ${warningThreshold}%, var(--track-zone-warn) ${warningThreshold}% ${safeThreshold}%, var(--track-zone-safe) ${safeThreshold}% 100%)`,
                borderRadius: '4px',
                overflow: 'hidden',
                border: '1px solid var(--track-border)',
                position: 'relative',
              }}
            >
              {/* Warning boundary tick */}
              <div
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${warningThreshold}%`,
                  top: 0,
                  bottom: 0,
                  width: '1px',
                  background: 'var(--track-tick)',
                  zIndex: 2,
                }}
              />

              {/* Spring-animated fill ribbon */}
              <motion.div
                initial={false}
                animate={{ width: `${clamped}%` }}
                transition={springTransition}
                style={{
                  height: '100%',
                  background: gradient,
                  borderRadius: '3px',
                  position: 'relative',
                  zIndex: 1,
                }}
              />
            </div>

            {/* Crisp perpendicular Safe Zone threshold notch */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${safeThreshold}%`,
                top: '-2px',
                bottom: '-2px',
                width: '2px',
                transform: 'translateX(-50%)',
                borderRadius: '1px',
                background: clamped >= safeThreshold ? 'var(--status-safe)' : 'var(--track-safe-line)',
                boxShadow: '0 0 0 1px var(--bg-card)',
                zIndex: 4,
              }}
            />
          </div>

          {milestonesRow}
        </div>
      )}
    </div>
  );
}
