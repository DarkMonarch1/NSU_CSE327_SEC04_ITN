'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentDashboardClassic } from '@/components/student/StudentDashboardClassic';
import { StudentDashboardAnimated } from '@/components/student/animated/StudentDashboardAnimated';

const DEFAULT_DASHBOARD_VIEW = process.env.NEXT_PUBLIC_DASHBOARD_VARIANT ?? 'animated';

function StudentDashboardRouter() {
  const searchParams = useSearchParams();
  const view = searchParams.get('view') ?? DEFAULT_DASHBOARD_VIEW;

  if (view === 'classic') {
    return <StudentDashboardClassic />;
  }
  return <StudentDashboardAnimated />;
}

export default function StudentDashboardPage() {
  return (
    <AuthGuard allowedRole="student">
      <Suspense fallback={null}>
        <StudentDashboardRouter />
      </Suspense>
    </AuthGuard>
  );
}
