'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  PencilLine,
  Trash2,
  XCircle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { api, ApiError, resolveNsuCredits } from '@/lib/api';
import { formatNsuSchedule } from '@/lib/schedule-display';
import { NsuSeal } from '@/components/brand/BrandLogo';
import { useAnimatedCrestShell } from './AnimatedCrestShell';
import {
  CrestArrowUpRightIcon,
  CrestClockIcon,
  CrestReceiptIcon,
  CrestShieldIcon,
} from './CrestIcons';

export function AdvisingClearanceView() {
  const { session } = useAuth();
  const { student, stagedSectionIds, unstageSection, pushToast } = useSmartAdvisor();
  const {
    inspectSection,
    openEditProfile,
    openFeeSlip,
    seatRequests,
    enrolledSections,
    loadingEnrollments,
    refreshEnrollments,
    maxCredits,
    advisingWindow,
    remainingSeconds,
    windowStatus,
    formattedTimer,
    navigateTo,
  } = useAnimatedCrestShell();

  const [droppingId, setDroppingId] = useState<string | null>(null);
  const [confirmDropId, setConfirmDropId] = useState<string | null>(null);
  const [dropError, setDropError] = useState<string | null>(null);

  const creditCapRule = useMemo(() => {
    if (session?.customMaxCredits !== null && session?.customMaxCredits !== undefined) {
      return {
        tier: 'Admin-set Cap',
        detail: `Custom limit of ${maxCredits} Cr configured by advising admin`,
      };
    }
    if (student.creditsCompleted >= 100) {
      return {
        tier: 'Senior 100+ Tier',
        detail: `100+ earned credits unlocks up to ${maxCredits} Cr per term`,
      };
    }
    if (student.cgpa >= 3.5) {
      return {
        tier: 'Merit >= 3.50 Tier',
        detail: `CGPA ${student.cgpa.toFixed(2)} qualifies for up to ${maxCredits} Cr per term`,
      };
    }
    return {
      tier: 'Standard 14 Cr Tier',
      detail: `Standard semester cap of ${maxCredits} Cr`,
    };
  }, [session?.customMaxCredits, maxCredits, student.creditsCompleted, student.cgpa]);

  const totalWindowSeconds = Math.max(60, (advisingWindow?.advisingDurationMinutes ?? 30) * 60);
  const timerProgressPct =
    windowStatus === 'Expired'
      ? 0
      : windowStatus === 'Scheduled'
        ? 100
        : Math.min(100, Math.max(0, Math.round((remainingSeconds / totalWindowSeconds) * 100)));

  const enrolledAcademicCredits = useMemo(
    () =>
      enrolledSections.reduce(
        (sum, sec) => sum + resolveNsuCredits(sec.courseCode, sec.credits),
        0
      ),
    [enrolledSections]
  );

  const handleDropSection = async (sectionId: string, label: string) => {
    if (!session?.token || droppingId) return;
    setDroppingId(sectionId);
    setDropError(null);
    try {
      await api.dropSection(session.token, sectionId);
      if (stagedSectionIds.includes(sectionId)) {
        unstageSection(sectionId);
      }
      setConfirmDropId(null);
      await refreshEnrollments();
      pushToast(`Dropped ${label} from Term 271.`, 'warning');
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Could not drop section. Please try again.';
      setDropError(msg);
      pushToast(msg, 'error');
    } finally {
      setDroppingId(null);
    }
  };

  return (
    <motion.section
      key="mode-clearance"
      className="crest-clearance-wrap"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
      aria-label="Advising clearance and enrollments"
    >
      {/* Top 3 Summary Cards: Clearance Identity | Credit Cap Rule | Advising Window */}
      <div className="crest-clearance-top">
        {/* 1. Clearance Verification & Student Identity */}
        <article className="crest-clearance-card">
          <div className="crest-card-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="crest-clearance-icon gold">
                <CrestShieldIcon size={18} />
              </span>
              <div>
                <h1 className="crest-card-title">Advising Clearance</h1>
                <p className="crest-subtle">{student.advisingClearedBy || 'Intisar Tahmid Naheen [ITN]'}</p>
              </div>
            </div>
            <span className="crest-status-badge gold">Cleared</span>
          </div>

          <div className="crest-clearance-kv">
            <div className="crest-clearance-row">
              <span className="crest-subtle">Program</span>
              <span
                className="crest-tabular"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 600,
                  fontSize: '0.875rem',
                }}
              >
                <NsuSeal size={17} tone="auto" />
                BS in {student.programCode || 'CSE'} · {student.creditsTotal} Cr
              </span>
            </div>

            <div className="crest-clearance-row">
              <span className="crest-subtle">NSU Student ID</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className="crest-tabular" style={{ fontWeight: 600, fontSize: '0.9375rem' }}>
                  {student.id}
                </span>
                <button
                  type="button"
                  className="crest-inline-btn"
                  onClick={openEditProfile}
                  aria-label="Edit ID"
                >
                  <PencilLine className="w-3.5 h-3.5" />
                  Edit ID
                </button>
              </span>
            </div>

            <div className="crest-clearance-row">
              <span className="crest-subtle">Cart Token</span>
              <span className="crest-token-chip crest-tabular">
                {student.cartToken || `NSU-${student.id}`}
              </span>
            </div>
          </div>
        </article>

        {/* 2. Credit Cap & Standing Rule */}
        <article className="crest-clearance-card">
          <div className="crest-card-head">
            <div>
              <h2 className="crest-card-title">Credit Cap &amp; Standing</h2>
              <p className="crest-subtle">{creditCapRule.tier}</p>
            </div>
            <span className="crest-status-badge gold crest-tabular">
              Max {maxCredits} Cr
            </span>
          </div>

          <div className="crest-clearance-cap-box">
            <div className="crest-big-num crest-tabular">{maxCredits}.0 Cr</div>
            <p className="crest-subtle" style={{ marginTop: 4 }}>
              {creditCapRule.detail}
            </p>
          </div>

          <div className="crest-clearance-pills">
            <span className="crest-token-chip">{student.standing}</span>
            <span className="crest-token-chip crest-tabular">
              CGPA {student.cgpa.toFixed(2)}
            </span>
            <span className="crest-token-chip crest-tabular">
              {Number(student.creditsCompleted.toFixed(1))} / {student.creditsTotal} Cr
            </span>
            {session?.batchCode && (
              <span className="crest-token-chip crest-tabular">
                Batch {session.batchCode}
              </span>
            )}
          </div>
        </article>

        {/* 3. Live Advising Window Countdown */}
        <article className="crest-clearance-card">
          <div className="crest-card-head">
            <div>
              <h2 className="crest-card-title">Advising Window</h2>
              <p className="crest-subtle">Spring 2027 · Term 271</p>
            </div>
            <span
              className={`crest-status-badge ${
                windowStatus === 'Expired'
                  ? 'bad'
                  : windowStatus === 'Scheduled'
                    ? 'warn'
                    : 'gold'
              }`}
            >
              {windowStatus}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div
              className={`crest-clearance-timer crest-tabular ${
                windowStatus === 'Expired' ? 'expired' : ''
              }`}
            >
              {formattedTimer}
            </div>
            <span
              className="crest-clearance-icon gold"
              style={
                windowStatus === 'Expired'
                  ? { background: 'var(--c-bad-bg)', color: 'var(--c-bad-tx)' }
                  : undefined
              }
            >
              <CrestClockIcon size={18} />
            </span>
          </div>

          <div>
            <div className="crest-cap-bar">
              <div
                className="crest-cap-fill"
                style={{
                  width: `${timerProgressPct}%`,
                  background: windowStatus === 'Expired' ? 'var(--c-bad-tx)' : 'var(--c-gold)',
                }}
              />
            </div>
            <p className="crest-subtle crest-tabular" style={{ marginTop: 6 }}>
              {advisingWindow?.advisingDurationMinutes ?? 30}-minute slot ·{' '}
              {windowStatus === 'Active'
                ? 'Registration open'
                : windowStatus === 'Scheduled'
                  ? 'Opens at scheduled time'
                  : 'Window closed'}
            </p>
          </div>
        </article>
      </div>

      {/* Bottom 2 Panels: Confirmed Enrollments | Seat Requests Status */}
      <div className="crest-clearance-bottom">
        {/* Confirmed Term 271 Enrollments */}
        <section className="crest-clearance-card">
          <div className="crest-card-head" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <h2 className="crest-card-title">Confirmed Term 271 Enrollments</h2>
              <p className="crest-subtle crest-tabular">
                {enrolledSections.length}{' '}
                {enrolledSections.length === 1 ? 'section' : 'sections'} ·{' '}
                {enrolledAcademicCredits.toFixed(1)} Cr enrolled
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                className="crest-pill-soft"
                onClick={() => openFeeSlip('receipt')}
              >
                <CrestReceiptIcon size={15} />
                Receipt
              </motion.button>
            </div>
          </div>

          {dropError && (
            <div className="crest-banner error" role="alert">
              <span>{dropError}</span>
            </div>
          )}

          {loadingEnrollments && enrolledSections.length === 0 ? (
            <div className="crest-deck-empty">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="crest-subtle">Loading confirmed Term 271 enrollments…</span>
            </div>
          ) : enrolledSections.length === 0 ? (
            <div className="crest-deck-empty">
              <p className="crest-subtle">
                No confirmed Term 271 enrollments yet. Stage sections and confirm advising to lock your seats.
              </p>
              <button
                type="button"
                className="crest-pill-soft"
                onClick={() => navigateTo('schedule')}
              >
                Open Weekly Schedule
              </button>
            </div>
          ) : (
            <div className="crest-clearance-list">
              {enrolledSections.map((sec) => {
                const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                const label = `${sec.courseCode} Sec ${sec.sectionNumber}`;
                const isConfirmingDrop = confirmDropId === sec.id;
                const isDropping = droppingId === sec.id;

                return (
                  <div
                    key={sec.id}
                    className="crest-clearance-item"
                    role="button"
                    tabIndex={0}
                    aria-label={`Inspect enrolled ${label}`}
                    onClick={() => inspectSection(sec)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        inspectSection(sec);
                      }
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                        <span className="crest-pill-code crest-tabular">{label}</span>
                        <span className="crest-state-chip passed crest-tabular">
                          {credits.toFixed(1)} Cr
                        </span>
                      </div>
                      <div className="crest-subtle" style={{ marginTop: 2 }}>
                        {sec.courseTitle}
                      </div>
                      <div className="crest-subtle crest-tabular" style={{ marginTop: 2 }}>
                        {formatNsuSchedule(sec.days, sec.timeSlot)} · {sec.room || 'TBA'} · {sec.faculty}
                      </div>
                    </div>

                    <div
                      style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isConfirmingDrop ? (
                        <>
                          <button
                            type="button"
                            className="crest-drop-confirm"
                            disabled={Boolean(droppingId)}
                            onClick={() => void handleDropSection(sec.id, label)}
                          >
                            {isDropping ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Dropping…
                              </>
                            ) : (
                              'Confirm Drop'
                            )}
                          </button>
                          <button
                            type="button"
                            className="crest-inline-btn"
                            disabled={Boolean(droppingId)}
                            onClick={() => setConfirmDropId(null)}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="crest-drop-btn"
                          disabled={Boolean(droppingId)}
                          aria-label={`Drop ${label}`}
                          onClick={() => setConfirmDropId(sec.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Drop
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Live Seat Requests Status */}
        <section className="crest-clearance-card">
          <div className="crest-card-head">
            <div>
              <h2 className="crest-card-title">Seat Requests Status</h2>
              <p className="crest-subtle crest-tabular">
                {seatRequests.length} {seatRequests.length === 1 ? 'request' : 'requests'} · Term 271
              </p>
            </div>
            <span className="crest-clearance-icon info">
              <CrestArrowUpRightIcon size={16} />
            </span>
          </div>

          {seatRequests.length === 0 ? (
            <div className="crest-deck-empty">
              <p className="crest-subtle">
                No seat override requests submitted. Request a full section from Course Radar or the Course Inspector.
              </p>
            </div>
          ) : (
            <div className="crest-clearance-list">
              {seatRequests.map((req) => (
                <div key={req.id} className="crest-clearance-item static">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span className="crest-pill-code crest-tabular">
                        {req.courseCode} · Sec {req.sectionNumber}
                      </span>
                      <span className="crest-subtle">{req.facultyName}</span>
                    </div>
                    <div className="crest-subtle" style={{ marginTop: 3 }}>
                      {req.reason}
                    </div>
                    <div className="crest-subtle crest-tabular" style={{ marginTop: 2 }}>
                      {new Date(req.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <span
                    className={`crest-status-badge ${
                      req.status === 'approved'
                        ? 'gold'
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
                        <CrestClockIcon size={14} />
                        Pending
                      </>
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </motion.section>
  );
}
