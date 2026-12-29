'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { fireConfetti } from '@/lib/confetti';
import { playHapticSound } from '@/lib/sound';
import { useAppShell } from './AppShell';

interface CheerButtonProps {
  targetMemberId: string;
  targetMemberName: string;
  monthlyPercent: number;
  safeThreshold?: number;
}

function BoltSvg() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function CheckSvg() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

const CHEER_SPARKS = [
  { x: -18, y: -22, color: 'var(--accent-green)', delay: 0 },
  { x: -8, y: -30, color: 'var(--accent-highlight)', delay: 0.03 },
  { x: 0, y: -26, color: 'var(--accent)', delay: 0.05 },
  { x: 10, y: -28, color: 'var(--accent-green)', delay: 0.02 },
  { x: 20, y: -20, color: 'var(--accent-highlight)', delay: 0.04 },
];

export function CheerButton({
  targetMemberId,
  targetMemberName,
  monthlyPercent,
  safeThreshold = 75,
}: CheerButtonProps) {
  const { currentMember } = useAppShell();
  const prefersReducedMotion = useReducedMotion();
  const [cheered, setCheered] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [sparkKey, setSparkKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  // Hide CheerButton when no member profile is bound (e.g., unbound admin)
  if (!currentMember) {
    return null;
  }

  const needed = Math.max(1, safeThreshold - monthlyPercent);

  const handleCheer = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (loading || cheered) return;

    setLoading(true);
    setErrorText(null);
    try {
      const res = await fetch('/api/activity/cheer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetMemberId,
          message: `Cheered ${targetMemberName}: "You're only ${needed}% away from the Safe Zone! You got this! 💪"`,
        }),
      });

      if (res.ok) {
        setCheered(true);
        setSparkKey((k) => k + 1);
        playHapticSound('cheer');
        fireConfetti({ theme: 'safe', particleCount: 35 });
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCheered(false), 5000);
      } else {
        const errData = await res.json().catch(() => ({}));
        setErrorText(errData.error || 'Could not send cheer');
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setErrorText(null), 3500);
      }
    } catch (err) {
      console.error('Failed to cheer:', err);
      setErrorText('Network error');
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setErrorText(null), 3500);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ position: 'relative', display: 'inline-flex', flexShrink: 0 }}>
      {cheered && !prefersReducedMotion && (
        <span
          key={sparkKey}
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {CHEER_SPARKS.map((spark, idx) => (
            <motion.span
              key={idx}
              initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
              animate={{
                x: spark.x,
                y: spark.y,
                opacity: [1, 1, 0],
                scale: [0.4, 1.15, 0],
              }}
              transition={{ duration: 0.52, delay: spark.delay, ease: [0.16, 1, 0.3, 1] }}
              style={{
                position: 'absolute',
                width: '5px',
                height: '5px',
                borderRadius: '50%',
                background: spark.color,
              }}
            />
          ))}
        </span>
      )}
      <motion.button
        type="button"
        onClick={handleCheer}
        disabled={loading}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
        animate={
          prefersReducedMotion
            ? undefined
            : cheered
            ? { scale: [1, 1.07, 1] }
            : { scale: 1 }
        }
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
        className="btn-quick"
        title={errorText || `Send ${targetMemberName} a cheer to reach the ${safeThreshold}% Safe Zone`}
        aria-label={cheered ? `Cheered ${targetMemberName}` : `Cheer ${targetMemberName}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.32rem',
          fontSize: '0.76rem',
          fontWeight: 700,
          height: '34px',
          padding: '0 0.72rem',
          borderRadius: 'var(--radius-full)',
          background: errorText
            ? 'var(--status-critical-bg)'
            : cheered
            ? 'var(--status-safe-bg)'
            : 'var(--status-warning-bg)',
          color: errorText
            ? 'var(--status-critical)'
            : cheered
            ? 'var(--status-safe)'
            : 'var(--status-warning)',
          border: `1px solid ${
            errorText
              ? 'var(--status-critical-border)'
              : cheered
              ? 'var(--status-safe-border)'
              : 'var(--status-warning-border)'
          }`,
          cursor: loading ? 'wait' : 'pointer',
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        {cheered ? <CheckSvg /> : <BoltSvg />}
        <span>{errorText ? 'Retry' : cheered ? 'Cheered' : 'Cheer'}</span>
      </motion.button>
    </div>
  );
}
