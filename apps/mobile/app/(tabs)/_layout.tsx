/**
 * Tab navigation layout using Expo Router file-based Tabs
 * with a role-aware slide-in navigation drawer.
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  TouchableOpacity,
  Alert,
  StyleSheet,
  Pressable,
  Modal,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { Tabs, Redirect, useRouter, usePathname } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { LoadingSpinner, Spacing, BorderRadius } from '@/components/UI';
import { ThemeToggle } from '@/components/ThemeToggle';
import { AssistantModal } from '@/components/AssistantModal';
import { CURRENT_TERM } from '@/constants/api';
import { isValidNsuStudentId } from '@/lib/nsu-student-id';
import { studentApi } from '@/lib/api';
import {
  addMobileNotification,
  clearMobileNotifications,
  dismissMobileNotification,
  getMobileNotifications,
  MobileNotification,
  subscribeToMobileNotifications,
} from '@/lib/notifications';
import { useQueryClient } from '@tanstack/react-query';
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
  Bell,
  Trash2,
  RotateCcw,
  Inbox,
  ShieldAlert,
  Timer,
  Database,
  Calculator,
  GitBranch,
} from 'lucide-react-native';

type TabName =
  | 'catalog'
  | 'schedule'
  | 'transcript'
  | 'faculty'
  | 'seat-requests'
  | 'exceptions'
  | 'admin'
  | 'timers'
  | 'db';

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
    roles: ['student'],
  },
  {
    name: 'schedule',
    href: '/(tabs)/schedule',
    label: 'Auto-Advisor',
    subtitle: 'Plans & weekly schedule',
    icon: CalendarDays,
    roles: ['student'],
  },
  {
    name: 'transcript',
    href: '/(tabs)/transcript',
    label: 'Transcript',
    subtitle: 'Completed courses & program',
    icon: FileCheck2,
    roles: ['student'],
  },
  {
    name: 'faculty',
    href: '/(tabs)/faculty',
    label: 'Dept Courses',
    subtitle: 'Sections & room-aware capacity',
    icon: Users,
    roles: ['faculty'],
  },
  {
    name: 'seat-requests',
    href: '/(tabs)/seat-requests',
    label: 'Seat Requests',
    subtitle: 'ITN 1-click approve & auto-enroll',
    icon: Inbox,
    roles: ['faculty'],
  },
  {
    name: 'exceptions',
    href: '/(tabs)/exceptions',
    label: 'Exceptions',
    subtitle: 'Approve / Reject / In-Person queue',
    icon: ShieldAlert,
    roles: ['faculty'],
  },
  {
    name: 'admin',
    href: '/(tabs)/admin',
    label: 'System Health',
    subtitle: 'Health & integrations',
    icon: ShieldCheck,
    roles: ['admin'],
  },
  {
    name: 'timers',
    href: '/(tabs)/timers',
    label: 'Student Timers',
    subtitle: 'Advising schedule, reset & credit cap',
    icon: Timer,
    roles: ['admin'],
  },
  {
    name: 'db',
    href: '/(tabs)/db',
    label: 'DB Quick-Edit',
    subtitle: 'Users, courses, sections & requests',
    icon: Database,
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

function HeaderActions({ onOpenNotifications }: { onOpenNotifications: () => void }) {
  return (
    <View style={styles.headerActions}>
      <TouchableOpacity
        onPress={onOpenNotifications}
        style={styles.headerIconButton}
        activeOpacity={0.75}
        accessibilityLabel="Open notifications"
      >
        <Bell size={18} color="#FFFFFF" />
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
  const { session, isReady, logout, syncNow } = useAuth();
  const { colors, isDark } = useTheme();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantPillCompact, setAssistantPillCompact] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<MobileNotification[]>([]);
  const [undoingNotificationId, setUndoingNotificationId] = useState<string | null>(null);
  const role = session?.role ?? 'student';
  const isFacultyRole = role === 'faculty' || role.startsWith('chair_');

  // Refresh the central profile / transcript / draft / enrollments whenever a
  // tab gains focus so mobile matches the Web portal in real time.
  useEffect(() => {
    if (session?.token) void syncNow();
  }, [pathname, session?.token, syncNow]);

  useEffect(() => {
    const email = session?.email?.trim().toLowerCase();
    if (!email) {
      setNotifications([]);
      return;
    }

    let active = true;
    const refresh = () => {
      void getMobileNotifications(email)
        .then((items) => {
          if (active) setNotifications(items);
        })
        .catch((error) => console.error('Could not load mobile notifications:', error));
    };
    refresh();
    const subscription = subscribeToMobileNotifications((changedEmail) => {
      if (changedEmail === email) refresh();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [session?.email]);

  useEffect(() => {
    if (assistantOpen) return;
    const timer = setTimeout(() => setAssistantPillCompact(true), 8000);
    return () => clearTimeout(timer);
  }, [assistantOpen]);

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

  if (session.role === 'student' && !isValidNsuStudentId(session.studentId)) {
    return <Redirect href="/login" />;
  }

  const navRole: 'student' | 'faculty' | 'admin' =
    role === 'admin' ? 'admin' : role === 'student' ? 'student' : 'faculty';
  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(navRole));

  const navigateTo = (href: string) => {
    setDrawerOpen(false);
    router.navigate(href as never);
  };

  const dismissNotification = async (id: string) => {
    if (!session?.email) return;
    try {
      await dismissMobileNotification(session.email, id);
    } catch (error) {
      Alert.alert('Could Not Clear Notification', error instanceof Error ? error.message : 'Please try again.');
    }
  };

  const undoRemovedSection = async (notification: MobileNotification) => {
    if (!session?.studentId || !session.email || !notification.removedSectionId) return;
    setUndoingNotificationId(notification.id);
    try {
      await studentApi.register({
        studentId: session.studentId,
        termCode: notification.termCode ?? CURRENT_TERM,
        sectionIds: [notification.removedSectionId],
      });
      await dismissMobileNotification(session.email, notification.id);
      await addMobileNotification(session.email, {
        title: 'Course restored',
        message: `${notification.title.replace(' removed', '')} was restored to your schedule.`,
        type: 'restored',
      });
      await queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      await queryClient.invalidateQueries({ queryKey: ['sections'] });
    } catch (error) {
      Alert.alert(
        'Could Not Restore Course',
        error instanceof Error ? error.message : 'The section may no longer be available.'
      );
    } finally {
      setUndoingNotificationId(null);
    }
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
          headerRight: () => <HeaderActions onOpenNotifications={() => setNotificationsOpen(true)} />,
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
            href: role === 'student' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <BookOpen size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="schedule"
          options={{
            title: 'Auto-Advisor',
            href: role === 'student' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <CalendarDays size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="transcript"
          options={{
            title: 'Transcript',
            href: role === 'student' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <FileCheck2 size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="cgpa"
          options={{
            title: 'CGPA Calc',
            href: role === 'student' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <Calculator size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="roadmap"
          options={{
            title: 'Roadmap',
            href: role === 'student' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <GitBranch size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="faculty"
          options={{
            title: 'Dept Courses',
            href: isFacultyRole ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <Users size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="seat-requests"
          options={{
            title: 'Seat Requests',
            href: isFacultyRole ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <Inbox size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="exceptions"
          options={{
            title: 'Exceptions',
            href: isFacultyRole ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <ShieldAlert size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="admin"
          options={{
            title: 'System Health',
            href: role === 'admin' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <ShieldCheck size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="timers"
          options={{
            title: 'Student Timers',
            href: role === 'admin' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <Timer size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
            ),
          }}
        />
        <Tabs.Screen
          name="db"
          options={{
            title: 'DB Quick-Edit',
            href: role === 'admin' ? undefined : null,
            tabBarIcon: ({ color, focused }) => (
              <Database size={24} color={color} strokeWidth={focused ? 2.5 : 2} />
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
      <Modal
        visible={notificationsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNotificationsOpen(false)}
      >
        <View style={styles.notificationsOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setNotificationsOpen(false)}
            accessibilityLabel="Close notification drawer"
          />
          <View
            style={[
              styles.notificationsPanel,
              {
                backgroundColor: colors.cardBackground,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.notificationsHeader, { borderBottomColor: colors.border }]}>
              <View style={styles.notificationsTitleRow}>
                <Bell size={17} color={colors.nsuTeal} />
                <Text style={[styles.notificationsTitle, { color: colors.textPrimary }]}>
                  Notifications
                </Text>
              </View>
              <View style={styles.notificationsHeaderActions}>
                {notifications.length > 0 && (
                  <TouchableOpacity
                    onPress={() => {
                      if (session?.email) {
                        void clearMobileNotifications(session.email).catch((error) =>
                          Alert.alert('Could Not Clear Notifications', String(error))
                        );
                      }
                    }}
                    accessibilityLabel="Clear all notifications"
                    style={styles.notificationIconButton}
                  >
                    <Trash2 size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => setNotificationsOpen(false)}
                  accessibilityLabel="Close notifications"
                  style={styles.notificationIconButton}
                >
                  <X size={18} color={colors.textMuted} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView contentContainerStyle={styles.notificationsList}>
              {notifications.length === 0 ? (
                <Text style={[styles.notificationsEmpty, { color: colors.textMuted }]}>
                  No notifications right now.
                </Text>
              ) : (
                notifications.map((notification) => (
                  <View
                    key={notification.id}
                    style={[
                      styles.notificationCard,
                      {
                        backgroundColor:
                          notification.type === 'removed'
                            ? (isDark ? '#451a03' : '#fffbeb')
                            : notification.type === 'success' || notification.type === 'restored'
                            ? (isDark ? '#052e16' : '#ecfdf5')
                            : colors.background,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.notificationItemHeader}>
                      <Text style={[styles.notificationItemTitle, { color: colors.textPrimary }]}>
                        {notification.title}
                      </Text>
                      <TouchableOpacity
                        onPress={() => void dismissNotification(notification.id)}
                        accessibilityLabel={`Dismiss ${notification.title}`}
                        style={styles.notificationIconButton}
                      >
                        <X size={15} color={colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                    <Text style={[styles.notificationMessage, { color: colors.textSecondary }]}>
                      {notification.message}
                    </Text>
                    {notification.removedSectionId && (
                      <TouchableOpacity
                        onPress={() => void undoRemovedSection(notification)}
                        disabled={undoingNotificationId === notification.id}
                        style={[styles.undoButton, { backgroundColor: colors.nsuTeal }]}
                        accessibilityLabel="Undo removed course"
                      >
                        {undoingNotificationId === notification.id ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <RotateCcw size={13} color="#FFFFFF" />
                        )}
                        <Text style={styles.undoButtonText}>Undo</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <TouchableOpacity
        onPress={() => setAssistantOpen(true)}
        style={[
          styles.aiFloatingPill,
          assistantPillCompact && styles.aiFloatingPillCompact,
          { backgroundColor: colors.nsuNavy },
        ]}
        activeOpacity={0.8}
        accessibilityLabel="Open SmartAdvisor AI Guide"
        accessibilityRole="button"
      >
        <Sparkles size={15} color="#FFFFFF" />
        {!assistantPillCompact && <Text style={styles.aiFloatingPillText}>AI Guide</Text>}
      </TouchableOpacity>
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
  headerIconButton: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  notificationsOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(2, 6, 23, 0.55)',
  },
  notificationsPanel: {
    maxHeight: '75%',
    minHeight: '45%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
  },
  notificationsHeader: {
    minHeight: 54,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  notificationsTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  notificationsTitle: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 14,
    fontWeight: '700',
  },
  notificationsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  notificationIconButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.sm,
  },
  notificationsList: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  notificationsEmpty: {
    textAlign: 'center',
    paddingVertical: Spacing.xl,
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  notificationCard: {
    padding: Spacing.md,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
  },
  notificationItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  notificationItemTitle: {
    flex: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    fontWeight: '700',
  },
  notificationMessage: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  undoButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs + 1,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.sm,
  },
  undoButtonText: {
    color: '#FFFFFF',
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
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
  aiFloatingPill: {
    position: 'absolute',
    right: 16,
    bottom: 92,
    zIndex: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    elevation: 8,
  },
  aiFloatingPillCompact: {
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.sm + 2,
  },
  aiFloatingPillText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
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
