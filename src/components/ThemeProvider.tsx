'use client';

import React, { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { playHapticSound } from '@/lib/sound';

type Theme = 'dark' | 'light';

const THEME_STORAGE_KEY = 'tgt_theme';
const LEGACY_THEME_KEY = 'team7-theme';

const themeListeners = new Set<() => void>();

function readStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const savedTheme = (localStorage.getItem(THEME_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_THEME_KEY)) as Theme | null;
    return savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light';
  } catch {
    return 'light';
  }
}

function subscribeTheme(callback: () => void): () => void {
  themeListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === THEME_STORAGE_KEY || e.key === LEGACY_THEME_KEY) {
      callback();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    themeListeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function notifyThemeListeners() {
  themeListeners.forEach((cb) => cb());
}

interface ThemeContextType {
  theme: Theme;
  toggleTheme: (e?: React.MouseEvent) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'light',
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<Theme>(
    subscribeTheme,
    readStoredTheme,
    () => 'light'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = (e?: React.MouseEvent) => {
    playHapticSound('toggle');
    const nextTheme: Theme = theme === 'light' ? 'dark' : 'light';

    const updateDomTheme = () => {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        localStorage.setItem(LEGACY_THEME_KEY, nextTheme);
      } catch {
        // Ignore storage errors in restricted contexts
      }
      document.documentElement.setAttribute('data-theme', nextTheme);
      notifyThemeListeners();
    };

    const canAnimate =
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      'startViewTransition' in document &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (canAnimate) {
      const x = e && typeof e.clientX === 'number' && e.clientX > 0 ? e.clientX : window.innerWidth / 2;
      const y = e && typeof e.clientY === 'number' && e.clientY > 0 ? e.clientY : window.innerHeight / 2;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      try {
        const doc = document as unknown as {
          startViewTransition: (cb: () => void) => { ready: Promise<void> };
        };
        const transition = doc.startViewTransition(() => {
          flushSync(() => {
            updateDomTheme();
          });
        });
        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${endRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration: 420,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                pseudoElement: '::view-transition-new(root)',
              }
            );
          })
          .catch(() => {
            // Fallback already updated theme in DOM
          });
      } catch {
        updateDomTheme();
      }
    } else {
      updateDomTheme();
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
