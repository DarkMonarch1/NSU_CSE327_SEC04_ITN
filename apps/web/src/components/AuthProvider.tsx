'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { api, auth, AuthSession, ApiError, OtpRequestResult } from '@/lib/api';

const SESSION_STORAGE_KEY = 'smartadvisor_session';

export interface AuthContextValue {
  session: AuthSession | null;
  isLoading: boolean;
  isReady: boolean;
  error: string | null;
  isLoggedIn: boolean;
  requestOtp: (email: string) => Promise<OtpRequestResult>;
  verifyOtp: (
    email: string,
    requestId: string,
    code: string,
    rememberDevice?: boolean
  ) => Promise<AuthSession>;
  loginWithToken: (token: string) => Promise<AuthSession>;
  updateProfile: (
    studentId: string,
    name: string,
    targetSemestersRemaining?: number
  ) => Promise<AuthSession>;
  refreshSession: () => Promise<void>;
  logout: () => void;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate persisted session from localStorage and verify with /api/auth/me
  useEffect(() => {
    let cancelled = false;

    const hydrate = async () => {
      try {
        const stored = typeof window !== 'undefined' ? localStorage.getItem(SESSION_STORAGE_KEY) : null;
        if (!stored) {
          if (!cancelled) setIsReady(true);
          return;
        }

        const parsed = JSON.parse(stored) as AuthSession;
        if (!parsed?.token) {
          localStorage.removeItem(SESSION_STORAGE_KEY);
          if (!cancelled) setIsReady(true);
          return;
        }

        if (!cancelled) setSession(parsed);

        try {
          const verified = await auth.getMe(parsed.token);
          if (!cancelled && verified?.session) {
            setSession(verified.session);
            localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(verified.session));
          }
        } catch (err) {
          const apiErr = err as ApiError;
          if (!cancelled && apiErr?.status === 401) {
            setSession(null);
            localStorage.removeItem(SESSION_STORAGE_KEY);
          }
        }
      } catch {
        if (typeof window !== 'undefined') localStorage.removeItem(SESSION_STORAGE_KEY);
      } finally {
        if (!cancelled) setIsReady(true);
      }
    };

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, []);

  const persistSession = useCallback((next: AuthSession | null) => {
    setSession(next);
    if (typeof window !== 'undefined') {
      if (next) {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    }
  }, []);

  const requestOtp = useCallback(async (email: string): Promise<OtpRequestResult> => {
    setIsLoading(true);
    setError(null);
    try {
      return await auth.requestOtp(email);
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.code === 'validation_failed' || apiError.message) {
        setError(apiError.message);
      } else {
        setError('Failed to send OTP. Please try again.');
      }
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const verifyOtp = useCallback(
    async (
      email: string,
      requestId: string,
      code: string,
      rememberDevice = false
    ): Promise<AuthSession> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await auth.verifyOtp(email, requestId, code, rememberDevice);
        persistSession(result.session);
        return result.session;
      } catch (err) {
        const apiError = err as ApiError;
        if (apiError.code === 'validation_failed' || apiError.message) {
          setError(apiError.message);
        } else {
          setError('Invalid or expired OTP. Please try again.');
        }
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const updateProfile = useCallback(
    async (
      studentId: string,
      name: string,
      targetSemestersRemaining?: number
    ): Promise<AuthSession> => {
      if (!session?.token) {
        throw new Error('A signed-in student session is required to update the profile.');
      }
      setIsLoading(true);
      setError(null);
      try {
        const result = await api.updateProfile(session.token, {
          studentId,
          name,
          ...(targetSemestersRemaining !== undefined ? { targetSemestersRemaining } : {})
        });
        persistSession(result.session);
        return result.session;
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message || 'Could not save the student profile.');
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [session?.token, persistSession]
  );

  const loginWithToken = useCallback(
    async (token: string): Promise<AuthSession> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await auth.getMe(token);
        persistSession(result.session);
        return result.session;
      } catch (err) {
        const apiError = err as ApiError;
        setError(apiError.message || 'Could not authenticate account with the backend API.');
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const refreshSession = useCallback(async (): Promise<void> => {
    if (!session?.token) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await auth.getMe(session.token);
      persistSession(result.session);
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.status === 401) {
        persistSession(null);
      }
      setError('Session expired. Please sign in again.');
    } finally {
      setIsLoading(false);
    }
  }, [session, persistSession]);

  const logout = useCallback(() => {
    persistSession(null);
    setError(null);
  }, [persistSession]);

  const clearError = useCallback(() => setError(null), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        isLoading,
        isReady,
        error,
        isLoggedIn: Boolean(session),
        requestOtp,
        verifyOtp,
        loginWithToken,
        updateProfile,
        refreshSession,
        logout,
        clearError
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
