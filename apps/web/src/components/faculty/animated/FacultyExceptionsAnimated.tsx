'use client';

import React, { useMemo, useState } from 'react';
import { MotionConfig, motion, useReducedMotion } from 'motion/react';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import {
  getDepartmentTitleForRole,
  getPortalIdentityMeta,
} from '@/lib/dashboard-variant';
import { PortalAnimatedShell } from '@/components/portal/animated/PortalAnimatedShell';
import {
  PORTAL_EASE,
  PortalAnimatedNumber,
  PortalMotionCard,
  PortalSparkBars,
  PortalStatusPill,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  CrestShieldIcon,
  PortalChairSealIcon,
} from '@/components/portal/animated/PortalCrestIcons';
import { SeatRequestQueueAnimated } from './SeatRequestQueueAnimated';
import {
  FacultyExceptionInspector,
  statusBadgeToneForException,
  statusLabelForException,
} from './FacultyExceptionInspector';

const CATEGORY_FILTERS = ['All', 'Standing', 'Capacity', 'Prereqs'] as const;
type CategoryFilter = (typeof CATEGORY_FILTERS)[number];

interface WorkspaceProps {
  searchQuery: string;
  onResetSearch: () => void;
}

function FacultyExceptionsWorkspace({ searchQuery, onResetSearch }: WorkspaceProps) {
  const prefersReduced = useReducedMotion();
  const { session } = useAuth();
  const {
    exceptions,
    bypassRules,
    approveException,
    rejectException,
    flagException,
  } = useSmartAdvisor();

  const identity = useMemo(() => getPortalIdentityMeta(session), [session]);
  const departmentTitle = getDepartmentTitleForRole(session?.role);

  const [filterCategory, setFilterCategory] = useState<CategoryFilter>('All');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('CASE #EX-2025-0841');

  const pendingExceptions = useMemo(
    () => exceptions.filter((item) => item.status === 'pending'),
    [exceptions]
  );
  const approvedCount = useMemo(
    () => exceptions.filter((item) => item.status === 'approved').length,
    [exceptions]
  );
  const decidedCount = useMemo(
    () => exceptions.filter((item) => item.status !== 'pending').length,
    [exceptions]
  );
  const activeRulesCount = useMemo(
    () => bypassRules.filter((rule) => rule.enabled).length,
    [bypassRules]
  );

  const filteredList = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return exceptions.filter((item) => {
      if (filterCategory === 'Prereqs' && item.category !== 'Prereqs') return false;
      if (filterCategory === 'Capacity' && item.category !== 'Capacity') return false;
      if (filterCategory === 'Standing' && item.category !== 'Credit Standing') return false;
      if (!query) return true;
      return (
        item.id.toLowerCase().includes(query) ||
        item.studentName.toLowerCase().includes(query) ||
        item.studentId.toLowerCase().includes(query) ||
        item.courseCode.toLowerCase().includes(query) ||
        item.courseTitle.toLowerCase().includes(query) ||
        item.program.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query)
      );
    });
  }, [exceptions, filterCategory, searchQuery]);

  const selectedCase = useMemo(
    () =>
      filteredList.find((item) => item.id === selectedCaseId) ??
      filteredList[0] ??
      exceptions.find((item) => item.id === selectedCaseId) ??
      exceptions[0],
    [filteredList, exceptions, selectedCaseId]
  );

  const totalExceptions = Math.max(1, exceptions.length);
  const totalRules = Math.max(1, bypassRules.length);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-4">
        {/* Streamlined Chair Authority Strip — zero redundant CTA or duplicate KPI copy */}
        {identity.isChair && (
          <motion.section
            aria-label="Department Chair authority"
            className="portal-chair-banner"
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: PORTAL_EASE }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  background: 'var(--c-card)',
                  border: '1px solid var(--p-gold-hairline)',
                  color: 'var(--p-accent-tx)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <PortalChairSealIcon size={18} />
              </span>

              <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <h2
                  className="crest-card-title"
                  style={{ color: 'var(--p-accent-tx)', fontSize: '1rem' }}
                >
                  {identity.departmentCode
                    ? `${identity.departmentCode} Department Chair`
                    : 'Department Chair'}{' '}
                  Authority
                </h2>
                {departmentTitle && (
                  <span className="portal-badge gold">{departmentTitle}</span>
                )}
              </div>
            </div>
          </motion.section>
        )}

        {/* Compact ITN-only Full-Seat Request Queue */}
        <SeatRequestQueueAnimated showWhenEmpty />

        {/* 4 Animated KPI Bento Cards */}
        <section aria-label="Exceptions summary metrics" className="portal-kpi-grid">
          <PortalMotionCard as="div" className="portal-kpi-card" delay={0.03} hoverLift>
            <div className="portal-kpi-label">Pending Exceptions</div>
            <div className="portal-kpi-row">
              <div className="portal-kpi-value accent">
                <PortalAnimatedNumber value={pendingExceptions.length} />
              </div>
              <PortalSparkBars ratio={pendingExceptions.length / totalExceptions} tone="warn" />
            </div>
            <p className="crest-subtle">Awaiting sign-off</p>
          </PortalMotionCard>

          <PortalMotionCard as="div" className="portal-kpi-card" delay={0.06} hoverLift>
            <div className="portal-kpi-label">Approved Today</div>
            <div className="portal-kpi-row">
              <div className="portal-kpi-value">
                <PortalAnimatedNumber value={approvedCount} />
              </div>
              <PortalSparkBars ratio={approvedCount / totalExceptions} tone="gold" />
            </div>
            <p className="crest-subtle inline-flex items-center gap-1.5">
              <CrestShieldIcon size={14} />
              <span>Verified this session</span>
            </p>
          </PortalMotionCard>

          <PortalMotionCard as="div" className="portal-kpi-card" delay={0.09} hoverLift>
            <div className="portal-kpi-label">Standing Rules Active</div>
            <div className="portal-kpi-row">
              <div className="portal-kpi-value">
                <PortalAnimatedNumber value={activeRulesCount} />
              </div>
              <PortalSparkBars ratio={activeRulesCount / totalRules} tone="accent" />
            </div>
            <p className="crest-subtle crest-tabular">of {bypassRules.length} senate rules</p>
          </PortalMotionCard>

          <PortalMotionCard as="div" className="portal-kpi-card" delay={0.12} hoverLift>
            <div className="portal-kpi-label">Cases Decided</div>
            <div className="portal-kpi-row">
              <div className="portal-kpi-value">
                <PortalAnimatedNumber value={decidedCount} />
              </div>
              <PortalSparkBars ratio={decidedCount / totalExceptions} tone="navy" />
            </div>
            <p className="crest-subtle crest-tabular">of {exceptions.length} queued cases</p>
          </PortalMotionCard>
        </section>

        {/* Split Queue (5 cols) & Interactive Case Inspector (7 cols) */}
        <div className="portal-split">
          <PortalMotionCard delay={0.05} aria-label="Advising exception queue">
            <div className="crest-card-head">
              <div>
                <h2 className="crest-card-title">Advising Exception Queue</h2>
                <p className="crest-subtle" style={{ marginTop: 2 }}>
                  Select a case to inspect automated checks
                </p>
              </div>
              <span className="portal-badge crest-tabular">
                {filteredList.length} of {exceptions.length}
              </span>
            </div>

            {/* Animated Category Filter Pills — reuses shared .crest-seg-tabs primitive */}
            <div
              className="crest-seg-tabs"
              role="tablist"
              aria-label="Filter exceptions by category"
              style={{ width: '100%', overflowX: 'auto' }}
            >
              {CATEGORY_FILTERS.map((cat) => {
                const active = filterCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilterCategory(cat)}
                    className={`crest-seg-tab compact ${active ? 'active' : ''}`}
                    style={{ flex: '1 0 auto', justifyContent: 'center' }}
                  >
                    {active && (
                      <motion.span
                        layoutId="exceptions-filter-pill"
                        className="crest-seg-pill"
                        transition={{ type: 'spring', duration: 0.32, bounce: 0 }}
                      />
                    )}
                    <span className="crest-seg-lbl">{cat}</span>
                  </button>
                );
              })}
            </div>

            {/* Queue Cards */}
            <div
              className="flex flex-col gap-2.5 overflow-y-auto pr-0.5"
              style={{ maxHeight: 620 }}
            >
              {filteredList.length === 0 ? (
                <div
                  className="portal-tile"
                  style={{
                    background: 'var(--c-pocket)',
                    borderStyle: 'dashed',
                    alignItems: 'center',
                    textAlign: 'center',
                    padding: '24px 16px',
                    gap: 10,
                  }}
                >
                  <p className="crest-subtle" style={{ fontSize: '0.875rem' }}>
                    No exception cases match your current filter or search query.
                  </p>
                  <PortalTactileButton
                    variant="soft"
                    onClick={() => {
                      setFilterCategory('All');
                      onResetSearch();
                    }}
                  >
                    Reset Filters
                  </PortalTactileButton>
                </div>
              ) : (
                filteredList.map((item) => {
                  const isSelected = item.id === selectedCase?.id;
                  return (
                    <motion.button
                      key={item.id}
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                      onClick={() => setSelectedCaseId(item.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      style={{
                        position: 'relative',
                        textAlign: 'left',
                        width: '100%',
                        padding: '14px 15px 14px 18px',
                        borderRadius: 18,
                        border: isSelected
                          ? '1px solid var(--p-accent-border)'
                          : '1px solid var(--c-border)',
                        background: isSelected ? 'var(--p-accent-soft)' : 'var(--c-pocket)',
                        color: 'var(--c-text)',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        transition: 'background-color 140ms ease-out, border-color 140ms ease-out',
                      }}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="exceptions-active-case"
                          transition={{ type: 'spring', duration: 0.34, bounce: 0 }}
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            left: 6,
                            top: 12,
                            bottom: 12,
                            width: 4,
                            borderRadius: 9999,
                            background: 'var(--p-accent)',
                            pointerEvents: 'none',
                          }}
                        />
                      )}

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          className="crest-mono"
                          style={{
                            fontSize: '0.8125rem',
                            fontWeight: 700,
                            color: 'var(--c-text-2)',
                          }}
                        >
                          {item.id}
                        </span>
                        <PortalStatusPill
                          statusKey={`${item.id}-${item.status}`}
                          tone={statusBadgeToneForException(item.status)}
                          label={statusLabelForException(item.status)}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span
                          style={{
                            fontSize: '0.9375rem',
                            fontWeight: 600,
                            color: 'var(--c-text)',
                          }}
                        >
                          {item.studentName}
                        </span>
                        <span className="portal-badge accent crest-tabular">
                          CGPA {item.cgpa.toFixed(2)}
                        </span>
                      </div>

                      <div
                        className="crest-tabular"
                        style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)' }}
                      >
                        ID <span className="crest-mono">{item.studentId}</span> · {item.program}
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 flex-wrap pt-2"
                        style={{ borderTop: '1px solid var(--c-border)' }}
                      >
                        <span
                          className="crest-mono crest-tabular"
                          style={{
                            fontSize: '0.8125rem',
                            fontWeight: 700,
                            color: 'var(--p-accent-tx)',
                          }}
                        >
                          {item.courseCode} Sec {item.sectionNumber}
                        </span>
                        <span
                          className="crest-mono"
                          style={{ fontSize: '0.8125rem', color: 'var(--c-text-3)' }}
                        >
                          {item.submittedAt}
                        </span>
                      </div>
                    </motion.button>
                  );
                })
              )}
            </div>
          </PortalMotionCard>

          <FacultyExceptionInspector
            selectedCase={selectedCase}
            onFlag={flagException}
            onReject={rejectException}
            onApprove={approveException}
          />
        </div>
      </div>
    </MotionConfig>
  );
}

export function FacultyExceptionsAnimated() {
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <PortalAnimatedShell
      portalKind="faculty"
      activeNav="exceptions"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search student, ID, case, or course…"
    >
      <FacultyExceptionsWorkspace
        searchQuery={searchQuery}
        onResetSearch={() => setSearchQuery('')}
      />
    </PortalAnimatedShell>
  );
}
