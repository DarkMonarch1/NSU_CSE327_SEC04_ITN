'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  api,
  type AdminDatabaseTable,
  type AdminHealthResponse,
  type AdminStudentAdvisingWindow,
} from '@/lib/api';
import {
  ADMIN_TABLE_FIELDS,
  ADMIN_TABLE_ID,
  STUDENT_PAGE_SIZE,
  TABLE_PAGE_SIZE,
  toLocalDateTime,
} from '../adminHealthConfig';

export interface StudentWindowDraft {
  startsAt: string;
  duration: string;
}

interface UseAdminHealthDataParams {
  token: string | undefined;
  searchQuery: string;
  pushToast: (message: string, tone?: 'success' | 'warning' | 'error' | 'info') => void;
}

/**
 * Cohesive data hook separating Admin Health API persistence from declarative UI.
 */
export function useAdminHealthData({
  token,
  searchQuery,
  pushToast,
}: UseAdminHealthDataParams) {
  const [adminHealth, setAdminHealth] = useState<AdminHealthResponse | null>(null);

  // Global advising window state
  const [windowDuration, setWindowDuration] = useState('30');
  const [windowSaving, setWindowSaving] = useState(false);
  const [windowNotice, setWindowNotice] = useState<string | null>(null);

  // Per-student advising windows state
  const [studentWindows, setStudentWindows] = useState<AdminStudentAdvisingWindow[]>([]);
  const [studentWindowDrafts, setStudentWindowDrafts] = useState<
    Record<string, StudentWindowDraft>
  >({});
  const [studentWindowsLoading, setStudentWindowsLoading] = useState(false);
  const [studentWindowSavingEmail, setStudentWindowSavingEmail] = useState<string | null>(null);
  const [studentWindowNotice, setStudentWindowNotice] = useState<string | null>(null);
  const [studentVisibleCount, setStudentVisibleCount] = useState(STUDENT_PAGE_SIZE);

  // Database quick-edit state
  const [selectedTable, setSelectedTable] = useState<AdminDatabaseTable>('courses');
  const [tableRows, setTableRows] = useState<Record<string, unknown>[]>([]);
  const [tableDrafts, setTableDrafts] = useState<Record<string, Record<string, string>>>({});
  const [tableVisibleCount, setTableVisibleCount] = useState(TABLE_PAGE_SIZE);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableSavingId, setTableSavingId] = useState<string | null>(null);
  const [tableNotice, setTableNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .getAdminHealth(token)
      .then((res) => {
        if (!cancelled) setAdminHealth(res);
      })
      .catch(() => {
        // Fallback to catalogInfo from store
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    const loadStudentWindows = () => {
      setStudentWindowsLoading(true);
      api
        .getAdminStudentAdvisingWindows(token)
        .then(({ students }) => {
          if (!active) return;
          setStudentWindows(students);
          setStudentWindowDrafts((previous) => {
            const next = { ...previous };
            for (const student of students) {
              if (!next[student.email]) {
                next[student.email] = {
                  startsAt: toLocalDateTime(student.advisingStartsAt),
                  duration: String(student.advisingDurationMinutes),
                };
              }
            }
            return next;
          });
        })
        .catch((error) => {
          if (active) {
            setStudentWindowNotice(
              error instanceof Error ? error.message : 'Could not load student advising windows.'
            );
          }
        })
        .finally(() => {
          if (active) setStudentWindowsLoading(false);
        });
    };
    loadStudentWindows();
    const refresh = window.setInterval(loadStudentWindows, 30_000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    api
      .getAdminAdvisingWindow(token)
      .then((settings) => {
        if (active) setWindowDuration(String(settings.durationMinutes));
      })
      .catch((error) => {
        if (active) {
          setWindowNotice(
            error instanceof Error ? error.message : 'Could not load advising window.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setTableVisibleCount(TABLE_PAGE_SIZE);
    setTableLoading(true);
    setTableNotice(null);
    api
      .getAdminTable(token, selectedTable)
      .then(({ rows }) => {
        if (!active) return;
        setTableRows(rows);
        setTableDrafts(
          Object.fromEntries(
            rows.map((row) => [
              String(row[ADMIN_TABLE_ID[selectedTable]]),
              Object.fromEntries(
                ADMIN_TABLE_FIELDS[selectedTable].map((field) => [
                  field,
                  Array.isArray(row[field])
                    ? row[field].join(', ')
                    : String(row[field] ?? ''),
                ])
              ),
            ])
          )
        );
      })
      .catch((error) => {
        if (active) {
          setTableNotice(
            error instanceof Error ? error.message : 'Could not load database table.'
          );
        }
      })
      .finally(() => {
        if (active) setTableLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, selectedTable]);

  useEffect(() => {
    setStudentVisibleCount(STUDENT_PAGE_SIZE);
    setTableVisibleCount(TABLE_PAGE_SIZE);
  }, [searchQuery]);

  const saveWindowDuration = useCallback(async () => {
    if (!token) return;
    const duration = Number(windowDuration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) {
      setWindowNotice('Enter a whole number from 1 to 1440 minutes.');
      return;
    }
    setWindowSaving(true);
    setWindowNotice(null);
    try {
      const saved = await api.updateAdminAdvisingWindow(token, duration);
      setWindowDuration(String(saved.durationMinutes));
      const msg = `Advising window updated to ${saved.durationMinutes} minutes.`;
      setWindowNotice(msg);
      pushToast(msg, 'success');
    } catch (error) {
      setWindowNotice(
        error instanceof Error ? error.message : 'Could not update advising window.'
      );
    } finally {
      setWindowSaving(false);
    }
  }, [token, windowDuration, pushToast]);

  const saveStudentWindow = useCallback(
    async (student: AdminStudentAdvisingWindow) => {
      if (!token) return;
      const draft = studentWindowDrafts[student.email];
      const duration = Number(draft?.duration);
      if (!Number.isInteger(duration) || duration < 15 || duration > 180) {
        setStudentWindowNotice(
          'Student timer duration must be a whole number from 15 to 180 minutes.'
        );
        return;
      }
      const startsAt = draft?.startsAt ? new Date(draft.startsAt) : null;
      if (startsAt && Number.isNaN(startsAt.getTime())) {
        setStudentWindowNotice('Enter a valid advising start date and time.');
        return;
      }
      setStudentWindowSavingEmail(student.email);
      setStudentWindowNotice(null);
      try {
        const updated = await api.updateAdminStudentAdvisingWindow(token, student.email, {
          advisingStartsAt: startsAt?.toISOString() ?? null,
          advisingDurationMinutes: duration,
          resetNow: true,
        });
        setStudentWindows((previous) =>
          previous.map((entry) =>
            entry.email === student.email ? { ...entry, ...updated } : entry
          )
        );
        setStudentWindowDrafts((previous) => ({
          ...previous,
          [student.email]: {
            startsAt: toLocalDateTime(updated.advisingStartsAt),
            duration: String(updated.advisingDurationMinutes),
          },
        }));
        const msg = `Saved and reset the advising timer for ${student.email}.`;
        setStudentWindowNotice(msg);
        pushToast(msg, 'success');
      } catch (error) {
        setStudentWindowNotice(
          error instanceof Error ? error.message : `Could not update ${student.email}.`
        );
      } finally {
        setStudentWindowSavingEmail(null);
      }
    },
    [token, studentWindowDrafts, pushToast]
  );

  const selectDatabaseTable = useCallback((nextTable: AdminDatabaseTable) => {
    setTableRows([]);
    setTableDrafts({});
    setTableLoading(true);
    setSelectedTable(nextTable);
  }, []);

  const updateStudentDraft = useCallback(
    (email: string, nextDraft: StudentWindowDraft) => {
      setStudentWindowDrafts((previous) => ({ ...previous, [email]: nextDraft }));
    },
    []
  );

  const updateTableFieldDraft = useCallback(
    (id: string, field: string, value: string) => {
      setTableDrafts((previous) => ({
        ...previous,
        [id]: { ...previous[id], [field]: value },
      }));
    },
    []
  );

  const saveTableRow = useCallback(
    async (row: Record<string, unknown>) => {
      if (!token) return;
      const id = String(row[ADMIN_TABLE_ID[selectedTable]]);
      const draft = tableDrafts[id] ?? {};
      const changes: Record<string, unknown> = {};
      for (const field of ADMIN_TABLE_FIELDS[selectedTable]) {
        const value = draft[field] ?? '';
        if (field === 'credits' || field === 'capacity' || field === 'waitlisted') {
          changes[field] = Number(value);
        } else if (field === 'minCreditsRequired' || field === 'customMaxCredits') {
          changes[field] = value.trim() ? Number(value) : null;
        } else if (field === 'prerequisiteCodes') {
          changes[field] = value
            .split(',')
            .map((code) => code.trim())
            .filter(Boolean);
        } else if (field === 'isArchived') {
          changes[field] = value === 'true';
        } else {
          changes[field] = value;
        }
      }

      setTableSavingId(id);
      setTableNotice(null);
      try {
        const { row: updated } = await api.patchAdminTableRecord(
          token,
          selectedTable,
          id,
          changes
        );
        setTableRows((previous) =>
          previous.map((entry) =>
            String(entry[ADMIN_TABLE_ID[selectedTable]]) === id ? updated : entry
          )
        );
        setTableNotice(`Saved ${id}.`);
        pushToast(`Saved ${selectedTable} record ${id}.`, 'success');
      } catch (error) {
        setTableNotice(error instanceof Error ? error.message : `Could not save ${id}.`);
      } finally {
        setTableSavingId(null);
      }
    },
    [token, selectedTable, tableDrafts, pushToast]
  );

  return {
    adminHealth,
    windowDuration,
    setWindowDuration,
    windowSaving,
    windowNotice,
    saveWindowDuration,
    studentWindows,
    studentWindowDrafts,
    updateStudentDraft,
    studentWindowsLoading,
    studentWindowSavingEmail,
    studentWindowNotice,
    studentVisibleCount,
    loadMoreStudents: () => setStudentVisibleCount((c) => c + STUDENT_PAGE_SIZE),
    saveStudentWindow,
    selectedTable,
    selectDatabaseTable,
    tableRows,
    tableDrafts,
    updateTableFieldDraft,
    tableVisibleCount,
    loadMoreTableRows: () => setTableVisibleCount((c) => c + TABLE_PAGE_SIZE),
    tableLoading,
    tableSavingId,
    tableNotice,
    saveTableRow,
  };
}
