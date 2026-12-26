'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthGuard } from '@/components/AuthGuard';
import { resolveDashboardVariant } from '@/lib/dashboard-variant';
import { FacultyRulesClassic } from '@/components/faculty/FacultyRulesClassic';
import { FacultyRulesAnimated } from '@/components/faculty/animated/FacultyRulesAnimated';

function FacultyRulesRouter() {
  const searchParams = useSearchParams();
  const variant = resolveDashboardVariant(searchParams);

  if (variant === 'classic') {
    return <FacultyRulesClassic />;
  }
  return <FacultyRulesAnimated />;
}

export default function FacultyRulesPage() {
  return (
    <AuthGuard allowedRole="faculty">
      <Suspense fallback={null}>
        <FacultyRulesRouter />
      </Suspense>
    </AuthGuard>
  );
}
