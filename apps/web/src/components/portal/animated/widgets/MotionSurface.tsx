'use client';

import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { PortalSemanticTone } from '../utils/portalTone';

/** Shared ease-out curve matching Student Animated Crest & better-motion. */
export const PORTAL_EASE = [0.2, 0, 0, 1] as const;

/** Shared zero-bounce tactile spring for state & layout transitions. */
export const PORTAL_SPRING = {
  type: 'spring' as const,
  duration: 0.34,
  bounce: 0,
};

export interface PortalMotionCardProps {
  children: React.ReactNode;
  className?: string;
  id?: string;
  as?: 'section' | 'article' | 'div';
  delay?: number;
  hoverLift?: boolean;
  style?: React.CSSProperties;
  'aria-label'?: string;
  'aria-labelledby'?: string;
}

/**
 * Cohesive animated surface primitive: subtle first-load entrance with
 * optional tactile hover lift, strictly gated by `useReducedMotion()`.
 */
export function PortalMotionCard({
  children,
  className = 'portal-card',
  id,
  as = 'section',
  delay = 0,
  hoverLift = false,
  style,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: PortalMotionCardProps) {
  const prefersReduced = useReducedMotion();
  const Component =
    as === 'article' ? motion.article : as === 'div' ? motion.div : motion.section;

  return (
    <Component
      id={id}
      className={className}
      style={style}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={prefersReduced || !hoverLift ? undefined : { y: -2 }}
      transition={
        prefersReduced
          ? { duration: 0.12 }
          : {
              opacity: { duration: 0.28, delay, ease: PORTAL_EASE },
              y: { duration: 0.3, delay, ease: PORTAL_EASE },
            }
      }
    >
      {children}
    </Component>
  );
}

export interface PortalStatusPillProps {
  statusKey: string;
  tone?: PortalSemanticTone;
  icon?: React.ReactNode;
  label: React.ReactNode;
  className?: string;
  title?: string;
}

/**
 * Animated status pill with spring cross-fade whenever `statusKey` changes
 * (e.g. SLA Exceeded -> Compliant, Pending -> Approved, Open -> Resolved).
 */
export function PortalStatusPill({
  statusKey,
  tone = 'info',
  icon,
  label,
  className = '',
  title,
}: PortalStatusPillProps) {
  const prefersReduced = useReducedMotion();

  return (
    <span className={`portal-badge ${tone} ${className}`} title={title}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={statusKey}
          initial={
            prefersReduced
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.84, y: 3 }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={
            prefersReduced
              ? { opacity: 0 }
              : { opacity: 0, scale: 0.88, y: -3 }
          }
          transition={
            prefersReduced
              ? { duration: 0.12 }
              : { type: 'spring', duration: 0.28, bounce: 0 }
          }
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          {icon}
          <span>{label}</span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export interface PortalTactileButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'accent' | 'soft' | 'danger' | 'danger-outline' | 'chip' | 'gold';
  icon?: React.ReactNode;
  iconKey?: string;
}

/**
 * Tactile button enforcing exact `0.96` press scale (disabled excluded)
 * and smooth icon cross-fade when `iconKey` changes.
 */
export function PortalTactileButton({
  variant = 'accent',
  icon,
  iconKey,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: PortalTactileButtonProps) {
  const prefersReduced = useReducedMotion();
  const variantClass =
    variant === 'soft'
      ? 'portal-btn-soft'
      : variant === 'danger'
        ? 'portal-btn-danger'
        : variant === 'danger-outline'
          ? 'portal-btn-danger-outline'
          : variant === 'chip'
            ? 'portal-quick-chip'
            : variant === 'gold'
              ? 'portal-btn-gold'
              : 'portal-btn-accent';

  return (
    <motion.button
      type={type}
      disabled={disabled}
      whileTap={disabled || prefersReduced ? undefined : { scale: 0.96 }}
      transition={{ duration: 0.15, ease: PORTAL_EASE }}
      className={`${variantClass} ${className}`}
      {...(rest as Record<string, unknown>)}
    >
      {icon ? (
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={iconKey ?? 'static'}
            initial={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.25, filter: 'blur(4px)' }
            }
            animate={
              prefersReduced
                ? { opacity: 1 }
                : { opacity: 1, scale: 1, filter: 'blur(0px)' }
            }
            exit={
              prefersReduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.25, filter: 'blur(4px)' }
            }
            transition={
              prefersReduced
                ? { duration: 0.12 }
                : { type: 'spring', duration: 0.3, bounce: 0 }
            }
            style={{ display: 'inline-flex', alignItems: 'center' }}
          >
            {icon}
          </motion.span>
        </AnimatePresence>
      ) : null}
      {children}
    </motion.button>
  );
}
