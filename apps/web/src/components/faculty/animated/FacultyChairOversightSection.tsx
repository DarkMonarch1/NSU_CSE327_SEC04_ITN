'use client';

import React from 'react';
import { motion } from 'motion/react';
import { Loader2 } from 'lucide-react';
import type { FacultyDepartmentSectionsResponse } from '@/lib/api';
import type { CourseSection } from '@/types';
import {
  PortalMotionCard,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import { PortalChairSealIcon } from '@/components/portal/animated/PortalCrestIcons';
import { FacultySectionCapacityCard } from './FacultySectionCapacityCard';

export interface FacultyChairOversightSectionProps {
  oversightDepartment: FacultyDepartmentSectionsResponse['department'] | null;
  oversightLoading: boolean;
  oversightSectionsCount: number;
  visibleOversightSections: CourseSection[];
  displayedOversightSections: CourseSection[];
  oversightVisibleCount: number;
  pageSize: number;
  oversightPrefix: string;
  onPrefixChange: (prefix: string) => void;
  targets: Record<string, number>;
  expandingId: string | null;
  onTargetChange: (section: CourseSection, value: number) => void;
  onBumpTarget: (section: CourseSection, step: number) => void;
  onApply: (section: CourseSection) => void;
  onLoadMore: () => void;
}

export function FacultyChairOversightSection({
  oversightDepartment,
  oversightLoading,
  oversightSectionsCount,
  visibleOversightSections,
  displayedOversightSections,
  oversightVisibleCount,
  pageSize,
  oversightPrefix,
  onPrefixChange,
  targets,
  expandingId,
  onTargetChange,
  onBumpTarget,
  onApply,
  onLoadMore,
}: FacultyChairOversightSectionProps) {
  const prefixes = ['All', ...(oversightDepartment?.coursePrefixes ?? [])];

  return (
    <PortalMotionCard
      className="portal-card chair-frame"
      delay={0.08}
      aria-labelledby="chairman-oversight-heading"
    >
      <div className="crest-card-head">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <PortalChairSealIcon size={19} />
            <h2 id="chairman-oversight-heading" className="crest-card-title">
              Department Oversight: {oversightDepartment?.name ?? 'Department'} Sections
            </h2>
          </div>
          <p className="crest-subtle">
            {oversightDepartment?.school ?? 'Department sections'} · Expand capacity within
            classroom limits.
          </p>
        </div>

        <span className="portal-badge accent crest-tabular">
          Showing {displayedOversightSections.length} of {visibleOversightSections.length}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div
          className="crest-seg-tabs"
          role="tablist"
          aria-label="Filter by department prefix"
        >
          {prefixes.map((prefix) => {
            const active = oversightPrefix === prefix;
            return (
              <button
                key={prefix}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onPrefixChange(prefix)}
                className={`crest-seg-tab compact ${active ? 'active' : ''}`}
              >
                {active && (
                  <motion.span
                    layoutId="chair-oversight-prefix-pill"
                    className="crest-seg-pill"
                    transition={{ type: 'spring', duration: 0.34, bounce: 0 }}
                  />
                )}
                <span className="crest-seg-lbl">{prefix}</span>
              </button>
            );
          })}
        </div>
      </div>

      {oversightLoading && oversightSectionsCount === 0 ? (
        <div
          className="portal-card pocket"
          style={{
            padding: 28,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            gap: 10,
          }}
        >
          <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--p-accent-tx)' }} />
          <span className="crest-subtle" style={{ fontSize: '0.875rem' }}>
            Loading department sections…
          </span>
        </div>
      ) : visibleOversightSections.length === 0 ? (
        <div className="portal-card pocket" style={{ padding: 28, alignItems: 'center' }}>
          <p className="crest-subtle" style={{ fontSize: '0.875rem' }}>
            No department sections match this search.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
          {displayedOversightSections.map((sec, idx) => (
            <FacultySectionCapacityCard
              key={sec.id}
              section={sec}
              index={idx}
              target={targets[sec.id] ?? sec.capacity}
              busy={expandingId === sec.id}
              isChairCard
              onTargetChange={onTargetChange}
              onBumpTarget={onBumpTarget}
              onApply={onApply}
            />
          ))}
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          paddingTop: 4,
        }}
      >
        <span className="crest-subtle crest-tabular" style={{ fontSize: '0.8125rem' }}>
          Showing {displayedOversightSections.length} of {visibleOversightSections.length}{' '}
          {oversightDepartment?.code ?? 'department'} sections
          {visibleOversightSections.length !== oversightSectionsCount
            ? ` (${oversightSectionsCount} total)`
            : ''}
        </span>

        {oversightVisibleCount < visibleOversightSections.length && (
          <PortalTactileButton variant="soft" onClick={onLoadMore}>
            Load {Math.min(pageSize, visibleOversightSections.length - oversightVisibleCount)} more
          </PortalTactileButton>
        )}
      </div>
    </PortalMotionCard>
  );
}
