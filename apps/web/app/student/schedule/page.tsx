'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { StudentScheduleClassic } from '@/components/student/StudentScheduleClassic';
import { StudentScheduleAnimated } from '@/components/student/animated/StudentScheduleAnimated';

const DEFAULT_DASHBOARD_VIEW = process.env.NEXT_PUBLIC_DASHBOARD_VARIANT ?? 'animated';

function StudentScheduleRouter() {
  const searchParams = useSearchParams();
  const activeView = searchParams.get('view') ?? DEFAULT_DASHBOARD_VIEW;
  return activeView === 'classic' ? <StudentScheduleClassic /> : <StudentScheduleAnimated />;
}

export default function StudentSchedulePage() {
  return (
    <Suspense fallback={null}>
      <StudentScheduleRouter />
    </Suspense>
  );
}
