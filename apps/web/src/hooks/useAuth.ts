/**
 * Auth session management hook.
 *
 * Handles OTP flow (request -> verify -> getMe), persists session token to
 * localStorage, and provides login/logout helpers.
 */

import { useState, useEffect, useCallback } from 'react';
import { auth, AuthSession, ApiError } from '@/lib/api';

export interface AuthState {
  session: AuthSession | null;
  isLoading: boolean;
  error: string | null;
}

export function useAuth() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load persisted session on mount
  useEffect(() => {
    const stored = localStorage.getItem('smartadvisor_session');
    if (stored) {
      try {
        const parsed = JSON.parse(stored) as AuthSession;
        setSession(parsed);
      } catch {
        localStorage.removeItem('smartadvisor_session');
      }
    }
  }, []);

  // Persist session changes
  useEffect(() => {
    if (session) {
      localStorage.setItem('smartadvisor_session', JSON.stringify(session));
    } else {
      localStorage.removeItem('smartadvisor_session');
    }
  }, [session]);

  // Request OTP
  const requestOtp = useCallback(async (email: string): Promise<string> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await auth.requestOtp(email);
      return result.requestId;
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.code === 'validation_failed') {
        setError(apiError.message);
      } else {
        setError('Failed to send OTP. Please try again.');
      }
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Verify OTP
  const verifyOtp = useCallback(
    async (email: string, requestId: string, code: string): Promise<void> => {
      setIsLoading(true);
      setError(null);
      try {
        const result = await auth.verifyOtp(email, requestId, code);
        setSession(result.session);
      } catch (err) {
        const apiError = err as ApiError;
        if (apiError.code === 'validation_failed') {
          setError(apiError.message);
        } else {
          setError('Invalid or expired OTP. Please try again.');
        }
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  // Fetch current session (for token refresh)
  const refreshSession = useCallback(async (): Promise<void> => {
    if (!session?.token) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await auth.getMe(session.token);
      setSession(result.session);
    } catch (err) {
      const apiError = err as ApiError;
      if (apiError.status === 401) {
        setSession(null);
      }
      setError('Session expired. Please sign in again.');
    } finally {
      setIsLoading(false);
    }
  }, [session]);

  // Logout
  const logout = useCallback((): void => {
    setSession(null);
  }, []);

  return {
    session,
    isLoading,
    error,
    requestOtp,
    verifyOtp,
    refreshSession,
    logout,
    isLoggedIn: !!session
  };
}
