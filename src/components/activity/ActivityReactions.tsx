'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useAppShell } from '@/components/AppShell';

interface ActivityReactionsProps {
  logId: string;
  initialReactions?: Record<string, number>;
  initialUserReactions?: Record<string, boolean>;
  onReactionChange?: (
    logId: string,
    reactions: Record<string, number>,
    userReactions: Record<string, boolean>
  ) => void;
}

const EMOJIS = ['🔥', '👏', '🚀', '❤️'];

export function ActivityReactions({
  logId,
  initialReactions = {},
  initialUserReactions = {},
  onReactionChange,
}: ActivityReactionsProps) {
  const { currentMember } = useAppShell();
  const [reactions, setReactions] = useState<Record<string, number>>(initialReactions);
  const [userReacted, setUserReacted] = useState<Record<string, boolean>>(initialUserReactions);
  const [pendingEmoji, setPendingEmoji] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const errTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync local state when parent updates reactions (keeps desktop/mobile views synchronized)
  const propSyncKey = `${logId}:${JSON.stringify(initialReactions)}:${JSON.stringify(initialUserReactions)}`;
  const [prevPropSyncKey, setPrevPropSyncKey] = useState(propSyncKey);
  if (propSyncKey !== prevPropSyncKey) {
    setPrevPropSyncKey(propSyncKey);
    setReactions(initialReactions);
    setUserReacted(initialUserReactions);
  }

  useEffect(() => {
    return () => {
      if (errTimerRef.current) clearTimeout(errTimerRef.current);
    };
  }, []);

  const showError = (msg: string) => {
    setErrorText(msg);
    if (errTimerRef.current) clearTimeout(errTimerRef.current);
    errTimerRef.current = setTimeout(() => setErrorText(null), 3000);
  };

  const handleReact = async (emoji: string) => {
    if (!currentMember) {
      showError('Select a member profile to react');
      return;
    }
    if (pendingEmoji !== null) return;

    const isCurrentlyReacted = Boolean(userReacted[emoji]);
    const nextUserReacted = { ...userReacted, [emoji]: !isCurrentlyReacted };
    const nextReactions = {
      ...reactions,
      [emoji]: Math.max(0, (reactions[emoji] || 0) + (isCurrentlyReacted ? -1 : 1)),
    };

    setPendingEmoji(emoji);
    setErrorText(null);
    setUserReacted(nextUserReacted);
    setReactions(nextReactions);
    onReactionChange?.(logId, nextReactions, nextUserReacted);

    try {
      const res = await fetch('/api/activity/react', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId, emoji }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setUserReacted(userReacted);
        setReactions(reactions);
        onReactionChange?.(logId, reactions, userReacted);
        showError(errData.error || 'Reaction failed');
      }
    } catch (err) {
      console.error('Failed to react:', err);
      setUserReacted(userReacted);
      setReactions(reactions);
      onReactionChange?.(logId, reactions, userReacted);
      showError('Network error');
    } finally {
      setPendingEmoji(null);
    }
  };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
      {EMOJIS.map((emoji) => {
        const count = reactions[emoji] || 0;
        const active = Boolean(userReacted[emoji]);
        const isPending = pendingEmoji === emoji;

        return (
          <button
            key={emoji}
            type="button"
            onClick={() => handleReact(emoji)}
            disabled={pendingEmoji !== null}
            className="btn-quick"
            style={{
              padding: '0.15rem 0.45rem',
              fontSize: '0.75rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              borderRadius: 'var(--radius-xs)',
              background: active ? 'var(--bg-accent-subtle)' : 'var(--bg-secondary)',
              borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
              opacity: isPending ? 0.65 : 1,
              cursor: pendingEmoji !== null ? 'wait' : 'pointer',
              lineHeight: 1.2,
            }}
            title={currentMember ? `React with ${emoji}` : 'Select a member profile to react'}
          >
            <span>{emoji}</span>
            {count > 0 && (
              <span className="num-tabular" style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                {count}
              </span>
            )}
          </button>
        );
      })}
      {errorText && (
        <span
          role="alert"
          style={{
            fontSize: '0.7rem',
            color: 'var(--status-critical)',
            fontWeight: 600,
          }}
        >
          {errorText}
        </span>
      )}
    </div>
  );
}
