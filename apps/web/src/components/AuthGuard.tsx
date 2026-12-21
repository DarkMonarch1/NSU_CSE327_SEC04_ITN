'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { isFacultyRole, type UserRole } from '@/types';

function hasRoleAccess(role: UserRole, allowedRole: UserRole): boolean {
  return role === allowedRole || (allowedRole === 'faculty' && isFacultyRole(role));
}

export function AuthGuard({
  allowedRole,
  children
}: {
  allowedRole: UserRole;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { session, isReady } = useAuth();

  useEffect(() => {
    if (!isReady) return;
    if (!session) {
      router.replace('/login');
      return;
    }
    if (!hasRoleAccess(session.role, allowedRole)) {
      router.replace('/');
    }
  }, [isReady, session, allowedRole, router]);

  if (!isReady || !session || !hasRoleAccess(session.role, allowedRole)) {
    return (
      <div className="min-h-[calc(100vh-2.75rem)] flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Verifying institutional access permissions...
      </div>
    );
  }

  return <>{children}</>;
}
