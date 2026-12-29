'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'motion/react';
import { useTheme } from './ThemeProvider';
import { useAppShell } from './AppShell';
import { Avatar } from './Avatar';
import {
  TargetIcon,
  TrophyIcon,
  ActivityIcon,
  SettingsIcon,
  EditIcon,
  LogOutIcon,
  UserSwitchIcon,
  CheckCircleIcon,
} from './ui/Icons';

interface NavbarProps {
  currentMember?: {
    id: string;
    name: string;
    avatarColor: string;
    isAdmin: boolean;
  } | null;
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  onOpenRecap?: () => void;
}

function SunSvg() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </svg>
  );
}

function MoonSvg() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  );
}

function ShareRecapSvg() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
      <polyline points="16 6 12 2 8 6" />
      <line x1="12" y1="2" x2="12" y2="15" />
    </svg>
  );
}

export function Navbar({ currentMember, isLoggedIn = false, isAdmin = false, onOpenRecap }: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { refreshSession } = useAppShell();
  const prefersReducedMotion = useReducedMotion();

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch (err) {
      console.error('Logout request failed:', err);
    } finally {
      await refreshSession();
      router.push('/');
    }
  };

  const navItems = [
    { label: 'Overview', href: '/dashboard', icon: <TargetIcon size={16} /> },
    { label: 'Add Goal', href: '/goals/register', icon: <EditIcon size={16} /> },
    { label: 'Leaderboard', href: '/leaderboard', icon: <TrophyIcon size={16} /> },
    { label: 'Activity', href: '/activity', icon: <ActivityIcon size={16} /> },
    { label: 'Admin', href: '/admin', icon: <SettingsIcon size={16} /> },
  ];

  // For non-admin logged-in members, surface "My Goals" directly in mobile bottom nav
  const mobileNavItems =
    currentMember && !isAdmin && !currentMember.isAdmin
      ? navItems.map((item) =>
          item.href === '/admin'
            ? {
                label: 'My Goals',
                href: `/member/${currentMember.id}`,
                icon: <CheckCircleIcon size={17} />,
              }
            : item
        )
      : navItems;

  return (
    <>
      {/* Top Spatial Frosted Glass Navbar */}
      <header className="navbar">
        <div className="navbar-left">
          <Link
            href="/dashboard"
            className="navbar-brand"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.42rem',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <span
              className="font-display"
              style={{
                fontWeight: 800,
                color: 'var(--text-primary)',
                fontSize: '1.16rem',
                letterSpacing: '-0.025em',
                lineHeight: 1,
              }}
            >
              TEAM 7
            </span>
            <span
              className="font-mono num-tabular"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.64rem',
                fontWeight: 800,
                background: 'var(--accent-highlight)',
                color: 'var(--accent-highlight-ink)',
                border: '1px solid var(--accent-green-border)',
                padding: '0.14rem 0.36rem',
                borderRadius: '5px',
                letterSpacing: '0.04em',
                lineHeight: 1.1,
              }}
            >
              07
            </span>
            <span
              className="navbar-brand-tag font-mono"
              style={{
                fontSize: '0.66rem',
                color: 'var(--text-muted)',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                marginLeft: '0.15rem',
                paddingLeft: '0.45rem',
                borderLeft: '1px solid var(--border-card)',
              }}
            >
              SYNDICATE
            </span>
          </Link>

          {/* Desktop Navigation Links (Hidden on <= 768px) */}
          <nav className="nav-links nav-links-desktop" aria-label="Primary Navigation">
            {navItems.map((item) => {
              const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`nav-link ${isActive ? 'active' : ''}`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-pill"
                      className="nav-active-pill"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 32 }
                      }
                    />
                  )}
                  <span
                    className="nav-icon"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      color: 'currentColor',
                    }}
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right Action Controls */}
        <div className="navbar-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
          {/* Optional Recap Trigger */}
          {onOpenRecap && (
            <button
              type="button"
              onClick={onOpenRecap}
              className="btn btn-secondary navbar-btn-compact navbar-btn-recap"
              title="Open Social Recap Card"
              aria-label="Open Recap"
            >
              <ShareRecapSvg />
              <span className="btn-label-desktop">Recap</span>
            </button>
          )}

          {/* Theme Toggle Button (Copper & Ring Green Light ↔ Mercedes-AMG Petronas Carbon Dark) */}
          <button
            type="button"
            onClick={(e) => toggleTheme(e)}
            className="btn btn-secondary navbar-btn-circle"
            title={`Switch to ${theme === 'dark' ? 'Copper & Emerald Light' : 'Mercedes F1 Carbon Dark'} mode`}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <SunSvg /> : <MoonSvg />}
          </button>

          {/* Current Member Controls */}
          {currentMember ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Link
                href={`/member/${currentMember.id}`}
                className="navbar-member-pill"
                title={`Logged in as ${currentMember.name} (View Profile)`}
              >
                <Avatar
                  name={currentMember.name}
                  color={currentMember.avatarColor}
                  size="sm"
                  status={currentMember.isAdmin ? 'gold' : undefined}
                  showStatusRing={currentMember.isAdmin}
                />
                <div className="navbar-member-details">
                  <span className="navbar-member-name">
                    {currentMember.name}
                  </span>
                  {(isAdmin || currentMember.isAdmin) && (
                    <span className="navbar-admin-badge">
                      ADMIN
                    </span>
                  )}
                </div>
              </Link>

              <button
                type="button"
                onClick={() => router.push('/pick-profile')}
                className="btn btn-secondary navbar-btn-compact"
                title="Switch to another member profile"
                aria-label="Switch Profile"
              >
                <UserSwitchIcon size={14} />
                <span className="btn-label-desktop">Switch</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-secondary navbar-btn-compact"
                title="Log out of Team 7"
                aria-label="Exit"
              >
                <LogOutIcon size={14} />
                <span className="btn-label-desktop">Exit</span>
              </button>
            </div>
          ) : isLoggedIn ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              {isAdmin && (
                <Link
                  href="/admin"
                  className="navbar-member-pill"
                  title="Admin session active"
                  style={{ padding: '0.32rem 0.65rem' }}
                >
                  <span className="navbar-admin-badge">ADMIN</span>
                </Link>
              )}
              <button
                type="button"
                onClick={() => router.push('/pick-profile')}
                className="btn btn-secondary navbar-btn-compact"
                title="Pick a member profile"
                aria-label="Pick Profile"
              >
                <UserSwitchIcon size={14} />
                <span className="btn-label-desktop">Pick Profile</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-secondary navbar-btn-compact"
                title="Log out of Team 7"
                aria-label="Exit"
              >
                <LogOutIcon size={14} />
                <span className="btn-label-desktop">Exit</span>
              </button>
            </div>
          ) : (
            <Link
              href="/"
              className="btn btn-primary"
              style={{ padding: '0.42rem 0.95rem', fontSize: '0.82rem', borderRadius: 'var(--radius-full)' }}
            >
              Sign In
            </Link>
          )}
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (Visible only on screens <= 768px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
        {mobileNavItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`mobile-nav-item ${isActive ? 'active' : ''}`}
            >
              <div className="mobile-nav-icon-wrap">
                {item.icon}
              </div>
              <span className="mobile-nav-label">{item.label}</span>
              {isActive && (
                <motion.span
                  layoutId="mobile-nav-dot"
                  className="mobile-nav-dot"
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 420, damping: 32 }
                  }
                />
              )}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
