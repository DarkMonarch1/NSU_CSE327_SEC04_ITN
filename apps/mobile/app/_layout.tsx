/**
 * Root layout for the Expo Router app
 */

import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  useFonts as useInterFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from '@expo-google-fonts/inter';
import {
  useFonts as usePlusJakartaSansFonts,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Providers } from '@/components/Providers';
import { AuthProvider } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';

function useTypographyFonts() {
  const [interLoaded, interError] = useInterFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  const [jakartaLoaded, jakartaError] = usePlusJakartaSansFonts({
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  return (interLoaded && jakartaLoaded) || Boolean(interError || jakartaError);
}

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
  const fontsReady = useTypographyFonts();

  if (!fontsReady) return null;

  return (
    <Providers>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </Providers>
  );
}
