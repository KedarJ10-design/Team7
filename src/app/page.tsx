'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { LockIcon } from '@/components/ui/Icons';
import { useTheme } from '@/components/ThemeProvider';
import { playHapticSound } from '@/lib/sound';

function OrbitalStagePlaceholder() {
  return (
    <div
      aria-hidden="true"
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        pointerEvents: 'none',
      }}
    >
      <svg
        viewBox="0 0 420 420"
        fill="none"
        style={{ width: 'min(72%, 420px)', height: 'min(72%, 420px)', opacity: 0.42, transform: 'translateY(-3%)' }}
      >
        <circle cx="210" cy="210" r="176" stroke="var(--border-card-hover)" strokeWidth="1" strokeDasharray="4 6" />
        <circle cx="210" cy="210" r="134" stroke="var(--accent-green-vivid, #2EC486)" strokeOpacity="0.55" strokeWidth="1.2" />
        <circle cx="210" cy="210" r="92" stroke="var(--accent-warm)" strokeOpacity="0.5" strokeWidth="1.25" />
        <circle cx="210" cy="210" r="48" stroke="var(--accent)" strokeOpacity="0.55" strokeWidth="1.25" />
      </svg>
    </div>
  );
}

const SyndicateOrbitalCanvas = dynamic(
  () => import('@/components/three/SyndicateOrbitalCanvas').then((mod) => mod.SyndicateOrbitalCanvas),
  {
    ssr: false,
    loading: () => <OrbitalStagePlaceholder />,
  }
);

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

const ENTRY_LAYER_STYLES = `
  .entry-webgl-layer {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    z-index: 1;
    pointer-events: none;
  }

  .entry-theme-toggle {
    position: fixed;
    top: 1.5rem;
    right: 1.5rem;
    z-index: 30;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .entry-masthead-layer {
    position: absolute;
    bottom: clamp(2rem, 4vw, 3.25rem);
    left: clamp(1.75rem, 4vw, 3.5rem);
    z-index: 10;
    pointer-events: none;
    max-width: 520px;
  }

  .entry-masthead-title {
    font-size: clamp(2.75rem, 5.2vw, 4.9rem);
    font-weight: 800;
    line-height: 0.96;
    letter-spacing: -0.03em;
    color: var(--text-primary);
    margin: 0;
  }

  .entry-masthead-dot {
    color: var(--accent-green-vivid, #2EC486);
  }

  [data-theme="dark"] .entry-masthead-dot {
    color: var(--accent-green-vivid, #00D2BE);
  }

  .entry-card-layer {
    position: relative;
    z-index: 20;
    width: 100%;
    max-width: 372px;
    margin-right: clamp(1.75rem, 5vw, 4.75rem);
  }

  .entry-login-card {
    width: 100%;
    min-height: 485px;
    padding: 3.25rem 2.15rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }

  .entry-login-heading {
    font-size: clamp(1.75rem, 2.5vw, 2.15rem);
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1.08;
    color: var(--text-primary);
    margin-bottom: 2.6rem;
  }

  @media (max-width: 900px) {
    .entry-full-canvas {
      min-height: 100dvh;
      overflow-y: auto;
      flex-direction: column;
      justify-content: flex-start;
      align-items: center;
      gap: 0.85rem;
      padding: 3.6rem 1rem 1.75rem;
    }

    .entry-webgl-layer {
      position: relative;
      inset: auto;
      width: 100%;
      max-width: 420px;
      height: clamp(205px, 33svh, 285px);
      flex-shrink: 0;
    }

    .entry-masthead-layer {
      position: relative;
      bottom: auto;
      left: auto;
      width: 100%;
      max-width: 390px;
      text-align: center;
      pointer-events: auto;
    }

    .entry-masthead-title {
      font-size: clamp(1.85rem, 7.6vw, 2.5rem);
      line-height: 1.02;
    }

    .entry-card-layer {
      margin-right: 0;
      max-width: 390px;
    }

    .entry-login-card {
      min-height: auto;
      padding: 1.5rem 1.25rem;
    }

    .entry-login-heading {
      font-size: clamp(1.35rem, 5.4vw, 1.65rem);
      margin-bottom: 1.15rem;
    }
  }

  @media (max-width: 640px) {
    .entry-theme-toggle {
      top: 0.85rem;
      right: 0.85rem;
    }
  }

  @media (max-width: 380px) {
    .entry-full-canvas {
      padding: 3.35rem 0.75rem 1.35rem;
      gap: 0.65rem;
    }

    .entry-webgl-layer {
      height: clamp(180px, 30svh, 235px);
    }

    .entry-login-card {
      padding: 1.25rem 1rem;
    }
  }
`;

export default function LoginPage() {
  const prefersReducedMotion = useReducedMotion();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [pulseCount, setPulseCount] = useState(0);
  const [authVisualState, setAuthVisualState] = useState<'idle' | 'error' | 'unlocking'>('idle');
  const [shakeTrigger, setShakeTrigger] = useState(0);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    return () => {
      if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    };
  }, []);

  const triggerErrorFeedback = (msg: string) => {
    setError(msg);
    setAuthVisualState('error');
    setShakeTrigger((s) => s + 1);
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = setTimeout(() => {
      setAuthVisualState('idle');
    }, 460);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      playHapticSound('step');
      triggerErrorFeedback('Please enter the team password');
      return;
    }

    setLoading(true);
    setError('');
    playHapticSound('click');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      playHapticSound('success');
      setAuthVisualState('unlocking');
      if (!prefersReducedMotion) {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
      const rawRedirect =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('redirect')
          : null;
      const safeRedirect =
        rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
          ? rawRedirect
          : null;
      router.push(
        safeRedirect
          ? `/pick-profile?redirect=${encodeURIComponent(safeRedirect)}`
          : '/pick-profile'
      );
    } catch (err: unknown) {
      playHapticSound('step');
      if (err instanceof Error) {
        triggerErrorFeedback(err.message);
      } else {
        triggerErrorFeedback('Login failed');
      }
      setLoading(false);
    }
  };

  return (
    <main suppressHydrationWarning className="entry-full-canvas">
      <style>{ENTRY_LAYER_STYLES}</style>

      {/* Layer 1 — Seamless Full-Viewport (Desktop) / Dedicated Top Stage (Mobile) Interactive 3D 7-Ring Orbital Astrolabe */}
      <div aria-hidden="true" className="entry-webgl-layer">
        <SyndicateOrbitalCanvas
          theme={theme}
          pulseCount={pulseCount}
          status={authVisualState}
        />
      </div>

      {/* Layer 2 — Floating Top-Right Theme Toggle */}
      <div className="entry-theme-toggle">
        <button
          type="button"
          onClick={(e) => toggleTheme(e)}
          aria-label={`Switch to ${theme === 'light' ? 'Mercedes F1 Carbon dark' : 'Burnished Copper light'} theme`}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            minHeight: '38px',
            padding: '0.42rem 0.9rem',
            borderRadius: 'var(--radius-full)',
            background: 'var(--bg-card)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1px solid var(--border-card)',
            color: 'var(--text-primary)',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.72rem',
            fontWeight: 600,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
            transition: 'var(--transition)',
          }}
        >
          <ThemeIcon theme={theme} />
          <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
        </button>
      </div>

      {/* Layer 3 — Bottom-Left Editorial Masthead */}
      <header aria-label="Team 7 Syndicate overview" className="entry-masthead-layer">
        <h1 className="font-display entry-masthead-title">
          <span style={{ display: 'block' }}>TEAM 7</span>
          <span style={{ display: 'block' }}>
            SYNDICATE
            <span className="entry-masthead-dot">.</span>
          </span>
        </h1>
      </header>

      {/* Layer 4 — Floating Shaded Member Access Card */}
      <section aria-label="Member access login" className="entry-card-layer">
        <motion.div
          className="login-focal-card entry-login-card animate-fade-in"
          animate={
            prefersReducedMotion || shakeTrigger === 0
              ? { x: 0 }
              : { x: [0, -9, 9, -6, 6, -2, 0] }
          }
          transition={{ duration: 0.34, ease: 'easeOut' }}
        >
          <h2 className="font-display entry-login-heading">
            Member Access
          </h2>

          <form
            onSubmit={handleLogin}
            suppressHydrationWarning
            style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
          >
            <div>
              <label
                htmlFor="syndicate-passphrase"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  color: 'var(--text-secondary)',
                  marginBottom: '0.55rem',
                }}
              >
                <LockIcon size={12} color="var(--text-muted)" />
                <span>Team Passphrase</span>
              </label>

              <div style={{ position: 'relative', display: 'flex', alignItems: 'center', width: '100%' }}>
                <input
                  id="syndicate-passphrase"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter passphrase"
                  className="input login-input-focus"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPulseCount((c) => c + 1);
                  }}
                  autoComplete="current-password"
                  suppressHydrationWarning
                  style={{
                    width: '100%',
                    fontSize: '0.94rem',
                    letterSpacing: password && !showPassword ? '0.18em' : '0.01em',
                    padding: '0 4.25rem 0 1rem',
                    minHeight: '52px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-input)',
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide passphrase' : 'Show passphrase'}
                  style={{
                    position: 'absolute',
                    right: '0.45rem',
                    minHeight: '36px',
                    padding: '0.3rem 0.6rem',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: 'var(--radius-xs)',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                    cursor: 'pointer',
                  }}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                style={{
                  color: 'var(--status-critical)',
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  background: 'var(--status-critical-bg)',
                  border: '1px solid var(--status-critical-border)',
                  padding: '0.7rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary"
              suppressHydrationWarning
              style={{
                width: '100%',
                minHeight: '52px',
                padding: '0.9rem 1.25rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                borderRadius: 'var(--radius-sm)',
                marginTop: '0.25rem',
              }}
            >
              {loading ? 'Verifying Access…' : 'Enter Syndicate →'}
            </button>
          </form>
        </motion.div>
      </section>
    </main>
  );
}
