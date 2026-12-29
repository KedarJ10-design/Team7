'use client';

import React, { useId } from 'react';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
} from 'recharts';

import { DEFAULT_PENALTY_POINTS, DEFAULT_THRESHOLDS } from '@/lib/scoring';
import { PenaltyPointValues, PenaltyThresholds } from '@/types';

interface MemberAxisData {
  name: string;
  percent: number;
  status?: 'safe' | 'warning' | 'danger' | 'critical';
  monthPenalty?: number;
}

interface TeamRadarProps {
  data: MemberAxisData[];
  thresholds?: PenaltyThresholds;
  pointsConfig?: PenaltyPointValues;
}

interface TeamRadarRow {
  member: string;
  firstName: string;
  percent: number;
  status?: 'safe' | 'warning' | 'danger' | 'critical';
  monthPenalty?: number;
  safeTarget: number;
  fullMark: number;
}

interface TierStyle {
  color: string;
  bg: string;
  border: string;
  badgeClass: string;
  penaltyText: string;
}

function getTierStyle(
  percent: number,
  thresholds: PenaltyThresholds = DEFAULT_THRESHOLDS,
  pointsConfig: PenaltyPointValues = DEFAULT_PENALTY_POINTS,
  status?: 'safe' | 'warning' | 'danger' | 'critical',
  monthPenalty?: number,
  mutedZero = false
): TierStyle {
  const effectiveStatus: 'safe' | 'warning' | 'danger' | 'critical' =
    status ??
    (percent >= thresholds.safe
      ? 'safe'
      : percent >= thresholds.warning
      ? 'warning'
      : percent > thresholds.danger
      ? 'danger'
      : 'critical');

  const pts =
    typeof monthPenalty === 'number'
      ? monthPenalty
      : effectiveStatus === 'safe'
      ? pointsConfig.safe
      : effectiveStatus === 'warning'
      ? pointsConfig.warning
      : effectiveStatus === 'danger'
      ? pointsConfig.danger
      : pointsConfig.notStarted;

  if (effectiveStatus === 'safe') {
    return {
      color: 'var(--status-safe)',
      bg: 'var(--status-safe-bg)',
      border: 'var(--status-safe-border)',
      badgeClass: 'badge-safe',
      penaltyText: `SAFE · ${pts} PTS`,
    };
  }
  if (effectiveStatus === 'warning') {
    return {
      color: 'var(--status-warning)',
      bg: 'var(--status-warning-bg)',
      border: 'var(--status-warning-border)',
      badgeClass: 'badge-warning',
      penaltyText: `${pts} PTS`,
    };
  }
  if (effectiveStatus === 'danger') {
    return {
      color: 'var(--status-danger)',
      bg: 'var(--status-danger-bg)',
      border: 'var(--status-danger-border)',
      badgeClass: 'badge-danger',
      penaltyText: `${pts} PTS`,
    };
  }
  if (mutedZero) {
    return {
      color: 'var(--text-muted)',
      bg: 'var(--bg-secondary)',
      border: 'var(--border-card)',
      badgeClass: 'badge-critical',
      penaltyText: `${pts} PTS`,
    };
  }
  return {
    color: 'var(--status-critical)',
    bg: 'var(--status-critical-bg)',
    border: 'var(--status-critical-border)',
    badgeClass: 'badge-critical',
    penaltyText: `${pts} PTS`,
  };
}

const PILL_CHIP_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '0.4rem',
  padding: '0.28rem 0.68rem',
  borderRadius: 'var(--radius-full)',
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border-subtle)',
  fontSize: '0.7rem',
  fontWeight: 600,
  letterSpacing: '0.03em',
  color: 'var(--text-secondary)',
  lineHeight: 1.2,
  whiteSpace: 'nowrap',
};

interface RadiusTickProps {
  x?: string | number;
  y?: string | number;
  payload?: { value?: string | number };
}

function createRadiusTickRenderer(safeThreshold: number) {
  return function renderRadiusTick(props: RadiusTickProps): React.ReactElement<SVGElement> {
    const numX = Number(props.x ?? 0);
    const numY = Number(props.y ?? 0);
    const val = Number(props.payload?.value ?? 0);

    if (val === 0) {
      return <g />;
    }

    if (val === safeThreshold) {
      return (
        <g transform={`translate(${numX}, ${numY})`}>
          <rect
            x={-17}
            y={-8.5}
            width={34}
            height={17}
            rx={8.5}
            fill="var(--bg-card-elevated)"
            fillOpacity={0.92}
          />
          <rect
            x={-17}
            y={-8.5}
            width={34}
            height={17}
            rx={8.5}
            fill="var(--status-safe-bg)"
            stroke="var(--status-safe-border)"
            strokeWidth={0.9}
          />
          <text
            x={0}
            y={0.5}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--status-safe)"
            fontSize={9}
            fontWeight={700}
            fontFamily="var(--font-mono)"
          >
            {safeThreshold}%
          </text>
        </g>
      );
    }

    return (
      <text
        x={numX}
        y={numY}
        textAnchor="middle"
        dominantBaseline="central"
        fill="var(--text-muted)"
        fontSize={9.5}
        fontWeight={600}
        fontFamily="var(--font-mono)"
      >
        {val}
      </text>
    );
  };
}

export function TeamRadar({
  data,
  thresholds = DEFAULT_THRESHOLDS,
  pointsConfig = DEFAULT_PENALTY_POINTS,
}: TeamRadarProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const safeZoneGradId = `team-radar-safe-${uid}`;
  const areaGradId = `team-radar-area-${uid}`;
  const glowFilterId = `team-radar-glow-${uid}`;

  if (!data || data.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
        No member data available for radar
      </div>
    );
  }

  const safeThreshold = thresholds.safe;
  const radiusTicks = Array.from(new Set([25, 50, safeThreshold, 100])).sort((a, b) => a - b);
  const renderRadiusTick = createRadiusTickRenderer(safeThreshold);

  const chartData: TeamRadarRow[] = data.map((d) => ({
    member: d.name,
    firstName: d.name.split(' ')[0] || d.name,
    percent: Math.max(0, Math.min(100, Math.round(d.percent))),
    status: d.status,
    monthPenalty: d.monthPenalty,
    safeTarget: safeThreshold,
    fullMark: 100,
  }));

  const allZero = chartData.every((d) => d.percent === 0);
  const total = chartData.length;
  const safeCount = chartData.filter((d) =>
    d.status ? d.status === 'safe' : d.percent >= safeThreshold
  ).length;
  const avg = Math.round(chartData.reduce((sum, d) => sum + d.percent, 0) / total);

  const renderAngleTick = (tickProps: {
    x?: string | number;
    y?: string | number;
    cx?: string | number;
    cy?: string | number;
    index?: number;
    payload?: { value?: string | number; index?: number };
  }): React.ReactElement<SVGElement> => {
    const numX = Number(tickProps.x ?? 0);
    const numY = Number(tickProps.y ?? 0);
    const numCx = Number(tickProps.cx ?? 0);
    const numCy = Number(tickProps.cy ?? 0);
    const idx = tickProps.index ?? tickProps.payload?.index ?? 0;
    const row = chartData[idx];
    const label = row ? row.firstName : String(tickProps.payload?.value ?? '');
    const pct = row ? row.percent : 0;

    const dx = numX - numCx;
    const dy = numY - numCy;
    const dist = Math.hypot(dx, dy) || 1;
    const pad = 14;
    const tx = numX + (dx / dist) * pad;
    const ty = numY + (dy / dist) * pad;

    const textAnchor: 'start' | 'end' | 'middle' =
      dx > 14 ? 'start' : dx < -14 ? 'end' : 'middle';

    // Vertically balance the 2-line (name + pill) block so top/bottom ticks stay clear of the outer ring
    const verticalOffset =
      dy < -dist * 0.55 ? -13 : dy > dist * 0.55 ? 2 : -6;
    const vy = ty + verticalOffset;

    const pillW = 40;
    const pillH = 17;
    const pillRx = 8.5;
    const pillX =
      textAnchor === 'start' ? 0 : textAnchor === 'end' ? -pillW : -pillW / 2;

    const tier = getTierStyle(
      pct,
      thresholds,
      pointsConfig,
      row?.status,
      row?.monthPenalty,
      allZero
    );

    return (
      <g transform={`translate(${tx}, ${vy})`}>
        <text
          x={0}
          y={0}
          textAnchor={textAnchor}
          dominantBaseline="central"
          fill="var(--text-primary)"
          fontSize={12}
          fontWeight={700}
          fontFamily="var(--font-sans)"
        >
          {label}
        </text>
        <rect
          x={pillX}
          y={16 - pillH / 2}
          width={pillW}
          height={pillH}
          rx={pillRx}
          fill={tier.bg}
          stroke={tier.border}
          strokeWidth={1}
        />
        <text
          x={pillX + pillW / 2}
          y={16.5}
          textAnchor="middle"
          dominantBaseline="central"
          fill={tier.color}
          fontSize={9.5}
          fontWeight={700}
          fontFamily="var(--font-mono)"
        >
          {pct}%
        </text>
      </g>
    );
  };

  const renderVertexDot = (dotProps: {
    cx?: number;
    cy?: number;
    index?: number;
    payload?: TeamRadarRow;
  }): React.ReactElement<SVGElement> => {
    const { cx, cy, index, payload } = dotProps;
    if (typeof cx !== 'number' || typeof cy !== 'number' || Number.isNaN(cx) || Number.isNaN(cy)) {
      return <g key={`team-dot-empty-${index ?? 0}`} />;
    }
    const pct = payload?.percent ?? 0;
    const tier = getTierStyle(
      pct,
      thresholds,
      pointsConfig,
      payload?.status,
      payload?.monthPenalty
    );
    return (
      <g key={`team-dot-${index ?? 0}`}>
        <circle cx={cx} cy={cy} r={7} fill={tier.color} fillOpacity={0.22} />
        <circle
          cx={cx}
          cy={cy}
          r={4}
          fill={tier.color}
          stroke="var(--bg-card-elevated)"
          strokeWidth={2}
        />
      </g>
    );
  };

  const teamAvgSummary =
    data.length > 0
      ? Math.round(data.reduce((sum, d) => sum + d.percent, 0) / data.length)
      : 0;

  return (
    <div
      role="img"
      aria-label={`Team performance radar chart for ${data.length} members, average ${teamAvgSummary} percent against ${safeThreshold} percent safe floor`}
      style={{ width: '100%' }}
    >
      {/* Sports-Telemetry Top Pill Legend & Summary */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          marginBottom: '0.35rem',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.45rem' }}>
          <span className="font-mono" style={PILL_CHIP_STYLE}>
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: 'var(--accent-green)',
                flexShrink: 0,
              }}
            />
            Monthly %
          </span>
          <span className="font-mono" style={PILL_CHIP_STYLE}>
            <span
              style={{
                width: '14px',
                height: '0',
                borderTop: '2px dashed var(--radar-safe-ring)',
                flexShrink: 0,
              }}
            />
            {safeThreshold}% Safe Floor
          </span>
        </div>

        <span
          className="font-mono num-tabular"
          style={{
            ...PILL_CHIP_STYLE,
            color: 'var(--text-primary)',
            borderColor: 'var(--border-card)',
          }}
        >
          <span>Avg {avg}%</span>
          <span style={{ color: 'var(--text-muted)' }}>·</span>
          <span style={{ color: safeCount > 0 ? 'var(--status-safe)' : 'var(--text-secondary)' }}>
            {safeCount}/{total} Safe
          </span>
        </span>
      </div>

      {/* Radar Telemetry Viewport */}
      <div style={{ width: '100%', height: 'clamp(300px, 78vw, 390px)', position: 'relative' }}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart
            cx="50%"
            cy="50%"
            outerRadius="60%"
            margin={{ top: 24, right: 42, bottom: 24, left: 42 }}
            data={chartData}
          >
            <defs>
              <radialGradient id={safeZoneGradId} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="var(--status-safe)" stopOpacity={0} />
                <stop offset={`${Math.max(0, safeThreshold - 0.5)}%`} stopColor="var(--status-safe)" stopOpacity={0} />
                <stop offset={`${safeThreshold}%`} stopColor="var(--status-safe)" stopOpacity={0.14} />
                <stop offset="100%" stopColor="var(--status-safe)" stopOpacity={0.05} />
              </radialGradient>
              <linearGradient id={areaGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent-green)" stopOpacity={0.52} />
                <stop offset="100%" stopColor="var(--accent-green)" stopOpacity={0.14} />
              </linearGradient>
              <filter id={glowFilterId} x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow
                  dx="0"
                  dy="0"
                  stdDeviation="2.5"
                  floodColor="var(--accent-green)"
                  floodOpacity="0.35"
                />
              </filter>
            </defs>

            <PolarGrid
              gridType="circle"
              stroke="var(--border-card)"
              strokeOpacity={0.7}
            />
            <PolarAngleAxis
              dataKey="firstName"
              axisLine={false}
              tickLine={false}
              tick={renderAngleTick}
            />
            <PolarRadiusAxis
              angle={72}
              domain={[0, 100]}
              ticks={radiusTicks}
              axisLine={false}
              tick={renderRadiusTick}
            />

            {/* Layer 1: Background Safe Zone Halo Band */}
            <Radar
              dataKey="fullMark"
              stroke="none"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
              fill={`url(#${safeZoneGradId})`}
              fillOpacity={1}
              tooltipType="none"
            />

            {/* Layer 2: Crisp Dashed Safe Floor Ring */}
            <Radar
              name={`Safe Threshold (${safeThreshold}%)`}
              dataKey="safeTarget"
              stroke="var(--radar-safe-ring)"
              strokeWidth={1.75}
              strokeDasharray="5 4"
              fill="none"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
              tooltipType="none"
            />

            {/* Layer 3: Active Performance Telemetry Polygon */}
            <Radar
              name="Monthly %"
              dataKey="percent"
              stroke="var(--accent-green)"
              strokeWidth={allZero ? 0 : 2.5}
              fill={`url(#${areaGradId})`}
              fillOpacity={allZero ? 0 : 1}
              dot={allZero ? false : renderVertexDot}
              activeDot={
                allZero
                  ? {
                      r: 4.5,
                      stroke: 'var(--bg-card-elevated)',
                      strokeWidth: 2,
                      fill: 'var(--accent-green)',
                    }
                  : {
                      r: 6.5,
                      stroke: 'var(--bg-card-elevated)',
                      strokeWidth: 2,
                      fill: 'var(--accent-green)',
                    }
              }
              style={!allZero ? { filter: `url(#${glowFilterId})` } : undefined}
            />

            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null;
                const item = payload[0]?.payload as TeamRadarRow | undefined;
                if (!item) return null;
                const pct = Number(item.percent);
                const tier = getTierStyle(
                  pct,
                  thresholds,
                  pointsConfig,
                  item.status,
                  item.monthPenalty
                );
                const isSafe = item.status ? item.status === 'safe' : pct >= safeThreshold;
                const deltaText = isSafe
                  ? `+${Math.max(0, pct - safeThreshold)}% above Safe Floor`
                  : pct >= safeThreshold
                  ? `Just under ${safeThreshold}% Safe Floor`
                  : `${safeThreshold - pct}% to Safe Zone`;

                return (
                  <div
                    style={{
                      background: 'var(--bg-card-elevated)',
                      backdropFilter: 'blur(14px)',
                      WebkitBackdropFilter: 'blur(14px)',
                      border: '1px solid var(--border-card-hover)',
                      borderLeft: `3px solid ${tier.color}`,
                      padding: '0.68rem 0.92rem',
                      borderRadius: 'var(--radius-sm)',
                      boxShadow: 'var(--shadow-md)',
                      color: 'var(--text-primary)',
                      minWidth: '180px',
                    }}
                  >
                    <div
                      className="font-display"
                      style={{
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: 'var(--text-primary)',
                        lineHeight: 1.25,
                      }}
                    >
                      {item.member}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.6rem',
                        marginTop: '0.35rem',
                      }}
                    >
                      <span
                        className="num-tabular font-mono"
                        style={{
                          color: tier.color,
                          fontWeight: 800,
                          fontSize: '1.05rem',
                          lineHeight: 1,
                        }}
                      >
                        {pct}%
                      </span>
                      <span
                        className={`badge ${tier.badgeClass} font-mono`}
                        style={{ fontSize: '0.62rem', padding: '0.2rem 0.5rem' }}
                      >
                        {tier.penaltyText}
                      </span>
                    </div>
                    <div
                      className="font-mono num-tabular"
                      style={{
                        fontSize: '0.69rem',
                        color: isSafe ? 'var(--status-safe)' : 'var(--text-muted)',
                        marginTop: '0.35rem',
                        fontWeight: 600,
                      }}
                    >
                      {deltaText}
                    </div>
                  </div>
                );
              }}
            />
          </RadarChart>
        </ResponsiveContainer>

        {/* Graceful All-Zero Center Pill Overlay */}
        {allZero && (
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'none',
              background: 'var(--bg-card-elevated)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid var(--border-card)',
              borderRadius: 'var(--radius-full)',
              padding: '0.48rem 1rem',
              boxShadow: 'var(--shadow-sm)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.1rem',
              textAlign: 'center',
              zIndex: 4,
            }}
          >
            <span
              className="num-tabular font-mono"
              style={{
                fontSize: '0.82rem',
                fontWeight: 800,
                letterSpacing: '0.04em',
                color: 'var(--text-primary)',
                lineHeight: 1.2,
              }}
            >
              AVG 0%
            </span>
            <span
              style={{
                fontSize: '0.66rem',
                fontWeight: 600,
                color: 'var(--text-muted)',
                whiteSpace: 'nowrap',
                lineHeight: 1.2,
              }}
            >
              Target {safeThreshold}% Safe Floor
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
