'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { CompletedCoursesClassic } from '@/components/student/CompletedCoursesClassic';
import { CompletedCoursesAnimated } from '@/components/student/animated/CompletedCoursesAnimated';

const DEFAULT_DASHBOARD_VIEW = process.env.NEXT_PUBLIC_DASHBOARD_VARIANT ?? 'animated';

function CompletedCoursesRouter() {
  const searchParams = useSearchParams();
  const activeView = searchParams.get('view') ?? DEFAULT_DASHBOARD_VIEW;
  return activeView === 'classic' ? <CompletedCoursesClassic /> : <CompletedCoursesAnimated />;
}

export default function CompletedCoursesPage() {
  return (
    <Suspense fallback={null}>
      <CompletedCoursesRouter />
    </Suspense>
  );
}
