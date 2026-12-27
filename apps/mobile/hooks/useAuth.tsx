/**
 * Authentication context and hooks.
 *
 * Keeps the mobile session and student data in sync with the central API so
 * Web and Mobile always show the same profile, transcript, draft plan and
 * registrations:
 *  - sign-in / app start (`refreshSession`, `login`)
 *  - app resume (`AppState` -> active)
 *  - tab focus (`syncNow` called by the tabs layout)
 *  - live server events (`GET /api/events` SSE stream, with polling fallback)
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL, CURRENT_TERM } from '@/constants/api';
import { authApi, studentApi, ApiError, type AuthSession } from '@/lib/api';
import type { AcademicRecord } from '@/types/api';

interface AuthContextType {
  session: AuthSession | null;
  isLoading: boolean;
  isReady: boolean;
  login: (session: AuthSession) => void;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  /** Pull fresh profile + student data from the central API. */
  syncNow: () => Promise<void>;
  updateProfile: (
    studentId: string,
    name: string,
    targetSemestersLeft?: number
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/** Program fallback for NSU student IDs ending in 42 (CSE intake). */
function isCseStudentId(studentId: string | null | undefined): boolean {
  return Boolean(studentId && /^\d{10}$/.test(studentId) && studentId.endsWith('42'));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const sessionRef = useRef<AuthSession | null>(null);

  const setCurrentSession = useCallback((next: AuthSession | null) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  /**
   * Hydrates the student's completed courses, draft plan and Term 271
   * registrations into the shared React Query cache and merges the central
   * profile fields (name / program / ID) into the active session.
   */
  const hydrateStudentData = useCallback(
    async (baseSession: AuthSession): Promise<AuthSession> => {
      const studentId = baseSession.studentId;
      if (baseSession.role !== 'student' || !studentId) return baseSession;

      let merged: AuthSession = baseSession;
      const [completedResult, draftResult, enrollmentsResult] = await Promise.allSettled([
        studentApi.getCompletedCourses(),
        studentApi.getDraftPlan(),
        studentApi.getEnrollments(CURRENT_TERM),
      ]);

      if (completedResult.status === 'fulfilled') {
        const record: AcademicRecord = completedResult.value;
        queryClient.setQueryData(['completedCourses', studentId], record);
        merged = {
          ...merged,
          name: record.name ?? merged.name,
          programCode: record.programCode ?? merged.programCode,
          programName: record.programName ?? merged.programName,
          department: record.department ?? merged.department,
          requiredCredits: record.requiredCredits ?? merged.requiredCredits,
          batchCode: record.batchCode ?? merged.batchCode,
          batchLabel: record.batchLabel ?? merged.batchLabel,
          batchTerm: record.batchTerm ?? merged.batchTerm,
          academicSystem: record.academicSystem ?? merged.academicSystem,
          programYears: record.programYears ?? merged.programYears,
          semestersElapsed: record.semestersElapsed ?? merged.semestersElapsed,
          standardTotalSemesters:
            record.standardTotalSemesters ?? merged.standardTotalSemesters,
          defaultSemestersLeft: record.defaultSemestersLeft ?? merged.defaultSemestersLeft,
          remainingCredits: record.remainingCredits ?? merged.remainingCredits,
          targetSemestersLeft: record.targetSemestersLeft ?? merged.targetSemestersLeft,
          targetSemestersRemaining:
            record.targetSemestersRemaining ?? merged.targetSemestersRemaining,
        };
      }

      if (draftResult.status === 'fulfilled') {
        queryClient.setQueryData(['draftPlan', studentId], draftResult.value);
      }
      if (enrollmentsResult.status === 'fulfilled') {
        queryClient.setQueryData(['enrollments', studentId], enrollmentsResult.value);
      }

      if (isCseStudentId(merged.studentId)) {
        merged = {
          ...merged,
          programCode: 'CSE',
          programName: 'BS in Computer Science & Engineering (CSE)',
        };
      }

      if (merged !== baseSession) {
        try {
          await authApi.setStoredSession(merged);
        } catch {
          // Secure storage failures must not block the live session.
        }
      }
      return merged;
    },
    [queryClient]
  );

  const refreshSession = useCallback(async () => {
    try {
      const token = await authApi.getStoredToken();
      if (!token) {
        setCurrentSession(null);
        return;
      }
      // Verify the remembered token with GET /api/auth/me before routing.
      try {
        const verifiedSession = await authApi.getMe();
        const hydrated = await hydrateStudentData(verifiedSession);
        setCurrentSession(hydrated);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          // Only an explicitly invalid/expired session is discarded.
          await authApi.logout();
          setCurrentSession(null);
          return;
        }
        // Network/offline errors must not wipe a remembered token; fall back
        // to the cached profile so the app opens without forcing /login.
        const cached = await authApi.getStoredSession();
        setCurrentSession(cached);
        if (cached) {
          try {
            const hydrated = await hydrateStudentData(cached);
            setCurrentSession(hydrated);
          } catch {
            // Keep cached session when offline.
          }
        }
      }
    } catch (error) {
      console.warn('Session refresh failed:', error);
      setCurrentSession(null);
    } finally {
      setIsReady(true);
    }
  }, [hydrateStudentData, setCurrentSession]);

  const syncNow = useCallback(async () => {
    const current = sessionRef.current;
    if (!current?.token) return;

    try {
      const verified = await authApi.getMe();
      if (!sessionRef.current || sessionRef.current.token !== current.token) return;
      const hydrated = await hydrateStudentData(verified);
      if (!sessionRef.current || sessionRef.current.token !== current.token) return;
      setCurrentSession(hydrated);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await authApi.logout();
        queryClient.clear();
        setCurrentSession(null);
        return;
      }
      // Offline / transient failure: still refresh student data when possible.
      if (current.role === 'student' && current.studentId) {
        try {
          const hydrated = await hydrateStudentData(current);
          if (sessionRef.current?.token === current.token) {
            setCurrentSession(hydrated);
          }
        } catch {
          // Ignore; existing cached data remains visible.
        }
      }
    }
  }, [hydrateStudentData, queryClient, setCurrentSession]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  // Re-sync whenever the app returns from the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (nextState === 'active' && sessionRef.current?.token) {
        void syncNow();
      }
    });
    return () => subscription.remove();
  }, [syncNow]);

  // Live SSE updates (/api/events) + a 15s polling safety net for React Native
  // environments where incremental XMLHttpRequest streaming is unavailable.
  useEffect(() => {
    const token = session?.token;
    if (!token) return;

    let active = true;
    let xhr: XMLHttpRequest | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let buffer = '';

    const triggerSync = (keys: string[][]) => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!active) return;
        for (const key of keys) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
        void syncNow();
      }, 250);
    };

    const handleEventBlock = (block: string) => {
      const data = block
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (!data) return;
      try {
        const parsed = JSON.parse(data) as {
          type?: string;
          data?: { type?: string };
        };
        const event = parsed.data ?? parsed;
        const eventType = event?.type;
        const studentId = sessionRef.current?.studentId ?? '';
        const keys: string[][] = [];
        if (eventType === 'seat-update' || eventType === 'capacity-update') {
          keys.push(['sections']);
          keys.push(['enrollments', studentId], ['enrollments']);
        }
        if (eventType === 'draft_plan_updated') {
          keys.push(['draftPlan', studentId], ['draftPlan']);
        }
        if (
          eventType === 'seat_request_created' ||
          eventType === 'seat_request_resolved'
        ) {
          keys.push(
            ['studentSeatRequests'],
            ['seatRequests'],
            ['enrollments', studentId],
            ['enrollments']
          );
        }
        triggerSync(keys);
      } catch {
        // Ignore malformed SSE frames / heartbeats.
      }
    };

    const connectSse = () => {
      if (!active) return;
      try {
        let consumed = 0;
        buffer = '';
        xhr = new XMLHttpRequest();
        xhr.open('GET', `${API_BASE_URL}/api/events`);
        xhr.setRequestHeader('Accept', 'text/event-stream');
        xhr.onprogress = () => {
          if (!active || !xhr) return;
          const text = xhr.responseText ?? '';
          if (text.length <= consumed) return;
          buffer += text.slice(consumed);
          consumed = text.length;
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? '';
          for (const block of blocks) handleEventBlock(block);
        };
        xhr.onerror = () => {
          if (!active) return;
          xhr = null;
          reconnectTimer = setTimeout(connectSse, 10000);
        };
        xhr.onload = () => {
          if (!active) return;
          xhr = null;
          reconnectTimer = setTimeout(connectSse, 10000);
        };
        xhr.send();
      } catch {
        xhr = null;
        reconnectTimer = setTimeout(connectSse, 10000);
      }
    };

    connectSse();
    const pollTimer = setInterval(() => {
      if (active && sessionRef.current?.token) void syncNow();
    }, 15000);

    return () => {
      active = false;
      if (xhr) {
        try {
          xhr.abort();
        } catch {
          // Ignore abort errors.
        }
        xhr = null;
      }
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(pollTimer);
    };
  }, [session?.token, queryClient, syncNow]);

  const login = useCallback(
    (newSession: AuthSession) => {
      queryClient.clear();
      setCurrentSession(newSession);
      void syncNow();
    },
    [queryClient, setCurrentSession, syncNow]
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    queryClient.clear();
    setCurrentSession(null);
  }, [queryClient, setCurrentSession]);

  const updateProfile = useCallback(
    async (studentId: string, name: string, targetSemestersLeft?: number) => {
      setIsLoading(true);
      try {
        const updatedSession = await authApi.updateProfile(
          studentId,
          name,
          targetSemestersLeft
        );
        const hydrated = await hydrateStudentData(updatedSession);
        setCurrentSession(hydrated);
      } finally {
        setIsLoading(false);
      }
    },
    [hydrateStudentData, setCurrentSession]
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        isLoading,
        isReady,
        login,
        logout,
        refreshSession,
        syncNow,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
