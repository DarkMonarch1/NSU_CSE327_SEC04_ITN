/**
 * Root layout for the Expo Router app
 */

import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Providers } from '@/components/Providers';
import { AuthProvider } from '@/hooks/useAuth';

export default function RootLayout() {
  return (
    <Providers>
      <AuthProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </AuthProvider>
    </Providers>
  );
}
