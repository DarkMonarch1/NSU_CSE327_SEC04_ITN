'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  ApiError,
  toCourseSection,
  type FacultyDepartmentSectionsResponse,
} from '@/lib/api';
import type { CourseSection } from '@/types';
import { roomMaxOfSection } from '../FacultySectionCapacityCard';

export interface FacultyCoursesBanner {
  type: 'success' | 'error' | 'warning';
  message: string;
}

interface UseFacultyCoursesDataParams {
  token: string | undefined;
  isChairman: boolean;
  seatRequestRevision: number;
  catalogRevision: number;
}

/**
 * Cohesive data hook isolating Faculty/Chair section loading, target capacity
 * draft synchronization, validation, and expansion API calls from UI markup.
 */
export function useFacultyCoursesData({
  token,
  isChairman,
  seatRequestRevision,
  catalogRevision,
}: UseFacultyCoursesDataParams) {
  const [facultySections, setFacultySections] = useState<CourseSection[]>([]);
  const [oversightSections, setOversightSections] = useState<CourseSection[]>([]);
  const [oversightDepartment, setOversightDepartment] =
    useState<FacultyDepartmentSectionsResponse['department'] | null>(null);
  const [targets, setTargets] = useState<Record<string, number>>({});
  const lastCapacityRef = useRef<Record<string, number>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [oversightLoading, setOversightLoading] = useState<boolean>(false);
  const [expandingId, setExpandingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<FacultyCoursesBanner | null>(null);

  const syncTargetsFromSections = useCallback((list: CourseSection[]) => {
    setTargets((prev) => {
      const next: Record<string, number> = { ...prev };
      for (const sec of list) {
        const previousCapacity = lastCapacityRef.current[sec.id];
        const currentTarget = prev[sec.id];
        if (currentTarget === undefined || currentTarget === previousCapacity) {
          next[sec.id] = sec.capacity;
        }
        lastCapacityRef.current[sec.id] = sec.capacity;
      }
      return next;
    });
  }, []);

  const loadAssignedSections = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.getFacultySections(token);
      const mapped = (res.sections ?? []).map((s) => toCourseSection(s));
      setFacultySections(mapped);
      syncTargetsFromSections(mapped);
    } catch (error) {
      setFacultySections([]);
      setBanner({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Assigned sections could not be loaded from the API.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, syncTargetsFromSections]);

  const loadOversightSections = useCallback(async () => {
    if (!isChairman || !token) return;
    setOversightLoading(true);
    try {
      const response = await api.getFacultyDepartmentSections(token);
      const mapped = (response.sections ?? []).map((section) => toCourseSection(section));
      setOversightSections(mapped);
      setOversightDepartment(response.department);
      syncTargetsFromSections(mapped);
    } catch (error) {
      setBanner({
        type: 'error',
        message:
          error instanceof ApiError
            ? error.message
            : 'Department capacity oversight could not be loaded.',
      });
    } finally {
      setOversightLoading(false);
    }
  }, [isChairman, token, syncTargetsFromSections]);

  useEffect(() => {
    void loadAssignedSections();
  }, [loadAssignedSections, seatRequestRevision, catalogRevision]);

  useEffect(() => {
    if (!isChairman || !token) return;
    void loadOversightSections();
  }, [isChairman, token, loadOversightSections, seatRequestRevision, catalogRevision]);

  const updateTarget = useCallback((section: CourseSection, value: number) => {
    setTargets((prev) => ({ ...prev, [section.id]: value }));
  }, []);

  const bumpTarget = useCallback((section: CourseSection, step: number) => {
    const max = roomMaxOfSection(section);
    setTargets((prev) => {
      const current = prev[section.id] ?? section.capacity;
      const next = Math.max(section.enrolled, Math.min(max, current + step));
      return { ...prev, [section.id]: next };
    });
  }, []);

  const expandSection = useCallback(
    async (section: CourseSection) => {
      if (!token || expandingId) return;
      const max = roomMaxOfSection(section);
      const target = targets[section.id] ?? section.capacity;

      if (!Number.isInteger(target)) {
        setBanner({ type: 'error', message: 'Target capacity must be a whole number.' });
        return;
      }
      if (target < section.enrolled) {
        setBanner({
          type: 'error',
          message: `Target capacity ${target} is below current enrollment (${section.enrolled}) for ${section.courseCode} Sec ${section.sectionNumber}.`,
        });
        return;
      }
      if (target > max) {
        setBanner({
          type: 'error',
          message: `Target capacity ${target} exceeds the room physical limit (${max}) for ${section.courseCode} Sec ${section.sectionNumber}.`,
        });
        return;
      }
      if (target === section.capacity) {
        setBanner({
          type: 'warning',
          message: `${section.courseCode} Sec ${section.sectionNumber} is already at ${section.capacity} seats.`,
        });
        return;
      }

      setExpandingId(section.id);
      setBanner(null);
      try {
        const { section: updated } = await api.expandSectionCapacity(token, section.id, {
          newCapacity: target,
        });
        const nextMax = updated.maxRoomCapacity ?? max;
        lastCapacityRef.current[section.id] = updated.capacity;
        const patchList = (list: CourseSection[]) =>
          list.map((item) =>
            item.id === section.id
              ? {
                  ...item,
                  capacity: updated.capacity,
                  enrolled: updated.enrolled,
                  maxRoomCapacity: nextMax,
                }
              : item
          );
        setFacultySections(patchList);
        setOversightSections(patchList);
        setTargets((prev) => ({ ...prev, [section.id]: updated.capacity }));
        setBanner({
          type: 'success',
          message: `${section.courseCode} Sec ${section.sectionNumber} capacity updated to ${updated.capacity} seats (Room Max: ${nextMax}).`,
        });
      } catch (error) {
        setBanner({
          type: 'error',
          message:
            error instanceof ApiError
              ? error.message
              : 'Capacity expansion could not be saved to the backend API.',
        });
      } finally {
        setExpandingId(null);
      }
    },
    [token, expandingId, targets]
  );

  return {
    facultySections,
    oversightSections,
    oversightDepartment,
    targets,
    loading,
    oversightLoading,
    expandingId,
    banner,
    dismissBanner: () => setBanner(null),
    updateTarget,
    bumpTarget,
    expandSection,
  };
}
