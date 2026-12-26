'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { resolveDashboardVariant } from '@/lib/dashboard-variant';
import { AdminHealthClassic } from '@/components/admin/AdminHealthClassic';
import { AdminHealthAnimated } from '@/components/admin/animated/AdminHealthAnimated';

function AdminHealthRouter() {
  const searchParams = useSearchParams();
  const variant = resolveDashboardVariant(searchParams);

  if (variant === 'classic') {
    return <AdminHealthClassic />;
  }

  return <AdminHealthAnimated />;
}

export default function AdminHealthPage() {
  return (
    <AuthGuard allowedRole="admin">
      <Suspense fallback={null}>
        <AdminHealthRouter />
      </Suspense>
    </AuthGuard>
  );
}
