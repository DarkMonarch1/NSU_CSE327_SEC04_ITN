'use client';

import React from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { SmartAdvisorProvider } from '@/store/smartAdvisorStore';
import { AppNavbar } from '@/components/AppNavbar';
import { GlobalModals } from '@/components/GlobalModals';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <SmartAdvisorProvider>
        <AppNavbar />
        <GlobalModals />
        {children}
      </SmartAdvisorProvider>
    </AuthProvider>
  );
}
