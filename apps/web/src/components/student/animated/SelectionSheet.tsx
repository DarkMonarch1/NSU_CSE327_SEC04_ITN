'use client';

import React, { useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Check, Loader2, X } from 'lucide-react';
import { formatBdt, resolveNsuCredits } from '@/lib/api';
import { formatNsuSchedule } from '@/lib/schedule-display';
import { CourseSection } from '@/types';
import { AnimatedNumber, SegmentedTickMeter } from './AnimatedWidgets';
import {
  CrestArrowUpRightIcon,
  CrestCompassIcon,
  CrestReceiptIcon,
  CrestScheduleIcon,
  CrestSelectionIcon,
} from './CrestIcons';

export interface SelectionSheetProps {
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
  onNavigateRadar?: () => void;
  onInspectSection?: (section: CourseSection) => void;
}

const CARD_FINISHES = ['champagne', 'ivory', 'navy'] as const;

export function SelectionSheet({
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
  onNavigateRadar,
  onInspectSection,
}: SelectionSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const clashingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of clashes) {
      ids.add(c.sectionA.id);
      ids.add(c.sectionB.id);
    }
    return ids;
  }, [clashes]);

  const creditRatio = Math.min(1, totalCredits / Math.max(1, maxCredits));
  const creditPct = Math.round(creditRatio * 100);
  const overCap = totalCredits > maxCredits;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="crest-sheet-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          onClick={onClose}
        >
          <motion.aside
            className="crest-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="My staged course selection"
            initial={{ x: '104%', opacity: 0.85 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '104%', opacity: 0.85, transition: { duration: 0.18, ease: [0.2, 0, 0, 1] } }}
            transition={{ type: 'spring', duration: 0.4, bounce: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="crest-sheet-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="crest-sheet-emblem">
                  <CrestSelectionIcon size={20} />
                </span>
                <div>
                  <h2 className="crest-sheet-title">My Selection</h2>
                  <p className="crest-subtle crest-tabular">
                    {stagedSections.length}{' '}
                    {stagedSections.length === 1 ? 'section' : 'sections'} staged · Spring 2027 (Term 271)
                  </p>
                </div>
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: 0.92 }}
                className="crest-circle-btn"
                aria-label="Close selection drawer"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            {/* Body */}
            <div className="crest-sheet-body">
              {/* Credit Load & Clash Telemetry Card */}
              <div className="crest-sheet-meter-card">
                <div className="crest-card-head" style={{ alignItems: 'center' }}>
                  <div>
                    <span className="crest-subtle">Semester Credit Load</span>
                    <div className="crest-sheet-credit-readout crest-tabular">
                      <AnimatedNumber value={totalCredits} decimals={1} />
                      <span className="crest-sheet-credit-cap"> / {maxCredits}.0 Cr</span>
                    </div>
                  </div>
                  <span
                    className={`crest-status-badge crest-tabular ${
                      clashes.length > 0 || overCap ? 'bad' : 'gold'
                    }`}
                  >
                    {clashes.length > 0
                      ? `${clashes.length} ${clashes.length === 1 ? 'clash' : 'clashes'}`
                      : overCap
                        ? 'Over cap'
                        : '0 timetable clashes'}
                  </span>
                </div>

                <SegmentedTickMeter ratio={creditRatio} tickCount={36} />

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span className="crest-subtle crest-tabular">{creditPct}% of credit cap used</span>
                  <span className="crest-subtle crest-tabular">
                    {Math.max(0, maxCredits - totalCredits).toFixed(1)} Cr available
                  </span>
                </div>
              </div>

              {/* Clash Warning Callout */}
              <AnimatePresence>
                {clashes.length > 0 && (
                  <motion.div
                    key="clash-alert"
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="crest-banner error"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Resolve timetable clashes before confirming
                    </div>
                    {clashes.map((c, idx) => (
                      <div key={idx} className="crest-tabular" style={{ fontSize: '0.8125rem' }}>
                        {c.sectionA.courseCode} Sec {c.sectionA.sectionNumber} overlaps{' '}
                        {c.sectionB.courseCode} Sec {c.sectionB.sectionNumber} ({c.day} · {c.time})
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Staged Course Stack */}
              {stagedSections.length === 0 ? (
                <div className="crest-sheet-empty">
                  <span className="crest-sheet-empty-icon">
                    <CrestCompassIcon size={24} />
                  </span>
                  <div>
                    <h3 className="crest-card-title" style={{ marginBottom: 4 }}>
                      Your draft plan is empty
                    </h3>
                    <p className="crest-subtle">
                      Stage sections from Course Radar or let Auto-Advisor generate a clash-free Term 271 schedule.
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    {onNavigateRadar && (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        className="crest-pill-dark"
                        onClick={() => {
                          onClose();
                          onNavigateRadar();
                        }}
                      >
                        Browse Course Radar
                        <CrestArrowUpRightIcon size={14} />
                      </motion.button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="crest-sheet-list">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {stagedSections.map((sec, idx) => {
                      const isClash = clashingIds.has(sec.id);
                      const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                      const finish = isClash ? 'clash' : CARD_FINISHES[idx % CARD_FINISHES.length];
                      const shortDept = sec.courseCode.split(' ')[0]?.slice(0, 3) || 'NSU';

                      return (
                        <motion.div
                          key={sec.id}
                          layout
                          initial={{ opacity: 0, y: 8, scale: 0.98 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, x: 24, scale: 0.96, transition: { duration: 0.16 } }}
                          transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
                          className={`crest-sheet-card ${finish}`}
                          role={onInspectSection ? 'button' : undefined}
                          tabIndex={onInspectSection ? 0 : undefined}
                          aria-label={
                            onInspectSection
                              ? `Inspect ${sec.courseCode} section ${sec.sectionNumber}`
                              : undefined
                          }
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
                          <span className="crest-sheet-card-mono">{shortDept}</span>

                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 7,
                                flexWrap: 'wrap',
                              }}
                            >
                              <span className="crest-pill-code crest-tabular">
                                {sec.courseCode}
                              </span>
                              <span className="crest-sheet-sec-chip crest-tabular">
                                Sec {sec.sectionNumber}
                              </span>
                              <span className="crest-sheet-cr-chip crest-tabular">
                                {credits.toFixed(1)} Cr
                              </span>
                              {isClash && (
                                <span className="crest-status-badge bad">Clash</span>
                              )}
                            </div>
                            <div className="crest-sheet-card-title">{sec.courseTitle}</div>
                            <div className="crest-sheet-card-meta crest-tabular">
                              {formatNsuSchedule(sec.days, sec.timeSlot)} · {sec.room || 'TBA'} ·{' '}
                              {sec.faculty}
                            </div>
                          </div>

                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            className="crest-sheet-remove"
                            aria-label={`Remove ${sec.courseCode} section ${sec.sectionNumber}`}
                            title="Remove from selection"
                            onClick={(e) => {
                              e.stopPropagation();
                              onUnstage(sec.id);
                            }}
                          >
                            <X className="w-4 h-4" />
                          </motion.button>
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="crest-sheet-foot">
              <div className="crest-sheet-payable-row">
                <div>
                  <div className="crest-subtle">Estimated Payable</div>
                  <div className="crest-sheet-payable-val crest-tabular">
                    {estimatedTuition > 0 ? formatBdt(estimatedTuition) : 'BDT 0'}
                  </div>
                  {estimatedTuition > 0 && (
                    <div className="crest-subtle crest-tabular">
                      {billableCredits.toFixed(1)} billable Cr ×{' '}
                      {ratePerCredit.toLocaleString('en-US')} + fees
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                  <button
                    type="button"
                    className="crest-text-link"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                    onClick={onOpenFeeSlip}
                  >
                    <CrestReceiptIcon size={14} />
                    View Fee Slip →
                  </button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    className="crest-pill-soft"
                    style={{ height: 32, padding: '0 12px', fontSize: '0.8125rem' }}
                    onClick={() => {
                      onClose();
                      onOpenAutoAdvisor();
                    }}
                  >
                    <CrestCompassIcon size={14} />
                    Auto-Advisor
                  </motion.button>
                </div>
              </div>

              <div className="crest-sheet-cta-grid">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  className="crest-pill-soft"
                  onClick={onNavigateSchedule}
                >
                  <CrestScheduleIcon size={16} />
                  Weekly Schedule
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={
                    confirming || stagedSections.length === 0 || clashes.length > 0
                      ? undefined
                      : { scale: 0.96 }
                  }
                  className="crest-pill-dark"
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
                </motion.button>
              </div>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
