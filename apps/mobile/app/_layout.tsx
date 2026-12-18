/**
 * Root layout for the Expo Router app
 */

import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Providers } from '@/components/Providers';
import { AuthProvider } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

function RootNavigator() {
  const { isDark, colors } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <Providers>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </Providers>
  );
}
