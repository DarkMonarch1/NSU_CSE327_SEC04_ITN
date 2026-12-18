/**
 * Tab navigation layout using Expo Router file-based Tabs
 */

import React from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { Tabs, Redirect, useRouter } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { LoadingSpinner, Spacing } from '@/components/UI';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  BookOpen,
  CalendarDays,
  FileCheck2,
  Users,
  ShieldCheck,
  LogOut,
} from 'lucide-react-native';

function SignOutButton() {
  const { logout } = useAuth();
  const router = useRouter();

  const handleSignOut = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/login');
        },
      },
    ]);
  };

  return (
    <TouchableOpacity
      onPress={handleSignOut}
      style={styles.signOutButton}
      activeOpacity={0.75}
      accessibilityLabel="Sign Out"
    >
      <LogOut size={16} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

function HeaderActions() {
  return (
    <View style={styles.headerActions}>
      <ThemeToggle tone="dark" size={32} />
      <SignOutButton />
    </View>
  );
}

export default function TabsLayout() {
  const { session, isReady } = useAuth();
  const { colors, isDark } = useTheme();
  const role = session?.role;

  if (!isReady) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: colors.background }]}>
        <LoadingSpinner />
      </View>
    );
  }

  if (!session) {
    return <Redirect href="/login" />;
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: isDark ? '#020617' : colors.nsuNavy },
        headerTintColor: '#F8FAFC',
        headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold', fontWeight: '700' },
        headerRight: () => <HeaderActions />,
        tabBarActiveTintColor: colors.nsuTeal,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontFamily: 'Inter_600SemiBold',
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarStyle: {
          backgroundColor: colors.cardBackground,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          paddingBottom: 6,
          height: 60,
        },
      }}
    >
      <Tabs.Screen
        name="catalog"
        options={{
          title: 'Course Radar',
          tabBarIcon: ({ color, focused }) => (
            <BookOpen size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="schedule"
        options={{
          title: 'Auto-Advisor',
          tabBarIcon: ({ color, focused }) => (
            <CalendarDays size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="transcript"
        options={{
          title: 'Transcript',
          tabBarIcon: ({ color, focused }) => (
            <FileCheck2 size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="faculty"
        options={{
          title: 'My Sections',
          href: role === 'faculty' ? undefined : null,
          tabBarIcon: ({ color, focused }) => (
            <Users size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
      <Tabs.Screen
        name="admin"
        options={{
          title: 'Admin',
          href: role === 'admin' ? undefined : null,
          tabBarIcon: ({ color, focused }) => (
            <ShieldCheck size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginRight: Spacing.md,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
});
