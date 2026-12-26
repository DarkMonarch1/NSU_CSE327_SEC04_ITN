'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileCheck2,
  GraduationCap,
  Loader2,
  MapPin,
  Printer,
  RotateCcw,
  Send,
  Target,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { CrestCompassIcon, CrestGuideIcon } from '../animated/CrestIcons';
import {
  api,
  ApiSeatRequest,
  formatBdt,
  formatTimeRange,
  NSU_FIXED_SEMESTER_FEES,
  NsuProgramRegistry,
  resolveBillableCredits,
  resolveNsuCredits,
  toCourseSection,
} from '@/lib/api';
import { formatNsuSchedule } from '@/lib/schedule-display';
import {
  NotificationItem,
  RemovedCourseEntry,
} from '@/store/smartAdvisorStore';
import { CourseSection, ScheduleReceipt, StudentProfile } from '@/types';
import {
  DAYS_OPTIONS,
  detectProgramForStudentId,
  QUICK_SEAT_REASONS,
  TARGET_CREDITS_OPTIONS,
  TIME_WINDOWS,
} from './curriculum';

const STUDENT_AI_PROMPTS = [
  'How does Auto-Advisor work?',
  'How do I request a full seat?',
  'What are NSU lab & 499 credits?',
  'How do I upload my RDS3 PDF?',
] as const;

function useEscapeToClose(open: boolean, onClose: () => void, disabled = false) {
  useEffect(() => {
    if (!open || disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, disabled, onClose]);
}

/* ==========================================================================
   1. NOTIFICATIONS & REMOVED COURSES RESTORE DRAWER
   ========================================================================== */

interface V5NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  removedCourses: RemovedCourseEntry[];
  seatRequests: ApiSeatRequest[];
  onMarkRead: () => void;
  onDismissNotification: (id: string) => void;
  onClearNotifications: () => void;
  onRestoreSection: (sectionId: string) => boolean;
}

export function V5NotificationsDrawer({
  open,
  onClose,
  notifications,
  removedCourses,
  seatRequests,
  onMarkRead,
  onDismissNotification,
  onClearNotifications,
  onRestoreSection,
}: V5NotificationsDrawerProps) {
  useEscapeToClose(open, onClose);

  useEffect(() => {
    if (open) onMarkRead();
  }, [open, onMarkRead]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="v5-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and removed courses"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', duration: 0.42, bounce: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon sky">
              <Bell className="w-[18px] h-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="v5-card-title">Notifications</h2>
              <p className="v5-subtle-text">Alerts, seat requests &amp; restore history</p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {notifications.length > 0 && (
              <button
                type="button"
                className="v5-icon-flat"
                aria-label="Clear all alerts"
                title="Clear all alerts"
                onClick={onClearNotifications}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              className="v5-icon-flat"
              aria-label="Close notifications"
              onClick={onClose}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="v5-drawer-body">
          {/* Removed / Un-staged Courses */}
          <section className="v5-drawer-section">
            <div className="v5-section-head">
              <h3 className="v5-section-title v5-tabular">
                Removed Courses ({removedCourses.length})
              </h3>
            </div>

            {removedCourses.length === 0 ? (
              <p className="v5-empty-line">
                No removed courses yet. Un-staged sections appear here for one-click restore.
              </p>
            ) : (
              <div className="v5-stack-sm">
                {removedCourses.map((entry) => {
                  const label = `${entry.courseCode}.${entry.sectionNumber}`;
                  return (
                    <div key={entry.sectionId} className="v5-list-tile warn">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="v5-tile-title v5-tabular">{label}</div>
                        <div className="v5-subtle-text">
                          {entry.courseTitle ?? entry.courseCode}
                          {entry.timeSlot ? ` · ${entry.days ?? ''} ${entry.timeSlot}` : ''}
                        </div>
                        <div className="v5-subtle-text v5-tabular">
                          Removed at {entry.removedAt}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="v5-btn-restore"
                        aria-label={`Restore ${label}`}
                        onClick={() => onRestoreSection(entry.sectionId)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Seat Requests Status */}
          <section className="v5-drawer-section">
            <div className="v5-section-head">
              <h3 className="v5-section-title v5-tabular">
                Seat Requests ({seatRequests.length})
              </h3>
            </div>

            {seatRequests.length === 0 ? (
              <p className="v5-empty-line">
                No seat requests submitted for Term 271.
              </p>
            ) : (
              <div className="v5-stack-sm">
                {seatRequests.map((req) => (
                  <div key={req.id} className="v5-list-tile">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="v5-tile-title v5-tabular">
                        {req.courseCode} · Sec {req.sectionNumber}
                      </div>
                      <div className="v5-subtle-text">{req.reason}</div>
                    </div>
                    <span
                      className={`v5-status-pill ${
                        req.status === 'approved'
                          ? 'ok'
                          : req.status === 'rejected'
                            ? 'bad'
                            : 'warn'
                      }`}
                    >
                      {req.status === 'approved' ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Approved
                        </>
                      ) : req.status === 'rejected' ? (
                        <>
                          <XCircle className="w-3.5 h-3.5" />
                          Rejected
                        </>
                      ) : (
                        <>
                          <Clock className="w-3.5 h-3.5" />
                          Pending
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Alert & Action Log */}
          <section className="v5-drawer-section">
            <div className="v5-section-head">
              <h3 className="v5-section-title v5-tabular">
                Activity Log ({notifications.length})
              </h3>
              {notifications.some((n) => !n.read) && (
                <button type="button" className="v5-link-btn" onClick={onMarkRead}>
                  <CheckCheck className="w-3.5 h-3.5 inline" /> Mark read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="v5-empty-line">No alerts right now.</p>
            ) : (
              <div className="v5-stack-sm">
                {notifications.map((item) => (
                  <div
                    key={item.id}
                    className={`v5-list-tile ${
                      item.type === 'removed'
                        ? 'warn'
                        : item.type === 'restored' || item.type === 'success'
                          ? 'ok'
                          : ''
                    }`}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="v5-tile-title">{item.title}</div>
                      <p className="v5-subtle-text" style={{ marginTop: 2, lineHeight: 1.4 }}>
                        {item.message}
                      </p>
                      <div className="v5-subtle-text v5-tabular" style={{ marginTop: 4 }}>
                        {item.timestamp}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="v5-icon-flat"
                      aria-label={`Dismiss notification: ${item.title}`}
                      onClick={() => onDismissNotification(item.id)}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   2. MY SELECTION (STAGED COURSES) DRAWER
   ========================================================================== */

interface V5SelectionDrawerProps {
  open: boolean;
  onClose: () => void;
  stagedSections: CourseSection[];
  totalCredits: number;
  maxCredits: number;
  clashes: { sectionA: CourseSection; sectionB: CourseSection; day: string; time: string }[];
  estimatedTuition: number;
  billableCredits: number;
  ratePerCredit: number;
  confirming: boolean;
  onUnstage: (sectionId: string) => void;
  onConfirm: () => void;
  onOpenAutoAdvisor: () => void;
  onOpenFeeSlip: () => void;
  onNavigateSchedule: () => void;
  onInspectSection?: (section: CourseSection) => void;
}

export function V5SelectionDrawer({
  open,
  onClose,
  stagedSections,
  totalCredits,
  maxCredits,
  clashes,
  estimatedTuition,
  billableCredits,
  ratePerCredit,
  confirming,
  onUnstage,
  onConfirm,
  onOpenAutoAdvisor,
  onOpenFeeSlip,
  onNavigateSchedule,
  onInspectSection,
}: V5SelectionDrawerProps) {
  useEscapeToClose(open, onClose);

  const clashingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of clashes) {
      ids.add(c.sectionA.id);
      ids.add(c.sectionB.id);
    }
    return ids;
  }, [clashes]);

  const creditPct = Math.min(100, Math.round((totalCredits / Math.max(1, maxCredits)) * 100));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="v5-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="My staged course selection"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', duration: 0.42, bounce: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon apricot">
              <CalendarDays className="w-[18px] h-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="v5-card-title">My Selection</h2>
              <p className="v5-subtle-text v5-tabular">
                {stagedSections.length} staged · Spring 2027 (Term 271)
              </p>
            </div>
          </div>

          <button
            type="button"
            className="v5-icon-flat"
            aria-label="Close selection drawer"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="v5-drawer-body">
          {/* Credit Cap Meter */}
          <div className="v5-meter-box">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="v5-section-title">Credit Load</span>
              <span className="v5-tile-title v5-tabular">
                {totalCredits.toFixed(1)} / {maxCredits}.0 Cr
              </span>
            </div>
            <div className="v5-time-track" style={{ marginTop: 8 }}>
              <div
                className="v5-time-fill"
                style={{
                  width: `${creditPct}%`,
                  background: totalCredits > maxCredits ? 'var(--v5-coral)' : 'var(--v5-sky)',
                }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10 }}>
              {clashes.length > 0 ? (
                <span className="v5-chip-bad v5-tabular">
                  {clashes.length} timetable {clashes.length === 1 ? 'clash' : 'clashes'}
                </span>
              ) : (
                <span className="v5-chip-ok">0 timetable clashes</span>
              )}
              <span className="v5-subtle-text v5-tabular">{creditPct}% of cap</span>
            </div>
          </div>

          {/* Clash Warning Details */}
          {clashes.length > 0 && (
            <div className="v5-banner error" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Resolve clashes before confirming
              </div>
              {clashes.map((c, idx) => (
                <div key={idx} className="v5-tabular" style={{ fontSize: '0.8125rem' }}>
                  {c.sectionA.courseCode} Sec {c.sectionA.sectionNumber} overlaps{' '}
                  {c.sectionB.courseCode} Sec {c.sectionB.sectionNumber} ({c.day} · {c.time})
                </div>
              ))}
            </div>
          )}

          {/* Staged List */}
          {stagedSections.length === 0 ? (
            <div className="v5-empty-card">
              <p className="v5-subtle-text" style={{ marginBottom: 12 }}>
                No sections staged yet. Pick courses from Live Course Radar or let Auto-Advisor build a clash-free week.
              </p>
              <button
                type="button"
                className="v5-btn-ink"
                style={{ width: 'auto', padding: '0 18px' }}
                onClick={() => {
                  onClose();
                  onOpenAutoAdvisor();
                }}
              >
                <CrestCompassIcon size={16} />
                Open Auto-Advisor
              </button>
            </div>
          ) : (
            <div className="v5-stack-sm">
              {stagedSections.map((sec) => {
                const isClash = clashingIds.has(sec.id);
                const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                return (
                  <div
                    key={sec.id}
                    className={`v5-list-tile ${isClash ? 'bad' : ''}`}
                    style={onInspectSection ? { cursor: 'pointer' } : undefined}
                    role={onInspectSection ? 'button' : undefined}
                    tabIndex={onInspectSection ? 0 : undefined}
                    aria-label={onInspectSection ? `Inspect ${sec.courseCode} section ${sec.sectionNumber}` : undefined}
                    onClick={onInspectSection ? () => onInspectSection(sec) : undefined}
                    onKeyDown={
                      onInspectSection
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onInspectSection(sec);
                            }
                          }
                        : undefined
                    }
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="v5-course-line" style={{ flexWrap: 'wrap' }}>
                        <span className="v5-course-code v5-tabular">{sec.courseCode}</span>
                        <span className="v5-sec-chip v5-tabular">Sec {sec.sectionNumber}</span>
                        <span className="v5-state-chip passed v5-tabular">
                          {credits.toFixed(1)} Cr
                        </span>
                        {isClash && <span className="v5-state-chip bad">Clash</span>}
                      </div>
                      <div className="v5-subtle-text" style={{ marginTop: 3 }}>
                        {sec.courseTitle}
                      </div>
                      <div className="v5-subtle-text v5-tabular" style={{ marginTop: 2 }}>
                        {formatNsuSchedule(sec.days, sec.timeSlot)} · {sec.room || 'TBA'} · {sec.faculty}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="v5-icon-flat danger"
                      aria-label={`Remove ${sec.courseCode} section ${sec.sectionNumber}`}
                      title="Remove from selection"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnstage(sec.id);
                      }}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="v5-drawer-foot">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div>
              <div className="v5-subtle-text">Estimated Payable</div>
              <div className="v5-kpi-num v5-tabular">
                {estimatedTuition > 0 ? formatBdt(estimatedTuition) : 'BDT 0'}
              </div>
              {estimatedTuition > 0 && (
                <div className="v5-subtle-text v5-tabular">
                  {billableCredits.toFixed(1)} billable Cr × {ratePerCredit.toLocaleString('en-US')} + fees
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
              <button type="button" className="v5-link-btn" onClick={onOpenFeeSlip}>
                View Fee Slip →
              </button>
              <button
                type="button"
                className="v5-btn-secondary"
                style={{ height: 32, padding: '0 12px', fontSize: '0.8125rem' }}
                onClick={() => {
                  onClose();
                  onOpenAutoAdvisor();
                }}
              >
                <CrestCompassIcon size={14} />
                Auto-Advisor
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button type="button" className="v5-btn-secondary" onClick={onNavigateSchedule}>
              Weekly Schedule
            </button>
            <button
              type="button"
              className="v5-btn-primary"
              style={{ justifyContent: 'center' }}
              disabled={confirming || stagedSections.length === 0 || clashes.length > 0}
              onClick={onConfirm}
            >
              {confirming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Confirming…
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" strokeWidth={2.4} />
                  Confirm Advising
                </>
              )}
            </button>
          </div>
        </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   3. PRINTABLE FEE SLIP MODAL
   ========================================================================== */

interface V5FeeSlipModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentProfile;
  stagedSections: CourseSection[];
  receipt: ScheduleReceipt | null;
  ratePerCredit: number;
  onNavigateSchedule: () => void;
  enrolledSections?: CourseSection[];
  preferEnrolled?: boolean;
}

export function V5FeeSlipModal({
  open,
  onClose,
  student,
  stagedSections,
  receipt,
  ratePerCredit,
  onNavigateSchedule,
  enrolledSections,
  preferEnrolled = false,
}: V5FeeSlipModalProps) {
  useEscapeToClose(open, onClose);

  const usingEnrolled =
    preferEnrolled && enrolledSections !== undefined
      ? true
      : stagedSections.length === 0 && enrolledSections !== undefined;

  const slipSections = usingEnrolled
    ? enrolledSections ?? []
    : stagedSections.length > 0
      ? stagedSections
      : receipt?.sections ?? [];

  const isConfirmed = usingEnrolled
    ? (enrolledSections?.length ?? 0) > 0
    : stagedSections.length === 0 && Boolean(receipt);

  const slipTx = isConfirmed
    ? receipt?.transactionId ?? `REG-271-${student.id}`
    : `DRAFT-271-${student.id}`;
  const academicCredits = slipSections.reduce(
    (sum, s) => sum + resolveNsuCredits(s.courseCode, s.credits),
    0
  );
  const billableCredits = slipSections.reduce(
    (sum, s) => sum + resolveBillableCredits(resolveNsuCredits(s.courseCode, s.credits)),
    0
  );
  const tuitionSubtotal = Math.round(billableCredits * ratePerCredit);
  const fixedSubtotal = slipSections.length > 0 ? NSU_FIXED_SEMESTER_FEES.subtotal : 0;
  const grandTotal = tuitionSubtotal + fixedSubtotal;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
        >
          <motion.div
            className="v5-modal v5-modal-wide"
            role="dialog"
            aria-modal="true"
            aria-label="Estimated advising fee slip"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, y: 4, transition: { duration: 0.15 } }}
            transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon leaf">
              <FileCheck2 className="w-[18px] h-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="v5-card-title">Advising Fee Slip · Term 271</h2>
              <p className="v5-subtle-text v5-tabular">
                {isConfirmed ? 'Confirmed Receipt' : 'Draft Estimate'} · Ref {slipTx}
              </p>
            </div>
          </div>
          <button type="button" className="v5-icon-flat" aria-label="Close fee slip" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="v5-slip-meta">
          <div>
            <div className="v5-subtle-text">Student</div>
            <div className="v5-tile-title">{student.name}</div>
          </div>
          <div>
            <div className="v5-subtle-text">NSU Student ID</div>
            <div className="v5-tile-title v5-tabular">{student.id}</div>
          </div>
          <div>
            <div className="v5-subtle-text">Program</div>
            <div className="v5-tile-title">BS in {student.programCode || 'CSE'}</div>
          </div>
          <div>
            <div className="v5-subtle-text">Rate per Credit</div>
            <div className="v5-tile-title v5-tabular">{formatBdt(ratePerCredit)}</div>
          </div>
        </div>

        {slipSections.length === 0 ? (
          <div className="v5-empty-card" style={{ marginTop: 14 }}>
            <p className="v5-subtle-text">
              Stage at least one course section to generate a live NSU tuition &amp; fee estimate.
            </p>
          </div>
        ) : (
          <>
            <div className="v5-slip-table-wrap">
              <table className="v5-slip-table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Schedule</th>
                    <th style={{ textAlign: 'right' }}>Academic Cr</th>
                    <th style={{ textAlign: 'right' }}>Billable Cr</th>
                    <th style={{ textAlign: 'right' }}>Tuition</th>
                  </tr>
                </thead>
                <tbody>
                  {slipSections.map((sec) => {
                    const acad = resolveNsuCredits(sec.courseCode, sec.credits);
                    const bill = resolveBillableCredits(acad);
                    return (
                      <tr key={sec.id}>
                        <td>
                          <span className="v5-tile-title v5-tabular">
                            {sec.courseCode} · Sec {sec.sectionNumber}
                          </span>
                          <div className="v5-subtle-text">{sec.courseTitle}</div>
                        </td>
                        <td className="v5-tabular">
                          {formatNsuSchedule(sec.days, sec.timeSlot)}
                        </td>
                        <td style={{ textAlign: 'right' }} className="v5-tabular">
                          {acad.toFixed(1)}
                        </td>
                        <td style={{ textAlign: 'right' }} className="v5-tabular">
                          {bill.toFixed(1)}
                          {acad === 0 ? ' (lab)' : ''}
                        </td>
                        <td style={{ textAlign: 'right' }} className="v5-tabular">
                          {formatBdt(bill * ratePerCredit)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="v5-slip-totals">
              <div className="v5-slip-row">
                <span>
                  Tuition Subtotal ({billableCredits.toFixed(1)} billable Cr ·{' '}
                  {academicCredits.toFixed(1)} academic Cr)
                </span>
                <span className="v5-tabular">{formatBdt(tuitionSubtotal)}</span>
              </div>
              <div className="v5-slip-row">
                <span>Computer Lab Fee</span>
                <span className="v5-tabular">{formatBdt(NSU_FIXED_SEMESTER_FEES.computerLabFee)}</span>
              </div>
              <div className="v5-slip-row">
                <span>Library Fee</span>
                <span className="v5-tabular">{formatBdt(NSU_FIXED_SEMESTER_FEES.libraryFee)}</span>
              </div>
              <div className="v5-slip-row">
                <span>Student Activity Fee</span>
                <span className="v5-tabular">{formatBdt(NSU_FIXED_SEMESTER_FEES.studentActivityFee)}</span>
              </div>
              <div className="v5-slip-row grand">
                <span>Total Semester Payable</span>
                <span className="v5-tabular">{formatBdt(grandTotal)}</span>
              </div>
            </div>
          </>
        )}

        <div className="v5-modal-foot">
          <button type="button" className="v5-btn-ghost" onClick={onNavigateSchedule}>
            Open Schedule Builder
          </button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="v5-btn-secondary"
              disabled={slipSections.length === 0}
              onClick={() => window.print()}
            >
              <Printer className="w-4 h-4" />
              Print Slip
            </button>
            <button type="button" className="v5-btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   4. AUTO-ADVISOR PREFERENCES & DUAL-PLAN COMPARISON MODAL
   ========================================================================== */

interface V5AutoAdvisorModalProps {
  open: boolean;
  onClose: () => void;
  token: string | undefined;
  maxCredits: number;
  creditsCompleted: number;
  creditsTotal: number;
  targetSemestersRemaining: number;
  onTargetSemestersChange: (next: number) => void;
  onSaveGraduationTarget: () => Promise<void>;
  savingGraduationTarget: boolean;
  graduationTargetNotice: string | null;
  onRegisterPlan: (sections: CourseSection[]) => Promise<ScheduleReceipt | null>;
}

export function V5AutoAdvisorModal({
  open,
  onClose,
  token,
  maxCredits,
  creditsCompleted,
  creditsTotal,
  targetSemestersRemaining,
  onTargetSemestersChange,
  onSaveGraduationTarget,
  savingGraduationTarget,
  graduationTargetNotice,
  onRegisterPlan,
}: V5AutoAdvisorModalProps) {
  const [timeWindow, setTimeWindow] = useState<(typeof TIME_WINDOWS)[number]>('Any');
  const [preferredDays, setPreferredDays] = useState<(typeof DAYS_OPTIONS)[number]>('Any');
  const [preferredFaculty, setPreferredFaculty] = useState('');
  const [targetCredits, setTargetCredits] = useState(() => Math.min(maxCredits, 12));
  const [weightPrereq, setWeightPrereq] = useState(40);
  const [weightGaps, setWeightGaps] = useState(30);
  const [weightPreference, setWeightPreference] = useState(30);

  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plans, setPlans] = useState<any[] | null>(null);
  const [executingPlan, setExecutingPlan] = useState<string | null>(null);

  useEscapeToClose(open, onClose, generating || executingPlan !== null);

  const targetCreditOptions = useMemo(
    () =>
      Array.from(
        new Set([...TARGET_CREDITS_OPTIONS.filter((c) => c <= maxCredits), maxCredits])
      ).sort((a, b) => a - b),
    [maxCredits]
  );

  useEffect(() => {
    const remaining = Math.max(0, creditsTotal - creditsCompleted);
    const reqPerSem = Math.ceil(remaining / Math.max(1, targetSemestersRemaining));
    const suggested = reqPerSem <= 9 ? 9 : reqPerSem <= 12 ? 12 : reqPerSem <= 15 ? 15 : 18;
    setTargetCredits(Math.min(maxCredits, suggested));
  }, [creditsCompleted, creditsTotal, targetSemestersRemaining, maxCredits]);

  if (!open) {
    // Keep component mounted so AnimatePresence plays exit transitions
  }

  const creditsPerSem = Math.ceil(
    Math.max(0, creditsTotal - creditsCompleted) / Math.max(1, targetSemestersRemaining)
  );

  const handleGenerate = async () => {
    if (!token) {
      setError('Sign in to generate live advising plans.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const result = await api.autoAdvise(token, {
        timeWindow,
        preferredDays,
        preferredFacultyInitials: preferredFaculty
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        targetCredits,
        targetSemestersLeft: targetSemestersRemaining,
        weightPrereq,
        weightGaps,
        weightPreference,
      });
      if (!result.plans || result.plans.length === 0) {
        setError('No clash-free schedules matched those constraints. Try relaxing Time Window or Days.');
        return;
      }
      setPlans(result.plans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate schedules.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExecute = async (plan: any) => {
    const courseByCode = new Map<string, any>();
    for (const c of plan.courses ?? []) {
      courseByCode.set(c.code, c);
    }
    const planSections: CourseSection[] = (plan.sections ?? []).map((sec: any) =>
      toCourseSection(sec, courseByCode.get(sec.courseCode))
    );
    setExecutingPlan(plan.algorithm);
    try {
      const receipt = await onRegisterPlan(planSections);
      if (receipt) {
        setPlans(null);
        onClose();
      }
    } finally {
      setExecutingPlan(null);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => !executingPlan && onClose()}
        >
          <motion.div
            className="v5-modal v5-modal-wide"
            role="dialog"
            aria-modal="true"
            aria-label="Auto-Advisor schedule planner"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, y: 4, transition: { duration: 0.15 } }}
            transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon sky">
              <CrestCompassIcon size={18} strokeWidth={1.9} />
            </span>
            <div>
              <h2 className="v5-card-title">
                {plans ? 'Compare Generated Plans' : 'Auto-Advisor Preferences'}
              </h2>
              <p className="v5-subtle-text">
                {plans
                  ? 'Dual-algorithm clash-free plans built from your transcript & Term 271 seats.'
                  : 'Customize time, days, faculty, credit target, and priority weights.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="v5-icon-flat"
            aria-label="Close Auto-Advisor"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!plans ? (
          <div className="v5-stack-md">
            <div className="v5-form-grid-2">
              <label className="v5-field">
                <span className="v5-field-lbl">Preferred Time Window</span>
                <select
                  className="v5-select crest-native"
                  value={timeWindow}
                  onChange={(e) =>
                    setTimeWindow(e.target.value as (typeof TIME_WINDOWS)[number])
                  }
                >
                  {TIME_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {w === 'Any'
                        ? 'Any Time'
                        : w === 'Morning'
                          ? 'Morning (08:00–11:10)'
                          : w === 'Midday'
                            ? 'Midday (11:20–14:30)'
                            : 'Afternoon (14:40–17:50)'}
                    </option>
                  ))}
                </select>
              </label>

              <label className="v5-field">
                <span className="v5-field-lbl">Preferred Days</span>
                <select
                  className="v5-select crest-native"
                  value={preferredDays}
                  onChange={(e) =>
                    setPreferredDays(e.target.value as (typeof DAYS_OPTIONS)[number])
                  }
                >
                  {DAYS_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d === 'Any'
                        ? 'Any Days'
                        : d === 'ST'
                          ? 'Sun/Tue (ST)'
                          : d === 'MW'
                            ? 'Mon/Wed (MW)'
                            : 'Thu/Sat (RA)'}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="v5-form-grid-2">
              <label className="v5-field">
                <span className="v5-field-lbl">Preferred Faculty Initials</span>
                <input
                  type="text"
                  className="v5-input crest-native"
                  value={preferredFaculty}
                  onChange={(e) => setPreferredFaculty(e.target.value)}
                  placeholder="e.g. ITN, AWKM, FI"
                />
                <span className="v5-subtle-text">Comma-separated initials (optional)</span>
              </label>

              <div className="v5-field">
                <span className="v5-field-lbl">Target Credits (cap {maxCredits} Cr)</span>
                <div className="v5-pill-row">
                  {targetCreditOptions.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={targetCredits === c}
                      className={`v5-pill-choice v5-tabular ${targetCredits === c ? 'active' : ''}`}
                      onClick={() => setTargetCredits(c)}
                    >
                      {c} Cr
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Graduation Pacing */}
            <div className="v5-pace-box">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1 }}>
                <label htmlFor="v5-modal-semesters" className="v5-field-lbl">
                  Target semesters to graduate
                </label>
                <select
                  id="v5-modal-semesters"
                  className="v5-select v5-tabular crest-native"
                  style={{ width: 84 }}
                  value={targetSemestersRemaining}
                  onChange={(e) => onTargetSemestersChange(Number(e.target.value))}
                >
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span className="v5-subtle-text v5-tabular">
                  About {creditsPerSem} Cr/sem needed
                </span>
              </div>
              <button
                type="button"
                className="v5-btn-secondary"
                disabled={savingGraduationTarget}
                onClick={() => void onSaveGraduationTarget()}
              >
                {savingGraduationTarget ? 'Saving…' : 'Save target'}
              </button>
            </div>
            {graduationTargetNotice && (
              <div className="v5-subtle-text" style={{ color: 'var(--v5-leaf-tx)' }}>
                {graduationTargetNotice}
              </div>
            )}

            {/* Priority Weights */}
            <div className="v5-sliders-box">
              <span className="v5-field-lbl">Priority Weights</span>
              <div className="v5-slider-row">
                <div className="v5-slider-head">
                  <span>Prerequisite / Milestone Priority</span>
                  <span className="v5-tile-title v5-tabular">{weightPrereq}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={weightPrereq}
                  onChange={(e) => setWeightPrereq(Number(e.target.value))}
                  className="v5-range"
                />
              </div>
              <div className="v5-slider-row">
                <div className="v5-slider-head">
                  <span>Minimize Campus Gaps</span>
                  <span className="v5-tile-title v5-tabular">{weightGaps}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={weightGaps}
                  onChange={(e) => setWeightGaps(Number(e.target.value))}
                  className="v5-range"
                />
              </div>
              <div className="v5-slider-row">
                <div className="v5-slider-head">
                  <span>Faculty / Time Preference</span>
                  <span className="v5-tile-title v5-tabular">{weightPreference}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={weightPreference}
                  onChange={(e) => setWeightPreference(Number(e.target.value))}
                  className="v5-range"
                />
              </div>
            </div>

            {error && (
              <div className="v5-banner error">
                <span>{error}</span>
              </div>
            )}

            <div className="v5-modal-foot">
              <button type="button" className="v5-btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="v5-btn-primary"
                disabled={generating}
                onClick={() => void handleGenerate()}
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Generating Plans…
                  </>
                ) : (
                  <>
                    <CrestCompassIcon size={16} />
                    Generate Clash-Free Plans
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="v5-stack-md">
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <button
                type="button"
                className="v5-btn-secondary"
                disabled={executingPlan !== null}
                onClick={() => setPlans(null)}
              >
                <ArrowLeft className="w-4 h-4" />
                Edit Preferences
              </button>
            </div>

            <div className="v5-plan-grid">
              {plans.map((plan) => {
                const isMilestone = plan.algorithm === 'milestone-first';
                const creditsMap = new Map<string, number>();
                for (const c of plan.courses ?? []) {
                  creditsMap.set(c.code, c.credits);
                }

                return (
                  <div key={plan.algorithm} className="v5-plan-card">
                    <div className="v5-plan-head">
                      <div>
                        <h3 className="v5-card-title">
                          {isMilestone ? 'Plan A: Milestone First' : 'Plan B: Minimize Gaps'}
                        </h3>
                        <p className="v5-subtle-text">
                          {isMilestone
                            ? 'Unlocks the deepest prerequisite chains first'
                            : 'Tightest back-to-back timetable with minimal wait'}
                        </p>
                      </div>
                      <span
                        className={`v5-status-pill v5-tabular ${isMilestone ? 'info' : 'ok'}`}
                      >
                        {plan.totalCredits} Cr
                      </span>
                    </div>

                    <div className="v5-plan-metrics">
                      <div className="v5-metric-mini">
                        <div className="v5-kpi-num v5-tabular">{plan.totalCredits}</div>
                        <div className="v5-subtle-text">Credits</div>
                      </div>
                      <div className="v5-metric-mini">
                        <div className="v5-kpi-num v5-tabular">
                          {plan.totalIdleGapMinutes} min
                        </div>
                        <div className="v5-subtle-text">Idle Gaps</div>
                      </div>
                      <div className="v5-metric-mini">
                        <div className="v5-kpi-num v5-tabular">
                          {plan.preferenceScore}%
                        </div>
                        <div className="v5-subtle-text">Match</div>
                      </div>
                    </div>

                    <div className="v5-plan-sections">
                      {(plan.sections ?? []).map((sec: any) => {
                        const meeting = sec.meetings?.[0];
                        const credits = resolveNsuCredits(
                          sec.courseCode,
                          creditsMap.get(sec.courseCode) ?? sec.credits ?? 3
                        );
                        return (
                          <div key={sec.id} className="v5-plan-sec-row">
                            <div style={{ minWidth: 0 }}>
                              <div className="v5-course-line">
                                <span className="v5-course-code v5-tabular">
                                  {sec.courseCode}
                                </span>
                                <span className="v5-sec-chip v5-tabular">
                                  Sec {sec.sectionNo}
                                </span>
                                <span className="v5-subtle-text v5-tabular">
                                  {credits.toFixed(1)} Cr
                                </span>
                              </div>
                              <div className="v5-subtle-text" style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                {meeting?.room ?? 'TBA'}
                                {meeting?.days?.length ? ` · ${meeting.days.join('/')}` : ''}
                              </div>
                            </div>
                            <span className="v5-subtle-text v5-tabular" style={{ whiteSpace: 'nowrap' }}>
                              {meeting
                                ? formatTimeRange(meeting.startMinutes, meeting.endMinutes)
                                : 'TBA'}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {Array.isArray(plan.coursesUnlocked) && plan.coursesUnlocked.length > 0 && (
                      <div>
                        <div
                          className="v5-subtle-text"
                          style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
                        >
                          <Target className="w-3.5 h-3.5" />
                          Courses Unlocked ({plan.coursesUnlocked.length})
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {plan.coursesUnlocked.map((code: string) => (
                            <span key={code} className="v5-state-chip passed v5-tabular">
                              {code}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      className="v5-btn-primary"
                      style={{ marginTop: 'auto', justifyContent: 'center' }}
                      disabled={executingPlan !== null}
                      onClick={() => void handleExecute(plan)}
                    >
                      {executingPlan === plan.algorithm ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Executing…
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4" strokeWidth={2.3} />
                          Auto-Execute Advising
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   5. FULL-SECTION SEAT REQUEST MODAL (ITN APPROVAL)
   ========================================================================== */

interface V5SeatRequestModalProps {
  target: CourseSection | null;
  reason: string;
  onReasonChange: (value: string) => void;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: () => void;
}

export function V5SeatRequestModal({
  target,
  reason,
  onReasonChange,
  submitting,
  error,
  onClose,
  onSubmit,
}: V5SeatRequestModalProps) {
  useEscapeToClose(Boolean(target), onClose, submitting);

  return (
    <AnimatePresence>
      {target && (
        <motion.div
          className="v5-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => !submitting && onClose()}
        >
          <motion.div
            className="v5-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Request seat for full section"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, y: 4, transition: { duration: 0.15 } }}
            transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon coral">
              <Send className="w-[18px] h-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="v5-card-title v5-tabular">
                Request Seat · {target.courseCode} Sec {target.sectionNumber}
              </h2>
              <p className="v5-subtle-text v5-tabular">
                {target.enrolled}/{target.capacity} Full · Room max {target.maxRoomCapacity ?? 55}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="v5-icon-flat"
            disabled={submitting}
            aria-label="Close seat request modal"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="v5-info-callout">
          Routed exclusively to <strong>Intisar Tahmid Naheen [ITN]</strong>{' '}
          (intisar.naheen@northsouth.edu). On approval, section capacity expands by 1 seat within the room limit and you are auto-enrolled immediately.
        </div>

        <label className="v5-field" style={{ marginTop: 14 }}>
          <span className="v5-field-lbl">Reason for seat request</span>
          <textarea
            rows={3}
            minLength={2}
            maxLength={500}
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="Explain why you need this full section (graduation, track requirement, timetable)…"
            className="v5-input crest-native"
          />
          <span className="v5-subtle-text v5-tabular" style={{ textAlign: 'right' }}>
            {reason.trim().length}/500
          </span>
        </label>

        <div style={{ marginTop: 12 }}>
          <div className="v5-subtle-text" style={{ marginBottom: 6 }}>
            Quick reason templates
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {QUICK_SEAT_REASONS.map((template) => (
              <button
                key={template}
                type="button"
                className="v5-quick-chip"
                onClick={() => onReasonChange(template)}
              >
                {template}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="v5-banner error" style={{ marginTop: 12 }}>
            <span>{error}</span>
          </div>
        )}

        <div className="v5-modal-foot">
          <button
            type="button"
            className="v5-btn-ghost"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="v5-btn-primary"
            disabled={submitting || reason.trim().length < 2}
            onClick={onSubmit}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Submitting…
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                Submit to ITN
              </>
            )}
          </button>
        </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   6. EDIT STUDENT ID & PROFILE MODAL (WITH LIVE NSU PROGRAM DETECTION)
   ========================================================================== */

interface V5EditProfileModalProps {
  open: boolean;
  initialId: string;
  initialName: string;
  saving: boolean;
  error: string | null;
  programs: NsuProgramRegistry | null;
  onClose: () => void;
  onSave: (studentId: string, name: string) => void;
}

export function V5EditProfileModal({
  open,
  initialId,
  initialName,
  saving,
  error,
  programs,
  onClose,
  onSave,
}: V5EditProfileModalProps) {
  const [studentId, setStudentId] = useState(initialId);
  const [name, setName] = useState(initialName);

  useEscapeToClose(open, onClose, saving);

  useEffect(() => {
    if (open) {
      setStudentId(initialId);
      setName(initialName);
    }
  }, [open, initialId, initialName]);

  const detected = useMemo(
    () => detectProgramForStudentId(studentId, programs),
    [studentId, programs]
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={() => !saving && onClose()}
        >
          <motion.form
            className="v5-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Edit student profile"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.99, y: 4, transition: { duration: 0.15 } }}
            transition={{ duration: 0.26, ease: [0.2, 0, 0, 1] }}
            onSubmit={(e) => {
              e.preventDefault();
              onSave(studentId, name);
            }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon sky">
              <GraduationCap className="w-[18px] h-[18px]" strokeWidth={2} />
            </span>
            <div>
              <h2 className="v5-card-title">Edit Student Profile</h2>
              <p className="v5-subtle-text">
                Verify your 10-digit NSU ID to auto-detect degree credits.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="v5-icon-flat"
            disabled={saving}
            aria-label="Close edit profile modal"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="v5-stack-md">
          <label className="v5-field">
            <span className="v5-field-lbl">Full Name</span>
            <input
              type="text"
              className="v5-input crest-native"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your full name"
            />
          </label>

          <label className="v5-field">
            <span className="v5-field-lbl">10-Digit NSU Student ID</span>
            <input
              autoFocus
              type="text"
              inputMode="numeric"
              maxLength={10}
              className="v5-input v5-tabular crest-native"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="2412159042"
            />
          </label>

          {detected && (
            <div className="v5-detected-card">
              <img
                src="/images/nsu-logo.svg"
                alt=""
                aria-hidden="true"
                className="v5-nsu-seal"
                style={{ height: 22 }}
              />
              <div style={{ minWidth: 0 }}>
                <div className="v5-tile-title">
                  {detected.name} ({detected.code})
                </div>
                <div className="v5-subtle-text v5-tabular">
                  {detected.department} · {detected.requiredCredits} credits required
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="v5-banner error">
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="v5-modal-foot">
          <button type="button" className="v5-btn-ghost" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="v5-btn-primary" disabled={saving}>
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Saving…
              </>
            ) : (
              'Save Profile'
            )}
          </button>
        </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ==========================================================================
   7. AI ADVISING GUIDE SLIDE-OVER DRAWER
   ========================================================================== */

interface V5AiGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  token: string | undefined;
}

interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function V5AiGuideDrawer({ open, onClose, token }: V5AiGuideDrawerProps) {
  const [messages, setMessages] = useState<AiMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Hi! I'm your SmartAdvisor NSU guide. Ask me about courses, Auto-Advisor, credit rules, seat requests, or your RDS3 transcript.",
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEscapeToClose(open, onClose);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open, sending]);

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || sending) return;
    if (!token) {
      setError('Sign in to ask the SmartAdvisor guide.');
      return;
    }

    setError(null);
    setInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', content: question }]);
    setSending(true);
    try {
      const res = await api.askAssistant(token, question);
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: res.answer },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'SmartAdvisor AI is unavailable right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="v5-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
        >
          <motion.aside
            className="v5-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="SmartAdvisor AI Guide"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', duration: 0.42, bounce: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="v5-drawer-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="v5-drawer-icon sky">
              <CrestGuideIcon size={18} strokeWidth={1.85} />
            </span>
            <div>
              <h2 className="v5-card-title">SmartAdvisor AI Guide</h2>
              <p className="v5-subtle-text">Domain-locked NSU advising assistant</p>
            </div>
          </div>
          <button
            type="button"
            className="v5-icon-flat"
            aria-label="Close AI Guide"
            onClick={onClose}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div ref={scrollRef} className="v5-drawer-body">
          <div className="v5-stack-sm">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`v5-chat-bubble ${msg.role === 'user' ? 'user' : 'bot'}`}
              >
                {msg.content}
              </div>
            ))}
            {sending && (
              <div className="v5-chat-bubble bot" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking advising rules…
              </div>
            )}
          </div>
        </div>

        <div className="v5-drawer-foot">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {STUDENT_AI_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                className="v5-quick-chip"
                disabled={sending}
                onClick={() => void ask(prompt)}
              >
                {prompt}
              </button>
            ))}
          </div>

          {error && (
            <div className="v5-banner error" style={{ marginBottom: 8 }}>
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(input);
            }}
            style={{ display: 'flex', gap: 8 }}
          >
            <input
              type="text"
              className="v5-input crest-native"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about courses, credits, seats…"
              aria-label="Ask SmartAdvisor AI"
            />
            <button
              type="submit"
              className="v5-btn-primary"
              disabled={sending || !input.trim()}
              aria-label="Send question"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
