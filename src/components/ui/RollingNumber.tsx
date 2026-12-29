'use client';

import React, { useEffect, useState } from 'react';
import { useReducedMotion, useSpring } from 'motion/react';

interface RollingNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function RollingNumber({
  value,
  prefix = '',
  suffix = '',
  className = '',
  style,
}: RollingNumberProps) {
  const prefersReducedMotion = useReducedMotion();
  const target = Math.round(Number.isFinite(value) ? value : 0);
  const spring = useSpring(target, { stiffness: 180, damping: 24, mass: 0.9 });
  const [display, setDisplay] = useState<number>(target);

  useEffect(() => {
    if (prefersReducedMotion) {
      spring.jump(target);
      return;
    }
    spring.set(target);
  }, [target, prefersReducedMotion, spring]);

  useEffect(() => {
    const unsubscribe = spring.on('change', (latest) => {
      setDisplay(Math.round(latest));
    });
    return () => {
      unsubscribe();
    };
  }, [spring]);

  const rendered = prefersReducedMotion ? target : display;

  return (
    <span className={`num-tabular ${className}`.trim()} style={style}>
      {prefix}
      {rendered}
      {suffix}
    </span>
  );
}
