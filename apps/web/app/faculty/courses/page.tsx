'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { resolveDashboardVariant } from '@/lib/dashboard-variant';
import { FacultyCoursesClassic } from '@/components/faculty/FacultyCoursesClassic';
import { FacultyCoursesAnimated } from '@/components/faculty/animated/FacultyCoursesAnimated';

function FacultyCoursesRouter() {
  const searchParams = useSearchParams();
  const variant = resolveDashboardVariant(searchParams);

  if (variant === 'classic') {
    return <FacultyCoursesClassic />;
  }
  return <FacultyCoursesAnimated />;
}

export default function FacultyCoursesPage() {
  return (
    <AuthGuard allowedRole="faculty">
      <Suspense fallback={null}>
        <FacultyCoursesRouter />
      </Suspense>
    </AuthGuard>
  );
}
