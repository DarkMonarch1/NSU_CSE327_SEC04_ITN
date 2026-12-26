'use client';

import React, { useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Loader2, Save } from 'lucide-react';
import type { AdminStudentAdvisingWindow } from '@/lib/api';
import {
  PORTAL_EASE,
  PortalMotionCard,
  PortalStatusPill,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import { STUDENT_PAGE_SIZE, toLocalDateTime } from './adminHealthConfig';
import type { StudentWindowDraft } from './hooks/useAdminHealthData';

export interface AdminAdvisingWindowsSectionProps {
  searchQuery: string;
  windowDuration: string;
  onWindowDurationChange: (value: string) => void;
  windowSaving: boolean;
  windowNotice: string | null;
  onSaveWindowDuration: () => void;
  studentWindows: AdminStudentAdvisingWindow[];
  studentWindowDrafts: Record<string, StudentWindowDraft>;
  onUpdateStudentDraft: (email: string, draft: StudentWindowDraft) => void;
  studentWindowsLoading: boolean;
  studentWindowSavingEmail: string | null;
  studentWindowNotice: string | null;
  studentVisibleCount: number;
  onLoadMoreStudents: () => void;
  onSaveStudentWindow: (student: AdminStudentAdvisingWindow) => void;
}

export function AdminAdvisingWindowsSection({
  searchQuery,
  windowDuration,
  onWindowDurationChange,
  windowSaving,
  windowNotice,
  onSaveWindowDuration,
  studentWindows,
  studentWindowDrafts,
  onUpdateStudentDraft,
  studentWindowsLoading,
  studentWindowSavingEmail,
  studentWindowNotice,
  studentVisibleCount,
  onLoadMoreStudents,
  onSaveStudentWindow,
}: AdminAdvisingWindowsSectionProps) {
  const prefersReduced = useReducedMotion();
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredStudentWindows = useMemo(() => {
    if (!normalizedQuery) return studentWindows;
    return studentWindows.filter((s) =>
      [s.email, s.name ?? '', s.studentId ?? '', s.programCode ?? '', s.status]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    );
  }, [studentWindows, normalizedQuery]);

  const visibleStudentWindows = useMemo(
    () => filteredStudentWindows.slice(0, studentVisibleCount),
    [filteredStudentWindows, studentVisibleCount]
  );

  return (
    <div className="flex flex-col gap-4 min-w-0">
      {/* Global Default Advising Timer */}
      <PortalMotionCard delay={0.05}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="crest-card-title">Global Default Advising Timer</h2>
            <p className="crest-subtle">
              Default student advising window duration (1–1440 minutes).
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <input
              type="number"
              min={1}
              max={1440}
              value={windowDuration}
              onChange={(event) => onWindowDurationChange(event.target.value)}
              aria-label="Advising window duration in minutes"
              className="crest-native crest-mono w-28"
            />
            <span className="text-[13px]" style={{ color: 'var(--c-text-2)' }}>
              minutes
            </span>
            <PortalTactileButton
              variant="accent"
              disabled={windowSaving}
              onClick={onSaveWindowDuration}
              iconKey={windowSaving ? 'saving' : 'save'}
              icon={
                windowSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-4 h-4" aria-hidden="true" />
                )
              }
            >
              <span>{windowSaving ? 'Saving…' : 'Save / Reset'}</span>
            </PortalTactileButton>
          </div>
        </div>

        <AnimatePresence>
          {windowNotice && (
            <motion.div
              key="window-notice"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: PORTAL_EASE }}
              className="crest-banner info"
              role="status"
            >
              <span>{windowNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </PortalMotionCard>

      {/* Per-Student Advising Windows (Capped at 24 initial rows) */}
      <PortalMotionCard delay={0.08}>
        <div className="crest-card-head">
          <div>
            <h2 className="crest-card-title">Student Advising Windows &amp; Timers</h2>
            <p className="crest-subtle mt-0.5">
              Opening timestamp and duration (15–180 min). Blank start opens immediately.
            </p>
          </div>
          <span className="portal-badge info crest-tabular">
            Showing {visibleStudentWindows.length} of {filteredStudentWindows.length}
          </span>
        </div>

        <AnimatePresence>
          {studentWindowNotice && (
            <motion.div
              key="student-window-notice"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: PORTAL_EASE }}
              className="crest-banner info"
              role="status"
            >
              <span>{studentWindowNotice}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {studentWindowsLoading && studentWindows.length === 0 ? (
          <div className="portal-tile">
            <p className="crest-subtle">Loading student accounts…</p>
          </div>
        ) : filteredStudentWindows.length === 0 ? (
          <div className="portal-tile">
            <p className="crest-subtle">
              {normalizedQuery
                ? `No student advising windows match "${searchQuery}".`
                : studentWindowNotice ?? 'No student accounts found.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleStudentWindows.map((student, idx) => {
              const draft = studentWindowDrafts[student.email] ?? {
                startsAt: toLocalDateTime(student.advisingStartsAt),
                duration: String(student.advisingDurationMinutes),
              };
              const statusTone =
                student.status === 'Scheduled'
                  ? 'accent'
                  : student.status === 'Expired'
                    ? 'bad'
                    : 'ok';
              const isSaving = studentWindowSavingEmail === student.email;

              return (
                <motion.div
                  key={student.email}
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(idx, 8) * 0.02,
                    ease: PORTAL_EASE,
                  }}
                  className="portal-tile grid grid-cols-1 xl:grid-cols-[minmax(220px,1.2fr)_minmax(210px,1fr)_130px_auto] items-end gap-3"
                >
                  <div className="min-w-0">
                    <div
                      className="truncate text-[14px] font-semibold"
                      style={{ color: 'var(--c-text)' }}
                      title={student.email}
                    >
                      {student.email}
                    </div>
                    <div className="crest-subtle crest-tabular truncate mt-0.5">
                      {student.name ?? 'Name not set'} · ID{' '}
                      <span className="crest-mono">{student.studentId || 'not set'}</span>
                      {student.programCode ? ` · ${student.programCode}` : ''}
                    </div>
                  </div>

                  <label className="min-w-0 flex flex-col gap-1">
                    <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text-2)' }}>
                      Start Date &amp; Time
                    </span>
                    <input
                      type="datetime-local"
                      value={draft.startsAt}
                      onChange={(event) =>
                        onUpdateStudentDraft(student.email, {
                          ...draft,
                          startsAt: event.target.value,
                        })
                      }
                      aria-label={`${student.email} advising start date and time`}
                      className="crest-native crest-tabular w-full"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[13px] font-semibold" style={{ color: 'var(--c-text-2)' }}>
                      Duration (min)
                    </span>
                    <input
                      type="number"
                      min={15}
                      max={180}
                      step={1}
                      value={draft.duration}
                      onChange={(event) =>
                        onUpdateStudentDraft(student.email, {
                          ...draft,
                          duration: event.target.value,
                        })
                      }
                      aria-label={`${student.email} advising duration in minutes`}
                      className="crest-native crest-mono w-full"
                    />
                  </label>

                  <div className="flex items-center justify-between xl:justify-end gap-2.5 flex-wrap">
                    <PortalStatusPill
                      statusKey={`${student.email}-${student.status}`}
                      tone={statusTone}
                      label={student.status}
                    />
                    <PortalTactileButton
                      variant="accent"
                      disabled={isSaving}
                      onClick={() => onSaveStudentWindow(student)}
                      iconKey={isSaving ? 'saving' : 'save'}
                      icon={
                        isSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        )
                      }
                    >
                      <span>{isSaving ? 'Saving…' : 'Save & Reset Timer'}</span>
                    </PortalTactileButton>
                  </div>
                </motion.div>
              );
            })}

            {filteredStudentWindows.length > studentVisibleCount && (
              <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                <span className="crest-subtle crest-tabular">
                  Showing {visibleStudentWindows.length} of {filteredStudentWindows.length} student
                  windows
                </span>
                <PortalTactileButton variant="soft" onClick={onLoadMoreStudents}>
                  Load {STUDENT_PAGE_SIZE} more
                </PortalTactileButton>
              </div>
            )}
          </div>
        )}
      </PortalMotionCard>
    </div>
  );
}
