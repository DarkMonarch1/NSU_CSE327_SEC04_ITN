'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { resolveDashboardVariant } from '@/lib/dashboard-variant';
import { FacultyExceptionsClassic } from '@/components/faculty/FacultyExceptionsClassic';
import { FacultyExceptionsAnimated } from '@/components/faculty/animated/FacultyExceptionsAnimated';

function FacultyExceptionsRouter() {
  const searchParams = useSearchParams();
  const variant = resolveDashboardVariant(searchParams);

  if (variant === 'classic') {
    return <FacultyExceptionsClassic />;
  }

  return <FacultyExceptionsAnimated />;
}

export default function FacultyExceptionsPage() {
  return (
    <AuthGuard allowedRole="faculty">
      <Suspense fallback={null}>
        <FacultyExceptionsRouter />
      </Suspense>
    </AuthGuard>
  );
}
