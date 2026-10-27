'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WatermelonIcon, LockIcon } from '@/components/ui/Icons';
import { BackgroundBeams } from '@/components/ui/background-beams';
import { playHapticSound } from '@/lib/sound';

export default function LoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      playHapticSound('step');
      setError('Please enter the team password');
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
      router.push('/pick-profile');
    } catch (err: unknown) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main
      suppressHydrationWarning
      style={{
        minHeight: '100vh',
        width: '100vw',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: '#000000',
      }}
    >
      {/* Aceternity Vector Energy Beams */}
      <BackgroundBeams />

      {/* Clean Obsidian Command Card without ambient lighting or glow */}
      <div
        className="animate-fade-in"
        suppressHydrationWarning
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '2.5rem 2rem',
          textAlign: 'center',
          borderRadius: 'var(--radius-lg)',
          position: 'relative',
          zIndex: 10,
          background: 'rgba(10, 14, 22, 0.9)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.95)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
        }}
      >
        {/* Animated Emblem */}
        <div
          suppressHydrationWarning
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '60px',
            height: '60px',
            borderRadius: '18px',
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-subtle)',
            marginBottom: '1.25rem',
            transition: 'transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <WatermelonIcon size={34} />
        </div>

        <div suppressHydrationWarning style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.5rem' }}>
          <span suppressHydrationWarning style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--status-safe)' }} />
          <span suppressHydrationWarning style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Team 7 Syndicate
          </span>
        </div>

        <h1
          suppressHydrationWarning
          style={{
            fontSize: '1.85rem',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: 'var(--text-primary)',
            marginBottom: '0.4rem',
            lineHeight: 1.2,
          }}
        >
          Goal & Habit Tracker
        </h1>
        <p suppressHydrationWarning style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', marginBottom: '1.85rem', lineHeight: 1.45 }}>
          Monthly goals, accountability rules & rewards for our 7 friends
        </p>

        <form onSubmit={handleLogin} suppressHydrationWarning style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          <div style={{ position: 'relative' }}>
            <input
              type="password"
              placeholder="Enter Team Password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              suppressHydrationWarning
              style={{
                textAlign: 'center',
                fontSize: '1.1rem',
                letterSpacing: '0.2em',
                padding: '0.8rem 1rem',
                borderRadius: 'var(--radius-sm)',
                background: '#070a10',
                border: '1px solid var(--border-subtle)',
              }}
              autoFocus
            />
          </div>

          {error && (
            <div
              style={{
                color: 'var(--status-critical)',
                fontSize: '0.85rem',
                fontWeight: 600,
                background: 'var(--status-critical-bg)',
                border: '1px solid var(--status-critical-border)',
                padding: '0.65rem',
                borderRadius: 'var(--radius-sm)',
                animation: 'fadeInScale 0.2s ease-out',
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
              padding: '0.8rem 1.2rem',
              fontSize: '0.95rem',
              fontWeight: 700,
              borderRadius: 'var(--radius-sm)',
            }}
          >
            {loading ? 'Decrypting Access...' : 'Enter Team 7 →'}
          </button>
        </form>

        <div suppressHydrationWarning style={{ marginTop: '2rem', paddingTop: '1.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.07)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
          <LockIcon size={13} color="var(--text-muted)" />
          <span>Shared team passphrase • Personal 4-digit PIN verification</span>
        </div>
      </div>
    </main>
  );
}


