/**
 * Tab navigation layout using Expo Router file-based Tabs
 */

import React from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { Tabs, Redirect, useRouter } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { Colors, LoadingSpinner, Spacing } from '@/components/UI';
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
      <LogOut size={16} color={Colors.white} />
      <Text style={styles.signOutText}>Sign Out</Text>
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { session, isReady } = useAuth();
  const role = session?.role;

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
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
        headerStyle: { backgroundColor: Colors.nsuNavy },
        headerTintColor: Colors.white,
        headerTitleStyle: { fontWeight: '700' },
        headerRight: () => <SignOutButton />,
        tabBarActiveTintColor: Colors.nsuTeal,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          marginTop: 2,
        },
        tabBarStyle: {
          backgroundColor: Colors.white,
          borderTopWidth: 1,
          borderTopColor: Colors.border,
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
    backgroundColor: Colors.background,
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginRight: Spacing.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  signOutText: {
    color: Colors.white,
    fontSize: 13,
    fontWeight: '600',
  },
});
