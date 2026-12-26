'use client';

import React from 'react';
import { Building2, Clock, Layers, Loader2, Users } from 'lucide-react';
import { formatNsuSchedule } from '@/lib/schedule-display';
import type { CourseSection } from '@/types';
import { deduplicateCourseSubtitle } from '@/components/portal/animated/utils/portalTone';
import {
  PortalAnimatedNumber,
  PortalMotionCard,
  PortalSegmentedMeter,
  PortalStatusPill,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';

const QUICK_STEPS = [1, 2, 5, 10] as const;
const DEFAULT_ROOM_MAX = 55;

export function roomMaxOfSection(section: CourseSection): number {
  return section.maxRoomCapacity ?? DEFAULT_ROOM_MAX;
}

export interface FacultySectionCapacityCardProps {
  section: CourseSection;
  target: number;
  busy: boolean;
  isChairCard?: boolean;
  index?: number;
  onTargetChange: (section: CourseSection, value: number) => void;
  onBumpTarget: (section: CourseSection, step: number) => void;
  onApply: (section: CourseSection) => void;
}

export function FacultySectionCapacityCard({
  section,
  target,
  busy,
  isChairCard = false,
  index = 0,
  onTargetChange,
  onBumpTarget,
  onApply,
}: FacultySectionCapacityCardProps) {
  const available = Math.max(0, section.capacity - section.enrolled);
  const ratio = section.enrolled / Math.max(1, section.capacity);
  const percentage = Math.round(ratio * 100);
  const isFull = available <= 0;
  const roomMax = roomMaxOfSection(section);
  const delta = target - section.capacity;
  const targetInvalid =
    !Number.isInteger(target) || target < section.enrolled || target > roomMax;
  const meterTone = isFull ? 'bad' : percentage >= 80 ? 'warn' : 'accent';
  const inputId = `${isChairCard ? 'chair-' : ''}target-${section.id}`;
  const subtitle = deduplicateCourseSubtitle(section.courseCode, section.courseTitle);

  return (
    <PortalMotionCard
      as="article"
      className="portal-card"
      delay={Math.min(index, 6) * 0.03}
      hoverLift
      style={{
        padding: '18px',
        gap: 14,
        borderColor: isChairCard ? 'var(--p-accent-border)' : 'var(--c-border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className="crest-mono"
              style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--c-text)' }}
            >
              {section.courseCode}
            </span>
            <span className="portal-badge info crest-mono">Sec {section.sectionNumber}</span>
          </div>
          {subtitle && (
            <p
              style={{
                margin: '4px 0 0',
                fontSize: '0.875rem',
                color: 'var(--c-text-2)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={subtitle}
            >
              {subtitle}
            </p>
          )}
        </div>

        <PortalStatusPill
          statusKey={`${section.id}-avail-${available}`}
          tone={isFull ? 'bad' : available <= 5 ? 'warn' : 'ok'}
          className="crest-tabular"
          label={isFull ? 'Sold Out' : `${available} Available`}
        />
      </div>

      {/* Instructor & Schedule (single room location shown below next to Room Max) */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          fontSize: '0.8125rem',
          color: 'var(--c-text-2)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: 'var(--c-text)',
            fontWeight: 600,
          }}
        >
          <Users className="w-4 h-4 shrink-0" style={{ color: 'var(--p-accent-tx)' }} />
          <span
            style={{
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {section.faculty}
          </span>
        </div>

        <span
          className="crest-mono"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          {formatNsuSchedule(section.days, section.timeSlot)}
        </span>
      </div>

      {/* Seat Utilization Slender Segmented Meter */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: '0.8125rem',
          }}
        >
          <span style={{ color: 'var(--c-text-2)', fontWeight: 600 }}>Seat utilization</span>
          <span className="crest-mono" style={{ color: 'var(--c-text)', fontWeight: 700 }}>
            <PortalAnimatedNumber value={section.enrolled} /> /{' '}
            <PortalAnimatedNumber value={section.capacity} /> ({percentage}%)
          </span>
        </div>

        <PortalSegmentedMeter ratio={ratio} tickCount={36} tone={meterTone} />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span
            className="crest-mono"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.8125rem',
              color: 'var(--c-text-2)',
            }}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            {section.room || 'TBA'}
          </span>
          <span className="portal-badge accent crest-mono">Room Max: {roomMax}</span>
        </div>
      </div>

      {/* Interactive Capacity Stepper Deck */}
      <div
        style={{
          borderRadius: 18,
          background: 'var(--c-pocket)',
          border: '1px solid var(--c-border)',
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.8125rem',
              fontWeight: 700,
              color: 'var(--c-text)',
            }}
          >
            <Layers className="w-4 h-4" style={{ color: 'var(--p-accent-tx)' }} />
            Capacity Stepper
          </span>
          <PortalStatusPill
            statusKey={`${section.id}-delta-${delta}`}
            tone={delta > 0 ? 'ok' : delta < 0 ? 'warn' : 'info'}
            className="crest-mono"
            label={delta === 0 ? 'Unchanged' : `${delta > 0 ? '+' : ''}${delta} seats`}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label
            htmlFor={inputId}
            style={{
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: 'var(--c-text-2)',
              whiteSpace: 'nowrap',
            }}
          >
            Target
          </label>
          <input
            id={inputId}
            type="number"
            min={section.enrolled}
            max={roomMax}
            step={1}
            value={Number.isFinite(target) ? target : ''}
            onChange={(event) => {
              const value = event.target.value;
              onTargetChange(section, value === '' ? 0 : Number(value));
            }}
            className="crest-native crest-mono"
            style={{ width: 88, fontWeight: 700 }}
          />
          <span className="crest-mono" style={{ fontSize: '0.8125rem', color: 'var(--c-text-2)' }}>
            {section.enrolled} to {roomMax}
          </span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {QUICK_STEPS.map((step) => (
            <PortalTactileButton
              key={step}
              variant="chip"
              disabled={target >= roomMax}
              onClick={() => onBumpTarget(section, step)}
              className="crest-mono"
            >
              +{step}
            </PortalTactileButton>
          ))}
          <PortalTactileButton
            variant="chip"
            disabled={target === section.capacity}
            onClick={() => onTargetChange(section, section.capacity)}
          >
            Reset
          </PortalTactileButton>
        </div>

        {targetInvalid && (
          <p
            style={{
              margin: 0,
              fontSize: '0.8125rem',
              fontWeight: 600,
              color: 'var(--c-bad-tx)',
            }}
          >
            Target must be between {section.enrolled} (enrolled) and {roomMax} (room max).
          </p>
        )}

        <PortalTactileButton
          variant="accent"
          disabled={busy || targetInvalid || target === section.capacity}
          onClick={() => onApply(section)}
          style={{ width: '100%' }}
          iconKey={busy ? 'saving' : 'layers'}
          icon={busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
        >
          <span>{busy ? 'Saving…' : `Apply Target (${target} seats)`}</span>
        </PortalTactileButton>
      </div>
    </PortalMotionCard>
  );
}
