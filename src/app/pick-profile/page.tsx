'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Avatar } from '@/components/Avatar';
import { LockIcon } from '@/components/ui/Icons';
import { useTheme } from '@/components/ThemeProvider';
import { useAppShell } from '@/components/AppShell';
import { CycleInfo, MONTH_NAMES, getCycleInfo } from '@/lib/constants';
import { playHapticSound } from '@/lib/sound';
import { Member } from '@/types';

interface ProfileMember extends Member {
  monthlyPercent?: number;
  status?: 'safe' | 'warning' | 'danger' | 'critical';
  goalCount?: number;
}

function ThemeIcon({ theme }: { theme: 'light' | 'dark' }) {
  if (theme === 'dark') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

export default function PickProfilePage() {
  const prefersReducedMotion = useReducedMotion();
  const pinInputRef = useRef<HTMLInputElement>(null);
  const [members, setMembers] = useState<ProfileMember[]>([]);
  const [cycleInfo, setCycleInfo] = useState<CycleInfo | null>(null);
  const [pinsEnabled, setPinsEnabled] = useState<boolean>(true);
  const [selectedMember, setSelectedMember] = useState<ProfileMember | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [pin, setPin] = useState('');
  const [pinFocused, setPinFocused] = useState(true);
  const [pinVerified, setPinVerified] = useState(false);
  const [pinShakeKey, setPinShakeKey] = useState(0);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { refreshSession } = useAppShell();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const res = await fetch('/api/members', { signal: controller.signal });
        if (!res.ok) {
          setLoadError('Failed to load syndicate profiles. Please refresh or sign in again.');
          return;
        }
        const data = await res.json();
        setLoadError(null);
        if (data.members) {
          setMembers(data.members);
        }
        const resolvedCutoff = typeof data.cutoffDay === 'number' ? data.cutoffDay : 15;
        setCycleInfo(getCycleInfo(resolvedCutoff));
        if (typeof data.pinsEnabled === 'boolean') {
          setPinsEnabled(data.pinsEnabled);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.error('Failed to load members:', err);
        setLoadError('Network error while loading profiles.');
      } finally {
        if (!controller.signal.aborted) {
          setPageLoading(false);
        }
      }
    }
    load();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedMember) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        setSelectedMember(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMember, loading]);

  const getSafeRedirect = () => {
    if (typeof window === 'undefined') return '/dashboard';
    const raw = new URLSearchParams(window.location.search).get('redirect');
    if (raw && raw.startsWith('/') && !raw.startsWith('//') && raw !== '/pick-profile') {
      return raw;
    }
    return '/dashboard';
  };

  const handleSelectMember = async (member: ProfileMember, idx: number) => {
    if (loading) return;
    playHapticSound('click');
    setError('');

    // When PIN checks are disabled in Admin settings, sign straight into the chosen profile
    if (!pinsEnabled) {
      setLoading(true);
      try {
        const res = await fetch('/api/auth/verify-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ memberId: member.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setLoadError(data.error || 'Could not select profile');
          setLoading(false);
          return;
        }
        playHapticSound('success');
        await refreshSession();
        router.push(getSafeRedirect());
      } catch {
        setLoadError('Network error while selecting profile.');
        setLoading(false);
      }
      return;
    }

    setSelectedMember(member);
    setSelectedIndex(idx);
    setPin('');
    setPinVerified(false);
    setPinShakeKey(0);
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember) return;

    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          memberId: selectedMember.id,
          pin,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Incorrect PIN');
      }

      playHapticSound('success');
      setPinVerified(true);
      await refreshSession();
      if (!prefersReducedMotion) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      router.push(getSafeRedirect());
    } catch (err: unknown) {
      playHapticSound('step');
      setPinShakeKey((k) => k + 1);
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Verification failed');
      }
      setLoading(false);
    }
  };

  const formatSeatIndex = (idx: number) => String(idx + 1).padStart(2, '0');

  return (
    <main
      style={{
        minHeight: '100vh',
        width: '100%',
        position: 'relative',
        zIndex: 1,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: 'clamp(1.5rem, 4vw, 3.25rem) clamp(1.25rem, 4vw, 2.5rem)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '1080px',
          margin: '0 auto',
        }}
      >
        {/* Top Utility Strip: Back link, Cycle Telemetry, Theme Toggle */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            marginBottom: 'clamp(1.75rem, 4vw, 3rem)',
          }}
        >
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.75rem',
              fontWeight: 600,
              letterSpacing: '0.06em',
              color: 'var(--text-secondary)',
              minHeight: '38px',
            }}
          >
            <span aria-hidden="true">←</span>
            <span>TEAM 7 SYNDICATE</span>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {cycleInfo && (
              <div
                className="num-tabular"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.38rem 0.78rem',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--border-card)',
                  background: 'var(--bg-card)',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: 'var(--accent-green)',
                  }}
                />
                <span>
                  {MONTH_NAMES[cycleInfo.cycleMonth - 1]} · {cycleInfo.cycleLabel} ·{' '}
                  {cycleInfo.isRegistrationDay ? 'Registration Open' : `${cycleInfo.daysLeft}d left`}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={(e) => toggleTheme(e)}
              aria-label={`Switch to ${theme === 'light' ? 'Mercedes F1 Carbon dark' : 'Burnished Copper light'} theme`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                minHeight: '36px',
                padding: '0.36rem 0.8rem',
                borderRadius: 'var(--radius-full)',
                background: 'var(--bg-card)',
                border: '1px solid var(--border-card)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '0.72rem',
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                cursor: 'pointer',
              }}
            >
              <ThemeIcon theme={theme} />
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>

        {/* Asymmetric Editorial Masthead */}
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            gap: '1.25rem 2rem',
            paddingBottom: '1.6rem',
            marginBottom: '2rem',
            borderBottom: '1px solid var(--border-card)',
          }}
        >
          <div>
            <h1
              className="font-display"
              style={{
                fontSize: 'clamp(2.1rem, 4.2vw, 3.35rem)',
                fontWeight: 800,
                lineHeight: 1.02,
                letterSpacing: '-0.035em',
                color: 'var(--text-primary)',
                margin: 0,
              }}
            >
              Select Your Profile
            </h1>
          </div>

          <p
            style={{
              maxWidth: '34ch',
              fontSize: '0.92rem',
              lineHeight: 1.5,
              color: 'var(--text-secondary)',
            }}
          >
            {pinsEnabled
              ? 'Choose your syndicate seat below and verify with your 4-digit personal PIN to enter the live workspace.'
              : 'Choose your syndicate seat below to enter the live workspace directly.'}
          </p>
        </header>

        {loadError && (
          <div
            role="alert"
            style={{
              marginBottom: '1.5rem',
              padding: '0.85rem 1rem',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--status-critical-bg)',
              border: '1px solid var(--status-critical-border)',
              color: 'var(--status-critical)',
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            {loadError}
          </div>
        )}

        {/* Editorial 01-07 Profile Gallery */}
        {pageLoading ? (
          <div className="profile-grid-editorial" aria-busy="true" aria-label="Loading profiles">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div
                key={idx}
                className="profile-tile"
                style={{
                  opacity: 0.55,
                  pointerEvents: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '1.25rem',
                }}
              >
                <div
                  className="num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.74rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  {formatSeatIndex(idx)}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: '50%',
                      background: 'var(--bg-secondary)',
                    }}
                  />
                  <div
                    style={{
                      height: '14px',
                      width: '96px',
                      borderRadius: 'var(--radius-xs)',
                      background: 'var(--bg-secondary)',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="profile-grid-editorial">
            {members.map((m, idx) => {
              const isSelected = selectedMember?.id === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={loading}
                  onClick={() => handleSelectMember(m, idx)}
                  className="profile-tile"
                  aria-label={`Select profile ${formatSeatIndex(idx)}, ${m.name}${m.isAdmin ? ', Admin' : ''}`}
                  style={
                    {
                      '--member-accent': m.avatarColor,
                      textAlign: 'left',
                      color: 'inherit',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '1.35rem',
                      borderColor: isSelected ? 'var(--accent)' : undefined,
                    } as React.CSSProperties
                  }
                >
                  {/* Top hairline metadata row */}
                  <div
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.5rem',
                    }}
                  >
                    <span
                      className="num-tabular"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        letterSpacing: '0.06em',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {formatSeatIndex(idx)}
                    </span>

                    {m.isAdmin ? (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          letterSpacing: '0.07em',
                          color: 'var(--accent-highlight-ink)',
                          background: 'var(--accent-highlight)',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 'var(--radius-full)',
                          textTransform: 'uppercase',
                          lineHeight: 1.1,
                        }}
                      >
                        ADMIN
                      </span>
                    ) : typeof m.monthlyPercent === 'number' ? (
                      (() => {
                        const isSafeStanding = m.status
                          ? m.status === 'safe'
                          : m.monthlyPercent >= 75;
                        return (
                          <span
                            className="num-tabular"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              color: isSafeStanding ? 'var(--status-safe)' : 'var(--accent)',
                              background: isSafeStanding ? 'var(--status-safe-bg)' : 'var(--bg-accent-subtle)',
                              border: isSafeStanding
                                ? '1px solid var(--status-safe-border)'
                                : '1px solid transparent',
                              padding: '0.18rem 0.52rem',
                              borderRadius: 'var(--radius-full)',
                              lineHeight: 1.15,
                            }}
                          >
                            {m.monthlyPercent}%
                          </span>
                        );
                      })()
                    ) : (
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: '0.66rem',
                          fontWeight: 700,
                          letterSpacing: '0.07em',
                          color: 'var(--accent)',
                          background: 'var(--bg-accent-subtle)',
                          padding: '0.18rem 0.52rem',
                          borderRadius: 'var(--radius-full)',
                          textTransform: 'uppercase',
                          lineHeight: 1.1,
                        }}
                      >
                        MEMBER
                      </span>
                    )}
                  </div>

                  {/* Identity row */}
                  <div
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.85rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flex: 1, minWidth: 0 }}>
                      <Avatar name={m.name} color={m.avatarColor} size="md" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '1.05rem',
                            fontWeight: 700,
                            color: 'var(--text-primary)',
                            lineHeight: 1.2,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                          title={m.name}
                        >
                          {m.name}
                        </div>
                        <div
                          style={{
                            fontSize: '0.76rem',
                            color: 'var(--text-muted)',
                            marginTop: '0.18rem',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {m.isAdmin ? 'Syndicate Lead' : pinsEnabled ? 'Personal PIN' : 'Direct Entry'}
                        </div>
                      </div>
                    </div>

                    <span className="profile-tile-arrow" aria-hidden="true">
                      →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Spring-Animated 4-Digit PIN Modal */}
      <AnimatePresence>
        {selectedMember && (
          <motion.div
            key="pin-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'var(--modal-backdrop)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 100,
              padding: '1.25rem',
            }}
            onClick={() => { if (!loading) setSelectedMember(null); }}
          >
            <motion.div
              key="pin-modal-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="pin-modal-title"
              className="spatial-panel"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 12 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.13 } }}
              transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 28 }}
              style={{
                width: '100%',
                maxWidth: '400px',
                padding: '1.85rem',
                background: 'var(--bg-card-elevated)',
                border: '1px solid var(--border-card-hover)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '1.35rem',
                }}
              >
                <span
                  className="num-tabular"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    color: 'var(--text-muted)',
                  }}
                >
                  SEAT {formatSeatIndex(selectedIndex)} · PIN CHECK
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => { if (!loading) setSelectedMember(null); }}
                  aria-label="Close PIN verification dialog"
                  style={{
                    width: '44px',
                    height: '44px',
                    marginRight: '-0.5rem',
                    marginTop: '-0.5rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-sm)',
                    color: 'var(--text-secondary)',
                    fontSize: '1.25rem',
                    cursor: 'pointer',
                  }}
                >
                  ×
                </button>
              </div>

              {/* Member Identity */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '1rem',
                  paddingBottom: '1.35rem',
                  marginBottom: '1.35rem',
                  borderBottom: '1px solid var(--border-subtle)',
                }}
              >
                <Avatar name={selectedMember.name} color={selectedMember.avatarColor} size="lg" />
                <div>
                  <h2
                    id="pin-modal-title"
                    className="font-display"
                    style={{
                      fontSize: '1.45rem',
                      fontWeight: 700,
                      letterSpacing: '-0.025em',
                      color: 'var(--text-primary)',
                      lineHeight: 1.15,
                    }}
                  >
                    {selectedMember.name}
                  </h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.2rem' }}>
                    Enter your 4-digit personal PIN
                  </p>
                </div>
              </div>

              <form onSubmit={handleVerifyPin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <motion.div
                  onClick={() => pinInputRef.current?.focus()}
                  animate={
                    prefersReducedMotion || pinShakeKey === 0
                      ? { x: 0 }
                      : { x: [0, -8, 8, -5, 5, 0] }
                  }
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  style={{
                    position: 'relative',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: '0.65rem',
                    cursor: 'text',
                  }}
                >
                  <input
                    ref={pinInputRef}
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    autoComplete="one-time-code"
                    aria-label="4-digit PIN"
                    maxLength={4}
                    value={pin}
                    onFocus={() => setPinFocused(true)}
                    onBlur={() => setPinFocused(false)}
                    onChange={(e) => {
                      const clean = e.target.value.replace(/\D/g, '').slice(0, 4);
                      if (clean.length > pin.length) {
                        playHapticSound('click');
                      }
                      setPin(clean);
                      if (error) setError('');
                    }}
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      opacity: 0,
                      cursor: 'text',
                      zIndex: 2,
                    }}
                    autoFocus
                  />

                  {[0, 1, 2, 3].map((slotIdx) => {
                    const isFilled = slotIdx < pin.length;
                    const isActive = pinFocused && slotIdx === Math.min(pin.length, 3);
                    const borderColor = pinVerified
                      ? 'var(--accent-green)'
                      : error
                      ? 'var(--status-critical)'
                      : isActive
                      ? 'var(--accent)'
                      : isFilled
                      ? 'var(--border-card-hover)'
                      : 'var(--border-card)';

                    return (
                      <div
                        key={slotIdx}
                        aria-hidden="true"
                        style={{
                          height: '58px',
                          borderRadius: 'var(--radius-sm)',
                          background: pinVerified
                            ? 'var(--accent-green-soft)'
                            : 'var(--bg-input)',
                          border: `1.5px solid ${borderColor}`,
                          boxShadow: isActive ? '0 0 0 3px var(--bg-accent-subtle)' : 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          transition: 'border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease',
                        }}
                      >
                        {isFilled ? (
                          <motion.span
                            key={`dot-${slotIdx}-${pin[slotIdx]}`}
                            initial={prefersReducedMotion ? false : { scale: 0.4, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 440, damping: 20 }}
                            style={{
                              width: '12px',
                              height: '12px',
                              borderRadius: '50%',
                              background: pinVerified ? 'var(--accent-green)' : 'var(--text-primary)',
                            }}
                          />
                        ) : isActive ? (
                          <span
                            style={{
                              width: '2px',
                              height: '20px',
                              borderRadius: '1px',
                              background: 'var(--accent)',
                              opacity: 0.75,
                            }}
                          />
                        ) : (
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: 'var(--border-card-hover)',
                              opacity: 0.65,
                            }}
                          />
                        )}
                      </div>
                    );
                  })}
                </motion.div>

                {error && (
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
                      textAlign: 'center',
                    }}
                  >
                    {error}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.35rem' }}>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => { if (!loading) setSelectedMember(null); }}
                    className="btn btn-secondary"
                    style={{ flex: 1, minHeight: '46px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn btn-primary"
                    style={{ flex: 1.25, minHeight: '46px' }}
                  >
                    {loading ? 'Verifying…' : 'Unlock →'}
                  </button>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    marginTop: '0.35rem',
                    fontSize: '0.74rem',
                    color: 'var(--text-muted)',
                  }}
                >
                  <LockIcon size={12} color="var(--text-muted)" />
                  <span>Press Esc to switch profile</span>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
