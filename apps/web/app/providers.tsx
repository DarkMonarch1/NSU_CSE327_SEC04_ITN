'use client';

import React from 'react';
import { SmartAdvisorProvider } from '@/store/smartAdvisorStore';
import { DemoHeader } from '@/components/DemoHeader';
import { GlobalModals } from '@/components/GlobalModals';
import { PwaManager } from '@/components/PwaManager';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SmartAdvisorProvider>
      <DemoHeader />
      <GlobalModals />
      <PwaManager />
      {children}
    </SmartAdvisorProvider>
  );
}
