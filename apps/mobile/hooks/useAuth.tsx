/**
 * Authentication context and hooks
 */

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { authApi, type AuthSession } from '@/lib/api';

interface AuthContextType {
  session: AuthSession | null;
  isLoading: boolean;
  isReady: boolean;
  login: (session: AuthSession) => void;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  updateProfile: (studentId: string, name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isReady, setIsReady] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const storedSession = await authApi.getStoredSession();
      if (storedSession) {
        // Verify the session is still valid by calling /api/auth/me
        const verifiedSession = await authApi.getMe();
        setSession(verifiedSession);
      } else {
        setSession(null);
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
    setSession(newSession);
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    setSession(null);
  }, []);

  const updateProfile = useCallback(async (studentId: string, name: string) => {
    setIsLoading(true);
    try {
      const updatedSession = await authApi.updateProfile(studentId, name);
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