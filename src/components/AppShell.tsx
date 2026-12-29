'use client';

import React, { createContext, useContext, useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Navbar } from './Navbar';

export interface SessionMember {
  id: string;
  name: string;
  avatarColor: string;
  isAdmin: boolean;
}

interface AppShellContextValue {
  currentMember: SessionMember | null;
  isLoggedIn: boolean;
  isAdmin: boolean;
  refreshSession: () => Promise<void>;
  setRecapHandler: (handler: (() => void) | null) => void;
}

const AppShellContext = createContext<AppShellContextValue>({
  currentMember: null,
  isLoggedIn: false,
  isAdmin: false,
  refreshSession: async () => {},
  setRecapHandler: () => {},
});

export function useAppShell() {
  return useContext(AppShellContext);
}

const PUBLIC_ROUTES = new Set(['/', '/pick-profile']);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicRoute = PUBLIC_ROUTES.has(pathname);

  const [currentMember, setCurrentMember] = useState<SessionMember | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [recapHandler, setRecapHandlerState] = useState<(() => void) | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session');
      if (!res.ok) {
        setCurrentMember(null);
        setIsLoggedIn(false);
        setIsAdmin(false);
        return;
      }
      const data = await res.json();
      setCurrentMember(data.member ?? null);
      setIsLoggedIn(Boolean(data.isLoggedIn));
      setIsAdmin(Boolean(data.isAdmin));
    } catch {
      setCurrentMember(null);
      setIsLoggedIn(false);
      setIsAdmin(false);
    } finally {
      setSessionLoaded(true);
    }
  }, []);

  const setRecapHandler = useCallback((handler: (() => void) | null) => {
    setRecapHandlerState(() => handler);
  }, []);

  // Fetch session on mount/route-change for non-public routes
  useEffect(() => {
    if (isPublicRoute) return;
    let active = true;
    fetch('/api/auth/session')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setCurrentMember(data?.member ?? null);
        setIsLoggedIn(Boolean(data?.isLoggedIn));
        setIsAdmin(Boolean(data?.isAdmin));
      })
      .catch(() => {
        if (!active) return;
        setCurrentMember(null);
        setIsLoggedIn(false);
        setIsAdmin(false);
      })
      .finally(() => {
        if (active) setSessionLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [isPublicRoute]);

  const contextValue: AppShellContextValue = {
    currentMember,
    isLoggedIn,
    isAdmin,
    refreshSession,
    setRecapHandler,
  };

  return (
    <AppShellContext.Provider value={contextValue}>
      {/* Persistent Navbar — always mounted on authenticated routes for smooth layoutId animation */}
      {!isPublicRoute && sessionLoaded && (
        <Navbar
          currentMember={currentMember}
          isLoggedIn={isLoggedIn}
          isAdmin={isAdmin}
          onOpenRecap={recapHandler ?? undefined}
        />
      )}
      {children}
    </AppShellContext.Provider>
  );
}
