'use client';

import React, { useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Check, X, XCircle } from 'lucide-react';
import type { ExceptionCase } from '@/types';
import { formatPercent } from '@/components/portal/animated/utils/portalTone';
import {
  PORTAL_EASE,
  PortalMotionCard,
  PortalRadialGauge,
  PortalSegmentedMeter,
  PortalStatusPill,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  CrestShieldIcon,
  PortalExceptionsIcon,
} from '@/components/portal/animated/PortalCrestIcons';

export function statusLabelForException(status: ExceptionCase['status']): string {
  switch (status) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'flagged':
      return 'Flagged';
    default:
      return 'Pending';
  }
}

export function statusBadgeToneForException(
  status: ExceptionCase['status']
): 'ok' | 'bad' | 'info' | 'warn' {
  switch (status) {
    case 'approved':
      return 'ok';
    case 'rejected':
      return 'bad';
    case 'flagged':
      return 'info';
    default:
      return 'warn';
  }
}

export interface FacultyExceptionInspectorProps {
  selectedCase: ExceptionCase | undefined;
  onFlag: (id: string) => void;
  onReject: (id: string) => void;
  onApprove: (id: string) => void;
}

export function FacultyExceptionInspector({
  selectedCase,
  onFlag,
  onReject,
  onApprove,
}: FacultyExceptionInspectorProps) {
  const prefersReduced = useReducedMotion();

  const passedChecksCount = useMemo(
    () => selectedCase?.auditChecks?.filter((c) => c.passed).length ?? 0,
    [selectedCase]
  );
  const totalChecksCount = selectedCase?.auditChecks?.length ?? 0;

  if (!selectedCase) {
    return (
      <PortalMotionCard delay={0.08} aria-label="Exception case inspector">
        <div className="portal-tile" style={{ padding: '28px 18px', textAlign: 'center' }}>
          <p className="crest-subtle" style={{ fontSize: '0.9375rem' }}>
            No exception case is currently available for inspection.
          </p>
        </div>
      </PortalMotionCard>
    );
  }

  const requiredCredits = selectedCase.requiredCredits ?? 130;
  const completionPctText = formatPercent(selectedCase.creditsCompleted, requiredCredits, 1);
  const clampedCompletionRatio = Math.max(
    0,
    Math.min(1, selectedCase.creditsCompleted / Math.max(1, requiredCredits))
  );

  return (
    <PortalMotionCard delay={0.08} aria-label="Exception case inspector">
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedCase.id}
          initial={prefersReduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
          transition={{ duration: 0.18, ease: PORTAL_EASE }}
          className="flex flex-col gap-5"
        >
          {/* Student Header + Animated CGPA Radial Gauge */}
          <div
            className="grid grid-cols-1 md:grid-cols-12 gap-4 pb-4 items-center"
            style={{ borderBottom: '1px solid var(--c-border)' }}
          >
            <div className="md:col-span-7 flex flex-col gap-2 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="portal-badge crest-mono">{selectedCase.id}</span>
                <span className="portal-badge info">{selectedCase.category}</span>
                <PortalStatusPill
                  statusKey={`${selectedCase.id}-${selectedCase.status}`}
                  tone={statusBadgeToneForException(selectedCase.status)}
                  label={statusLabelForException(selectedCase.status)}
                />
              </div>

              <h3 className="portal-hero-title" style={{ fontSize: '1.375rem', marginTop: 2 }}>
                {selectedCase.studentName}
              </h3>

              <div className="crest-tabular" style={{ fontSize: '0.875rem', color: 'var(--c-text-2)' }}>
                ID <span className="crest-mono">{selectedCase.studentId}</span> ·{' '}
                {selectedCase.program} · {selectedCase.standing}
              </div>

              <div
                style={{
                  marginTop: 4,
                  padding: '10px 12px',
                  borderRadius: 14,
                  background: 'var(--p-accent-soft)',
                  border: '1px solid var(--p-accent-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div className="min-w-0">
                  <div
                    style={{
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      color: 'var(--p-accent-tx)',
                    }}
                  >
                    Requested Course
                  </div>
                  <div
                    style={{
                      fontSize: '0.875rem',
                      color: 'var(--c-text)',
                      fontWeight: 500,
                    }}
                  >
                    {selectedCase.courseTitle}
                  </div>
                </div>
                <span
                  className="portal-badge accent crest-mono crest-tabular"
                  style={{ fontWeight: 700, fontSize: '0.875rem' }}
                >
                  {selectedCase.courseCode} Sec {selectedCase.sectionNumber}
                </span>
              </div>
            </div>

            <div className="md:col-span-5">
              <PortalRadialGauge
                value={selectedCase.cgpa}
                max={4.0}
                decimals={2}
                label="Cumulative GPA"
                badgeText={
                  selectedCase.cgpa >= 3.5 ? 'Honors Standing' : selectedCase.standing
                }
                badgeTone={selectedCase.cgpa >= 3.5 ? 'gold' : 'accent'}
                minLabel="0.00"
                maxLabel="4.00"
              />
            </div>
          </div>

          {/* Automated Rule Engine Verification */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span style={{ color: 'var(--p-accent-tx)', display: 'inline-flex' }}>
                  <PortalExceptionsIcon size={18} />
                </span>
                <h4 className="crest-card-title">Automated Rule Engine Verification</h4>
              </div>
              <span className="portal-badge crest-tabular">
                {passedChecksCount} of {totalChecksCount} checks passed
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {selectedCase.auditChecks?.map((check, idx) => (
                <motion.div
                  key={`${check.rule}-${idx}`}
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: idx * 0.03, ease: PORTAL_EASE }}
                  className={`portal-tile ${check.passed ? 'ok' : 'bad'}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      style={{
                        color: check.passed ? 'var(--c-ok-tx)' : 'var(--c-bad-tx)',
                        marginTop: 2,
                        flexShrink: 0,
                      }}
                    >
                      {check.passed ? (
                        <CrestShieldIcon size={17} />
                      ) : (
                        <XCircle className="w-[17px] h-[17px]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div
                        style={{
                          fontSize: '0.875rem',
                          fontWeight: 600,
                          color: check.passed ? 'var(--c-ok-tx)' : 'var(--c-bad-tx)',
                        }}
                      >
                        {check.rule}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8125rem',
                          color: 'var(--c-text)',
                          marginTop: 2,
                        }}
                      >
                        {check.description}
                      </div>
                      {check.notes && (
                        <div
                          style={{
                            fontSize: '0.8125rem',
                            color: 'var(--c-text-2)',
                            marginTop: 2,
                          }}
                        >
                          {check.notes}
                        </div>
                      )}
                    </div>
                  </div>

                  <span className={`portal-badge shrink-0 ${check.passed ? 'ok' : 'bad'}`}>
                    {check.passed ? 'Passed' : 'Failed'}
                  </span>
                </motion.div>
              ))}
            </div>
          </div>

          {/* Degree Completion Progress (slender vertical ticks) */}
          <div
            className="portal-tile"
            style={{ background: 'var(--c-pocket)', padding: '14px 16px', gap: 10 }}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--c-text)' }}>
                Degree Completion Progress
              </span>
              <span
                className="crest-mono crest-tabular"
                style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--c-text)' }}
              >
                {selectedCase.creditsCompleted} / {requiredCredits} Cr ({completionPctText}%)
              </span>
            </div>
            <PortalSegmentedMeter ratio={clampedCompletionRatio} tickCount={40} tone="accent" />
          </div>

          {/* Student Statement Quote */}
          <div
            className="portal-tile"
            style={{ background: 'var(--c-pocket)', padding: '14px 16px', gap: 6 }}
          >
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--c-text-2)' }}>
              Student Statement
            </div>
            <blockquote
              style={{
                margin: 0,
                fontSize: '0.875rem',
                lineHeight: 1.55,
                color: 'var(--c-text)',
                fontStyle: 'italic',
              }}
            >
              &ldquo;{selectedCase.statement}&rdquo;
            </blockquote>
          </div>

          {/* Persisted Decision Confirmation */}
          <AnimatePresence>
            {selectedCase.facultyDecisionBy && (
              <motion.div
                key={`decision-${selectedCase.status}`}
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: PORTAL_EASE }}
                className={`crest-banner ${
                  selectedCase.status === 'approved'
                    ? 'success'
                    : selectedCase.status === 'rejected'
                      ? 'error'
                      : 'info'
                }`}
                style={{ flexWrap: 'wrap' }}
              >
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    fontSize: '0.8125rem',
                  }}
                >
                  <strong style={{ fontWeight: 700 }}>
                    Decision persisted: {statusLabelForException(selectedCase.status)}
                  </strong>
                  <span>·</span>
                  <span>{selectedCase.facultyDecisionBy}</span>
                  {selectedCase.facultyDecisionAt && (
                    <>
                      <span>·</span>
                      <span className="crest-mono">{selectedCase.facultyDecisionAt}</span>
                    </>
                  )}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Tactile Decision Bar */}
          <div
            className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3"
            style={{ borderTop: '1px solid var(--c-border)' }}
          >
            <PortalTactileButton
              variant="soft"
              onClick={() => onFlag(selectedCase.id)}
              className="w-full sm:w-auto"
              iconKey={`flag-${selectedCase.status === 'flagged'}`}
              icon={
                <AlertTriangle
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--c-warn-tx)' }}
                />
              }
            >
              <span>
                {selectedCase.status === 'flagged'
                  ? 'Called for In-Person'
                  : 'Call for In-Person'}
              </span>
            </PortalTactileButton>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <PortalTactileButton
                variant="danger-outline"
                onClick={() => onReject(selectedCase.id)}
                className="w-full sm:w-auto"
                iconKey={`reject-${selectedCase.status === 'rejected'}`}
                icon={<X className="w-4 h-4 shrink-0" />}
              >
                <span>{selectedCase.status === 'rejected' ? 'Rejected' : 'Reject'}</span>
              </PortalTactileButton>

              <PortalTactileButton
                variant="accent"
                onClick={() => onApprove(selectedCase.id)}
                className="w-full sm:w-auto"
                iconKey={`approve-${selectedCase.status === 'approved'}`}
                icon={<Check className="w-4 h-4 shrink-0" />}
              >
                <span>
                  {selectedCase.status === 'approved'
                    ? 'Enrolled'
                    : 'Enroll / Approve Exception'}
                </span>
              </PortalTactileButton>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    </PortalMotionCard>
  );
}
