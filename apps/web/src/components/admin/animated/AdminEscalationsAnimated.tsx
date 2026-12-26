'use client';

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Flame, Layers, Plus } from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { PortalAnimatedShell } from '@/components/portal/animated/PortalAnimatedShell';
import {
  PORTAL_EASE,
  PortalAnimatedNumber,
  PortalMotionCard,
  PortalSegmentedMeter,
  PortalStatusPill,
  PortalSurgeSpectrum,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import { PortalEscalationIcon } from '@/components/portal/animated/PortalCrestIcons';
import {
  AdminEmergencySectionModal,
  type EmergencySectionPayload,
} from './AdminEmergencySectionModal';

interface AdminEscalationsWorkspaceProps {
  searchQuery: string;
}

function AdminEscalationsWorkspace({ searchQuery }: AdminEscalationsWorkspaceProps) {
  const prefersReduced = useReducedMotion();
  const {
    escalations,
    addSeatsToAllSections,
    allocateEmergencySection,
    pushToast,
  } = useSmartAdvisor();

  const [selectedEscalationId, setSelectedEscalationId] = useState<string>('#ESC-9481');
  const [emergencyModalCourse, setEmergencyModalCourse] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredEscalations = useMemo(() => {
    if (!normalizedQuery) return escalations;
    return escalations.filter((item) =>
      [item.id, item.courseCode, item.courseTitle, item.severity, item.status]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [escalations, normalizedQuery]);

  const selectedEscalation = useMemo(() => {
    if (filteredEscalations.length === 0) {
      return escalations.find((e) => e.id === selectedEscalationId) ?? escalations[0] ?? null;
    }
    return (
      filteredEscalations.find((e) => e.id === selectedEscalationId) ?? filteredEscalations[0]
    );
  }, [filteredEscalations, escalations, selectedEscalationId]);

  const openIncidents = useMemo(
    () => escalations.filter((item) => item.status === 'Open'),
    [escalations]
  );
  const hasOpenSev1 =
    openIncidents.some((item) => item.severity === 'SEV-1') || openIncidents.length > 0;

  const handleEmergencySubmit = (courseCode: string, payload: EmergencySectionPayload) => {
    allocateEmergencySection(courseCode, payload);
    setEmergencyModalCourse(null);
    pushToast(
      `Provisioned emergency section for ${courseCode} (${payload.room}, +${payload.capacity} seats).`,
      'success'
    );
  };

  const selectedIsResolved =
    selectedEscalation?.status === 'Resolved' ||
    selectedEscalation?.status === 'Mitigated';

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Focused Severity Banner — single-home navigation (no redundant Back to Telemetry button) */}
      <AnimatePresence mode="wait" initial={false}>
        {hasOpenSev1 ? (
          <motion.section
            key="sev1-open"
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: PORTAL_EASE }}
            className="portal-sev1-banner"
            role="region"
            aria-label="SEV-1 active incident alert"
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(255, 255, 255, 0.16)' }}
              >
                <Flame className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="portal-badge gold crest-mono">SEV-1 Active Incident</span>
                  <span className="text-[13px] font-semibold crest-tabular">
                    {openIncidents.length} open shortage{openIncidents.length === 1 ? '' : 's'}
                  </span>
                </div>
                <h1 className="text-[20px] sm:text-[22px] font-semibold leading-tight tracking-tight">
                  Shortage Escalation Registry
                </h1>
              </div>
            </div>
          </motion.section>
        ) : (
          <motion.section
            key="sev1-mitigated"
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: PORTAL_EASE }}
            className="portal-chair-banner"
            role="region"
            aria-label="Shortage escalation status"
          >
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--c-card)',
                  border: '1px solid var(--p-accent-border)',
                  color: 'var(--p-accent-tx)',
                }}
              >
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-1">
                <span className="portal-badge accent">All Escalations Mitigated</span>
                <h1
                  className="text-[20px] sm:text-[22px] font-semibold leading-tight tracking-tight"
                  style={{ color: 'var(--c-text)' }}
                >
                  Shortage Escalation Registry
                </h1>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Split Registry (5 cols) & Interactive Inspector (7 cols) */}
      <div className="portal-split">
        {/* Left Column: Shortage Incident Cards */}
        <PortalMotionCard delay={0.05} aria-label="Live shortage incidents">
          <div className="crest-card-head">
            <div>
              <h2 className="crest-card-title flex items-center gap-2">
                <PortalEscalationIcon size={18} />
                <span>Live Shortage Incidents</span>
              </h2>
              <p className="crest-subtle mt-0.5">Ranked by waitlist deficit</p>
            </div>
            <PortalStatusPill
              statusKey={`open-${openIncidents.length}`}
              tone={openIncidents.length > 0 ? 'bad' : 'accent'}
              className="crest-mono"
              label={`${openIncidents.length} Open`}
            />
          </div>

          {filteredEscalations.length === 0 ? (
            <div className="portal-tile">
              <p className="crest-subtle">
                No escalation incidents match &ldquo;{searchQuery}&rdquo;.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredEscalations.map((item) => {
                const isSelected = item.id === selectedEscalation?.id;
                const isResolved = item.status === 'Resolved' || item.status === 'Mitigated';
                const statusBadgeTone =
                  item.status === 'Resolved'
                    ? 'accent'
                    : item.status === 'Mitigated'
                      ? 'ok'
                      : 'bad';

                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                    onClick={() => setSelectedEscalationId(item.id)}
                    className="portal-tile text-left w-full cursor-pointer relative"
                    style={{
                      paddingLeft: 18,
                      borderColor: isSelected ? 'var(--p-accent-border)' : 'var(--c-border)',
                      background: isSelected ? 'var(--p-accent-soft)' : 'var(--c-card)',
                      transition: 'background-color 150ms ease-out, border-color 150ms ease-out',
                    }}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId="escalation-active-bar"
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
                        }}
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 w-full">
                      <span
                        className="crest-mono text-[13px] font-bold"
                        style={{ color: 'var(--c-text-2)' }}
                      >
                        {item.id}
                      </span>
                      <PortalStatusPill
                        statusKey={`${item.id}-${item.status}`}
                        tone={statusBadgeTone}
                        label={`${item.status} · ${item.severity}`}
                      />
                    </div>

                    <div className="mt-1">
                      <div
                        className="crest-mono text-[16px] font-bold"
                        style={{ color: 'var(--c-text)' }}
                      >
                        {item.courseCode}
                      </div>
                      <div className="crest-subtle truncate">{item.courseTitle}</div>
                    </div>

                    <div
                      className="grid grid-cols-3 gap-2 w-full pt-2 mt-1 border-t"
                      style={{ borderColor: 'var(--c-border)' }}
                    >
                      <div
                        className="rounded-xl px-2.5 py-2 text-center"
                        style={{ background: 'var(--c-pocket)' }}
                      >
                        <div className="text-[13px]" style={{ color: 'var(--c-text-2)' }}>
                          Capacity
                        </div>
                        <div
                          className="crest-mono text-[14px] font-bold"
                          style={{ color: 'var(--c-text)' }}
                        >
                          <PortalAnimatedNumber value={item.totalCapacity} />
                        </div>
                      </div>
                      <div
                        className="rounded-xl px-2.5 py-2 text-center"
                        style={{ background: 'var(--c-pocket)' }}
                      >
                        <div className="text-[13px]" style={{ color: 'var(--c-text-2)' }}>
                          Waitlist
                        </div>
                        <div
                          className="crest-mono text-[14px] font-bold"
                          style={{ color: isResolved ? 'var(--p-accent-tx)' : 'var(--c-warn-tx)' }}
                        >
                          +<PortalAnimatedNumber value={item.waitlisted} />
                        </div>
                      </div>
                      <div
                        className="rounded-xl px-2.5 py-2 text-center"
                        style={{
                          background: item.deficit > 0 ? 'var(--c-bad-bg)' : 'var(--c-ok-bg)',
                        }}
                      >
                        <div
                          className="text-[13px]"
                          style={{ color: item.deficit > 0 ? 'var(--c-bad-tx)' : 'var(--c-ok-tx)' }}
                        >
                          Deficit
                        </div>
                        <div
                          className="crest-mono text-[14px] font-bold"
                          style={{ color: item.deficit > 0 ? 'var(--c-bad-tx)' : 'var(--c-ok-tx)' }}
                        >
                          -<PortalAnimatedNumber value={item.deficit} />
                        </div>
                      </div>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          )}
        </PortalMotionCard>

        {/* Right Column: Interactive Escalation Inspector */}
        {selectedEscalation && (
          <PortalMotionCard delay={0.1} aria-label="Escalation incident details">
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedEscalation.id}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: PORTAL_EASE }}
                className="flex flex-col gap-5"
              >
                <div
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b"
                  style={{ borderColor: 'var(--c-border)' }}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="portal-badge crest-mono">
                        {selectedEscalation.courseCode}
                      </span>
                      <PortalStatusPill
                        statusKey={`${selectedEscalation.id}-${selectedEscalation.status}`}
                        tone={selectedIsResolved ? 'accent' : 'bad'}
                        label={`${selectedEscalation.status} · ${selectedEscalation.severity}`}
                      />
                    </div>
                    <h2 className="portal-hero-title">{selectedEscalation.courseTitle}</h2>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <div className="crest-subtle">Unmet Demand</div>
                    <div
                      className="text-[24px] font-bold crest-mono"
                      style={{
                        color:
                          selectedEscalation.deficit > 0
                            ? 'var(--c-bad-tx)'
                            : 'var(--p-accent-tx)',
                      }}
                    >
                      -<PortalAnimatedNumber value={selectedEscalation.deficit} /> Seats
                    </div>
                  </div>
                </div>

                {/* Sculpted Demand Surge Spectrum (eliminates 5 duplicate summary cards) */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="crest-card-title">Demand Surge (Past 2 Hours)</h3>
                    <span className="portal-badge info crest-mono">30m intervals</span>
                  </div>

                  <PortalSurgeSpectrum
                    points={selectedEscalation.demandSurge ?? []}
                    tone={selectedIsResolved ? 'accent' : 'bad'}
                  />
                </div>

                {/* Queue Breakdown by Major (crisp slender vertical ticks) */}
                <div className="space-y-3">
                  <h3 className="crest-card-title">Queue Breakdown by Major</h3>

                  <div className="flex flex-col gap-2.5">
                    {(selectedEscalation.breakdown ?? []).map((item, idx) => (
                      <div key={item.major} className="portal-tile">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            className="text-[14px] font-semibold"
                            style={{ color: 'var(--c-text)' }}
                          >
                            {item.major}
                          </span>
                          <span
                            className="crest-mono text-[13px] font-bold"
                            style={{ color: 'var(--c-text-2)' }}
                          >
                            {item.count} students ({item.percentage}%)
                          </span>
                        </div>
                        <PortalSegmentedMeter
                          ratio={item.percentage / 100}
                          tickCount={40}
                          tone={idx === 0 ? 'accent' : 'gold'}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* Resolution Pathways */}
                <div
                  className="pt-4 border-t space-y-3"
                  style={{ borderColor: 'var(--c-border)' }}
                >
                  <h3 className="crest-card-title">Resolution Pathways</h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <motion.button
                      type="button"
                      whileHover={prefersReduced ? undefined : { y: -2 }}
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      transition={{ duration: 0.16, ease: PORTAL_EASE }}
                      onClick={() => {
                        addSeatsToAllSections(selectedEscalation.courseCode, 5);
                        pushToast(
                          `Added +5 seats across all sections of ${selectedEscalation.courseCode}.`,
                          'success'
                        );
                      }}
                      className="portal-tile text-left cursor-pointer"
                      style={{
                        background: 'var(--p-accent-soft)',
                        borderColor: 'var(--p-accent-border)',
                        color: 'var(--p-accent-tx)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Layers className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <div>
                            <div className="text-[14px] font-bold">+5 Seats to All Secs</div>
                            <div className="text-[13px]" style={{ color: 'var(--c-text-2)' }}>
                              Expands existing classrooms
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </div>
                    </motion.button>

                    <motion.button
                      type="button"
                      whileHover={prefersReduced ? undefined : { y: -2 }}
                      whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                      transition={{ duration: 0.16, ease: PORTAL_EASE }}
                      onClick={() => setEmergencyModalCourse(selectedEscalation.courseCode)}
                      className="portal-tile text-left cursor-pointer"
                      style={{
                        background: 'var(--p-danger-solid)',
                        borderColor: 'transparent',
                        color: 'var(--p-danger-on)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <div>
                            <div className="text-[14px] font-bold">
                              Allocate Emergency Section
                            </div>
                            <div className="text-[13px] opacity-95">
                              Sec 05 · LIB 608 (+40 Seats)
                            </div>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </div>
                    </motion.button>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </PortalMotionCard>
        )}
      </div>

      <AdminEmergencySectionModal
        open={emergencyModalCourse !== null}
        courseCode={emergencyModalCourse ?? 'CSE 327'}
        onClose={() => setEmergencyModalCourse(null)}
        onSubmit={handleEmergencySubmit}
      />
    </div>
  );
}

export function AdminEscalationsAnimated() {
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <PortalAnimatedShell
      portalKind="admin"
      activeNav="escalations"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search incident ID, course code, or title…"
    >
      <AdminEscalationsWorkspace searchQuery={searchQuery} />
    </PortalAnimatedShell>
  );
}
