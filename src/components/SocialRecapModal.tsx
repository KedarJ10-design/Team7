'use client';

import React, { useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { CrownIcon } from './ui/Icons';
import { playHapticSound } from '@/lib/sound';
import { DEFAULT_PENALTY_POINTS, DEFAULT_THRESHOLDS } from '@/lib/scoring';
import { PenaltyPointValues, PenaltyThresholds } from '@/types';

export interface RecapMember {
  id: string;
  name: string;
  avatarColor: string;
  monthlyPercent: number;
  yearlyScore?: number;
  penaltyPoints?: number;
  status?: 'safe' | 'warning' | 'danger' | 'critical';
  isCompleteForPrize?: boolean;
}

interface SocialRecapModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: RecapMember[];
  topScorer?: RecapMember | null;
  cycleLabel: string;
  initialTab?: 'visual' | 'whatsapp';
  thresholds?: PenaltyThresholds;
  pointsConfig?: PenaltyPointValues;
  penaltyThreshold?: number;
}

export function SocialRecapModal({
  isOpen,
  onClose,
  members,
  topScorer,
  cycleLabel,
  initialTab = 'visual',
  thresholds = DEFAULT_THRESHOLDS,
  pointsConfig = DEFAULT_PENALTY_POINTS,
  penaltyThreshold = 100,
}: SocialRecapModalProps) {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'visual' | 'whatsapp'>(initialTab);
  const [isCardHovered, setIsCardHovered] = useState(false);

  // Sync activeTab when modal opens without calling setState inside useEffect
  const openSyncKey = isOpen ? `open:${initialTab}` : 'closed';
  const [prevOpenSyncKey, setPrevOpenSyncKey] = useState(openSyncKey);
  if (openSyncKey !== prevOpenSyncKey) {
    setPrevOpenSyncKey(openSyncKey);
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const foilX = useMotionValue(50);
  const foilY = useMotionValue(50);
  const rotateX = useSpring(rawRotateX, { stiffness: 240, damping: 24 });
  const rotateY = useSpring(rawRotateY, { stiffness: 240, damping: 24 });
  const foilBackground = useMotionTemplate`radial-gradient(circle at ${foilX}% ${foilY}%, rgba(255, 255, 255, 0.32) 0%, rgba(240, 180, 90, 0.14) 36%, transparent 72%)`;

  const handleCardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawRotateY.set((px - 0.5) * 10); // ±5deg max
    rawRotateX.set((0.5 - py) * 10);
    foilX.set(px * 100);
    foilY.set(py * 100);
    setIsCardHovered(true);
  };

  const handleCardPointerLeave = () => {
    rawRotateX.set(0);
    rawRotateY.set(0);
    setIsCardHovered(false);
  };

  React.useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const isMemberSafe = (m: RecapMember) =>
    m.status ? m.status === 'safe' : m.monthlyPercent >= thresholds.safe;
  const isMemberComplete = (m: RecapMember) =>
    typeof m.isCompleteForPrize === 'boolean' ? m.isCompleteForPrize : m.monthlyPercent >= 100;

  const totalPenalties = members.reduce((sum, m) => sum + (m.penaltyPoints || 0), 0);
  const totalPercent = members.reduce((sum, m) => sum + m.monthlyPercent, 0);
  const teamAverage = members.length > 0 ? Math.round(totalPercent / members.length) : 0;
  const allSafe = members.length > 0 && members.every((m) => isMemberSafe(m));

  const getBroadcastText = () => {
    const leaderStr = topScorer
      ? `👑 *Top Leader:* ${topScorer.name} (${topScorer.yearlyScore || 0} pts, ${topScorer.monthlyPercent}%)\n`
      : '';
    const standingsList = members
      .slice(0, 7)
      .map((m, i) => {
        const badge = isMemberComplete(m) ? '✅' : isMemberSafe(m) ? '🛡️' : '⚠️';
        return `${i + 1}. ${m.name}: ${m.monthlyPercent}% ${badge}${m.penaltyPoints ? ` (${m.penaltyPoints} pts penalty)` : ''}`;
      })
      .join('\n');

    return (
      `🍉 *TEAM 7 SYNDICATE PULSE — ${cycleLabel}*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📊 *Team Collective Average:* ${teamAverage}%\n` +
      `💰 *Party Penalty Fund:* ${totalPenalties} pts accumulated\n` +
      leaderStr +
      `\n*Standings:*\n` +
      standingsList +
      `\n\n🎯 *Cycle Rule:* ${thresholds.safe}% secures your Safe Zone (${pointsConfig.safe} penalties). Keep crushing it!`
    );
  };

  const handleCopyBroadcast = async () => {
    playHapticSound('click');
    try {
      await navigator.clipboard.writeText(getBroadcastText());
      setCopied(true);
      playHapticSound('success');
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 3000);
    } catch (err) {
      console.error('Failed to copy text', err);
    }
  };

  const handleOpenWhatsApp = () => {
    playHapticSound('click');
    const encoded = encodeURIComponent(getBroadcastText());
    window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = async () => {
    setDownloading(true);
    playHapticSound('click');

    try {
      const canvas = document.createElement('canvas');
      const scale = 2;
      canvas.width = 600 * scale;
      canvas.height = 760 * scale;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        ctx.scale(scale, scale);

        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.getAttribute('data-theme') === 'dark';

        const palette = isDark
          ? {
              bgTop: '#07090B',
              bgBottom: '#0C1013',
              frameStroke: 'rgba(143, 155, 163, 0.26)',
              eyebrow: '#00D2BE',
              heading: '#EFF5F9',
              leaderBg: '#0E171A',
              leaderStroke: 'rgba(0, 210, 190, 0.38)',
              leaderLabel: '#00D2BE',
              leaderSub: '#C6D1D8',
              statCardBg: '#0E1316',
              statCardStroke: 'rgba(143, 155, 163, 0.24)',
              muted: '#8F9BA3',
              rowRule: 'rgba(143, 155, 163, 0.20)',
              rankTop: '#00D2BE',
              safe: '#00D2BE',
              warning: '#FCD34D',
              danger: '#FB8A50',
              critical: '#FF5C77',
            }
          : {
              bgTop: '#EDF1EA',
              bgBottom: '#E2E8DE',
              frameStroke: 'rgba(27, 138, 90, 0.30)',
              eyebrow: '#1B8A5A',
              heading: '#1F1610',
              leaderBg: '#21140C',
              leaderStroke: 'rgba(46, 196, 134, 0.44)',
              leaderLabel: '#9FE870',
              leaderSub: '#D8C7B4',
              statCardBg: '#FFFFFF',
              statCardStroke: '#D3DDD0',
              muted: '#695A4E',
              rowRule: 'rgba(31, 22, 16, 0.12)',
              rankTop: '#A65210',
              safe: '#1B8A5A',
              warning: '#8C5D00',
              danger: '#C53030',
              critical: '#BE123C',
            };

        // Theme-Matched Editorial Canvas (Mercedes-AMG Petronas F1 W15 Dark / Copper + Ring Green Light)
        const bgGrad = ctx.createLinearGradient(0, 0, 0, 760);
        bgGrad.addColorStop(0, palette.bgTop);
        bgGrad.addColorStop(1, palette.bgBottom);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 600, 760);

        // Crisp subtle frame + top signature livery lip
        ctx.strokeStyle = palette.frameStroke;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(16, 16, 568, 728);

        const topAccentGrad = ctx.createLinearGradient(16, 16, 584, 16);
        if (isDark) {
          topAccentGrad.addColorStop(0, '#00D2BE');
          topAccentGrad.addColorStop(0.76, '#00A19B');
          topAccentGrad.addColorStop(0.76, '#E1263E');
          topAccentGrad.addColorStop(1, '#E1263E');
        } else {
          topAccentGrad.addColorStop(0, '#A65210');
          topAccentGrad.addColorStop(0.56, '#1B8A5A');
          topAccentGrad.addColorStop(1, '#9FE870');
        }
        ctx.fillStyle = topAccentGrad;
        ctx.fillRect(16, 16, 568, 3);

        // Header
        ctx.fillStyle = palette.eyebrow;
        ctx.font = 'bold 12px monospace';
        ctx.fillText('TEAM 7 SYNDICATE · MONTHLY RECAP', 40, 52);

        ctx.fillStyle = palette.heading;
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(`Cycle: ${cycleLabel}`, 40, 86);

        // Top Leader Spotlight
        ctx.fillStyle = palette.leaderBg;
        ctx.strokeStyle = palette.leaderStroke;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.roundRect(40, 110, 520, 108, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.leaderLabel;
        ctx.font = 'bold 11px monospace';
        ctx.fillText('TOP LEADER OF THE CYCLE', 60, 138);

        ctx.fillStyle = isDark ? '#EFF5F9' : '#FAF5EE';
        ctx.font = 'bold 24px sans-serif';
        ctx.fillText(topScorer?.name || 'In Progress', 60, 172);

        ctx.fillStyle = palette.leaderSub;
        ctx.font = '14px sans-serif';
        ctx.fillText(
          `Score: ${topScorer?.yearlyScore || 0} pts  ·  Completion: ${topScorer?.monthlyPercent || 0}%`,
          60,
          198
        );

        // Key Stats Row
        ctx.fillStyle = palette.statCardBg;
        ctx.strokeStyle = palette.statCardStroke;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(40, 236, 250, 76, 12);
        ctx.roundRect(310, 236, 250, 76, 12);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = palette.muted;
        ctx.font = 'bold 10px monospace';
        ctx.fillText('TEAM COLLECTIVE AVERAGE', 56, 260);
        ctx.fillText('TOTAL PARTY PENALTY FUND', 326, 260);

        ctx.fillStyle = teamAverage >= thresholds.safe ? palette.safe : palette.warning;
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(`${teamAverage}%${allSafe ? ' · Safe' : ''}`, 56, 292);

        ctx.fillStyle = totalPenalties > 0 ? palette.danger : palette.safe;
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(`${totalPenalties} pts`, 326, 292);

        // Leaderboard Table
        ctx.fillStyle = palette.muted;
        ctx.font = 'bold 10px monospace';
        ctx.fillText('RANK', 48, 340);
        ctx.fillText('MEMBER', 110, 340);
        ctx.fillText('PROGRESS', 345, 340);
        ctx.fillText('PENALTY', 472, 340);

        ctx.strokeStyle = palette.rowRule;
        ctx.beginPath();
        ctx.moveTo(40, 350);
        ctx.lineTo(560, 350);
        ctx.stroke();

        members.slice(0, 7).forEach((m, idx) => {
          const y = 382 + idx * 42;

          ctx.fillStyle = idx === 0 ? palette.rankTop : palette.muted;
          ctx.font = 'bold 13px monospace';
          ctx.fillText(String(idx + 1).padStart(2, '0'), 48, y);

          ctx.fillStyle = palette.heading;
          ctx.font = 'bold 14px sans-serif';
          ctx.fillText(m.name, 110, y);

          ctx.fillStyle = isMemberSafe(m) ? palette.safe : palette.warning;
          ctx.font = 'bold 13px monospace';
          ctx.fillText(`${m.monthlyPercent}%`, 345, y);

          ctx.fillStyle = (m.penaltyPoints || 0) > 0 ? palette.critical : palette.muted;
          ctx.font = '13px monospace';
          ctx.fillText(`${m.penaltyPoints || 0} pts`, 472, y);
        });

        // Footer
        ctx.fillStyle = palette.muted;
        ctx.font = '11px monospace';
        ctx.fillText(
          `7 FRIENDS SYNDICATE · ${thresholds.safe}% SAFE ZONE · ${penaltyThreshold}-PT PARTY FUND`,
          95,
          716
        );

        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.download = `Team7_Recap_${cycleLabel.replace(/[^a-zA-Z0-9]/g, '_')}.png`;
        link.href = dataUrl;
        link.click();
        playHapticSound('success');
      }
    } catch (err) {
      console.error('Failed to generate image:', err);
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    playHapticSound('click');
    const shareText = `🍉 *Team 7 Tracker — ${cycleLabel} Standings*\n\n👑 Top Leader: *${topScorer?.name || 'TBD'}* (${topScorer?.yearlyScore || 0} pts)\n📊 Team Average: *${teamAverage}%*\n💰 Penalty Party Fund: *${totalPenalties} pts*\n\nCheck full standings on the dashboard!`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Team 7 Recap: ${cycleLabel}`,
          text: shareText,
          url: window.location.origin + '/leaderboard',
        });
        playHapticSound('success');
      } catch {
        // User cancelled share
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareText);
        setCopied(true);
        playHapticSound('success');
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
          setCopied(false);
          copiedTimerRef.current = null;
        }, 3000);
      } catch (err) {
        console.error('Failed to copy share text', err);
      }
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="recap-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.16 }}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'var(--modal-backdrop)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 200,
            padding: '1rem',
          }}
          onClick={onClose}
        >
          <motion.div
            key="recap-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="social-recap-modal-title"
            className="spatial-panel"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 10 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.14 } }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 280, damping: 26 }
            }
            style={{
              width: '100%',
              maxWidth: '520px',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: 'clamp(1.15rem, 4vw, 1.75rem)',
              background: 'var(--bg-card-elevated)',
              border: '1px solid var(--border-card-hover)',
              boxShadow: 'var(--glass-specular), var(--shadow-md)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.15rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: 'var(--radius-sm)',
                    background: 'var(--bg-accent-subtle)',
                    border: '1px solid var(--border-card-hover)',
                    color: 'var(--accent)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <CrownIcon size={18} />
                </div>
                <div>
                  <h3 id="social-recap-modal-title" className="font-display" style={{ fontSize: '1.18rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Syndicate Recap
                  </h3>
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Export standings for WhatsApp or group chat
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  fontSize: '1.4rem',
                  cursor: 'pointer',
                  minWidth: '44px',
                  minHeight: '44px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: '-0.5rem',
                }}
              >
                ×
              </button>
            </div>

            {/* Modal View Switcher Tabs */}
            <div className="segmented-control" style={{ display: 'flex', width: '100%', marginBottom: '1.25rem' }}>
              {(['visual', 'whatsapp'] as const).map((tab) => {
                const isActive = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`segmented-btn ${isActive ? 'active' : ''}`}
                    style={{ flex: 1, minHeight: '36px' }}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="recap-tab-pill"
                        className="segmented-pill"
                        transition={
                          prefersReducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 420, damping: 32 }
                        }
                      />
                    )}
                    <span>{tab === 'visual' ? 'Visual Card (PNG)' : 'WhatsApp Pulse Text'}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'visual' ? (
              <>
                {/* Visual Card Preview with 3D Perspective Tilt + Metallic Foil Glint */}
                <div style={{ perspective: '900px', marginBottom: '1.25rem' }}>
                  <motion.div
                    ref={cardRef}
                    onPointerMove={handleCardPointerMove}
                    onPointerLeave={handleCardPointerLeave}
                    style={{
                      position: 'relative',
                      overflow: 'hidden',
                      background: 'var(--bg-primary)',
                      border: '1px solid var(--border-card)',
                      borderRadius: 'var(--radius-md)',
                      padding: 'clamp(0.95rem, 3.5vw, 1.35rem)',
                      transformStyle: 'preserve-3d',
                      rotateX: prefersReducedMotion ? 0 : rotateX,
                      rotateY: prefersReducedMotion ? 0 : rotateY,
                    }}
                  >
                    {!prefersReducedMotion && (
                      <motion.div
                        aria-hidden="true"
                        animate={{ opacity: isCardHovered ? 0.16 : 0 }}
                        transition={{ duration: 0.2 }}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
                          background: foilBackground,
                          mixBlendMode: 'overlay',
                          zIndex: 3,
                        }}
                      />
                    )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.95rem' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.35rem' }}>
                      <span className="font-display" style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                        TEAM 7
                      </span>
                      <span className="font-mono" style={{ fontSize: '0.68rem', color: 'var(--accent-green)', fontWeight: 700, letterSpacing: '0.08em' }}>
                        RECAP
                      </span>
                    </div>
                    <span className="font-mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                      {cycleLabel}
                    </span>
                  </div>

                  {/* Top Leader Strip */}
                  <div
                    style={{
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-card)',
                      borderLeft: '3px solid var(--accent-warm)',
                      borderRadius: 'var(--radius-sm)',
                      padding: '0.8rem 1rem',
                      marginBottom: '0.95rem',
                    }}
                  >
                    <div className="font-mono" style={{ fontSize: '0.66rem', color: 'var(--accent-warm)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                      Top Leader of the Cycle
                    </div>
                    <div className="font-display" style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                      {topScorer?.name || 'TBD'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                      Score: <strong className="num-tabular" style={{ color: 'var(--text-primary)' }}>{topScorer?.yearlyScore || 0} pts</strong>
                      {' · '}Completion: <strong className="num-tabular" style={{ color: 'var(--accent)' }}>{topScorer?.monthlyPercent || 0}%</strong>
                    </div>
                  </div>

                  {/* Quick Metrics */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '1rem' }}>
                    <div style={{ background: 'var(--bg-card-elevated)', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                      <div className="font-mono" style={{ fontSize: '0.64rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Team Average
                      </div>
                      <div className="font-display num-tabular" style={{ fontSize: '1.2rem', fontWeight: 800, color: teamAverage >= thresholds.safe ? 'var(--status-safe)' : 'var(--status-warning)' }}>
                        {teamAverage}%
                      </div>
                    </div>

                    <div style={{ background: 'var(--bg-card-elevated)', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                      <div className="font-mono" style={{ fontSize: '0.64rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        Party Penalty Fund
                      </div>
                      <div className="font-display num-tabular" style={{ fontSize: '1.2rem', fontWeight: 800, color: totalPenalties > 0 ? 'var(--status-danger)' : 'var(--status-safe)' }}>
                        {totalPenalties} pts
                      </div>
                    </div>
                  </div>

                  {/* Standings List */}
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {members.slice(0, 7).map((m, idx) => (
                      <div
                        key={m.id}
                        className="hairline-row"
                        style={{
                          padding: '0.45rem 0.5rem',
                          fontSize: '0.82rem',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                          <span className="font-mono num-tabular" style={{ fontWeight: 700, color: idx === 0 ? 'var(--accent-warm)' : 'var(--text-muted)', width: '22px', fontSize: '0.74rem' }}>
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{m.name}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span className="font-mono num-tabular" style={{ fontWeight: 700, color: isMemberSafe(m) ? 'var(--status-safe)' : 'var(--status-warning)' }}>
                            {m.monthlyPercent}%
                          </span>
                          <span className="font-mono num-tabular" style={{ fontSize: '0.72rem', color: (m.penaltyPoints || 0) > 0 ? 'var(--status-critical)' : 'var(--text-muted)' }}>
                            {m.penaltyPoints || 0} pts
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  </motion.div>
                </div>

                {/* Visual Card Actions */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleDownload}
                    disabled={downloading}
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '0.7rem 1rem' }}
                  >
                    {downloading ? 'Rendering PNG...' : 'Download Recap PNG'}
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: '0.7rem 1rem' }}
                  >
                    {copied ? 'Text Copied' : 'Share to WhatsApp'}
                  </button>
                </div>
              </>
            ) : (
              /* WhatsApp Text Pulse Tab */
              <div>
                <div style={{ marginBottom: '0.75rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  Formatted for direct pasting into your 7-person WhatsApp syndicate group chat:
                </div>

                <textarea
                  readOnly
                  value={getBroadcastText()}
                  style={{
                    width: '100%',
                    height: '240px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-card)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '0.85rem',
                    color: 'var(--text-primary)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.81rem',
                    lineHeight: 1.55,
                    resize: 'none',
                    outline: 'none',
                    marginBottom: '1.25rem',
                  }}
                />

                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={handleCopyBroadcast}
                    className="btn btn-primary"
                    style={{ flex: 1, padding: '0.7rem 1rem' }}
                  >
                    {copied ? 'Copied to Clipboard' : 'Copy WhatsApp Text'}
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenWhatsApp}
                    className="btn btn-secondary"
                    style={{ flex: 1, padding: '0.7rem 1rem' }}
                  >
                    Open WhatsApp
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
