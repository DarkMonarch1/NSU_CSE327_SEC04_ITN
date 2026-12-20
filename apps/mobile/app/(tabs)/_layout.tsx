/**
 * Tab navigation layout using Expo Router file-based Tabs
 * with a role-aware slide-in navigation drawer.
 */

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Alert, StyleSheet, Pressable } from 'react-native';
import { Tabs, Redirect, useRouter, usePathname } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { LoadingSpinner, Spacing } from '@/components/UI';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AssistantModal } from '@/components/AssistantModal';
import {
  BookOpen,
  CalendarDays,
  FileCheck2,
  Users,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Sparkles,
} from 'lucide-react-native';

type TabName = 'catalog' | 'schedule' | 'transcript' | 'faculty' | 'admin';

const NAV_ITEMS: {
  name: TabName;
  href: string;
  label: string;
  subtitle: string;
  icon: typeof BookOpen;
  roles: Array<'student' | 'faculty' | 'admin'>;
}[] = [
  {
    name: 'catalog',
    href: '/(tabs)/catalog',
    label: 'Course Radar',
    subtitle: 'Browse sections & enroll',
    icon: BookOpen,
    roles: ['student', 'faculty', 'admin'],
  },
  {
    name: 'schedule',
    href: '/(tabs)/schedule',
    label: 'Auto-Advisor',
    subtitle: 'Plans & weekly schedule',
    icon: CalendarDays,
    roles: ['student', 'faculty', 'admin'],
  },
  {
    name: 'transcript',
    href: '/(tabs)/transcript',
    label: 'Transcript',
    subtitle: 'Completed courses & program',
    icon: FileCheck2,
    roles: ['student', 'faculty', 'admin'],
  },
  {
    name: 'faculty',
    href: '/(tabs)/faculty',
    label: 'My Sections',
    subtitle: 'Attendance & seat requests',
    icon: Users,
    roles: ['faculty'],
  },
  {
    name: 'admin',
    href: '/(tabs)/admin',
    label: 'Admin',
    subtitle: 'Health & integrations',
    icon: ShieldCheck,
    roles: ['admin'],
  },
];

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

function HeaderActions({ onOpenAssistant }: { onOpenAssistant: () => void }) {
  return (
    <View style={styles.headerActions}>
      <TouchableOpacity
        onPress={onOpenAssistant}
        style={styles.aiButton}
        activeOpacity={0.75}
        accessibilityLabel="Open SmartAdvisor AI Guide"
        accessibilityRole="button"
      >
        <Sparkles size={14} color="#FFFFFF" />
        <Text style={styles.aiButtonText}>AI</Text>
      </TouchableOpacity>
      <ThemeToggle tone="dark" size={32} />
      <SignOutButton />
    </View>
  );
}

function HeaderMenuButton({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={styles.menuButton}
      activeOpacity={0.75}
      accessibilityLabel="Open navigation menu"
    >
      <Menu size={22} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

export default function TabsLayout() {
  const { session, isReady, logout } = useAuth();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const role = session?.role ?? 'student';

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

  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(role));

  const navigateTo = (href: string) => {
    setDrawerOpen(false);
    router.navigate(href as never);
  };

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: true,
          headerStyle: { backgroundColor: isDark ? '#020617' : colors.nsuNavy },
          headerTintColor: '#F8FAFC',
          headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold', fontWeight: '700' },
          headerLeft: () => <HeaderMenuButton onPress={() => setDrawerOpen(true)} />,
          headerRight: () => <HeaderActions onOpenAssistant={() => setAssistantOpen(true)} />,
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

      {drawerOpen && (
        <View style={styles.drawerOverlay} pointerEvents="box-none">
          <Pressable
            style={styles.drawerBackdrop}
            onPress={() => setDrawerOpen(false)}
            accessibilityLabel="Close navigation menu"
          />
          <View
            style={[
              styles.drawerPanel,
              { backgroundColor: isDark ? '#0F172A' : colors.cardBackground },
            ]}
          >
            <View style={styles.drawerHeader}>
              <View style={styles.drawerBrand}>
                <Text style={[styles.drawerBrandTitle, { color: colors.textPrimary }]}>
                  SmartAdvisor
                </Text>
                <Text style={[styles.drawerBrandSubtitle, { color: colors.nsuTeal }]}>
                  NSU · {role.toUpperCase()}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setDrawerOpen(false)}
                style={styles.drawerClose}
                accessibilityLabel="Close navigation menu"
              >
                <X size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            {visibleItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.endsWith(`/${item.name}`);
              return (
                <TouchableOpacity
                  key={item.name}
                  style={[
                    styles.drawerItem,
                    active && {
                      backgroundColor: colors.nsuTeal + '18',
                      borderColor: colors.nsuTeal + '45',
                    },
                    { borderColor: colors.border },
                  ]}
                  onPress={() => navigateTo(item.href)}
                  accessibilityLabel={`Go to ${item.label}`}
                >
                  <Icon size={20} color={active ? colors.nsuTeal : colors.textSecondary} />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.drawerItemLabel,
                        { color: active ? colors.nsuTeal : colors.textPrimary },
                      ]}
                    >
                      {item.label}
                    </Text>
                    <Text style={[styles.drawerItemSubtitle, { color: colors.textMuted }]}>
                      {item.subtitle}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}

            <TouchableOpacity
              style={[
                styles.drawerItem,
                { borderColor: colors.border },
              ]}
              onPress={() => {
                setDrawerOpen(false);
                setAssistantOpen(true);
              }}
              accessibilityLabel="Open SmartAdvisor AI Guide"
            >
              <Sparkles size={20} color={colors.nsuTeal} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.drawerItemLabel, { color: colors.textPrimary }]}>
                  AI Guide
                </Text>
                <Text style={[styles.drawerItemSubtitle, { color: colors.textMuted }]}>
                  Ask about courses, credits & seats
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.drawerSignOut, { borderColor: colors.error + '55' }]}
              onPress={() => {
                setDrawerOpen(false);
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
              }}
            >
              <LogOut size={18} color={colors.error} />
              <Text style={[styles.drawerItemLabel, { color: colors.error }]}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <AssistantModal
        visible={assistantOpen}
        onClose={() => setAssistantOpen(false)}
      />
    </View>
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
  aiButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  aiButtonText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.4,
  },
  menuButton: {
    marginLeft: Spacing.md,
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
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
  drawerOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 50,
    elevation: 20,
    flexDirection: 'row',
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
  },
  drawerPanel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '78%',
    maxWidth: 320,
    paddingHorizontal: Spacing.md,
    paddingTop: 56,
    paddingBottom: Spacing.lg,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    gap: Spacing.sm,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  drawerBrand: { flex: 1 },
  drawerBrandTitle: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 20,
    fontWeight: '700',
  },
  drawerBrandSubtitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.6,
  },
  drawerClose: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  drawerItemLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    fontWeight: '600',
  },
  drawerItemSubtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    marginTop: 1,
  },
  drawerSignOut: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.md,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
});
