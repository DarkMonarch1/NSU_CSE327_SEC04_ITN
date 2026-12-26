'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import {
  getDepartmentTitleForRole,
  getPortalIdentityMeta,
} from '@/lib/dashboard-variant';
import { PortalAnimatedShell } from '@/components/portal/animated/PortalAnimatedShell';
import { mapAuditBadgeToTone } from '@/components/portal/animated/utils/portalTone';
import {
  PORTAL_EASE,
  PortalAnimatedNumber,
  PortalMotionCard,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  PortalAuditIcon,
  PortalChairSealIcon,
  PortalCoursesIcon,
} from '@/components/portal/animated/PortalCrestIcons';
import { useFacultyCoursesData } from './hooks/useFacultyCoursesData';
import { SeatRequestQueueAnimated } from './SeatRequestQueueAnimated';
import { FacultySectionCapacityCard } from './FacultySectionCapacityCard';
import { FacultyChairOversightSection } from './FacultyChairOversightSection';

const OVERSIGHT_PAGE_SIZE = 24;

const ROOM_LIMIT_CHIPS = [
  'Labs 38–40',
  'Standard 55',
  'Halls 90',
  'Auditoriums 120',
] as const;

export function FacultyCoursesAnimated() {
  const prefersReduced = useReducedMotion();
  const { auditLog, seatRequestRevision, catalogRevision } = useSmartAdvisor();
  const { session } = useAuth();
  const identity = useMemo(() => getPortalIdentityMeta(session), [session]);
  const isChairman = identity.isChair;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [oversightPrefix, setOversightPrefix] = useState<string>('All');
  const [oversightVisibleCount, setOversightVisibleCount] =
    useState<number>(OVERSIGHT_PAGE_SIZE);

  const data = useFacultyCoursesData({
    token: session?.token,
    isChairman,
    seatRequestRevision,
    catalogRevision,
  });

  useEffect(() => {
    setOversightVisibleCount(OVERSIGHT_PAGE_SIZE);
  }, [searchQuery, oversightPrefix]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredFacultySections = useMemo(() => {
    if (!normalizedQuery) return data.facultySections;
    return data.facultySections.filter((section) =>
      [
        section.courseCode,
        section.courseTitle,
        section.faculty,
        section.room,
        section.days,
        section.timeSlot,
        section.sectionNumber,
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [data.facultySections, normalizedQuery]);

  const visibleOversightSections = useMemo(() => {
    return data.oversightSections.filter((section) => {
      const prefix = section.courseCode.trim().toUpperCase().match(/^([A-Z]+)/)?.[1];
      const searchText = [
        section.courseCode,
        section.courseTitle,
        section.faculty,
        section.room,
        section.days,
        section.timeSlot,
        section.sectionNumber,
      ]
        .join(' ')
        .toLowerCase();
      return (
        searchText.includes(normalizedQuery) &&
        (oversightPrefix === 'All' || prefix === oversightPrefix)
      );
    });
  }, [data.oversightSections, normalizedQuery, oversightPrefix]);

  const displayedOversightSections = useMemo(
    () => visibleOversightSections.slice(0, oversightVisibleCount),
    [visibleOversightSections, oversightVisibleCount]
  );

  const departmentTitle =
    data.oversightDepartment?.name ??
    getDepartmentTitleForRole(session?.role) ??
    'Electrical & Computer Engineering';

  const totalSeatsAssigned = useMemo(
    () => data.facultySections.reduce((sum, sec) => sum + sec.capacity, 0),
    [data.facultySections]
  );
  const totalEnrolledAssigned = useMemo(
    () => data.facultySections.reduce((sum, sec) => sum + sec.enrolled, 0),
    [data.facultySections]
  );

  return (
    <PortalAnimatedShell
      portalKind="faculty"
      activeNav="courses"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search course code, title, faculty, or room…"
    >
      {/* Streamlined Hero & Room Limits Reference */}
      <PortalMotionCard className={`portal-card ${isChairman ? 'chair-frame' : ''}`} delay={0}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                className="portal-drawer-icon"
                style={{ width: 38, height: 38 }}
                aria-hidden="true"
              >
                {isChairman ? <PortalChairSealIcon size={18} /> : <PortalCoursesIcon size={18} />}
              </span>
              <h1 className="portal-hero-title">Course Capacity &amp; Roster</h1>
            </div>
            <p className="crest-subtle" style={{ fontSize: '0.875rem' }}>
              Department of {departmentTitle}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="portal-badge accent crest-tabular">
              <PortalAnimatedNumber value={data.facultySections.length} /> assigned
            </span>
            <span className="portal-badge gold crest-tabular">
              <PortalAnimatedNumber value={totalEnrolledAssigned} /> /{' '}
              <PortalAnimatedNumber value={totalSeatsAssigned} /> seats filled
            </span>
          </div>
        </div>

        <div
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
          aria-label="Room capacity limits"
        >
          <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--c-text-2)' }}>
            Room limits:
          </span>
          {ROOM_LIMIT_CHIPS.map((chip) => (
            <span key={chip} className="portal-badge info crest-mono">
              {chip}
            </span>
          ))}
        </div>
      </PortalMotionCard>

      <AnimatePresence>
        {data.banner && (
          <motion.div
            key={data.banner.message}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: PORTAL_EASE }}
            className={`crest-banner ${data.banner.type}`}
            role="status"
            aria-live="polite"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {data.banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span className="crest-tabular">{data.banner.message}</span>
            </div>
            <PortalTactileButton variant="chip" onClick={data.dismissBanner}>
              Dismiss
            </PortalTactileButton>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact ITN Seat Request Strip */}
      <SeatRequestQueueAnimated showWhenEmpty compact />

      {/* My Assigned Sections */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="crest-card-head">
          <div>
            <h2 className="crest-card-title">My Assigned Sections</h2>
            <p className="crest-subtle">Adjust seat targets within room limits</p>
          </div>
          <span className="portal-badge info crest-tabular">
            {data.loading && data.facultySections.length === 0
              ? 'Loading…'
              : `${filteredFacultySections.length} of ${data.facultySections.length} shown`}
          </span>
        </div>

        {data.loading && data.facultySections.length === 0 ? (
          <div
            className="portal-card"
            style={{
              padding: 32,
              alignItems: 'center',
              justifyContent: 'center',
              flexDirection: 'row',
              gap: 10,
            }}
          >
            <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--p-accent-tx)' }} />
            <span className="crest-subtle" style={{ fontSize: '0.875rem' }}>
              Loading assigned sections…
            </span>
          </div>
        ) : filteredFacultySections.length === 0 ? (
          <div className="portal-card pocket" style={{ padding: 28, alignItems: 'center' }}>
            <p className="crest-subtle" style={{ fontSize: '0.875rem' }}>
              {normalizedQuery
                ? 'No assigned sections match your current search filter.'
                : 'No sections are currently assigned to your faculty profile.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
            {filteredFacultySections.map((sec, idx) => (
              <FacultySectionCapacityCard
                key={sec.id}
                section={sec}
                index={idx}
                target={data.targets[sec.id] ?? sec.capacity}
                busy={data.expandingId === sec.id}
                onTargetChange={data.updateTarget}
                onBumpTarget={data.bumpTarget}
                onApply={(targetSec) => void data.expandSection(targetSec)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Department Chair Oversight */}
      {isChairman && (
        <FacultyChairOversightSection
          oversightDepartment={data.oversightDepartment}
          oversightLoading={data.oversightLoading}
          oversightSectionsCount={data.oversightSections.length}
          visibleOversightSections={visibleOversightSections}
          displayedOversightSections={displayedOversightSections}
          oversightVisibleCount={oversightVisibleCount}
          pageSize={OVERSIGHT_PAGE_SIZE}
          oversightPrefix={oversightPrefix}
          onPrefixChange={setOversightPrefix}
          targets={data.targets}
          expandingId={data.expandingId}
          onTargetChange={data.updateTarget}
          onBumpTarget={data.bumpTarget}
          onApply={(targetSec) => void data.expandSection(targetSec)}
          onLoadMore={() => setOversightVisibleCount((prev) => prev + OVERSIGHT_PAGE_SIZE)}
        />
      )}

      {/* Advising & Override Audit Ledger */}
      <PortalMotionCard delay={0.1}>
        <div className="crest-card-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PortalAuditIcon size={18} />
            <h2 className="crest-card-title">Advising &amp; Override Audit Ledger</h2>
          </div>
          <span className="portal-badge info crest-tabular">{auditLog.length} entries</span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            maxHeight: 320,
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {auditLog.map((log, idx) => {
            const tone = mapAuditBadgeToTone(log.badgeType);
            return (
              <motion.div
                key={log.id}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.2,
                  delay: Math.min(idx, 6) * 0.025,
                  ease: PORTAL_EASE,
                }}
                className="portal-tile"
                style={{ gap: 6 }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span className={`portal-badge ${tone}`}>{log.action}</span>
                    <span
                      style={{ fontSize: '0.8125rem', fontWeight: 600, color: 'var(--c-text-2)' }}
                    >
                      {log.actor}
                    </span>
                  </div>
                  <span
                    className="crest-mono"
                    style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)' }}
                  >
                    {log.timestamp}
                  </span>
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    color: 'var(--c-text)',
                    lineHeight: 1.45,
                  }}
                >
                  {log.details}
                </p>
              </motion.div>
            );
          })}
        </div>
      </PortalMotionCard>
    </PortalAnimatedShell>
  );
}
