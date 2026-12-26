'use client';

import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { BrandLogo } from '@/components/brand/BrandLogo';
import type { PortalIdentityMeta } from '@/lib/dashboard-variant';
import { useEscapeClose } from './hooks/usePortalShellHooks';
import {
  CrestBellIcon,
  CrestGuideIcon,
  CrestMoonIcon,
  CrestShieldIcon,
  CrestSignOutIcon,
  CrestSunIcon,
  PortalChairSealIcon,
} from './PortalCrestIcons';
import { PORTAL_EASE } from './widgets/MotionSurface';

export interface PortalMobileNavItem {
  key: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  badge?: number;
  badgeTone?: 'gold' | 'bad';
}

export interface PortalMobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
  identity: PortalIdentityMeta;
  navItems: ReadonlyArray<PortalMobileNavItem>;
  activeNav: string;
  unreadNotificationCount: number;
  isDark: boolean;
  onNavigate: (href: string) => void;
  onOpenAiGuide: () => void;
  onOpenNotifications: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

/**
 * Self-contained responsive slide-in navigation drawer (< 1024px) extracted
 * from `PortalAnimatedShell` for high cohesion and clean maintainability.
 */
export function PortalMobileNavDrawer({
  open,
  onClose,
  identity,
  navItems,
  activeNav,
  unreadNotificationCount,
  isDark,
  onNavigate,
  onOpenAiGuide,
  onOpenNotifications,
  onToggleTheme,
  onSignOut,
}: PortalMobileNavDrawerProps) {
  const prefersReduced = useReducedMotion();
  useEscapeClose(open, onClose);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="crest-mobile-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: PORTAL_EASE }}
          onClick={onClose}
        >
          <motion.aside
            className="crest-mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Portal navigation menu"
            initial={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '-100%' }}
            transition={
              prefersReduced
                ? { duration: 0.15 }
                : { type: 'spring', duration: 0.4, bounce: 0 }
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexShrink: 0,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <BrandLogo size={26} tone="auto" />
                <span className="crest-card-title">SmartAdvisor</span>
              </div>
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-circle-btn"
                aria-label="Close navigation menu"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            <div className="portal-role-badge" style={{ justifyContent: 'center' }}>
              {identity.isChair ? (
                <PortalChairSealIcon size={15} />
              ) : (
                <CrestShieldIcon size={15} />
              )}
              <span>{identity.roleBadgeLabel}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.key;
                return (
                  <motion.button
                    key={item.key}
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                    className={`crest-mob-link ${isActive ? 'active' : ''}`}
                    onClick={() => onNavigate(item.href)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`portal-badge crest-tabular ${
                          item.badgeTone === 'bad' ? 'bad-solid' : 'gold'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>

            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              className="crest-mob-link"
              onClick={() => {
                onClose();
                onOpenAiGuide();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <CrestGuideIcon size={18} />
                <span>SmartAdvisor AI Guide</span>
              </span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              className="crest-mob-link"
              onClick={() => {
                onClose();
                onOpenNotifications();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <CrestBellIcon size={18} />
                <span>Notifications &amp; Audit</span>
              </span>
              {unreadNotificationCount > 0 && (
                <span className="portal-badge gold crest-tabular">
                  {unreadNotificationCount}
                </span>
              )}
            </motion.button>

            <div style={{ marginTop: 'auto', display: 'flex', gap: 8 }}>
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-pill-soft"
                style={{ flex: 1 }}
                onClick={onToggleTheme}
              >
                {isDark ? <CrestSunIcon size={16} /> : <CrestMoonIcon size={16} />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-pill-soft"
                onClick={onSignOut}
              >
                <CrestSignOutIcon size={16} />
                <span>Sign out</span>
              </motion.button>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
