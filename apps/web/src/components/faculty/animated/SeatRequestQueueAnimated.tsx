'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Check, Clock, Loader2, RefreshCw, UserCheck, XCircle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { api, ApiError, ApiSeatRequest } from '@/lib/api';
import { getPortalIdentityMeta } from '@/lib/dashboard-variant';
import { CrestBellIcon, CrestShieldIcon } from '@/components/portal/animated/PortalCrestIcons';
import {
  PORTAL_EASE,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';

export type SeatRequestQueueAnimatedProps = {
  /** Show a compact single-row strip when no requests are pending. */
  showWhenEmpty?: boolean;
  /** Compact padding for secondary placement. */
  compact?: boolean;
};

/**
 * Animated Crest pending full-seat request queue for the ITN course supervisor.
 * Preserves strict ITN-only RBAC (returns null for all non-ITN users).
 */
export function SeatRequestQueueAnimated({
  showWhenEmpty = false,
  compact = false,
}: SeatRequestQueueAnimatedProps) {
  const prefersReduced = useReducedMotion();
  const { session } = useAuth();
  const { seatRequestRevision, pushToast } = useSmartAdvisor();
  const identity = getPortalIdentityMeta(session);

  const isItn =
    (session?.role === 'faculty' || session?.role === 'chair_ece') && identity.isItn;

  const [requests, setRequests] = useState<ApiSeatRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const refreshSeatRequests = useCallback(async () => {
    if (!isItn || !session?.token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listFacultySeatRequests(session.token, { status: 'pending' });
      setRequests(res.requests ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load seat requests.');
    } finally {
      setLoading(false);
    }
  }, [isItn, session?.token]);

  useEffect(() => {
    if (!isItn || !session?.token) {
      setRequests([]);
      return;
    }
    void refreshSeatRequests();
  }, [isItn, session?.token, seatRequestRevision, refreshSeatRequests]);

  if (!isItn) return null;

  if (!showWhenEmpty && !loading && requests.length === 0 && !error && !notice) {
    return null;
  }

  const handleDecision = async (request: ApiSeatRequest, decision: 'approve' | 'reject') => {
    if (!session?.token || decidingId) return;
    setDecidingId(request.id);
    setError(null);
    setNotice(null);
    try {
      const result = await api.decideSeatRequest(session.token, request.id, decision);
      setRequests((prev) => prev.filter((item) => item.id !== request.id));
      if (decision === 'approve') {
        const receiptSuffix = result.receipt?.transactionId
          ? ` Receipt ${result.receipt.transactionId}.`
          : '';
        const msg = `Approved & auto-enrolled ${request.studentName} (${request.studentId}) in ${request.courseCode} Sec ${request.sectionNumber}; capacity expanded by 1 seat within the room limit.${receiptSuffix}`;
        setNotice(msg);
        pushToast(
          `Approved & auto-enrolled ${request.studentName} in ${request.courseCode} Sec ${request.sectionNumber}.`,
          'success'
        );
      } else {
        const msg = `Rejected seat request for ${request.studentName} (${request.studentId}) in ${request.courseCode} Sec ${request.sectionNumber}. The student was notified by email.`;
        setNotice(msg);
        pushToast(
          `Rejected seat request for ${request.courseCode} Sec ${request.sectionNumber}.`,
          'warning'
        );
      }
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Could not resolve the seat request.';
      setError(message);
      pushToast(message, 'error');
    } finally {
      setDecidingId(null);
    }
  };

  const isEmptyIdle = !loading && requests.length === 0;

  return (
    <MotionConfig reducedMotion="user">
      <motion.section
        aria-label="Pending ITN seat requests"
        className="portal-card"
        initial={prefersReduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: PORTAL_EASE }}
        style={{
          padding: isEmptyIdle || compact ? '12px 16px' : '18px 20px',
          gap: isEmptyIdle || compact ? 10 : 14,
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <span
              style={{
                position: 'relative',
                width: 36,
                height: 36,
                borderRadius: 12,
                background: 'var(--p-accent-soft)',
                border: '1px solid var(--p-accent-border)',
                color: 'var(--p-accent-tx)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <CrestBellIcon size={17} />
              {requests.length > 0 && (
                <span
                  className="crest-tabular"
                  style={{
                    position: 'absolute',
                    top: -6,
                    right: -6,
                    minWidth: 20,
                    height: 20,
                    padding: '0 5px',
                    borderRadius: 9999,
                    background: 'var(--p-danger-solid)',
                    color: 'var(--p-danger-on)',
                    fontSize: '0.8125rem',
                    fontWeight: 700,
                    lineHeight: '20px',
                    textAlign: 'center',
                    border: '2px solid var(--c-card)',
                  }}
                >
                  {requests.length}
                </span>
              )}
            </span>

            <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="crest-card-title" style={{ fontSize: '0.96875rem' }}>
                Pending Seat Requests
              </h2>
              <span className="portal-badge accent">
                <CrestShieldIcon size={13} />
                <span>ITN Only</span>
              </span>
              {isEmptyIdle && (
                <span className="crest-subtle">None pending right now</span>
              )}
            </div>
          </div>

          <PortalTactileButton
            variant="soft"
            onClick={() => void refreshSeatRequests()}
            disabled={loading}
            className="w-full sm:w-auto"
            style={{ height: 34, padding: '0 13px', fontSize: '0.8125rem' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </PortalTactileButton>
        </div>

        <AnimatePresence>
          {error && (
            <motion.div
              key="seat-req-error"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="crest-banner error"
              role="alert"
            >
              <span>{error}</span>
            </motion.div>
          )}

          {notice && (
            <motion.div
              key="seat-req-notice"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="crest-banner success"
              role="status"
            >
              <span className="inline-flex items-start gap-2">
                <CrestShieldIcon size={16} className="shrink-0 mt-0.5" />
                <span>{notice}</span>
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {loading && requests.length === 0 ? (
          <div
            className="flex items-center gap-2 text-[13px]"
            style={{ color: 'var(--c-text-2)' }}
          >
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--p-accent-tx)' }} />
            <span>Checking pending seat requests…</span>
          </div>
        ) : requests.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <AnimatePresence initial={false}>
              {requests.map((request) => {
                const busy = decidingId === request.id;
                return (
                  <motion.article
                    key={request.id}
                    layout
                    initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: PORTAL_EASE }}
                    style={{
                      borderRadius: 20,
                      padding: '16px',
                      background: 'var(--c-pocket)',
                      border: '1px solid var(--p-accent-border)',
                      boxShadow: 'inset 0 0 0 1px var(--p-gold-hairline)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                      minWidth: 0,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <div className="min-w-0">
                        <div
                          className="flex items-center gap-1.5 font-semibold"
                          style={{ fontSize: '0.9375rem', color: 'var(--c-text)' }}
                        >
                          <UserCheck
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--p-accent-tx)' }}
                          />
                          <span className="truncate">{request.studentName}</span>
                        </div>
                        <div
                          className="crest-mono crest-tabular break-all"
                          style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)', marginTop: 2 }}
                        >
                          ID {request.studentId} · {request.studentEmail}
                        </div>
                      </div>

                      <span className="portal-badge warn shrink-0">Pending ITN</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        className="portal-badge accent crest-mono crest-tabular"
                        style={{ fontWeight: 700 }}
                      >
                        {request.courseCode} · Sec {request.sectionNumber}
                      </span>
                      <span
                        className="inline-flex items-center gap-1.5 crest-mono crest-tabular"
                        style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)' }}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{new Date(request.createdAt).toLocaleString()}</span>
                      </span>
                    </div>

                    <p
                      className="break-words"
                      style={{
                        margin: 0,
                        padding: '10px 12px',
                        borderRadius: 14,
                        background: 'var(--c-card)',
                        border: '1px solid var(--c-border)',
                        color: 'var(--c-text)',
                        fontSize: '0.875rem',
                        lineHeight: 1.5,
                      }}
                    >
                      &ldquo;{request.reason}&rdquo;
                    </p>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                      <PortalTactileButton
                        variant="accent"
                        disabled={busy || decidingId !== null}
                        onClick={() => void handleDecision(request, 'approve')}
                        className="flex-1"
                        icon={
                          busy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )
                        }
                      >
                        <span>Approve &amp; Auto-Enroll</span>
                      </PortalTactileButton>

                      <PortalTactileButton
                        variant="danger-outline"
                        disabled={busy || decidingId !== null}
                        onClick={() => void handleDecision(request, 'reject')}
                        className="w-full sm:w-auto"
                        icon={<XCircle className="w-4 h-4" />}
                      >
                        <span>Reject</span>
                      </PortalTactileButton>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        ) : null}
      </motion.section>
    </MotionConfig>
  );
}
