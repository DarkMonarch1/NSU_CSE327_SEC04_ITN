'use client';

import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCheck, Trash2, X } from 'lucide-react';
import { useEscapeClose } from './hooks/usePortalShellHooks';
import { AuditBadgeType, mapAuditBadgeToTone } from './utils/portalTone';
import { CrestBellIcon, PortalAuditIcon } from './PortalCrestIcons';
import { PORTAL_EASE } from './widgets/MotionSurface';

export interface PortalNotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    timestamp: string;
    read?: boolean;
  }>;
  auditLog: Array<{
    id: string;
    timestamp: string;
    actor: string;
    action: string;
    details: string;
    badgeType: AuditBadgeType;
  }>;
  onMarkRead: () => void;
  onDismissNotification: (id: string) => void;
  onClearNotifications: () => void;
}

export function PortalNotificationsDrawer({
  open,
  onClose,
  notifications,
  auditLog,
  onMarkRead,
  onDismissNotification,
  onClearNotifications,
}: PortalNotificationsDrawerProps) {
  const prefersReduced = useReducedMotion();
  useEscapeClose(open, onClose);

  useEffect(() => {
    if (open) onMarkRead();
  }, [open, onMarkRead]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="portal-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: PORTAL_EASE }}
          onClick={onClose}
        >
          <motion.aside
            className="portal-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and audit log"
            initial={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            transition={
              prefersReduced
                ? { duration: 0.15 }
                : { type: 'spring', duration: 0.42, bounce: 0 }
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="portal-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="portal-drawer-icon">
                  <CrestBellIcon size={18} />
                </span>
                <div>
                  <h2 className="crest-card-title">Notifications &amp; Audit</h2>
                  <p className="crest-subtle">Alerts and recent actions</p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {notifications.length > 0 && (
                  <motion.button
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    className="crest-circle-btn"
                    aria-label="Clear notifications"
                    title="Clear notifications"
                    onClick={onClearNotifications}
                  >
                    <Trash2 className="w-4 h-4" />
                  </motion.button>
                )}
                <motion.button
                  type="button"
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  className="crest-circle-btn"
                  aria-label="Close notifications"
                  onClick={onClose}
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            <div className="portal-drawer-body">
              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <h3 className="crest-card-title crest-tabular" style={{ fontSize: '0.9375rem' }}>
                    Alerts ({notifications.length})
                  </h3>
                  {notifications.some((n) => !n.read) && (
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      className="crest-pill-soft"
                      style={{ height: 30, padding: '0 10px', fontSize: '0.8125rem' }}
                      onClick={onMarkRead}
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>Mark read</span>
                    </motion.button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <div className="portal-tile">
                    <p className="crest-subtle">No unread notifications right now.</p>
                  </div>
                ) : (
                  <AnimatePresence initial={false}>
                    {notifications.map((item) => (
                      <motion.div
                        key={item.id}
                        layout
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: PORTAL_EASE }}
                        className={`portal-tile ${
                          item.type === 'removed'
                            ? 'warn'
                            : item.type === 'success' || item.type === 'restored'
                              ? 'ok'
                              : ''
                        }`}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 8,
                          }}
                        >
                          <strong style={{ fontSize: '0.875rem', color: 'var(--c-text)' }}>
                            {item.title}
                          </strong>
                          <motion.button
                            type="button"
                            whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                            className="crest-circle-btn"
                            style={{ width: 28, height: 28 }}
                            aria-label={`Dismiss notification: ${item.title}`}
                            onClick={() => onDismissNotification(item.id)}
                          >
                            <X className="w-3.5 h-3.5" />
                          </motion.button>
                        </div>
                        <p className="crest-subtle" style={{ color: 'var(--c-text-2)' }}>
                          {item.message}
                        </p>
                        <span className="crest-subtle crest-mono">{item.timestamp}</span>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                )}
              </section>

              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <PortalAuditIcon size={17} />
                  <h3 className="crest-card-title crest-tabular" style={{ fontSize: '0.9375rem' }}>
                    Recent Audit Trail ({auditLog.length})
                  </h3>
                </div>

                {auditLog.slice(0, 8).map((entry) => {
                  const toneClass = mapAuditBadgeToTone(entry.badgeType);
                  return (
                    <div key={entry.id} className="portal-tile">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                        }}
                      >
                        <span className={`portal-badge ${toneClass}`}>{entry.action}</span>
                        <span className="crest-subtle crest-mono">{entry.timestamp}</span>
                      </div>
                      <p className="crest-subtle" style={{ color: 'var(--c-text)' }}>
                        {entry.details}
                      </p>
                      <span className="crest-subtle">{entry.actor}</span>
                    </div>
                  );
                })}
              </section>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
