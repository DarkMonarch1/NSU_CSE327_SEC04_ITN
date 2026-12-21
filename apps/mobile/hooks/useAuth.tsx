/**
 * Authentication context and hooks
 */

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi, ApiError, type AuthSession } from '@/lib/api';

interface AuthContextType {
  session: AuthSession | null;
  isLoading: boolean;
  isReady: boolean;
  login: (session: AuthSession) => void;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  updateProfile: (
    studentId: string,
    name: string,
    targetSemestersLeft?: number
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const token = await authApi.getStoredToken();
      if (!token) {
        setSession(null);
        return;
      }
      // Verify the remembered token with GET /api/auth/me before routing.
      try {
        const verifiedSession = await authApi.getMe();
        setSession(verifiedSession);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          // Only an explicitly invalid/expired session is discarded.
          await authApi.logout();
          setSession(null);
          return;
        }
        // Network/offline errors must not wipe a remembered token; fall back
        // to the cached profile so the app opens without forcing /login.
        const cached = await authApi.getStoredSession();
        setSession(cached);
      }
    } catch (error) {
      console.warn('Session refresh failed:', error);
      setSession(null);
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback((newSession: AuthSession) => {
    queryClient.clear();
    setSession(newSession);
  }, [queryClient]);

  const logout = useCallback(async () => {
    await authApi.logout();
    queryClient.clear();
    setSession(null);
  }, [queryClient]);

  const updateProfile = useCallback(async (
    studentId: string,
    name: string,
    targetSemestersLeft?: number
  ) => {
    setIsLoading(true);
    try {
      const updatedSession = await authApi.updateProfile(studentId, name, targetSemestersLeft);
      setSession(updatedSession);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        isLoading,
        isReady,
        login,
        logout,
        refreshSession,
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
