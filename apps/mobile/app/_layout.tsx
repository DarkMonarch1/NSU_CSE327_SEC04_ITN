/**
 * Root layout for the Expo Router app
 */

import React from 'react';
import { Providers } from '@/components/Providers';
import { AuthProvider } from '@/hooks/useAuth';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      {children}
    </AuthProvider>
  );
}