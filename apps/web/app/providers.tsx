'use client';

import React from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { SmartAdvisorProvider } from '@/store/smartAdvisorStore';
import { AppNavbar } from '@/components/AppNavbar';
import { GlobalModals } from '@/components/GlobalModals';
import { ThemeProvider } from '@/components/ThemeProvider';
import { MobileNavProvider } from '@/components/MobileNavContext';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SmartAdvisorProvider>
          <MobileNavProvider>
            <AppNavbar />
            <GlobalModals />
            {children}
          </MobileNavProvider>
        </SmartAdvisorProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
