'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { resolveDashboardVariant } from '@/lib/dashboard-variant';
import { AdminEscalationsClassic } from '@/components/admin/AdminEscalationsClassic';
import { AdminEscalationsAnimated } from '@/components/admin/animated/AdminEscalationsAnimated';

function AdminEscalationsRouter() {
  const searchParams = useSearchParams();
  const variant = resolveDashboardVariant(searchParams);

  if (variant === 'classic') {
    return <AdminEscalationsClassic />;
  }

  return <AdminEscalationsAnimated />;
}

export default function AdminEscalationsPage() {
  return (
    <AuthGuard allowedRole="admin">
      <Suspense fallback={null}>
        <AdminEscalationsRouter />
      </Suspense>
    </AuthGuard>
  );
}
